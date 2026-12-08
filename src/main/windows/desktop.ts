import { app, ipcMain, powerMonitor, screen } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createTray } from '../os/tray';
import { createHotkeys } from '../os/hotkeys';
import { createDueNotifications } from '../os/notifications';
import { autostartStatus, setAutostart } from '../os/autostart';
import { openDatabase } from '../database';
import { createPreferencesStore } from '../preferences';
import type { PanelPlacement } from '../preferences';
import { backupIpc, cardIpc, isPanelEdge, isPanelRoute, ipc, libraryIpc, parcelIpc, settingsIpc } from '../../shared/ipc-contract';
import type { PanelEdge, PanelRoute, Result } from '../../shared/ipc-contract';
import type { Rect } from '../../shared/island';
import { defaultAppearance, isIslandSize, islandSizes, parseThemeSettings } from '../../shared/appearance';
import type { AppearanceSettings, WidgetAppearance } from '../../shared/appearance';
import { DayNightEngine } from '../day-night-engine';
import { createParcelController } from '../parcels/controller';
import { createParcelStore } from '../parcels/store';
import { createCardController } from '../cards/controller';
import { createCardStore } from '../cards/store';
import { reconcileDue } from '../scheduler';
import { defaultStudySettings } from '../../shared/settings';
import type { PortableSettings, StudySettings, SystemSettings } from '../../shared/settings';
import { readPortableSettings, writePortableSettings } from '../settings-store';
import { createSettingsController } from '../settings-controller';
import { createLibraryStore } from '../library/store';
import { createLibraryController } from '../library/controller';
import { createBackupController } from '../backup/controller';
import { createLocalWindow } from './local-window';
import { defaultPanelSize, fitPanelBounds, islandRegion, minimumPanelSize, panelBounds, resizePanelBounds, widgetBounds } from './geometry';

function sameBounds(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const denied = { ok: false, error: { code: 'FORBIDDEN', message: '当前窗口无权执行此操作。' } } as const;
const invalid = { ok: false, error: { code: 'VALIDATION', message: '窗口操作参数无效。' } } as const;
const writeFailed = { ok: false, error: { code: 'IO', message: '无法保存外观设置，请检查应用数据目录后重试。' } } as const;
const done = { ok: true, data: null } as const;

export function createDesktop(clock = Date.now, offerGuide = false) {
  const store = createPreferencesStore(app.getPath('userData'));
  const preferences = store.read();
  let hotkeyPreferences = preferences.hotkeys;
  let appearance = preferences.appearance ?? defaultAppearance;
  let portable: PortableSettings = { ...defaultStudySettings, size: appearance.size, theme: appearance.theme, animations: appearance.animations };
  let db: DatabaseSync | undefined;
  try {
    db = openDatabase(join(app.getPath('userData'), 'recall-garden.sqlite'));
    portable = readPortableSettings(db) ?? portable;
  } catch {
    db?.close();
    db = undefined;
    store.record('local database could not be opened or migrated');
  }
  appearance = { ...appearance, size: portable.size, theme: portable.theme, animations: portable.animations };
  let theme = DayNightEngine.resolve(appearance, new Date());
  const savedDisplay = screen.getAllDisplays().find(({ id }) => id === preferences.position?.displayId);
  const display = savedDisplay ?? screen.getPrimaryDisplay();
  const anchor = savedDisplay ? preferences.position?.bounds : undefined;
  const initialBounds = widgetBounds(display.workArea, anchor, islandSizes[appearance.size].scale);
  let placement: PanelPlacement = preferences.panel ?? {
    mode: 'dock', displayId: display.id, bounds: panelBounds(initialBounds, display.workArea),
  };
  let guideSeen = preferences.guideSeen ?? Boolean(preferences.position);
  const initialPanelDisplay = screen.getAllDisplays().find(({ id }) => id === placement.displayId) ?? screen.getPrimaryDisplay();
  const initialPanelArea = placement.mode === 'dock' ? display.workArea : initialPanelDisplay.workArea;
  const widgetPage = createLocalWindow('widget', {
    ...initialBounds, title: 'Recall Garden', transparent: true, hasShadow: false, enableLargerThanScreen: true,
  });
  const panelPage = createLocalWindow('panel', {
    ...(placement.mode === 'free' ? fitPanelBounds(placement.bounds, initialPanelArea)
      : panelBounds(initialBounds, initialPanelArea, placement.bounds)),
    minWidth: Math.min(minimumPanelSize.width, initialPanelArea.width),
    minHeight: Math.min(minimumPanelSize.height, initialPanelArea.height),
    resizable: true, title: 'Recall Garden · 功能面板', backgroundColor: '#f5f1e5',
    paintWhenInitiallyHidden: false,
  });
  const widget = widgetPage.window;
  const panel = panelPage.window;

  let widgetReady = false;
  let panelReady = false;
  let panelLoading: Promise<void> | undefined;
  let widgetWanted = !portable.startHidden;
  let activeRoute: PanelRoute | null = offerGuide && !guideSeen && widgetWanted ? 'help' : null;
  let pinned = preferences.alwaysOnTop;
  let quitting = false;
  let restoring = false;
  let shapeSize = '';
  let moveTimer: ReturnType<typeof setTimeout> | undefined;
  let movingPanel = false;
  let resizingPanel = false;
  let dragOrigin: { x: number; y: number; bounds: Rect; edge?: PanelEdge } | undefined;

  function windowsAvailable(): boolean {
    return !quitting && !widget.isDestroyed() && !panel.isDestroyed();
  }

  function applyShape(): void {
    const bounds = widget.getBounds();
    const { scaleFactor } = screen.getDisplayMatching(bounds);
    const { width, height } = bounds;
    const key = `${width},${height},${scaleFactor}`;
    if (key !== shapeSize) {
      widget.setShape(islandRegion(width, height));
      shapeSize = key;
    }
  }

  function positionPanel(): void {
    if (movingPanel || resizingPanel) return;
    const bounds = widget.getBounds();
    const target = placement.mode === 'dock' ? screen.getDisplayMatching(bounds)
      : screen.getAllDisplays().find(({ id }) => id === placement.displayId) ?? screen.getPrimaryDisplay();
    const area = target.workArea;
    const next = placement.mode === 'dock' ? panelBounds(bounds, area, placement.bounds) : fitPanelBounds(placement.bounds, area);
    const [minWidth, minHeight] = panel.getMinimumSize();
    const nextMinWidth = Math.min(minimumPanelSize.width, area.width);
    const nextMinHeight = Math.min(minimumPanelSize.height, area.height);
    if (minWidth !== nextMinWidth || minHeight !== nextMinHeight) panel.setMinimumSize(nextMinWidth, nextMinHeight);
    if (!sameBounds(panel.getBounds(), next)) panel.setBounds(next);
  }

  function savePosition(bounds = widget.getBounds(), settings = appearance): boolean {
    const { id } = screen.getDisplayMatching(bounds);
    return store.save({ alwaysOnTop: pinned, appearance: settings, position: { displayId: id, bounds },
      hotkeys: hotkeyPreferences, panel: placement, guideSeen });
  }

  function savePanelMove(): void {
    dragOrigin = undefined;
    if ((!movingPanel && !resizingPanel) || !windowsAvailable()) return;
    const current = panel.getBounds();
    placement = { mode: movingPanel ? 'free' : placement.mode,
      displayId: screen.getDisplayMatching(current).id, bounds: current };
    movingPanel = false;
    resizingPanel = false;
    positionPanel();
    savePosition();
  }

  function onPanelMove(event: IpcMainEvent, phase: unknown, x: unknown, y: unknown, edge: unknown): void {
    if (!activeRoute || !windowsAvailable() || !panel.isVisible() || !panelPage.accepts(event)) return;
    if (phase === 'start') {
      if (dragOrigin || resizingPanel || (edge !== undefined && !isPanelEdge(edge))) return;
      const bounds = panel.getContentBounds();
      if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > bounds.width
        || typeof y !== 'number' || !Number.isFinite(y) || y < 0 || y > (edge ? bounds.height : 75)) return;
      dragOrigin = { x: bounds.x + x, y: bounds.y + y, bounds: panel.getBounds(), edge };
      return;
    }
    if (!dragOrigin || (phase !== 'move' && phase !== 'end')) return;
    if (phase === 'move') {
      const pointer = screen.getCursorScreenPoint();
      const dx = Math.round(pointer.x - dragOrigin.x);
      const dy = Math.round(pointer.y - dragOrigin.y);
      if (dragOrigin.edge) {
        const area = screen.getDisplayMatching(dragOrigin.bounds).workArea;
        const next = resizePanelBounds(dragOrigin.bounds, area, dragOrigin.edge, dx, dy);
        if (!sameBounds(next, panel.getBounds())) {
          resizingPanel = true;
          panel.setBounds(next);
        }
      } else if (movingPanel || Math.abs(dx) + Math.abs(dy) >= 4) {
        movingPanel = true;
        panel.setPosition(dragOrigin.bounds.x + dx, dragOrigin.bounds.y + dy);
      }
    } else savePanelMove();
  }

  function markGuideSeen(): void {
    if (guideSeen) return;
    guideSeen = true;
    if (!savePosition()) guideSeen = false;
  }

  function constrainWindows(): void {
    if (!windowsAvailable()) return;
    const current = widget.getBounds();
    const next = widgetBounds(screen.getDisplayMatching(current).workArea, current, islandSizes[appearance.size].scale);
    if (!sameBounds(current, next)) widget.setBounds(next);
    applyShape();
    positionPanel();
    savePosition();
  }

  function getWidgetAppearance(): WidgetAppearance {
    return { theme, animations: appearance.animations, visible: widget.isVisible() };
  }

  function syncWidgetAppearance(): void {
    if (!windowsAvailable()) return;
    const current = getWidgetAppearance();
    widget.webContents.send(ipc.widgetAppearanceChanged, current);
    if (activeRoute === 'pond') panel.webContents.send(ipc.widgetAppearanceChanged, current);
  }

  function refreshTheme(): void {
    const next = DayNightEngine.resolve(appearance, new Date());
    if (next !== theme) {
      theme = next;
      syncWidgetAppearance();
    }
  }

  function updateAppearance(next: AppearanceSettings): Result<AppearanceSettings> {
    const current = widget.getBounds();
    const bounds = next.size === appearance.size ? current
      : widgetBounds(screen.getDisplayMatching(current).workArea, current, islandSizes[next.size].scale);
    const resized = !sameBounds(current, bounds);
    if (resized) widget.setBounds(bounds);
    if (!savePosition(widget.getBounds(), next)) {
      if (resized) widget.setBounds(current);
      return writeFailed;
    }
    const update = { ...portable, size: next.size, theme: next.theme, animations: next.animations };
    if (db && !persistPortable(update)) {
      if (resized) widget.setBounds(current);
      savePosition(current);
      return writeFailed;
    }
    portable = update;
    applyAppearance(next);
    return { ok: true, data: appearance };
  }

  function persistPortable(next: PortableSettings): boolean {
    if (!db || restoring) return false;
    try { writePortableSettings(db, next); return true; }
    catch { store.record('portable settings write failed'); return false; }
  }

  function applyAppearance(next: AppearanceSettings): void {
    appearance = next;
    applyShape();
    if (activeRoute) positionPanel();
    theme = DayNightEngine.resolve(appearance, new Date());
    syncWidgetAppearance();
    panel.webContents.send(ipc.appearanceChanged, appearance);
  }

  function syncRoute(): void {
    widget.webContents.send(ipc.panelRouteChanged, activeRoute);
    panel.webContents.send(ipc.panelRouteChanged, activeRoute);
  }

  function showPanelIfReady(): void {
    if (windowsAvailable() && widgetReady && activeRoute && widgetWanted) {
      if (!panelReady) {
        void loadPanel().catch(() => store.record('panel page load failed'));
        return;
      }
      positionPanel();
      panel.show();
      panel.focus();
      if (!panel.isVisible()) panel.show();
    }
  }

  function loadPanel(): Promise<void> {
    panelLoading ??= panelPage.load().then(() => {
      panelReady = true;
      showPanelIfReady();
    }).catch((error: unknown) => {
      panelLoading = undefined;
      throw error;
    });
    return panelLoading;
  }

  function hidePanel(restoreFocus: boolean): void {
    if (!activeRoute) return;
    savePanelMove();
    if (activeRoute === 'help') markGuideSeen();
    if (activeRoute === 'settings') backup.invalidate();
    if (activeRoute === 'field' || activeRoute === 'pond') cards.cancelReview();
    activeRoute = null;
    panel.hide();
    syncRoute();
    if (restoreFocus && widget.isVisible()) widget.focus();
  }

  function openPanel(route: PanelRoute): void {
    if (route !== 'help' && activeRoute === 'help') markGuideSeen();
    if (route !== 'settings' && activeRoute === 'settings') backup.invalidate();
    if (route !== activeRoute && (activeRoute === 'field' || activeRoute === 'pond')) cards.cancelReview();
    activeRoute = route;
    syncRoute();
    showPanelIfReady();
  }

  function showWidget(): void {
    if (!windowsAvailable()) return;
    widgetWanted = true;
    if (widgetReady) {
      constrainWindows();
      widget.show();
      widget.focus();
    }
    refreshTheme();
    reconcile();
    tray.update(widgetWanted, pinned, appearance.size);
  }

  function hideWidget(): void {
    widgetWanted = false;
    hidePanel(false);
    widget.hide();
    tray.update(widgetWanted, pinned, appearance.size);
  }

  function applyPin(): void {
    widget.setAlwaysOnTop(pinned);
    panel.setAlwaysOnTop(pinned);
  }

  function setPinned(value: boolean): boolean {
    const before = pinned;
    pinned = value;
    if (!savePosition()) { pinned = before; return false; }
    applyPin();
    tray.update(widgetWanted, pinned, appearance.size);
    return true;
  }

  const tray = createTray({
    show: showWidget,
    hide: hideWidget,
    pin: (flag) => { setPinned(flag); publishSettings(); },
    resize: (size) => {
      updateAppearance({ ...appearance, size });
      tray.update(widgetWanted, pinned, appearance.size);
    },
    settings: () => { showWidget(); openPanel('settings'); },
    help: () => { showWidget(); openPanel('help'); },
    quit: () => app.quit(),
  });

  function onResume(): void {
    store.record('powerMonitor.resume');
    constrainWindows();
    refreshTheme();
    reconcile();
  }

  const parcelStore = db ? createParcelStore(db) : undefined;
  const cardStore = db ? createCardStore(db) : undefined;
  const notifications = createDueNotifications((target) => {
    if (!windowsAvailable()) return;
    showWidget();
    if (target === 'island') hidePanel(false);
    else openPanel(target);
  }, store.record);
  const hotkeys = createHotkeys({
    initial: hotkeyPreferences ?? {},
    triggers: { parcel: () => parcels.requestCompose(), card: () => cards.requestCompose() },
    persist(action, mode) {
      const previous = hotkeyPreferences;
      hotkeyPreferences = { ...hotkeyPreferences, [action]: mode };
      if (savePosition()) return true;
      hotkeyPreferences = previous;
      return false;
    },
    log: store.record,
  });

  function reconcile(changed?: 'post' | 'field' | 'restore', animation = 0, immediate = 0): void {
    if (!db || !parcelStore || !cardStore || restoring || !windowsAvailable()) return;
    try {
      const now = clock();
      const alerts = changed === 'restore' ? { parcelAlerts: false, cardAlerts: false } : portable;
      const { arrived, notice, pendingParcels, cardCounts } = reconcileDue(db, parcelStore, cardStore, now, alerts);
      parcels.sync(pendingParcels, arrived + immediate, changed === 'post' || changed === 'restore', changed === 'post' ? animation : 0);
      cards.sync(cardCounts, changed === 'field' || changed === 'restore', changed === 'field' ? animation : 0, now);
      if (activeRoute === 'library') panel.webContents.send(libraryIpc.changed);
      if (notice.parcels || notice.cards) notifications.show(notice);
    } catch {
      store.record('due reconciliation or notification failed');
    }
  }

  const acceptsPost = (event: IpcMainInvokeEvent) => activeRoute === 'post' && panelPage.accepts(event);
  const acceptsPond = (event: IpcMainInvokeEvent) => activeRoute === 'pond' && panelPage.accepts(event);
  const acceptsSettings = (event: IpcMainInvokeEvent) => activeRoute === 'settings' && panelPage.accepts(event);
  const parcels = createParcelController(parcelStore, {
    acceptsWidget: widgetPage.accepts,
    acceptsPost,
    openPost: () => { showWidget(); if (windowsAvailable()) openPanel('post'); },
    publishWidget: (state) => { if (windowsAvailable()) widget.webContents.send(parcelIpc.widgetChanged, state); },
    publishPost: () => { if (windowsAvailable() && activeRoute === 'post') panel.webContents.send(parcelIpc.changed); },
    publishCompose: (intent) => { if (windowsAvailable()) panel.webContents.send(parcelIpc.compose, intent); },
    onMutation: (sent, immediate) => reconcile('post', sent, immediate),
    shortcut: () => hotkeys.get('parcel'),
    notifications: notifications.status,
    restoring: () => restoring,
    log: store.record,
  });
  const cards = createCardController(cardStore, {
    acceptsWidget: widgetPage.accepts,
    acceptsField: (event) => activeRoute === 'field' && panelPage.accepts(event),
    acceptsPost,
    acceptsPond,
    openField: () => { showWidget(); if (windowsAvailable()) openPanel('field'); },
    publishWidget: (state) => {
      if (!windowsAvailable()) return;
      widget.webContents.send(cardIpc.widgetChanged, state);
    },
    publishChanged: () => {
      if (windowsAvailable() && (activeRoute === 'field' || activeRoute === 'pond')) panel.webContents.send(cardIpc.changed);
    },
    publishCompose: (intent) => { if (windowsAvailable()) panel.webContents.send(cardIpc.compose, intent); },
    onMutation: (thrown) => reconcile('field', thrown),
    shortcut: () => hotkeys.get('card'),
    notifications: notifications.status,
    study: () => portable,
    restoring: () => restoring,
    log: store.record,
  }, clock);

  function publishSettings(): void {
    if (windowsAvailable() && activeRoute === 'settings') panel.webContents.send(settingsIpc.changed);
  }

  function getSystemSettings(): SystemSettings {
    return { study: portable, pinned, autostart: autostartStatus(), notifications: notifications.status(),
      shortcuts: { parcel: hotkeys.get('parcel'), card: hotkeys.get('card') }, version: app.getVersion() };
  }

  const disposeSettings = createSettingsController({
    accepts: acceptsSettings, get: getSystemSettings, changed: publishSettings, log: store.record,
    study(input: StudySettings) {
      const update = { ...portable, ...input };
      if (!persistPortable(update)) return false;
      portable = update;
      reconcile('field');
      return true;
    },
    pinned: setPinned,
    reset() {
      const before = widget.getBounds();
      widget.setBounds(widgetBounds(screen.getPrimaryDisplay().workArea, undefined, islandSizes.standard.scale));
      const result = updateAppearance({ ...appearance, size: 'standard' });
      if (!result.ok) { widget.setBounds(before); savePosition(before); }
      tray.update(widgetWanted, pinned, appearance.size);
      return result.ok;
    },
    shortcut: hotkeys.update, autostart: setAutostart, notifications: notifications.setup,
  });
  const disposeLibrary = createLibraryController(db ? createLibraryStore(db) : undefined, {
    accepts: (event) => activeRoute === 'library' && panelPage.accepts(event), now: clock, restoring: () => restoring,
    parcels: parcelStore, cards: cardStore, inspectParcel: parcels.requestInspect,
    inspectCard: (inspectId) => cards.requestCompose({ inspectId }), compose: (source) => cards.requestCompose({ source }),
    changed: () => reconcile('post'), log: store.record,
  });
  const backup = createBackupController(db, {
    panel, directory: app.getPath('userData'), accepts: acceptsSettings, now: clock, current: () => portable,
    beginRestore() {
      if (restoring || parcels.hasPendingOpens()) return;
      restoring = true;
      cards.cancelReview();
      return () => { restoring = false; };
    },
    settle(now) {
      parcelStore?.deliver(now);
      parcelStore?.claimNotifications(now, false);
      cardStore?.claimNotifications(now, false);
    },
    didRestore(next) {
      portable = next;
      parcels.resetAfterRestore();
      cards.resetAfterRestore();
      const bounds = widget.getBounds();
      widget.setBounds(widgetBounds(screen.getDisplayMatching(bounds).workArea, bounds, islandSizes[next.size].scale));
      applyAppearance({ ...appearance, size: next.size, theme: next.theme, animations: next.animations });
      savePosition();
      tray.update(widgetWanted, pinned, appearance.size);
      reconcile('restore');
      panel.webContents.send(backupIpc.restored);
      publishSettings();
    },
    log: store.record,
  });
  const dueTimer = setInterval(reconcile, 30_000);
  reconcile();

  ipcMain.handle(ipc.openPanel, (event, ...args: unknown[]): Result<null> => {
    const [route] = args;
    if (!widgetPage.accepts(event) && !((route === 'settings' || route === 'help') && activeRoute && panelPage.accepts(event))) return denied;
    if (args.length !== 1 || !isPanelRoute(route)) return invalid;
    openPanel(route);
    return done;
  });
  ipcMain.on(ipc.panelMove, onPanelMove);
  for (const action of [settingsIpc.dockPanel, settingsIpc.resetPanel]) {
    ipcMain.handle(action, (event, ...args: unknown[]): Result<null> => {
      if (!acceptsSettings(event)) return denied;
      if (args.length) return invalid;
      const previous = placement;
      placement = action === settingsIpc.dockPanel ? { ...placement, mode: 'dock' }
        : { ...placement, bounds: { ...placement.bounds, ...defaultPanelSize } };
      if (!savePosition()) { placement = previous; return writeFailed; }
      positionPanel();
      return done;
    });
  }
  ipcMain.handle(ipc.hidePanel, (event, ...args: unknown[]): Result<null> => {
    if (!widgetPage.accepts(event) && !panelPage.accepts(event)) return denied;
    if (args.length) return invalid;
    hidePanel(true);
    return done;
  });
  ipcMain.handle(ipc.getPanelRoute, (event: IpcMainInvokeEvent, ...args: unknown[]): Result<PanelRoute | null> => {
    if (!panelPage.accepts(event)) return denied;
    if (args.length) return invalid;
    return { ok: true, data: activeRoute };
  });
  ipcMain.handle(ipc.getAppearance, (event, ...args: unknown[]): Result<AppearanceSettings> => {
    if (!panelPage.accepts(event)) return denied;
    if (args.length) return invalid;
    return { ok: true, data: appearance };
  });
  ipcMain.handle(ipc.setSize, (event, ...args: unknown[]): Result<AppearanceSettings> => {
    if (!panelPage.accepts(event)) return denied;
    const [size] = args;
    if (args.length !== 1 || !isIslandSize(size)) return invalid;
    const result = updateAppearance({ ...appearance, size });
    tray.update(widgetWanted, pinned, appearance.size);
    return result;
  });
  ipcMain.handle(ipc.setThemeSettings, (event, ...args: unknown[]): Result<AppearanceSettings> => {
    if (!panelPage.accepts(event)) return denied;
    const settings = args.length === 1 ? parseThemeSettings(args[0]) : undefined;
    if (!settings) return invalid;
    return updateAppearance({ ...appearance, ...settings });
  });
  ipcMain.handle(ipc.getWidgetAppearance, (event, ...args: unknown[]): Result<WidgetAppearance> => {
    if (!widgetPage.accepts(event) && !acceptsPond(event)) return denied;
    if (args.length) return invalid;
    return { ok: true, data: getWidgetAppearance() };
  });

  widget.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    hideWidget();
  });
  panel.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    hidePanel(true);
  });
  panel.on('will-move', (_event, next) => {
    const current = panel.getBounds();
    if (!resizingPanel && (next.x !== current.x || next.y !== current.y)) movingPanel = true;
  });
  panel.on('will-resize', () => { resizingPanel = true; });
  panel.on('moved', () => { if (!resizingPanel && !dragOrigin) savePanelMove(); });
  panel.on('resized', () => { if (!dragOrigin) savePanelMove(); });
  panel.on('system-context-menu', (event) => event.preventDefault());
  widget.on('system-context-menu', (event) => event.preventDefault());
  widget.on('move', () => {
    if (moveTimer || !windowsAvailable()) return;
    moveTimer = setTimeout(() => {
      moveTimer = undefined;
      if (!windowsAvailable()) return;
      applyShape();
      if (activeRoute) positionPanel();
    }, 40);
  });
  widget.on('moved', constrainWindows);
  widget.on('show', syncWidgetAppearance);
  widget.on('hide', syncWidgetAppearance);
  widget.on('focus', refreshTheme);
  widget.once('ready-to-show', () => {
    if (!windowsAvailable()) return;
    widgetReady = true;
    if (widgetWanted) widget.show();
    store.record(`widget ready (Recall Garden ${app.getVersion()})`);
    showPanelIfReady();
  });
  widget.webContents.on('did-finish-load', () => {
    if (!windowsAvailable()) return;
    widget.webContents.send(ipc.panelRouteChanged, activeRoute);
    syncWidgetAppearance();
  });
  screen.on('display-added', constrainWindows);
  screen.on('display-removed', constrainWindows);
  screen.on('display-metrics-changed', constrainWindows);
  powerMonitor.on('resume', onResume);
  const themeTimer = setInterval(refreshTheme, 60_000);
  store.record(`powerMonitor.resume listener registered (Electron ${process.versions.electron}, Node ${process.versions.node})`);
  function dispose(): void {
    if (quitting) return;
    savePanelMove();
    quitting = true;
    clearTimeout(moveTimer);
    clearInterval(themeTimer);
    clearInterval(dueTimer);
    app.off('before-quit', dispose);
    screen.off('display-added', constrainWindows);
    screen.off('display-removed', constrainWindows);
    screen.off('display-metrics-changed', constrainWindows);
    powerMonitor.off('resume', onResume);
    parcels.dispose();
    cards.dispose();
    backup.dispose();
    disposeLibrary();
    disposeSettings();
    ipcMain.removeHandler(settingsIpc.dockPanel);
    ipcMain.removeHandler(settingsIpc.resetPanel);
    ipcMain.off(ipc.panelMove, onPanelMove);
    hotkeys.dispose();
    notifications.close();
    db?.close();
    tray.destroy();
  }
  app.once('before-quit', dispose);
  widget.once('closed', dispose);
  panel.once('closed', dispose);

  applyPin();
  constrainWindows();
  tray.update(widgetWanted, pinned, appearance.size);
  return {
    dispose,
    showWidget,
    load: () => Promise.all([widgetPage.load(), ...(!offerGuide ? [loadPanel()] : [])]),
  };
}
