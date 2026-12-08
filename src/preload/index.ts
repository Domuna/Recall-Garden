import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { backupIpc, cardIpc, isPanelRoute, ipc, libraryIpc, parcelIpc, settingsIpc } from '../shared/ipc-contract';
import type { DesktopBridge } from '../shared/ipc-contract';
import type { WidgetAppearance } from '../shared/appearance';
import { parseAppearance } from '../shared/appearance';

function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const receive = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, receive);
  return () => ipcRenderer.removeListener(channel, receive);
}

const desktop: DesktopBridge = {
  parcels: {
    overview: () => ipcRenderer.invoke(parcelIpc.overview),
    create: (input) => ipcRenderer.invoke(parcelIpc.create, input),
    change: (command) => ipcRenderer.invoke(parcelIpc.change, command),
    readClipboardLink: () => ipcRenderer.invoke(parcelIpc.clipboard),
    copyLink: (id) => ipcRenderer.invoke(parcelIpc.copyLink, id),
    dropLink: (url) => ipcRenderer.invoke(parcelIpc.droppedLink, url),
    getCompose: () => ipcRenderer.invoke(parcelIpc.getCompose),
    widgetState: () => ipcRenderer.invoke(parcelIpc.widgetState),
    onChanged: (listener) => listen(parcelIpc.changed, listener),
    onCompose: (listener) => listen(parcelIpc.compose, listener),
    onWidgetChanged: (listener) => listen(parcelIpc.widgetChanged, listener),
  },
  cards: {
    overview: (query) => ipcRenderer.invoke(cardIpc.overview, query),
    detail: (id) => ipcRenderer.invoke(cardIpc.detail, id),
    create: (input) => ipcRenderer.invoke(cardIpc.create, input),
    change: (command) => ipcRenderer.invoke(cardIpc.change, command),
    readClipboard: () => ipcRenderer.invoke(cardIpc.clipboard),
    dropExcerpt: (text) => ipcRenderer.invoke(cardIpc.drop, text),
    fromParcel: (id) => ipcRenderer.invoke(cardIpc.fromParcel, id),
    getCompose: () => ipcRenderer.invoke(cardIpc.getCompose),
    widgetState: () => ipcRenderer.invoke(cardIpc.widgetState),
    reviewSummary: () => ipcRenderer.invoke(cardIpc.reviewSummary),
    beginReview: () => ipcRenderer.invoke(cardIpc.begin),
    reveal: (token) => ipcRenderer.invoke(cardIpc.reveal, token),
    score: (token, rating) => ipcRenderer.invoke(cardIpc.score, token, rating),
    cancelReview: (token) => ipcRenderer.invoke(cardIpc.cancel, token),
    onChanged: (listener) => listen(cardIpc.changed, listener),
    onCompose: (listener) => listen(cardIpc.compose, listener),
    onWidgetChanged: (listener) => listen(cardIpc.widgetChanged, listener),
  },
  library: {
    page: (query) => ipcRenderer.invoke(libraryIpc.page, query),
    detail: (key) => ipcRenderer.invoke(libraryIpc.detail, key),
    stats: () => ipcRenderer.invoke(libraryIpc.stats),
    act: (action) => ipcRenderer.invoke(libraryIpc.act, action),
    onChanged: (listener) => listen(libraryIpc.changed, listener),
  },
  settings: {
    get: () => ipcRenderer.invoke(settingsIpc.get),
    study: (input) => ipcRenderer.invoke(settingsIpc.study, input),
    pinned: (active) => ipcRenderer.invoke(settingsIpc.pinned, active),
    resetIsland: () => ipcRenderer.invoke(settingsIpc.reset),
    dockPanel: () => ipcRenderer.invoke(settingsIpc.dockPanel),
    resetPanelSize: () => ipcRenderer.invoke(settingsIpc.resetPanel),
    autostart: (active) => ipcRenderer.invoke(settingsIpc.autostart, active),
    shortcut: (action, mode) => ipcRenderer.invoke(settingsIpc.shortcut, action, mode),
    configureNotifications: () => ipcRenderer.invoke(settingsIpc.notifications),
    onChanged: (listener) => listen(settingsIpc.changed, listener),
  },
  backup: {
    export: () => ipcRenderer.invoke(backupIpc.export),
    preview: () => ipcRenderer.invoke(backupIpc.preview),
    discard: (token) => ipcRenderer.invoke(backupIpc.discard, token),
    commit: (token) => ipcRenderer.invoke(backupIpc.commit, token),
    onRestored: (listener) => listen(backupIpc.restored, listener),
  },
  openPanel: (route) => ipcRenderer.invoke(ipc.openPanel, route),
  hidePanel: () => ipcRenderer.invoke(ipc.hidePanel),
  getPanelRoute: () => ipcRenderer.invoke(ipc.getPanelRoute),
  movePanel: (phase, x, y, edge) => ipcRenderer.send(ipc.panelMove, phase, x, y, edge),
  onPanelRouteChanged(listener) {
    const receive = (_event: IpcRendererEvent, route: unknown) => {
      if (route === null || isPanelRoute(route)) listener(route);
    };
    ipcRenderer.on(ipc.panelRouteChanged, receive);
    return () => ipcRenderer.removeListener(ipc.panelRouteChanged, receive);
  },
  getAppearance: () => ipcRenderer.invoke(ipc.getAppearance),
  setSize: (size) => ipcRenderer.invoke(ipc.setSize, size),
  setThemeSettings: (settings) => ipcRenderer.invoke(ipc.setThemeSettings, settings),
  onAppearanceChanged(listener) {
    const receive = (_event: IpcRendererEvent, value: unknown) => {
      const settings = parseAppearance(value);
      if (settings) listener(settings);
    };
    ipcRenderer.on(ipc.appearanceChanged, receive);
    return () => ipcRenderer.removeListener(ipc.appearanceChanged, receive);
  },
  getWidgetAppearance: () => ipcRenderer.invoke(ipc.getWidgetAppearance),
  onWidgetAppearanceChanged(listener) {
    const receive = (_event: IpcRendererEvent, value: WidgetAppearance) => listener(value);
    ipcRenderer.on(ipc.widgetAppearanceChanged, receive);
    return () => ipcRenderer.removeListener(ipc.widgetAppearanceChanged, receive);
  },
};

contextBridge.exposeInMainWorld('recallGarden', desktop);
