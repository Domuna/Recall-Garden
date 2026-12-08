import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/main/database';
import { createCardStore } from '../src/main/cards/store';
import { createParcelStore } from '../src/main/parcels/store';
import { createLibraryStore } from '../src/main/library/store';
import { readPortableSettings, writePortableSettings } from '../src/main/settings-store';
import { backupLimit, countBackup, encodeBackup, exportSnapshot, replaceFromBackup, validateBackup } from '../src/main/backup/store';
import { reconcileDue } from '../src/main/scheduler';
import { defaultStudySettings, parseStudySettings } from '../src/shared/settings';
import type { PortableSettings } from '../src/shared/settings';
import type { CardInput } from '../src/shared/cards';

const now = new Date(2026, 11, 7, 15, 0).getTime();
const config: PortableSettings = { ...defaultStudySettings, theme: 'night', size: 'large', animations: false };
const input: CardInput = { question: '像素？', answer: '矩阵 <>& CSV', excerpt: '逐行整理', note: '中文\n引号 " 移出',
  sourceTitle: '', sourceUrl: '', tags: ['图像'], parcelId: null, firstReturn: 0 };

function inMemory(run: (db: ReturnType<typeof openDatabase>, cards: ReturnType<typeof createCardStore>,
  parcels: ReturnType<typeof createParcelStore>) => void) {
  const db = openDatabase(':memory:');
  try { run(db, createCardStore(db), createParcelStore(db)); } finally { db.close(); }
}

describe('library archive and statistics', () => {
  it('merges data with stable pagination, searches without revealing answers and retains deleted history', () => inMemory((db, cards, parcels) => {
    const library = createLibraryStore(db);
    const query = { tab: 'all', term: '', tag: '', order: 'recent', offset: 0 } as const;
    expect(library.stats(now)).toMatchObject({ archived: 0, cards: 0, reviews: 0, today: 0,
      scores: { again: 0, hard: 0, good: 0 } });
    expect(library.stats(now).days.map((value) => value.count)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    const item = parcels.create({ title: '复古渲染', note: '美术记录', url: 'https://example.org/pattern', schedule: { kind: 'now' } }, now).parcel;
    parcels.finishOpen(item, now);
    parcels.change({ action: 'archive', id: item.id }, now);
    const first = cards.create(input, now);
    cards.score(cards.nextDue(now)!, 'good', now);
    const midnight = new Date(2026, 11, 8).getTime();
    cards.change({ id: first.id, action: 'reset', firstReturn: 0 }, midnight);
    cards.score(cards.nextDue(midnight)!, 'hard', midnight);
    expect(library.stats(midnight)).toMatchObject({ archived: 1, cards: 1, reviews: 2, today: 1, scores: { again: 0, hard: 1, good: 1 } });
    expect(library.stats(midnight).days.map((day) => day.count)).toEqual([0, 0, 0, 0, 0, 1, 1]);
    expect(library.page({ ...query, term: 'PATTERN' }, midnight).items.map((row) => row.id)).toEqual([item.id]);
    expect(library.page({ ...query, term: '美术记录' }, midnight).items[0]?.id).toBe(item.id);
    expect(library.page({ ...query, term: 'csv', tag: '图像' }, midnight).items[0]).not.toHaveProperty('answer');
    expect(library.page({ ...query, term: '逐行整理' }, midnight).items).toHaveLength(1);
    for (let index = 0; index < 31; index++) cards.create({ ...input, question: '页码 ' + index }, midnight + index);
    expect(library.page(query, midnight + 40).items).toHaveLength(24);
    expect(library.page({ ...query, offset: 24 }, midnight + 40).items).toHaveLength(11);
    const firstOldest = library.page({ ...query, order: 'oldest' }, midnight + 40).items[0];
    expect(firstOldest?.date).toBe(now);
    cards.change({ action: 'remove', id: first.id }, midnight + 40);
    parcels.change({ action: 'remove', id: item.id }, midnight + 40);
    expect(library.page({ ...query, tab: 'parcel' }, midnight + 40).items).toEqual([]);
    expect(library.page({ ...query, tab: 'review', term: '像素' }, midnight + 40).items).toHaveLength(2);
    expect(library.stats(midnight + 40)).toMatchObject({ archived: 0, cards: 31, reviews: 2, today: 1 });
  }));

  it('uses seven local days and excludes reviews older than the window from its graph', () => inMemory((db, cards) => {
    const oldest = new Date(2026, 10, 30, 23, 59, 59).getTime();
    const firstDay = new Date(2026, 11, 1).getTime();
    const item = cards.create(input, oldest);
    cards.score(cards.nextDue(oldest)!, 'again', oldest);
    cards.change({ id: item.id, action: 'reset', firstReturn: 0 }, firstDay);
    cards.score(cards.nextDue(firstDay)!, 'good', firstDay);
    const stats = createLibraryStore(db).stats(now);
    expect(stats.days[0]).toEqual({ day: '2026-12-01', count: 1 });
    expect(stats.days.reduce((count, today) => count + today.count, 0)).toBe(1);
    expect(stats.reviews).toBe(2);
  }));
});

describe('backup validation and recovery boundaries', () => {
  it('round-trips Chinese, quotes, all associations and notification fields', () => inMemory((db, cards, parcels) => {
    const parcel = parcels.create({ title: '读书 “页面”', note: '二行\n备注 \u2028', url: 'https://example.org/book?a=1#chapter2',
      schedule: { kind: 'now' } }, now).parcel;
    parcels.finishOpen(parcel, now);
    parcels.change({ action: 'archive', id: parcel.id }, now);
    const card = cards.create({ ...input, parcelId: parcel.id }, now);
    reconcileDue(db, parcels, cards, now);
    cards.score(cards.nextDue(now)!, 'good', now);
    const archive = validateBackup(JSON.parse(encodeBackup(exportSnapshot(db, config, now))));
    expect(countBackup(archive)).toEqual({ parcels: 1, cards: 1, reviews: 1 });
    cards.change({ id: card.id, action: 'remove' }, now + 5);
    const changed = { ...config, dailyGoal: 29 };
    let rescued = 0;
    const path = replaceFromBackup(db, archive, changed, now, (previous) => {
      expect(previous.cards[0]?.deletedAt).toBe(now + 5);
      expect(previous.settings.dailyGoal).toBe(29);
      rescued++;
      return 'recovery.json';
    });
    expect(rescued).toBe(1);
    expect(path).toBe('recovery.json');
    expect(readPortableSettings(db)).toEqual(config);
    expect(validateBackup(JSON.parse(encodeBackup(exportSnapshot(db, config, now))))).toEqual(archive);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  }));

  it('rejects arbitrary formats, illegal states, duplicate IDs, large files and broken links', () => inMemory((db, cards, parcels) => {
    parcels.create({ title: 'reading', note: '', url: 'https://example.org', schedule: { kind: 'now' } }, now);
    cards.create(input, now);
    const original = exportSnapshot(db, config, now);
    expect(() => validateBackup(null)).toThrow();
    expect(() => validateBackup({ ...original, schemaVersion: 99 })).toThrow();
    expect(() => validateBackup({ ...original, cards: [original.cards[0], original.cards[0]] })).toThrow();
    expect(() => validateBackup({ ...original, cards: [{ ...original.cards[0], parcelId: '11111111-1111-4111-8111-111111111111' }] })).toThrow();
    expect(() => validateBackup({ ...original, parcels: [{ ...original.parcels[0], status: 'broken' }] })).toThrow();
    expect(() => validateBackup({ ...original, parcels: [{ ...original.parcels[0], status: 'archived' }] })).toThrow();
    expect(() => validateBackup({ ...original, cards: [{ ...original.cards[0], sourceUrl: 'file:///private' }] })).toThrow();
    expect(() => encodeBackup({ ...original, cards: [{ text: 'x'.repeat(backupLimit) }] })).toThrow();
    expect(parseStudySettings({ ...config, dailyGoal: 0 })).toBeUndefined();
    expect(parseStudySettings({ ...config, dailyGoal: 51 })).toBeUndefined();
  }));

  it('rolls back intact data and prior settings if safety-copy or transactional restore fails', () => inMemory((db, cards) => {
    const before = { ...config, dailyGoal: 12 };
    writePortableSettings(db, before);
    const clean = exportSnapshot(db, config, now);
    cards.create(input, now);
    expect(() => replaceFromBackup(db, clean, before, now, () => { throw new Error('backup missing'); })).toThrow();
    expect(cards.counts(now).due).toBe(1);
    expect(() => replaceFromBackup(db, clean, before, now, () => 'recovery.json',
      () => { throw new Error('after all writes'); })).toThrow();
    expect(cards.counts(now).due).toBe(1);
    expect(readPortableSettings(db)).toEqual(before);
    expect(countBackup(validateBackup(JSON.parse(encodeBackup(clean))))).toEqual({ parcels: 0, cards: 0, reviews: 0 });
  }));

  it('applies separate notification switches without dropping queue items or replaying muted notifications', () => inMemory((db, cards, parcels) => {
    parcels.create({ title: '快递', note: '', url: 'https://example.org', schedule: { kind: 'now' } }, now);
    cards.create(input, now);
    expect(reconcileDue(db, parcels, cards, now, { parcelAlerts: false, cardAlerts: true }))
      .toMatchObject({ pendingParcels: 1, cardCounts: { due: 1 }, notice: { parcels: 0, cards: 1 } });
    expect(reconcileDue(db, parcels, cards, now + 60_000).notice).toEqual({ parcels: 0, cards: 0 });
  }));
});
