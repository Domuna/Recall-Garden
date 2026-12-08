import { clipboard, ipcMain, shell } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import { parcelIpc } from '../../shared/ipc-contract';
import type { Result } from '../../shared/ipc-contract';
import { emptyParcelWidget, linkFromText, normalizeWebLink, parseParcelCommand, parseParcelCreate } from '../../shared/parcels';
import type { Parcel, ParcelCompose, ParcelWidgetState } from '../../shared/parcels';
import type { ParcelNotificationStatus } from '../../shared/parcels';
import type { HotkeyState } from '../../shared/hotkeys';
import { ParcelRuleError } from './store';
import type { createParcelStore } from './store';

type Store = ReturnType<typeof createParcelStore>;

interface ParcelWindows {
  acceptsWidget: (event: IpcMainInvokeEvent) => boolean;
  acceptsPost: (event: IpcMainInvokeEvent) => boolean;
  openPost: () => void;
  publishWidget: (state: ParcelWidgetState) => void;
  publishPost: () => void;
  publishCompose: (compose: ParcelCompose) => void;
  onMutation: (sent?: number, immediate?: number) => void;
  shortcut: () => HotkeyState;
  notifications: () => ParcelNotificationStatus;
  restoring: () => boolean;
  log: (event: string) => void;
}

const disposedError = { ok: false, error: { code: 'IO', message: '无法使用本地快递数据库。请退出后重试。' } } as const;
const forbidden = { ok: false, error: { code: 'FORBIDDEN', message: '当前窗口无权执行此操作。' } } as const;
const invalid = { ok: false, error: { code: 'VALIDATION', message: '快递参数无效，请检查链接、标题、备注和时间。' } } as const;
const ok = <T>(data: T) => ({ ok: true, data } as const);

export function createParcelController(store: Store | undefined, windows: ParcelWindows) {
  let disposed = false;
  let widget = emptyParcelWidget;
  let compose: ParcelCompose | null = null;
  const opening = new Set<string>();
  const handlers: string[] = [];

  function requestCompose(url?: string): void {
    if (disposed || windows.restoring()) return;
    compose = { serial: (compose?.serial ?? 0) + 1, url };
    windows.openPost();
    windows.publishCompose(compose);
  }

  function requestInspect(parcel: Parcel, edit: boolean): void {
    if (disposed || windows.restoring()) return;
    compose = { serial: (compose?.serial ?? 0) + 1, inspect: { parcel, edit } };
    windows.openPost();
    windows.publishCompose(compose);
  }

  function sync(dueCount: number, arrived: number, force: boolean, sent: number): void {
    if (!disposed && (force || dueCount !== widget.dueCount || arrived)) {
      widget = { dueCount, arrival: widget.arrival + arrived, sent: widget.sent + sent };
      windows.publishWidget(widget);
      windows.publishPost();
    }
  }

  function handle<T>(channel: string, accepts: ParcelWindows['acceptsPost'],
    run: (args: unknown[], data: Store) => Result<T> | Promise<Result<T>>): void {
    handlers.push(channel);
    ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<Result<T>> => {
      if (!accepts(event)) return forbidden;
      if (windows.restoring()) return { ok: false, error: { code: 'CONFLICT', message: '正在恢复数据，请稍后重试。' } };
      if (!store || disposed) return disposedError;
      try {
        return await run(args, store);
      } catch (error) {
        if (error instanceof ParcelRuleError) return { ok: false, error: { code: error.code, message: error.message } };
        windows.log('parcel database operation failed');
        return disposedError;
      }
    });
  }

  handle(parcelIpc.overview, windows.acceptsPost, (args, data) => args.length ? invalid
    : ok({ items: data.list(), shortcut: windows.shortcut(), notifications: windows.notifications() }));
  handle(parcelIpc.widgetState, windows.acceptsWidget, (args) => args.length ? invalid : ok(widget));
  handle(parcelIpc.getCompose, windows.acceptsPost, (args) => args.length ? invalid : ok(compose));
  handle(parcelIpc.clipboard, windows.acceptsPost, async (args) => {
    if (args.length) return invalid;
    const link = linkFromText(await clipboard.readText());
    return link ? ok(link) : { ok: false, error: { code: 'VALIDATION', message: '请先复制一个有效的 HTTP 或 HTTPS 网页链接。' } };
  });
  handle(parcelIpc.copyLink, windows.acceptsPost, async (args, data) => {
    const request = args.length === 1 ? parseParcelCommand({ action: 'open', id: args[0] }) : undefined;
    if (!request) return invalid;
    await clipboard.writeText(data.get(request.id).url);
    return ok(null);
  });
  handle(parcelIpc.droppedLink, windows.acceptsWidget, (args) => {
    const link = args.length === 1 ? normalizeWebLink(args[0]) : undefined;
    if (!link) return invalid;
    requestCompose(link.original);
    return ok(null);
  });
  handle(parcelIpc.create, windows.acceptsPost, (args, data) => {
    const input = args.length === 1 ? parseParcelCreate(args[0]) : undefined;
    if (!input) return invalid;
    const result = data.create(input, Date.now());
    if (result.outcome === 'created') windows.onMutation(1, result.parcel.status === 'delivered' ? 1 : 0);
    return ok(result);
  });
  handle(parcelIpc.change, windows.acceptsPost, async (args, data) => {
    const command = args.length === 1 ? parseParcelCommand(args[0]) : undefined;
    if (!command) return invalid;
    if (opening.has(command.id)) throw new ParcelRuleError('CONFLICT', '正在打开网页，请稍候。');
    if (command.action !== 'open') {
      data.change(command, Date.now());
      windows.onMutation();
      return ok(null);
    }
    const parcel = data.get(command.id);
    if (parcel.status === 'archived') throw new ParcelRuleError('CONFLICT', '请先选择重新阅读。');
    const link = normalizeWebLink(parcel.url);
    if (!link) return invalid;
    opening.add(parcel.id);
    try {
      try {
        await shell.openExternal(link.href);
      } catch {
        return { ok: false, error: { code: 'IO', message: '系统浏览器未能打开链接。可复制链接后重试。' } };
      }
      if (disposed) return disposedError;
      data.finishOpen(parcel, Date.now());
    } finally {
      opening.delete(parcel.id);
    }
    windows.onMutation();
    return ok(null);
  });

  return {
    requestCompose,
    requestInspect,
    hasPendingOpens: () => opening.size > 0,
    resetAfterRestore() { compose = null; },
    sync,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const channel of handlers) ipcMain.removeHandler(channel);
    },
  };
}
