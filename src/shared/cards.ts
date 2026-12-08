import { isId, normalizeWebLink } from './parcels';
import type { ParcelNotificationStatus } from './parcels';
import { isFirstReturn } from './review';
import type { FirstReturn, ReviewStage } from './review';
import type { HotkeyState } from './hotkeys';

export const cardLimits = { excerpt: 10_000, question: 2_000, answer: 10_000, note: 2_000, sourceTitle: 300, sourceUrl: 8_192, tag: 40, tagCount: 5 } as const;
export const cardPageSize = 40;
export const cardFilters = { all: '全部', flying: '飞行中', due: '待复习', paused: '已暂停' } as const;
export type CardFilter = keyof typeof cardFilters;
export interface CardText {
  excerpt: string; question: string; answer: string; note: string; sourceTitle: string; sourceUrl: string; tags: string[];
}
export interface CardInput extends CardText { firstReturn: FirstReturn; parcelId: string | null }
export interface CardSummary {
  id: string; question: string; sourceTitle: string; tags: string[]; status: Exclude<CardFilter, 'all'>;
  stage: ReviewStage; dueAt: number;
}
export interface KnowledgeCard extends CardSummary, CardText {
  parcelId: string | null; createdAt: number; updatedAt: number; lastReviewedAt: number | null;
}
export interface CardCounts { total: number; flying: number; due: number; paused: number }
export interface CardWidgetState extends CardCounts { thrown: number; returned: number }
export const emptyCardWidget: CardWidgetState = { total: 0, flying: 0, due: 0, paused: 0, thrown: 0, returned: 0 };
export interface CardOverview {
  items: CardSummary[]; counts: CardCounts; reviewedToday: number; nextDueAt: number | null;
  hasMore: boolean; shortcut: HotkeyState; notifications: ParcelNotificationStatus; dailyGoal: number;
}
export interface CardSource { parcelId: string; sourceTitle: string; sourceUrl: string }
export interface CardCompose { serial: number; excerpt?: string; source?: CardSource; inspectId?: string }
export interface ReviewPrompt { token: string; question: string }
export interface ReviewAnswer { answer: string; excerpt: string; note: string; sourceTitle: string; sourceUrl: string }
export interface ReviewOutcome { interval: number; dueAt: number }
export interface ReviewSummary { due: number; reviewedToday: number; nextDueAt: number | null; dailyGoal: number; pondMode: 'fishing' | 'plain' }
export interface CardQuery { term: string; filter: CardFilter; offset: number }
export type CardCommand = { id: string; action: 'edit'; text: CardText }
  | { id: string; action: 'reset'; firstReturn: FirstReturn }
  | { id: string; action: 'openSource' }
  | { id: string; action: 'pause' | 'resume' | 'remove' | 'undoRemove' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !value.includes('\0');
}

export function parseExcerpt(value: unknown): string | undefined {
  if (isText(value, cardLimits.excerpt)) return value.trim() || undefined;
}

export function parseCardText(value: unknown): CardText | undefined {
  if (!isRecord(value)) return;
  const { excerpt, question, answer, note, sourceTitle, sourceUrl, tags } = value;
  if (!isText(excerpt, cardLimits.excerpt) || !isText(question, cardLimits.question) || !question.trim()
    || !isText(answer, cardLimits.answer) || !answer.trim() || !isText(note, cardLimits.note)
    || !isText(sourceTitle, cardLimits.sourceTitle) || !isText(sourceUrl, cardLimits.sourceUrl)
    || !Array.isArray(tags) || tags.length > cardLimits.tagCount
    || !tags.every((tag) => isText(tag, cardLimits.tag) && tag.trim())) return;
  const normalized = sourceUrl.trim() ? normalizeWebLink(sourceUrl) : null;
  if (normalized === undefined) return;
  return { excerpt: excerpt.trim(), question: question.trim(), answer: answer.trim(), note: note.trim(),
    sourceTitle: sourceTitle.trim(), sourceUrl: normalized?.original ?? '', tags: [...new Set(tags.map((tag: string) => tag.trim()))] };
}

export function parseCardInput(value: unknown): CardInput | undefined {
  if (!isRecord(value) || !isFirstReturn(value.firstReturn) || (value.parcelId !== null && !isId(value.parcelId))) return;
  const text = parseCardText(value);
  if (text) return { ...text, firstReturn: value.firstReturn, parcelId: value.parcelId };
}

export function parseCardQuery(value: unknown): CardQuery | undefined {
  if (!isRecord(value) || !isText(value.term, 200) || typeof value.filter !== 'string' || !Object.hasOwn(cardFilters, value.filter)
    || typeof value.offset !== 'number' || !Number.isSafeInteger(value.offset) || value.offset < 0) return;
  return { term: value.term.trim(), filter: value.filter as CardFilter, offset: value.offset };
}

export function parseCardCommand(value: unknown): CardCommand | undefined {
  if (!isRecord(value) || !isId(value.id)) return;
  const { id, action } = value;
  if (action === 'edit') {
    const text = parseCardText(value.text);
    if (text) return { id, action, text };
  } else if (action === 'reset' && isFirstReturn(value.firstReturn)) return { id, action, firstReturn: value.firstReturn };
  else if (action === 'pause' || action === 'resume' || action === 'remove' || action === 'undoRemove' || action === 'openSource') return { id, action };
}
