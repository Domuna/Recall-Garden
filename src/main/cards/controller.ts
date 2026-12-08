import { randomUUID } from 'node:crypto';
import { clipboard, ipcMain, shell } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import { emptyCardWidget, parseCardCommand, parseCardInput, parseCardQuery, parseExcerpt } from '../../shared/cards';
import type { CardCompose, CardCounts, CardWidgetState } from '../../shared/cards';
import type { HotkeyState } from '../../shared/hotkeys';
import { cardIpc } from '../../shared/ipc-contract';
import type { Result } from '../../shared/ipc-contract';
import { isId, normalizeWebLink } from '../../shared/parcels';
import type { ParcelNotificationStatus } from '../../shared/parcels';
import { isRating } from '../../shared/review';
import type { StudySettings } from '../../shared/settings';
import { CardRuleError } from './store';
import type { CardCycle, createCardStore } from './store';

type Accepts = (event: IpcMainInvokeEvent) => boolean;
type Store = ReturnType<typeof createCardStore>;
interface CardWindows {
  acceptsWidget: Accepts; acceptsField: Accepts; acceptsPost: Accepts; acceptsPond: Accepts;
  openField: () => void;
  publishWidget: (state: CardWidgetState) => void;
  publishChanged: () => void;
  publishCompose: (intent: CardCompose) => void;
  onMutation: (thrown?: number) => void;
  shortcut: () => HotkeyState;
  notifications: () => ParcelNotificationStatus;
  restoring: () => boolean;
  study: () => StudySettings;
  log: (event: string) => void;
}

const ok = <T>(data: T): Result<T> => ({ ok: true, data });
const invalid = { ok: false, error: { code: 'VALIDATION', message: '知识卡片参数无效，请检查必填项、来源及长度。' } } as const;
const forbidden = { ok: false, error: { code: 'FORBIDDEN', message: '当前窗口无权执行此操作。' } } as const;
const unavailable = { ok: false, error: { code: 'IO', message: '无法使用本地知识数据库，请退出后重试。' } } as const;

export function createCardController(store: Store | undefined, windows: CardWindows, clock = Date.now) {
  let widget = emptyCardWidget;
  let compose: CardCompose | null = null;
  let review: (CardCycle & { token: string; revealed: boolean }) | null = null;
  let reviewDay = '';
  let disposed = false;
  const handlers: string[] = [];

  function requestCompose(input: Omit<CardCompose, 'serial'> = {}) {
    if (disposed || windows.restoring()) return;
    compose = { ...input, serial: (compose?.serial ?? 0) + 1 };
    review = null;
    windows.openField();
    windows.publishCompose(compose);
  }

  function handle<T>(channel: string, accepts: Accepts,
    run: (args: unknown[], data: Store) => Result<T> | Promise<Result<T>>) {
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      if (!accepts(event)) return forbidden;
      if (windows.restoring()) return { ok: false, error: { code: 'CONFLICT', message: '正在恢复数据，请稍后重试。' } };
      if (!store || disposed) return unavailable;
      try {
        return await run(args, store);
      } catch (error) {
        if (error instanceof CardRuleError) return { ok: false, error: { code: error.code, message: error.message } };
        windows.log('card database or IPC operation failed');
        return unavailable;
      }
    });
    handlers.push(channel);
  }

  function requireReview(token: string) {
    if (!review || review.token !== token) throw new CardRuleError('CONFLICT', '本轮复习已结束，请重新开始。');
    return review;
  }

  function acceptsReview(event: IpcMainInvokeEvent) { return windows.acceptsField(event) || windows.acceptsPond(event); }

  handle(cardIpc.widgetState, windows.acceptsWidget, (args) => args.length ? invalid : ok(widget));
  handle(cardIpc.getCompose, windows.acceptsField, (args) => args.length ? invalid : ok(compose));
  handle(cardIpc.overview, windows.acceptsField, (args, data) => {
    const query = args.length === 1 ? parseCardQuery(args[0]) : undefined;
    if (!query) return invalid;
    const now = clock();
    return ok({ ...data.query(query, now), ...data.dailySummary(now), counts: data.counts(now),
      shortcut: windows.shortcut(), notifications: windows.notifications(), dailyGoal: windows.study().dailyGoal });
  });
  handle(cardIpc.detail, windows.acceptsField, (args, data) =>
    args.length === 1 && isId(args[0]) ? ok(data.get(args[0], clock())) : invalid);
  handle(cardIpc.fromParcel, windows.acceptsPost, (args, data) => {
    if (args.length !== 1 || !isId(args[0])) return invalid;
    requestCompose({ source: data.source(args[0]) });
    return ok(null);
  });
  handle(cardIpc.clipboard, windows.acceptsField, async (args) => {
    if (args.length) return invalid;
    const excerpt = parseExcerpt(await clipboard.readText());
    return excerpt ? ok(excerpt) : { ok: false, error: { code: 'VALIDATION', message: '请复制 1–10000 个字符的纯文本。' } };
  });
  handle(cardIpc.drop, windows.acceptsWidget, (args) => {
    const excerpt = args.length === 1 ? parseExcerpt(args[0]) : undefined;
    if (!excerpt) return invalid;
    requestCompose({ excerpt });
    return ok(null);
  });
  handle(cardIpc.create, windows.acceptsField, (args, data) => {
    const input = args.length === 1 ? parseCardInput(args[0]) : undefined;
    if (!input) return invalid;
    const card = data.create(input, clock());
    windows.onMutation(1);
    return ok(card);
  });
  handle(cardIpc.change, windows.acceptsField, async (args, data) => {
    const command = args.length === 1 ? parseCardCommand(args[0]) : undefined;
    if (!command) return invalid;
    if (command.action === 'openSource') {
      const link = normalizeWebLink(data.get(command.id, clock()).sourceUrl);
      if (!link) return invalid;
      try {
        await shell.openExternal(link.href);
      } catch {
        return { ok: false, error: { code: 'IO', message: '系统浏览器未能打开来源链接。' } };
      }
    } else {
      data.change(command, clock());
      windows.onMutation();
    }
    return ok(null);
  });
  handle(cardIpc.reviewSummary, acceptsReview, (args, data) => {
    if (args.length) return invalid;
    const now = clock();
    const { dailyGoal, pondMode } = windows.study();
    return ok({ due: data.counts(now).due, ...data.dailySummary(now), dailyGoal, pondMode });
  });
  handle(cardIpc.begin, acceptsReview, (args, data) => {
    if (args.length) return invalid;
    const now = clock();
    if (review) {
      try {
        const card = data.reviewable(review, now);
        return ok({ token: review.token, question: card.question });
      } catch (error) {
        if (!(error instanceof CardRuleError)) throw error;
        review = null;
      }
    }
    const card = data.nextDue(now);
    if (!card) { review = null; return ok(null); }
    const token = randomUUID();
    review = { token, id: card.id, dueAt: card.dueAt, cycleVersion: card.cycleVersion, revealed: false };
    return ok({ token, question: card.question });
  });
  handle(cardIpc.reveal, acceptsReview, (args, data) => {
    if (args.length !== 1 || !isId(args[0])) return invalid;
    const current = requireReview(args[0]);
    const { answer, excerpt, note, sourceTitle, sourceUrl } = data.reviewable(current, clock());
    current.revealed = true;
    return ok({ answer, excerpt, note, sourceTitle, sourceUrl });
  });
  handle(cardIpc.score, acceptsReview, (args, data) => {
    if (args.length !== 2 || !isId(args[0]) || !isRating(args[1])) return invalid;
    const current = requireReview(args[0]);
    if (!current.revealed) return { ok: false, error: { code: 'CONFLICT', message: '请先翻开答案，再选择掌握程度。' } };
    const { interval, dueAt } = data.score(current, args[1], clock());
    review = null;
    windows.onMutation();
    return ok({ interval, dueAt });
  });
  handle(cardIpc.cancel, acceptsReview, (args) => {
    if (args.length !== 1 || !isId(args[0])) return invalid;
    if (review?.token === args[0]) review = null;
    return ok(null);
  });
  return {
    requestCompose,
    cancelReview() { review = null; },
    resetAfterRestore() { compose = null; review = null; },
    sync(counts: CardCounts, force: boolean, thrown: number, now: number) {
      if (disposed) return;
      const returned = Math.max(0, counts.due - widget.due);
      const changed = force || counts.total !== widget.total || counts.due !== widget.due
        || counts.flying !== widget.flying || counts.paused !== widget.paused;
      if (changed) {
        widget = { ...counts, returned: widget.returned + returned, thrown: widget.thrown + thrown };
        windows.publishWidget(widget);
      }
      const day = new Date(now).toDateString();
      if (changed || day !== reviewDay) {
        reviewDay = day;
        windows.publishChanged();
      }
    },
    dispose() {
      disposed = true;
      review = null;
      for (const channel of handlers) ipcMain.removeHandler(channel);
    },
  };
}
