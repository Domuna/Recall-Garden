import { app, dialog, Menu, session } from 'electron';
import { mkdirSync } from 'node:fs';
import { runSqliteSmoke } from './sqlite-smoke';
import { createDesktop } from './windows/desktop';
import { unregisterInstalledNotifications } from './os/notifications';

const smokeMode = process.argv.find((arg) => arg.startsWith('--sqlite-smoke='))?.split('=')[1];
const smokeToken = process.argv.find((arg) => arg.startsWith('--sqlite-token='))?.split('=')[1];

if (process.argv.includes('--unregister-installed-notifications')) {
  void app.whenReady().then(() => { unregisterInstalledNotifications(); app.quit(); });
} else if (smokeMode !== undefined) {
  app.disableHardwareAcceleration();
  runSqliteSmoke(smokeMode, smokeToken).then(() => app.quit()).catch((error: unknown) => {
    console.error('[phase00] SQLite FAIL', error);
    app.exit(1);
  });
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let desktop: ReturnType<typeof createDesktop> | undefined;
  let pendingRestore = false;
  app.on('second-instance', () => {
    if (desktop) desktop.showWidget();
    else pendingRestore = true;
  });
  app.on('window-all-closed', () => app.quit());

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    app.setAppUserModelId('org.recallgarden.desktop');
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, respond) => respond(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    mkdirSync(app.getPath('userData'), { recursive: true });
    desktop = createDesktop(Date.now, true);
    if (pendingRestore) desktop.showWidget();
    await desktop.load();
  }).catch((error: unknown) => {
    desktop?.dispose();
    console.error('[phase00] startup failed', error);
    dialog.showErrorBox('Recall Garden', '小岛窗口启动失败。请从 PowerShell 启动并查看错误输出。');
    app.exit(1);
  });
}
