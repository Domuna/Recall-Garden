import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { createCardStore, cardUndoMs } from '../src/main/cards/store';
import { openDatabase } from '../src/main/database';
import { createParcelStore } from '../src/main/parcels/store';
import { reconcileDue } from '../src/main/scheduler';
import { parseCardCommand, parseCardInput, parseCardQuery, parseExcerpt } from '../src/shared/cards';
import type { CardInput } from '../src/shared/cards';
import { dayMs, initialReview, nextReview, reviewIntervals } from '../src/shared/review';
import type { Rating, ReviewStage } from '../src/shared/review';

const now = new Date(2026, 11, 7, 12).getTime();
const input: CardInput = { excerpt: '原文摘录', question: '什么是主动回忆？', answer: 'Retrieval practice',
  note: '先回想', sourceTitle: '学习笔记', sourceUrl: 'https://example.org/source', tags: ['学习', 'Memory'],
  parcelId: null, firstReturn: 0 };
const legacyId = '11111111-1111-4111-8111-111111111111';
const legacySql = readFileSync(new URL('./fixtures/phase02.sql', import.meta.url), 'utf8');

function inMemory(run: (db: DatabaseSync, cards: ReturnType<typeof createCardStore>) => void) {
  const db = openDatabase(':memory:');
  try { run(db, createCardStore(db)); } finally { db.close(); }
}

function withLegacy(run: (path: string) => void) {
  const directory = mkdtempSync(join(tmpdir(), 'recall-garden-v1-test-'));
  const path = join(directory, 'recall-garden.sqlite');
  try {
    const db = new DatabaseSync(path);
    try { db.exec(legacySql); } finally { db.close(); }
    run(path);
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

describe('knowledge input and scheduling', () => {
  it.each([[0, 0], [1, 0], [3, 1], [7, 2]] as const)('schedules first return %i days at stage %i', (days, stage) => {
    expect(initialReview(days, now)).toEqual({ stage, dueAt: now + days * dayMs });
  });

  const outcomes = [
    ['again', [0, 0, 0, 0, 0, 0]],
    ['hard', [0, 1, 1, 1, 1, 1]],
    ['good', [1, 2, 3, 4, 5, 5]],
  ] as const;
  const cases = outcomes.flatMap(([rating, stages]) => stages.map((stage, oldStage) => [rating, oldStage, stage] as const));
  it.each(cases)('%s at stage %i moves to %i', (rating, oldStage, stage) => {
    const reviewedAt = now + 1234;
    expect(nextReview(oldStage as ReviewStage, rating as Rating, reviewedAt)).toEqual({
      stage, interval: reviewIntervals[stage], dueAt: reviewedAt + reviewIntervals[stage] * 86_400_000,
    });
  });

  it('validates required text, label limits, sources, offsets and clipboard length', () => {
    expect(parseCardInput({ ...input, question: '  ' })).toBeUndefined();
    expect(parseCardInput({ ...input, answer: '' })).toBeUndefined();
    expect(parseCardInput({ ...input, tags: ['a', 'b', 'c', 'd', 'e', 'f'] })).toBeUndefined();
    expect(parseCardInput({ ...input, tags: ['x'.repeat(41)] })).toBeUndefined();
    expect(parseCardInput({ ...input, sourceUrl: 'file:///C:/test.txt' })).toBeUndefined();
    expect(parseCardInput({ ...input, sourceUrl: 'https://a:b@example.org' })).toBeUndefined();
    expect(parseCardInput({ ...input, firstReturn: 30 })).toBeUndefined();
    expect(parseCardInput({ ...input, parcelId: 'spoofed' })).toBeUndefined();
    expect(parseCardInput({ ...input, tags: ['学习', ' 学习 '] })?.tags).toEqual(['学习']);
    expect(parseCardCommand({ id: legacyId, action: 'reset', firstReturn: 3 })).toEqual({ id: legacyId, action: 'reset', firstReturn: 3 });
    expect(parseCardQuery({ filter: 'constructor', term: '', offset: 0 })).toBeUndefined();
    expect(parseExcerpt('  多行\n摘录  ')).toBe('多行\n摘录');
    expect(parseExcerpt('x'.repeat(10001))).toBeUndefined();
    expect(parseExcerpt('bad\0text')).toBeUndefined();
  });
});

describe('knowledge database and review service', () => {
  it('upgrades the exact Phase 02 schema, preserves columns and data, and stores independent source snapshots', () => withLegacy((path) => {
    const legacy = new DatabaseSync(path);
    const before = legacy.prepare('SELECT * FROM parcels').all();
    legacy.close();
    const db = openDatabase(path);
    const cards = createCardStore(db);
    try {
      expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(3);
      expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(({ version }) => version)).toEqual([1, 2, 3]);
      expect(db.prepare('SELECT * FROM parcels').all()).toEqual(before);
      const first = cards.create({ ...input, parcelId: legacyId }, now);
      const second = cards.create({ ...input, parcelId: legacyId }, now);
      expect(first.sourceTitle).toBe('本地知识库整理笔记');
      expect(first.sourceUrl).toBe('https://example.org/garden?chapter=2');
      expect(first.id).not.toBe(second.id);
      expect(createParcelStore(db).get(legacyId).status).toBe('archived');
      createParcelStore(db).change({ action: 'remove', id: legacyId }, now + 1);
      expect(cards.get(first.id, now + 2)).toMatchObject({ sourceUrl: first.sourceUrl, parcelId: legacyId });
      db.prepare('DELETE FROM parcels WHERE id=?').run(legacyId);
      expect(cards.get(first.id, now + 3)).toMatchObject({ sourceUrl: first.sourceUrl, parcelId: null });
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally { db.close(); }
    const reopened = openDatabase(path);
    try { expect(createCardStore(reopened).counts(now)).toEqual({ total: 2, flying: 0, due: 2, paused: 0 }); }
    finally { reopened.close(); }
  }));

  it('rolls back a failed migration and preserves the old database', () => withLegacy((path) => {
    const legacy = new DatabaseSync(path);
    legacy.exec('CREATE TABLE review_logs(id TEXT)');
    legacy.close();
    expect(() => openDatabase(path)).toThrow();
    const reopened = new DatabaseSync(path);
    try {
      expect(reopened.prepare('PRAGMA user_version').get()?.user_version).toBe(1);
      expect(reopened.prepare('SELECT count(*) AS n FROM parcels').get()?.n).toBe(1);
      expect(reopened.prepare("SELECT name FROM sqlite_master WHERE name='knowledge_cards'").get()).toBeUndefined();
    } finally { reopened.close(); }
  }));

  it('uses the due boundary, oldest due time and stable ID ties, without exposing answers in results', () => inMemory((_db, cards) => {
    const oldest = cards.create({ ...input, firstReturn: 1 }, now);
    expect(cards.nextDue(oldest.dueAt - 1)).toBeUndefined();
    const firstTie = cards.create({ ...input, firstReturn: 1 }, now + 1);
    const secondTie = cards.create({ ...input, firstReturn: 1 }, now + 1);
    expect(cards.nextDue(oldest.dueAt)?.id).toBe(oldest.id);
    expect(cards.nextDue(oldest.dueAt + 1)?.id).toBe(oldest.id);
    cards.change({ id: oldest.id, action: 'pause' }, oldest.dueAt + 1);
    expect(cards.nextDue(oldest.dueAt + 1)?.id).toBe([firstTie.id, secondTie.id].sort()[0]);
    for (const term of ['主动回忆', 'retrieval', '摘录', 'memory']) {
      const { items } = cards.query({ term, filter: 'due', offset: 0 }, oldest.dueAt + 1);
      expect(items).toHaveLength(2);
      expect(items[0]).not.toHaveProperty('answer');
      expect(items[0]).not.toHaveProperty('excerpt');
    }
    expect(cards.query({ term: 'missing', filter: 'all', offset: 0 }, oldest.dueAt + 1).items).toEqual([]);
  }));

  it('edits without resetting, pauses/resumes, resets an existing cycle, and deletes with undo', () => inMemory((_db, cards) => {
    const card = cards.create({ ...input, firstReturn: 7 }, now);
    cards.change({ id: card.id, action: 'edit', text: { ...input, answer: '新的答案' } }, now + 1);
    expect(cards.get(card.id, now + 2)).toMatchObject({ stage: 2, dueAt: card.dueAt, answer: '新的答案' });
    const unpaused = cards.nextDue(card.dueAt)!;
    cards.change({ id: card.id, action: 'pause' }, card.dueAt);
    expect(cards.nextDue(card.dueAt)).toBeUndefined();
    cards.change({ id: card.id, action: 'resume' }, card.dueAt);
    expect(() => cards.score(unpaused, 'good', card.dueAt)).toThrow();
    const previous = cards.nextDue(card.dueAt);
    expect(previous?.id).toBe(card.id);
    cards.change({ id: card.id, action: 'reset', firstReturn: 0 }, card.dueAt);
    expect(cards.nextDue(card.dueAt)).toMatchObject({ stage: 0, dueAt: card.dueAt, cycleVersion: 2 });
    expect(() => cards.score(previous!, 'good', card.dueAt)).toThrow();
    cards.change({ id: card.id, action: 'remove' }, card.dueAt);
    expect(cards.counts(card.dueAt).total).toBe(0);
    cards.change({ id: card.id, action: 'undoRemove' }, card.dueAt + cardUndoMs);
    expect(cards.counts(card.dueAt + cardUndoMs).due).toBe(1);
    cards.change({ id: card.id, action: 'remove' }, card.dueAt + cardUndoMs + 1);
    expect(() => cards.change({ id: card.id, action: 'undoRemove' }, card.dueAt + cardUndoMs * 2 + 2)).toThrow();
  }));

  it('does not reuse a review token after a deleted card is restored', () => inMemory((_db, cards) => {
    const card = cards.create(input, now);
    const cycle = cards.nextDue(now)!;
    cards.change({ id: card.id, action: 'remove' }, now + 1);
    cards.change({ id: card.id, action: 'undoRemove' }, now + 2);
    expect(cards.nextDue(now + 2)?.id).toBe(card.id);
    expect(() => cards.score(cycle, 'good', now + 3)).toThrow();
  }));

  it('scores exactly once per cycle and rolls back the log if editing the card fails', () => inMemory((db, cards) => {
    const card = cards.create(input, now);
    const cycle = cards.nextDue(now)!;
    expect(cards.reviewable(cycle, now).answer).toBe(input.answer);
    expect(cards.get(card.id, now).dueAt).toBe(now);
    expect(db.prepare('SELECT count(*) AS n FROM review_logs').get()?.n).toBe(0);
    const reviewedAt = now + 3_000;
    db.exec("CREATE TRIGGER simulate_io BEFORE UPDATE OF lastReviewedAt ON knowledge_cards BEGIN SELECT RAISE(ABORT,'failure'); END");
    expect(() => cards.score(cycle, 'good', reviewedAt)).toThrow();
    expect(cards.counts(reviewedAt).due).toBe(1);
    expect(db.prepare('SELECT count(*) AS n FROM review_logs').get()?.n).toBe(0);
    db.exec('DROP TRIGGER simulate_io');
    const result = cards.score(cycle, 'good', reviewedAt);
    expect(result.dueAt).toBe(reviewedAt + 3 * dayMs);
    expect(() => cards.score(cycle, 'good', reviewedAt)).toThrow();
    expect(db.prepare('SELECT cycleDueAt, reviewedAt, oldInterval, newInterval, nextDueAt FROM review_logs').all())
      .toEqual([{ cycleDueAt: now, reviewedAt, oldInterval: 1, newInterval: 3, nextDueAt: result.dueAt }]);
    expect(cards.dailySummary(reviewedAt).reviewedToday).toBe(1);
  }));

  it('merges both modules in a single notice and defers a new arrival during the shared cooldown', () => inMemory((db, cards) => {
    const parcels = createParcelStore(db);
    parcels.create({ url: 'https://example.org/parcel', title: '快递', note: '', schedule: { kind: 'now' } }, now);
    cards.create(input, now);
    expect(reconcileDue(db, parcels, cards, now)).toMatchObject({ notice: { parcels: 1, cards: 1 }, pendingParcels: 1, cardCounts: { due: 1 } });
    cards.create(input, now + 1);
    expect(reconcileDue(db, parcels, cards, now + 1)).toMatchObject({ notice: { parcels: 0, cards: 0 }, cardCounts: { due: 2 } });
    expect(reconcileDue(db, parcels, cards, now + 60_000).notice).toEqual({ parcels: 0, cards: 1 });
    expect(reconcileDue(db, parcels, cards, now + 120_000).notice).toEqual({ parcels: 0, cards: 0 });
  }));
});
