import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openParcelStore, parcelUndoMs } from '../src/main/parcels/store';
import { formatUtcOffset, resolveParcelSchedule } from '../src/shared/parcel-time';
import { linkFromText, normalizeWebLink, parseParcelCommand, parseParcelCreate } from '../src/shared/parcels';
import type { ParcelCreate } from '../src/shared/parcels';

const now = new Date(2026, 11, 7, 12).getTime();
const input: ParcelCreate = { url: 'https://example.org/read?part=1#start', title: '', note: '示例', schedule: { kind: 'now' } };

function inMemory(test: (db: ReturnType<typeof openParcelStore>) => void): void {
  const db = openParcelStore(':memory:');
  try { test(db); } finally { db.close(); }
}

describe('parcel URLs and creation payloads', () => {
  it('keeps the original URL and canonicalizes using URL without dropping query or fragment', () => {
    expect(normalizeWebLink(' HTTPS://EXAMPLE.org:443/read?part=1#start ')).toEqual({
      original: 'HTTPS://EXAMPLE.org:443/read?part=1#start', href: 'https://example.org/read?part=1#start', hostname: 'example.org',
    });
  });
  it.each(['', 'file:///C:/Test.txt', 'javascript:alert(0)', 'data:text/plain,hello', 'https://a:b@example.org', 'https://@example.org',
    'https://example.org\\wrong', 'https://example.org/with space', 'https://'])('rejects invalid or unsafe URL %s', (url) => {
    expect(normalizeWebLink(url)).toBeUndefined();
  });
  it('recognizes one URL in copied text, and handles multiple links without guessing', () => {
    expect(linkFromText('请阅读 https://example.org/read?part=1#start。')).toBe(input.url);
    expect(linkFromText('https://example.org/a 和 https://example.org/b')).toBeUndefined();
    expect(linkFromText('file:///not-a-web-page')).toBeUndefined();
    expect(linkFromText('x'.repeat(16_385))).toBeUndefined();
  });
  it('rejects oversized, wrong-shaped, and out-of-scope responses before storage', () => {
    expect(parseParcelCreate({ ...input, url: 'https://example.org/' + 'x'.repeat(8193) })).toBeUndefined();
    expect(parseParcelCreate({ ...input, title: 'x'.repeat(301) })).toBeUndefined();
    expect(parseParcelCreate({ ...input, note: 'x'.repeat(2001) })).toBeUndefined();
    expect(parseParcelCreate({ ...input, schedule: { kind: 'custom', local: {}, offsetMinutes: 0 } })).toBeUndefined();
    expect(parseParcelCommand({ action: 'shell', id: 'a' })).toBeUndefined();
    expect(parseParcelCreate(input)?.url).toBe(input.url);
  });
});

describe('parcel scheduling', () => {
  it('uses local calendar fields for the fixed presets and declines an elapsed tonight', () => {
    expect(resolveParcelSchedule({ kind: 'now' }, now)).toEqual({ ok: true, dueAt: now });
    expect(resolveParcelSchedule({ kind: 'tonight' }, now)).toEqual({ ok: true, dueAt: new Date(2026, 11, 7, 20).getTime() });
    expect(resolveParcelSchedule({ kind: 'tonight' }, new Date(2026, 11, 7, 20).getTime()).ok).toBe(false);
    expect(resolveParcelSchedule({ kind: 'tomorrow' }, now)).toEqual({ ok: true, dueAt: new Date(2026, 11, 8, 9).getTime() });
    expect(resolveParcelSchedule({ kind: 'weekend' }, new Date(2026, 11, 12, 8).getTime())).toEqual({ ok: true, dueAt: new Date(2026, 11, 12, 9).getTime() });
    expect(resolveParcelSchedule({ kind: 'weekend' }, new Date(2026, 11, 12, 9).getTime())).toEqual({ ok: true, dueAt: new Date(2026, 11, 19, 9).getTime() });
  });
  it('rejects invalid and past local times and accepts seconds', () => {
    expect(resolveParcelSchedule({ kind: 'custom', local: '2026-02-30T12:00' }, now).ok).toBe(false);
    expect(resolveParcelSchedule({ kind: 'custom', local: '2026-12-07T11:59' }, now).ok).toBe(false);
    expect(resolveParcelSchedule({ kind: 'custom', local: '2026-12-07T12:00:01' }, now)).toEqual({ ok: true, dueAt: now + 1000 });
  });
  it('rejects DST gaps and requires selection for repeated clock times', () => {
    const old = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      const start = Date.UTC(2026, 0, 1);
      expect(resolveParcelSchedule({ kind: 'custom', local: '2026-03-08T02:30' }, start).ok).toBe(false);
      const repeated = resolveParcelSchedule({ kind: 'custom', local: '2026-11-01T01:30' }, start);
      expect(repeated).toMatchObject({ ok: false, choices: [{ offsetMinutes: -240 }, { offsetMinutes: -300 }] });
      expect(resolveParcelSchedule({ kind: 'custom', local: '2026-11-01T01:30', offsetMinutes: -300 }, start))
        .toEqual({ ok: true, dueAt: Date.UTC(2026, 10, 1, 6, 30) });
      expect(formatUtcOffset(-300)).toBe('UTC−05:00');
    } finally {
      if (old === undefined) delete process.env.TZ;
      else process.env.TZ = old;
    }
  });
});

describe('SQLite parcel data and delivery cycles', () => {
  it('uses an empty database, groups a delivery burst, and de-duplicates repeated scans', () => inMemory((db) => {
    expect(db.list()).toEqual([]);
    const first = db.create({ ...input, schedule: { kind: 'tomorrow' } }, now).parcel;
    const second = db.create({ ...input, url: 'https://example.org/second', schedule: { kind: 'tomorrow' } }, now).parcel;
    expect(first.status).toBe('scheduled');
    expect(first.title).toBe('example.org');
    expect(db.reconcile(first.dueAt - 1)).toEqual({ arrived: 0, notify: 0 });
    expect(db.reconcile(first.dueAt)).toEqual({ arrived: 2, notify: 2 });
    expect(db.get(second.id)).toMatchObject({ status: 'delivered', deliveredAt: first.dueAt });
    expect(db.countDue()).toBe(2);
    expect(db.reconcile(first.dueAt + 1)).toEqual({ arrived: 0, notify: 0 });
  }));

  it('requires confirmation for duplicate canonical URLs and allows archived links', () => inMemory((db) => {
    const first = db.create(input, now).parcel;
    expect(db.create({ ...input, url: 'HTTPS://EXAMPLE.ORG:443/read?part=1#start' }, now).outcome).toBe('duplicate');
    expect(db.create({ ...input, confirmedDuplicateId: first.id }, now + 1).outcome).toBe('created');
    expect(db.create({ ...input, url: 'https://example.org/read?part=2#start' }, now).outcome).toBe('created');
    for (const parcel of db.list()) {
      db.finishOpen(parcel, now + 2);
      db.change({ id: parcel.id, action: 'archive' }, now + 3);
    }
    expect(db.create(input, now + 4).outcome).toBe('created');
  }));

  it('supports early open, notes-only edits, rescheduling, archive, reread and deletion/undo', () => inMemory((db) => {
    const item = db.create({ ...input, schedule: { kind: 'tomorrow' } }, now).parcel;
    expect(() => db.change({ id: item.id, action: 'archive' }, now)).toThrow();
    db.finishOpen(item, now + 1);
    expect(db.get(item.id)).toMatchObject({ status: 'reading', openedAt: now + 1, deliveredAt: now + 1 });
    db.change({ id: item.id, action: 'edit', title: '新标题', note: '新备注', schedule: null }, now + 2);
    expect(db.get(item.id)).toMatchObject({ status: 'reading', title: '新标题', note: '新备注' });
    db.change({ id: item.id, action: 'edit', title: '', note: '', schedule: { kind: 'tomorrow' } }, now + 5);
    expect(db.get(item.id)).toMatchObject({ status: 'scheduled', openedAt: null, deliveredAt: null });
    expect(db.reconcile(item.dueAt)).toEqual({ arrived: 1, notify: 1 });
    db.finishOpen(db.get(item.id), item.dueAt);
    db.change({ id: item.id, action: 'archive' }, item.dueAt);
    expect(db.get(item.id)).toMatchObject({ status: 'archived', archivedAt: item.dueAt });
    db.change({ id: item.id, action: 'reread' }, item.dueAt + 1);
    expect(db.get(item.id)).toMatchObject({ status: 'delivered', archivedAt: null });
    db.change({ id: item.id, action: 'remove' }, item.dueAt + 2);
    expect(db.list()).toEqual([]);
    db.change({ id: item.id, action: 'undoRemove' }, item.dueAt + 3);
    expect(db.countDue()).toBe(1);
    db.change({ id: item.id, action: 'remove' }, item.dueAt + 4);
    expect(() => db.change({ id: item.id, action: 'undoRemove' }, item.dueAt + 5 + parcelUndoMs)).toThrow();
  }));

  it('delivers during notification cooldown and produces one later aggregate', () => inMemory((db) => {
    db.create(input, now);
    expect(db.reconcile(now)).toEqual({ arrived: 0, notify: 1 });
    db.create({ ...input, url: 'https://example.org/other' }, now + 1000);
    expect(db.reconcile(now + 1000)).toEqual({ arrived: 0, notify: 0 });
    expect(db.countDue()).toBe(2);
    expect(db.reconcile(now + 60_000).notify).toBe(1);
    expect(db.reconcile(now + 61_000).notify).toBe(0);
  }));

  it('restores data after a closed interval, scans overdue work and persists notification deduplication', () => {
    const root = mkdtempSync(join(tmpdir(), 'recall-garden-parcels-unit-'));
    const file = join(root, 'test.sqlite');
    try {
      const initial = openParcelStore(file);
      const item = initial.create({ ...input, schedule: { kind: 'tomorrow' } }, now).parcel;
      initial.close();
      const reopened = openParcelStore(file);
      expect(reopened.get(item.id)).toEqual(item);
      expect(reopened.reconcile(item.dueAt + 5000)).toEqual({ arrived: 1, notify: 1 });
      reopened.close();
      const second = openParcelStore(file);
      expect(second.get(item.id).status).toBe('delivered');
      expect(second.reconcile(item.dueAt + 70_000)).toEqual({ arrived: 0, notify: 0 });
      second.close();
      const sql = new DatabaseSync(file, { readOnly: true });
      try { expect(sql.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(({ version }) => version)).toEqual([1, 2, 3]); }
      finally { sql.close(); }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
