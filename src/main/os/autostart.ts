import { app } from 'electron';

const options = () => ({ path: process.execPath, args: [] });
const supported = () => process.platform === 'win32' && app.isPackaged;

export function autostartStatus(): 'on' | 'off' | 'unavailable' {
  if (!supported()) return 'unavailable';
  try { return app.getLoginItemSettings(options()).openAtLogin ? 'on' : 'off'; }
  catch { return 'unavailable'; }
}

export function setAutostart(enabled: boolean): boolean {
  if (!supported()) return false;
  try {
    app.setLoginItemSettings({ ...options(), name: 'Recall Garden', openAtLogin: enabled });
    return autostartStatus() === (enabled ? 'on' : 'off');
  } catch {
    return false;
  }
}
