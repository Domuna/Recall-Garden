import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase, transaction } from '../database';
import { notificationWindowOpen } from '../scheduler';
import { normalizeWebLink } from '../../shared/parcels';
import type { Parcel, ParcelCommand, ParcelCreate, ParcelCreated } from '../../shared/parcels';
import { resolveParcelSchedule } from '../../shared/parcel-time';
import type { ParcelSchedule } from '../../shared/parcel-time';

const columns = 'id, url, title, note, createdAt, updatedAt, dueAt, status, deliveredAt, openedAt, archivedAt';
export const parcelUndoMs = 10_000;

export class ParcelRuleError extends Error {
  constructor(readonly code: 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT', message: string) { super(message); }
}

function dueTime(schedule: ParcelSchedule, now: number): number {
  const time = resolveParcelSchedule(schedule, now);
  if (!time.ok) throw new ParcelRuleError('VALIDATION', time.message);
  return time.dueAt;
}

function conflict(message: string): never { throw new ParcelRuleError('CONFLICT', message); }

export function openParcelStore(path: string) {
  const db = openDatabase(path);
  return { ...createParcelStore(db), close: () => db.close() };
}

export function createParcelStore(db: DatabaseSync) {
  function get(id: string): Parcel {
    const row = db.prepare(`SELECT ${columns} FROM parcels WHERE id = ? AND deletedAt IS NULL`).get(id);
    if (!row) throw new ParcelRuleError('NOT_FOUND', '找不到这件快递，请刷新列表。');
    return row as unknown as Parcel;
  }

  function list(): Parcel[] {
    return db.prepare(`SELECT ${columns} FROM parcels WHERE deletedAt IS NULL ORDER BY dueAt, createdAt, id`).all() as unknown as Parcel[];
  }

  function countDue(): number {
    return Number(db.prepare("SELECT count(*) AS count FROM parcels WHERE status = 'delivered' AND deletedAt IS NULL").get()?.count ?? 0);
  }

  function create(input: ParcelCreate, now: number): ParcelCreated {
    const link = normalizeWebLink(input.url);
    if (!link) throw new ParcelRuleError('VALIDATION', '请输入有效的 HTTP 或 HTTPS 网页链接。');
    const dueAt = dueTime(input.schedule, now);
    return transaction(db, () => {
      const duplicate = db.prepare(`SELECT ${columns} FROM parcels WHERE urlCanonical = ?
        AND deletedAt IS NULL AND status <> 'archived' ORDER BY createdAt, id LIMIT 1`).get(link.href);
      if (duplicate && duplicate.id !== input.confirmedDuplicateId) return { outcome: 'duplicate', parcel: duplicate as unknown as Parcel };
      const id = randomUUID();
      const immediate = dueAt <= now;
      db.prepare(`INSERT INTO parcels(id,url,urlCanonical,title,note,createdAt,updatedAt,dueAt,status,deliveredAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, link.original, link.href, input.title || link.hostname.slice(0, 300),
        input.note, now, now, dueAt, immediate ? 'delivered' : 'scheduled', immediate ? now : null);
      return { outcome: 'created', parcel: get(id) };
    });
  }

  function change(command: ParcelCommand, now: number): void {
    transaction(db, () => {
      const { action, id } = command;
      if (action === 'undoRemove') {
        const deleted = db.prepare('UPDATE parcels SET deletedAt = NULL, updatedAt = ? WHERE id = ? AND deletedAt BETWEEN ? AND ?')
          .run(now, id, now - parcelUndoMs, now);
        if (!deleted.changes) conflict('撤销时限已结束，或快递已恢复。');
        return;
      }
      const current = get(id);
      switch (action) {
        case 'edit': {
          const title = command.title || normalizeWebLink(current.url)?.hostname.slice(0, 300) || current.title;
          if (!command.schedule) {
            db.prepare('UPDATE parcels SET title = ?, note = ?, updatedAt = ? WHERE id = ?').run(title, command.note, now, id);
            return;
          }
          if (current.status === 'archived') conflict('请先将这件快递设为重新阅读。');
          const dueAt = dueTime(command.schedule, now);
          const delivered = dueAt <= now;
          db.prepare(`UPDATE parcels SET title = ?, note = ?, updatedAt = ?, notifiedDueAt = NULL,
            dueAt = ?, status = ?, deliveredAt = ?, openedAt = NULL, archivedAt = NULL WHERE id = ?`)
            .run(title, command.note, now, dueAt, delivered ? 'delivered' : 'scheduled', delivered ? now : null, id);
          return;
        }
        case 'archive':
          if (current.status !== 'reading') conflict('只有阅读中的快递可以归档。');
          db.prepare("UPDATE parcels SET status = 'archived', archivedAt = ?, updatedAt = ? WHERE id = ?").run(now, now, id);
          return;
        case 'reread':
          if (current.status !== 'archived') conflict('只有已归档的快递可以重新阅读。');
          db.prepare(`UPDATE parcels SET status = 'delivered', dueAt = ?, deliveredAt = ?, openedAt = NULL,
            archivedAt = NULL, notifiedDueAt = ?, updatedAt = ? WHERE id = ?`).run(now, now, now, now, id);
          return;
        case 'remove':
          db.prepare('UPDATE parcels SET deletedAt = ?, updatedAt = ? WHERE id = ?').run(now, now, id);
          return;
        case 'open':
          conflict('打开网页需先由系统浏览器接受请求。');
      }
    });
  }

  function finishOpen(parcel: Parcel, now: number): void {
    transaction(db, () => {
      const latest = get(parcel.id);
      if (latest.dueAt !== parcel.dueAt || latest.status === 'archived') conflict('快递已被更新，请刷新列表。');
      if (latest.status === 'reading') return;
      db.prepare(`UPDATE parcels SET status = 'reading', deliveredAt = COALESCE(deliveredAt, ?), openedAt = ?,
        notifiedDueAt = dueAt, updatedAt = ? WHERE id = ?`).run(now, now, now, parcel.id);
    });
  }

  function deliver(now: number): number {
    return Number(db.prepare(`UPDATE parcels SET status = 'delivered', deliveredAt = ?, updatedAt = ?
      WHERE deletedAt IS NULL AND status = 'scheduled' AND dueAt <= ?`).run(now, now, now).changes);
  }

  function claimNotifications(now: number, attempt = true): number {
    return Number(db.prepare(`UPDATE parcels SET notifiedDueAt = dueAt,
      notificationAttemptAt = CASE WHEN ? THEN ? ELSE notificationAttemptAt END
      WHERE status = 'delivered' AND deletedAt IS NULL AND dueAt <= ?
      AND (notifiedDueAt IS NULL OR notifiedDueAt <> dueAt)`).run(attempt ? 1 : 0, now, now).changes);
  }

  function reconcile(now: number): { arrived: number; notify: number } {
    return transaction(db, () => {
      const arrived = deliver(now);
      return { arrived, notify: notificationWindowOpen(db, now) ? claimNotifications(now) : 0 };
    });
  }

  return { get, list, countDue, create, change, finishOpen, reconcile, deliver, claimNotifications };
}
