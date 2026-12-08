import { app, Notification, shell } from 'electron';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ParcelNotificationStatus } from '../../shared/parcels';
import type { DueNotice } from '../scheduler';

const appId = 'org.recallgarden.desktop';
const toastClsid = '{2C5BD2AC-74F5-4F34-8D03-93D518C541C7}';
const notificationShortcut = () => join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Recall Garden 通知.lnk');

export function unregisterInstalledNotifications(): void {
  if (process.platform !== 'win32' || !app.isPackaged || !isInstalled()) return;
  const shortcut = notificationShortcut();
  try {
    const details = shell.readShortcutLink(shortcut);
    if (details.target.toLowerCase() === process.execPath.toLowerCase() && details.appUserModelId === appId) unlinkSync(shortcut);
  } catch { /* The shortcut may already be gone. */ }
}

function isInstalled(): boolean {
  return existsSync(join(dirname(process.execPath), '.recall-garden-owned'));
}

type NoticeTarget = 'post' | 'field' | 'island';

export function createDueNotifications(onClick: (target: NoticeTarget) => void, log: (event: string) => void) {
  const windows = process.platform === 'win32';
  if (windows) {
    app.setAppUserModelId(appId);
    app.setToastActivatorCLSID(toastClsid);
  }
  const shortcut = notificationShortcut();
  let active: Notification | undefined;

  function status(): ParcelNotificationStatus {
    if (!windows || !app.isPackaged || !Notification.isSupported()) return 'unavailable';
    try {
      if (existsSync(shortcut)) {
        const details = shell.readShortcutLink(shortcut);
        if (details.target.toLowerCase() === process.execPath.toLowerCase() && details.appUserModelId === appId
          && details.toastActivatorClsid?.toUpperCase() === toastClsid) return 'ready';
      }
    } catch {
      // A missing, stale or unreadable shortcut can be repaired by the user.
    }
    return 'link-needed';
  }

  function setup(): boolean {
    if (status() === 'unavailable') return false;
    try {
      if (existsSync(shortcut) && shell.readShortcutLink(shortcut).appUserModelId !== appId) return false;
      mkdirSync(dirname(shortcut), { recursive: true });
      return shell.writeShortcutLink(shortcut, 'create', {
        target: process.execPath, cwd: dirname(process.execPath), description: 'Recall Garden · 到期提醒',
        appUserModelId: appId, toastActivatorClsid: toastClsid,
      });
    } catch {
      return false;
    }
  }

  function show({ parcels, cards }: DueNotice): void {
    if (!Notification.isSupported()) {
      log('due notification skipped: unsupported');
      return;
    }
    active?.close();
    const target = parcels && cards ? 'island' : cards ? 'field' : 'post';
    const title = target === 'island' ? 'Recall Garden' : target === 'field' ? '知识回旋镖' : '明日快递';
    const body = [
      parcels ? `${parcels} 件快递已送达` : '',
      cards ? `${cards} 条知识已返回，等待复习` : '',
    ].filter(Boolean).join('。') + '。';
    const notice = new Notification({ title, body, icon: join(__dirname, 'brand', 'application.png') });
    active = notice;
    notice.once('click', () => onClick(target));
    notice.once('show', () => log(`${target} notification show`));
    notice.once('failed', () => log(`${target} notification failed`));
    notice.once('close', () => { if (active === notice) active = undefined; });
    notice.show();
  }

  if (app.isPackaged && isInstalled() && !app.commandLine.hasSwitch('user-data-dir') && status() === 'link-needed') setup();
  return { status, setup, show, close: () => active?.close() };
}
