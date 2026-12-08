import type { DatabaseSync } from 'node:sqlite';
import { isId, normalizeWebLink } from '../../shared/parcels';
import { isRating, reviewIntervals, nextReview } from '../../shared/review';
import type { ReviewStage } from '../../shared/review';
import { isRecord, parsePortableSettings } from '../../shared/settings';
import type { PortableSettings } from '../../shared/settings';
import type { BackupCounts } from '../../shared/backup';
import { transaction } from '../database';
import { writePortableSettings } from '../settings-store';

export const backupLimit = 20 * 1024 * 1024;
type Cell = string | number | null;
type Row = Record<string, Cell>;
type Check = (value: unknown) => boolean;
interface ArchiveData {
  format: 'recall-garden'; schemaVersion: 1; exportedAt: number;
  settings: PortableSettings; parcels: Row[]; cards: Row[]; reviews: Row[];
}

export class BackupValidationError extends Error {}

const text = (limit: number, required = false): Check => (value) =>
  typeof value === 'string' && value.length <= limit && !value.includes('\0') && (!required || Boolean(value.trim()));
const integer = (minimum: number, maximum: number): Check => (value) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
const timestamp = integer(0, 253_402_300_799_999);
const nullable = (check: Check): Check => (value) => value === null || check(value);
const stage = integer(0, 5);
const cycle = integer(0, Number.MAX_SAFE_INTEGER - 2);
const uuid = (value: unknown) => isId(value) && value === value.toLowerCase();
const interval: Check = (value) => reviewIntervals.some((days) => days === value);
const url: Check = (value) => Boolean(normalizeWebLink(value));
const tags: Check = (value) => {
  if (typeof value !== 'string' || value.length > 1300) return false;
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list) && list.length <= 5 && list.every(text(40, true)) && new Set(list).size === list.length;
  } catch { return false; }
};

const schema = {
  parcels: {
    id: uuid, url, urlCanonical: url, title: text(300, true), note: text(2000),
    createdAt: timestamp, updatedAt: timestamp, dueAt: timestamp,
    status: (value: unknown) => typeof value === 'string' && ['scheduled', 'delivered', 'reading', 'archived'].includes(value),
    deliveredAt: nullable(timestamp), openedAt: nullable(timestamp), archivedAt: nullable(timestamp), deletedAt: nullable(timestamp),
    notifiedDueAt: nullable(timestamp), notificationAttemptAt: nullable(timestamp),
  },
  cards: {
    id: uuid, parcelId: nullable(uuid), excerpt: text(10000), question: text(2000, true), answer: text(10000, true),
    note: text(2000), sourceTitle: text(300), sourceUrl: (value: unknown) => value === '' || url(value), tagsJson: tags,
    createdAt: timestamp, updatedAt: timestamp, stage, dueAt: timestamp, cycleVersion: cycle, paused: integer(0, 1),
    deletedAt: nullable(timestamp), notifiedDueAt: nullable(timestamp), notificationAttemptAt: nullable(timestamp), lastReviewedAt: nullable(timestamp),
  },
  reviews: {
    id: uuid, cardId: uuid, cycleVersion: cycle, cycleDueAt: timestamp, questionSnapshot: text(2000, true), reviewedAt: timestamp,
    rating: isRating, oldStage: stage, newStage: stage, oldInterval: interval, newInterval: interval, nextDueAt: timestamp,
  },
};
type Collection = keyof typeof schema;
const tableNames = { parcels: 'parcels', cards: 'knowledge_cards', reviews: 'review_logs' };

function invalid(message: string): never { throw new BackupValidationError(message); }

function rows(value: unknown, collection: Collection): Row[] {
  if (!Array.isArray(value) || value.length > 100_000) invalid('备份记录列表或数量无效。');
  const fields = Object.entries(schema[collection]);
  const ids = new Set<string>();
  return value.map((item: unknown) => {
    if (!isRecord(item) || Object.keys(item).length !== fields.length
      || !fields.every(([key, check]) => Object.hasOwn(item, key) && check(item[key]))) {
      invalid('备份中存在字段缺失、非法状态或无效内容。');
    }
    const row = item as Row;
    const id = String(row.id);
    if (ids.has(id)) invalid('备份含重复 ID。');
    ids.add(id);
    return row;
  });
}

export function validateBackup(value: unknown): ArchiveData {
  if (!isRecord(value) || value.format !== 'recall-garden' || value.schemaVersion !== 1 || !timestamp(value.exportedAt)) {
    invalid('无法识别备份格式或版本。');
  }
  const settings = parsePortableSettings(value.settings);
  if (!settings) invalid('备份的偏好设置无效。');
  const parcels = rows(value.parcels, 'parcels');
  const cards = rows(value.cards, 'cards');
  const reviews = rows(value.reviews, 'reviews');
  const parcelIds = new Set(parcels.map((row) => row.id));
  for (const row of parcels) {
    if (normalizeWebLink(row.url)?.href !== row.urlCanonical
      || (row.deliveredAt === null) !== (row.status === 'scheduled')
      || (row.openedAt === null) !== (row.status !== 'reading' && row.status !== 'archived')
      || (row.archivedAt === null) !== (row.status !== 'archived')) invalid('备份含不一致的快递状态。');
  }
  const cardById = new Map(cards.map((row) => [row.id, row]));
  for (const card of cards) {
    if (card.parcelId !== null && !parcelIds.has(card.parcelId)) invalid('备份含无效的来源快递 ID。');
  }
  const cycles = new Set<string>();
  for (const row of reviews) {
    const card = cardById.get(row.cardId);
    const key = String(row.cardId) + '/' + row.cycleVersion;
    if (!card || Number(row.cycleVersion) >= Number(card.cycleVersion) || cycles.has(key)) {
      invalid('备份含无效的复习关联或重复轮次。');
    }
    const oldStage = row.oldStage as ReviewStage;
    const next = nextReview(oldStage, row.rating as Parameters<typeof nextReview>[1], Number(row.reviewedAt));
    if (row.oldInterval !== reviewIntervals[oldStage] || row.newInterval !== next.interval
      || row.newStage !== next.stage || row.nextDueAt !== next.dueAt || Number(row.cycleDueAt) > Number(row.reviewedAt)) {
      invalid('备份的复习时间或评分结果不一致。');
    }
    cycles.add(key);
  }
  return { format: 'recall-garden', schemaVersion: 1, exportedAt: Number(value.exportedAt), settings, parcels, cards, reviews };
}

function snapshot(db: DatabaseSync, settings: PortableSettings, now: number): ArchiveData {
  const read = (kind: Collection) => db.prepare('SELECT ' + Object.keys(schema[kind]).join(',') +
    ' FROM ' + tableNames[kind] + ' ORDER BY id').all() as Row[];
  return { format: 'recall-garden', schemaVersion: 1, exportedAt: now, settings,
    parcels: read('parcels'), cards: read('cards'), reviews: read('reviews') };
}

export function exportSnapshot(db: DatabaseSync, settings: PortableSettings, now: number): ArchiveData {
  return transaction(db, () => snapshot(db, settings, now));
}

export function countBackup(data: ArchiveData): BackupCounts {
  return { parcels: data.parcels.length, cards: data.cards.length, reviews: data.reviews.length };
}

export function encodeBackup(data: ArchiveData): string {
  const content = JSON.stringify(data, null, 2) + '\n';
  if (Buffer.byteLength(content, 'utf8') > backupLimit) invalid('备份超过 20 MiB，无法按当前格式保存。');
  validateBackup(data);
  return content;
}

export function replaceFromBackup(db: DatabaseSync, data: ArchiveData, current: PortableSettings, now: number,
  rescue: (previous: ArchiveData) => string, settle?: () => void): string {
  return transaction(db, () => {
    const path = rescue(snapshot(db, current, now));
    db.exec('DELETE FROM review_logs; DELETE FROM knowledge_cards; DELETE FROM parcels');
    for (const kind of ['parcels', 'cards', 'reviews'] as const) {
      const columns = Object.keys(schema[kind]);
      const statement = db.prepare('INSERT INTO ' + tableNames[kind] + '(' + columns.join(',') +
        ') VALUES (' + columns.map(() => '?').join(',') + ')');
      for (const row of data[kind]) statement.run(...columns.map((column) => row[column] ?? null));
    }
    writePortableSettings(db, data.settings);
    settle?.();
    return path;
  });
}
