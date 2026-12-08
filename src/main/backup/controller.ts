import { randomUUID } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import { dialog } from 'electron';
import type { BrowserWindow } from 'electron';
import { backupIpc } from '../../shared/ipc-contract';
import { isId } from '../../shared/parcels';
import type { PortableSettings } from '../../shared/settings';
import { badInput, error, ok, scopedIpc } from '../scoped-ipc';
import type { Accepts } from '../scoped-ipc';
import { backupLimit, BackupValidationError, countBackup, encodeBackup, exportSnapshot, replaceFromBackup, validateBackup } from './store';

const filters = [{ name: 'Recall Garden JSON', extensions: ['json'] }];

async function readBackup(path: string) {
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > backupLimit) throw new BackupValidationError('请选择不超过 20 MiB 的 JSON 备份。');
    const buffer = Buffer.allocUnsafe(info.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== info.size) throw new BackupValidationError('读取时备份文件发生变化，请重新选择。');
    let parsed: unknown;
    try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length))); }
    catch { throw new BackupValidationError('文件不是有效的 UTF-8 JSON 备份。'); }
    return validateBackup(parsed);
  } finally { await file.close(); }
}

function saveChosenJson(path: string, contents: string): void {
  const temporary = join(dirname(path), '.recall-garden-' + randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600, flush: true });
    renameSync(temporary, path);
  } finally { rmSync(temporary, { force: true }); }
}

export function createBackupController(db: DatabaseSync | undefined, options: {
  panel: BrowserWindow; accepts: Accepts; directory: string; now: () => number;
  current: () => PortableSettings; beginRestore: () => (() => void) | undefined;
  didRestore: (next: PortableSettings) => void; settle: (now: number) => void; log: (line: string) => void;
}) {
  let pending: { data: ReturnType<typeof validateBackup>; token: string; expiry: number } | undefined;
  let choosing = false;
  let revision = 0;
  let disposed = false;
  const unavailable = error('IO', '本地数据库不可用，无法备份或恢复。');
  const conflict = error('CONFLICT', '有操作正在处理，请稍后重试。');
  const ipc = scopedIpc(options.accepts, (reason) => {
    if (reason instanceof BackupValidationError) return error('VALIDATION', reason.message);
    options.log('backup file operation failed');
    return error('IO', '无法读取或写入备份文件，请检查路径与权限。');
  });

  ipc.add(backupIpc.export, async (args, event) => {
    if (args.length) return badInput;
    if (!db) return unavailable;
    if (choosing) return conflict;
    choosing = true;
    try {
      const destination = await dialog.showSaveDialog(options.panel, {
        title: '导出 Recall Garden 备份',
        defaultPath: 'Recall Garden ' + new Date(options.now()).toISOString().slice(0, 10) + '.json', filters,
      });
      if (destination.canceled || !destination.filePath || disposed || !options.accepts(event)) return ok(null);
      const path = destination.filePath;
      if (!/\.json$/i.test(path) || basename(path).toLowerCase() === 'window-state.json') {
        return error('VALIDATION', '请选择独立的 .json 备份文件。');
      }
      const data = exportSnapshot(db, options.current(), options.now());
      saveChosenJson(path, encodeBackup(data));
      return ok({ path, counts: countBackup(data) });
    } finally { choosing = false; }
  });
  ipc.add(backupIpc.preview, async (args, event) => {
    if (args.length) return badInput;
    if (!db) return unavailable;
    if (choosing) return conflict;
    choosing = true;
    pending = undefined;
    const ticket = ++revision;
    try {
      const selection = await dialog.showOpenDialog(options.panel, { title: '选择 Recall Garden 备份', properties: ['openFile'], filters });
      const path = selection.filePaths[0];
      if (selection.canceled || !path) return ok(null);
      const data = await readBackup(path);
      if (disposed || revision !== ticket || !options.accepts(event)) return ok(null);
      const token = randomUUID();
      pending = { data, token, expiry: Date.now() + 10 * 60_000 };
      return ok({ token, path, counts: countBackup(data), exportedAt: data.exportedAt });
    } finally { choosing = false; }
  });
  ipc.add(backupIpc.discard, (args) => {
    if (args.length !== 1 || !isId(args[0])) return badInput;
    if (pending?.token === args[0]) pending = undefined;
    return ok(null);
  });
  ipc.add(backupIpc.commit, (args) => {
    const [token] = args;
    if (args.length !== 1 || !isId(token)) return badInput;
    if (!db) return unavailable;
    if (!pending || pending.token !== token || pending.expiry < Date.now()) {
      return error('CONFLICT', '恢复预览已失效，请重新选择备份。');
    }
    if (choosing) return conflict;
    const release = options.beginRestore();
    if (!release) return conflict;
    const { data } = pending;
    pending = undefined;
    let path: string | undefined;
    try {
      const now = options.now();
      path = replaceFromBackup(db, data, options.current(), now, (previous) => {
        const folder = join(options.directory, 'recovery');
        mkdirSync(folder, { recursive: true });
        const rescuePath = join(folder, 'before-restore-' + now + '-' + randomUUID() + '.json');
        writeFileSync(rescuePath, encodeBackup(previous), { encoding: 'utf8', flag: 'wx', mode: 0o600, flush: true });
        path = rescuePath;
        return rescuePath;
      }, () => options.settle(now));
    } catch {
      options.log('backup replacement rolled back');
      return error('IO', path ? '恢复失败，已回滚。替换前备份位于 ' + path : '无法安全保存替换前备份，现有数据未更改。');
    } finally { release(); }
    try { options.didRestore(data.settings); }
    catch {
      options.log('backup committed but live refresh failed');
      return ok({ path, counts: countBackup(data), restartRequired: true });
    }
    return ok({ path, counts: countBackup(data) });
  });
  return {
    invalidate() { revision++; pending = undefined; },
    dispose() { disposed = true; revision++; pending = undefined; ipc.dispose(); },
  };
}
