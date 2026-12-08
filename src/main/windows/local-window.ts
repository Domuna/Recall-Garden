import { BrowserWindow } from 'electron';
import type { BrowserWindowConstructorOptions, IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function createLocalWindow(page: 'widget' | 'panel', options: BrowserWindowConstructorOptions) {
  const window = new BrowserWindow({
    ...options,
    icon: join(__dirname, 'brand', 'application.png'),
    frame: false,
    show: false,
    skipTaskbar: true,
    resizable: options.resizable ?? false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      devTools: false,
    },
  });

  const { webContents } = window;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-frame-navigate', (event) => event.preventDefault());
  webContents.on('will-redirect', (event) => event.preventDefault());
  webContents.on('will-attach-webview', (event) => event.preventDefault());

  const file = join(__dirname, 'renderer', `${page}.html`);
  const url = pathToFileURL(file).href;
  return {
    window,
    load: () => window.loadFile(file),
    accepts: (event: IpcMainInvokeEvent | IpcMainEvent) => event.sender === webContents
      && event.senderFrame === webContents.mainFrame && event.senderFrame?.url === url,
  };
}
