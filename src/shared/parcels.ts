import { parseSchedule } from './parcel-time';
import type { ParcelSchedule } from './parcel-time';
import type { HotkeyState } from './hotkeys';

export const parcelStatuses = { delivered: '待签收', scheduled: '运输中', reading: '阅读中', archived: '已归档' } as const;
export type ParcelStatus = keyof typeof parcelStatuses;

export interface Parcel {
  id: string; url: string; title: string; note: string;
  createdAt: number; dueAt: number; updatedAt: number; status: ParcelStatus;
  deliveredAt: number | null; openedAt: number | null; archivedAt: number | null;
}

export interface ParcelCreate {
  url: string; title: string; note: string; schedule: ParcelSchedule; confirmedDuplicateId?: string;
}

export type ParcelCommand = { action: 'edit'; id: string; title: string; note: string; schedule: ParcelSchedule | null }
  | { action: 'open' | 'archive' | 'reread' | 'remove' | 'undoRemove'; id: string };

export type ParcelCreated = { outcome: 'created' | 'duplicate'; parcel: Parcel };
export interface ParcelWidgetState { dueCount: number; arrival: number; sent: number }
export interface ParcelCompose { serial: number; url?: string; inspect?: { parcel: Parcel; edit: boolean } }
export type ParcelNotificationStatus = 'ready' | 'link-needed' | 'unavailable';
export interface ParcelOverview { items: Parcel[]; shortcut: HotkeyState; notifications: ParcelNotificationStatus }
export const emptyParcelWidget: ParcelWidgetState = { dueCount: 0, arrival: 0, sent: 0 };

export function normalizeWebLink(input: unknown): { original: string; href: string; hostname: string } | undefined {
  if (typeof input !== 'string' || input.length > 8192) return;
  const original = input.trim();
  const authority = /^https?:\/\/([^/?#]+)/i.exec(original)?.[1];
  if (!authority || authority.includes('@') || /[\s\\\x00-\x1f\x7f]/.test(original)) return;
  try {
    const parsed = new URL(original);
    if (!parsed.hostname || parsed.username || parsed.password || parsed.href.length > 8192) return;
    return { original, href: parsed.href, hostname: parsed.hostname };
  } catch {
    return;
  }
}

export function linkFromText(text: string): string | undefined {
  if (text.length > 16_384) return;
  const whole = normalizeWebLink(text);
  if (whole) return whole.original;
  const found = new Map<string, string>();
  for (const candidate of text.matchAll(/https?:\/\/[^\s<>"'，。！？；、（）【】]+/gi)) {
    const link = normalizeWebLink(candidate[0].replace(/[),.;]+$/, ''));
    if (link) found.set(link.href, link.original);
  }
  return found.size === 1 ? found.values().next().value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);
}

function textFields(value: Record<string, unknown>): { title: string; note: string } | undefined {
  const { title, note } = value;
  if (typeof title === 'string' && typeof note === 'string' && title.length <= 300 && note.length <= 2000) {
    return { title: title.trim(), note: note.trim() };
  }
}

export function parseParcelCreate(value: unknown): ParcelCreate | undefined {
  if (!isRecord(value)) return;
  const link = normalizeWebLink(value.url);
  const text = textFields(value);
  const schedule = parseSchedule(value.schedule);
  const duplicate = value.confirmedDuplicateId;
  if (!link || !text || !schedule || (duplicate !== undefined && !isId(duplicate))) return;
  return { url: link.original, ...text, schedule, confirmedDuplicateId: duplicate };
}

export function parseParcelCommand(value: unknown): ParcelCommand | undefined {
  if (!isRecord(value) || !isId(value.id)) return;
  const { action, id } = value;
  if (action === 'edit') {
    const text = textFields(value);
    const schedule = value.schedule === null ? null : parseSchedule(value.schedule);
    if (text && schedule !== undefined) return { action, id, ...text, schedule };
  }
  if (action === 'open' || action === 'archive' || action === 'reread' || action === 'remove' || action === 'undoRemove') return { action, id };
}
