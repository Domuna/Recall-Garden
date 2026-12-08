import type { AppearanceSettings, IslandSize, ThemeSettings, WidgetAppearance } from './appearance';
import type { ParcelCommand, ParcelCompose, ParcelCreate, ParcelCreated, ParcelOverview, ParcelWidgetState } from './parcels';
import type { CardCommand, CardCompose, CardInput, CardOverview, CardQuery, CardWidgetState, KnowledgeCard,
  ReviewAnswer, ReviewOutcome, ReviewPrompt, ReviewSummary } from './cards';
import type { HotkeyAction, HotkeyMode, HotkeyState } from './hotkeys';
import type { Rating } from './review';
import type { LibraryAction, LibraryDetail, LibraryKey, LibraryPage, LibraryQuery, LibraryStats } from './library';
import type { StudySettings, SystemSettings } from './settings';
import type { BackupPreview, BackupResult } from './backup';

export const moduleLabels = {
  post: { short: '邮局', title: '明日快递' },
  field: { short: '草坪', title: '知识回旋镖' },
  pond: { short: '池塘', title: '知识钓鱼池' },
  library: { short: '图书馆', title: '知识档案' },
  settings: { short: '设置', title: '小岛设置' },
  help: { short: '帮助', title: '认识 Recall Garden' },
} as const;

export const libraryIpc = { page: 'library:page', detail: 'library:detail', stats: 'library:stats',
  act: 'library:act', changed: 'library:changed' } as const;
export const settingsIpc = { get: 'settings:get-system', study: 'settings:study', pinned: 'settings:pinned',
  reset: 'settings:reset-island', autostart: 'settings:autostart', shortcut: 'settings:shortcut',
  notifications: 'settings:register-notifications', changed: 'settings:system-changed',
  dockPanel: 'settings:dock-panel', resetPanel: 'settings:reset-panel-size' } as const;
export const backupIpc = { export: 'backup:export', preview: 'backup:preview', discard: 'backup:discard', commit: 'backup:commit',
  restored: 'backup:restored' } as const;

export type PanelRoute = keyof typeof moduleLabels;
export const panelEdges = ['top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type PanelEdge = (typeof panelEdges)[number];

export function isPanelEdge(value: unknown): value is PanelEdge {
  return panelEdges.some((edge) => edge === value);
}

export function isPanelRoute(value: unknown): value is PanelRoute {
  return typeof value === 'string' && Object.hasOwn(moduleLabels, value);
}

export const ipc = {
  openPanel: 'widget:open-panel',
  hidePanel: 'widget:hide-panel',
  getPanelRoute: 'panel:get-route',
  panelRouteChanged: 'panel:route-changed',
  panelMove: 'panel:move-gesture',
  getAppearance: 'settings:get-appearance',
  setSize: 'settings:set-size',
  setThemeSettings: 'settings:set-theme',
  appearanceChanged: 'settings:appearance-changed',
  getWidgetAppearance: 'widget:get-appearance',
  widgetAppearanceChanged: 'widget:appearance-changed',
} as const;

export const parcelIpc = {
  overview: 'parcels:overview', create: 'parcels:create', change: 'parcels:change',
  clipboard: 'parcels:read-clipboard-link', copyLink: 'parcels:copy-link',
  droppedLink: 'widget:drop-parcel-link', compose: 'parcels:compose',
  getCompose: 'parcels:get-compose', changed: 'parcels:changed',
  widgetState: 'widget:parcel-state', widgetChanged: 'widget:parcels-changed',
} as const;

export const cardIpc = {
  overview: 'cards:overview', detail: 'cards:detail', create: 'cards:create', change: 'cards:change',
  clipboard: 'cards:read-clipboard', drop: 'widget:drop-excerpt', fromParcel: 'cards:from-parcel',
  compose: 'cards:compose', getCompose: 'cards:get-compose', changed: 'cards:changed',
  widgetState: 'widget:card-state', widgetChanged: 'widget:cards-changed',
  reviewSummary: 'reviews:summary', begin: 'reviews:begin', reveal: 'reviews:reveal', score: 'reviews:score', cancel: 'reviews:cancel',
} as const;

export type Result<T> = { ok: true; data: T }
  | { ok: false; error: { code: 'FORBIDDEN' | 'VALIDATION' | 'IO' | 'NOT_FOUND' | 'CONFLICT'; message: string } };

export interface ParcelBridge {
  overview(): Promise<Result<ParcelOverview>>;
  create(input: ParcelCreate): Promise<Result<ParcelCreated>>;
  change(command: ParcelCommand): Promise<Result<null>>;
  readClipboardLink(): Promise<Result<string>>;
  copyLink(id: string): Promise<Result<null>>;
  dropLink(url: string): Promise<Result<null>>;
  getCompose(): Promise<Result<ParcelCompose | null>>;
  widgetState(): Promise<Result<ParcelWidgetState>>;
  onChanged(listener: () => void): () => void;
  onCompose(listener: (compose: ParcelCompose) => void): () => void;
  onWidgetChanged(listener: (state: ParcelWidgetState) => void): () => void;
}

export interface CardBridge {
  overview(query: CardQuery): Promise<Result<CardOverview>>;
  detail(id: string): Promise<Result<KnowledgeCard>>;
  create(input: CardInput): Promise<Result<KnowledgeCard>>;
  change(command: CardCommand): Promise<Result<null>>;
  readClipboard(): Promise<Result<string>>;
  dropExcerpt(text: string): Promise<Result<null>>;
  fromParcel(id: string): Promise<Result<null>>;
  getCompose(): Promise<Result<CardCompose | null>>;
  widgetState(): Promise<Result<CardWidgetState>>;
  reviewSummary(): Promise<Result<ReviewSummary>>;
  beginReview(): Promise<Result<ReviewPrompt | null>>;
  reveal(token: string): Promise<Result<ReviewAnswer>>;
  score(token: string, rating: Rating): Promise<Result<ReviewOutcome>>;
  cancelReview(token: string): Promise<Result<null>>;
  onChanged(listener: () => void): () => void;
  onCompose(listener: (compose: CardCompose) => void): () => void;
  onWidgetChanged(listener: (state: CardWidgetState) => void): () => void;
}

export interface DesktopBridge {
  parcels: ParcelBridge;
  cards: CardBridge;
  library: {
    page(query: LibraryQuery): Promise<Result<LibraryPage>>;
    detail(key: LibraryKey): Promise<Result<LibraryDetail>>;
    stats(): Promise<Result<LibraryStats>>;
    act(action: LibraryAction): Promise<Result<null>>;
    onChanged(listener: () => void): () => void;
  };
  settings: {
    get(): Promise<Result<SystemSettings>>;
    study(input: StudySettings): Promise<Result<SystemSettings>>;
    pinned(active: boolean): Promise<Result<SystemSettings>>;
    resetIsland(): Promise<Result<SystemSettings>>;
    dockPanel(): Promise<Result<null>>;
    resetPanelSize(): Promise<Result<null>>;
    autostart(active: boolean): Promise<Result<SystemSettings>>;
    shortcut(action: HotkeyAction, mode: HotkeyMode): Promise<Result<HotkeyState>>;
    configureNotifications(): Promise<Result<SystemSettings>>;
    onChanged(listener: () => void): () => void;
  };
  backup: {
    export(): Promise<Result<BackupResult | null>>;
    preview(): Promise<Result<BackupPreview | null>>;
    discard(token: string): Promise<Result<null>>;
    commit(token: string): Promise<Result<BackupResult>>;
    onRestored(listener: () => void): () => void;
  };
  openPanel(route: PanelRoute): Promise<Result<null>>;
  hidePanel(): Promise<Result<null>>;
  getPanelRoute(): Promise<Result<PanelRoute | null>>;
  movePanel(phase: 'start' | 'move' | 'end', x?: number, y?: number, edge?: PanelEdge): void;
  onPanelRouteChanged(listener: (route: PanelRoute | null) => void): () => void;
  getAppearance(): Promise<Result<AppearanceSettings>>;
  setSize(size: IslandSize): Promise<Result<AppearanceSettings>>;
  setThemeSettings(settings: ThemeSettings): Promise<Result<AppearanceSettings>>;
  onAppearanceChanged(listener: (settings: AppearanceSettings) => void): () => void;
  getWidgetAppearance(): Promise<Result<WidgetAppearance>>;
  onWidgetAppearanceChanged(listener: (appearance: WidgetAppearance) => void): () => void;
}
