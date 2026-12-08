import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { cardPageSize } from '../../shared/cards';
import type { CardCommand, CardCounts, CardInput, CardQuery, CardSource, CardSummary, KnowledgeCard } from '../../shared/cards';
import { initialReview, nextReview, reviewIntervals } from '../../shared/review';
import type { Rating, ReviewStage } from '../../shared/review';
import { transaction } from '../database';
import { localDay } from '../../shared/local-day';

export const cardUndoMs = 10_000;

export class CardRuleError extends Error {
  constructor(readonly code: 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT', message: string) { super(message); }
}

interface SummaryRow {
  id: string; question: string; sourceTitle: string; tagsJson: string;
  stage: ReviewStage; dueAt: number; paused: 0 | 1;
}
interface CardRow extends SummaryRow {
  parcelId: string | null; sourceUrl: string; excerpt: string; answer: string; note: string;
  createdAt: number; updatedAt: number; lastReviewedAt: number | null; cycleVersion: number;
}
export interface CardCycle { id: string; dueAt: number; cycleVersion: number }

const summaryColumns = 'id, question, sourceTitle, tagsJson, stage, dueAt, paused';
const fullColumns = summaryColumns + ', parcelId, sourceUrl, excerpt, answer, note, createdAt, updatedAt, lastReviewedAt, cycleVersion';
const filters = { all: '1', flying: 'paused=0 AND dueAt>?', due: 'paused=0 AND dueAt<=?', paused: 'paused=1' } as const;

function conflict(message: string): never { throw new CardRuleError('CONFLICT', message); }

function summary(row: SummaryRow, now: number): CardSummary {
  return { id: row.id, question: row.question, sourceTitle: row.sourceTitle, tags: JSON.parse(row.tagsJson) as string[],
    stage: row.stage, dueAt: row.dueAt, status: row.paused ? 'paused' : row.dueAt <= now ? 'due' : 'flying' };
}

export function createCardStore(db: DatabaseSync) {
  function getRow(id: string): CardRow {
    const row = db.prepare(`SELECT ${fullColumns} FROM knowledge_cards WHERE id=? AND deletedAt IS NULL`).get(id);
    if (!row) throw new CardRuleError('NOT_FOUND', '找不到这张知识卡片，请刷新列表。');
    return row as unknown as CardRow;
  }

  function get(id: string, now: number): KnowledgeCard {
    const row = getRow(id);
    const { parcelId, sourceUrl, excerpt, answer, note, createdAt, updatedAt, lastReviewedAt } = row;
    return { ...summary(row, now), parcelId, sourceUrl, excerpt, answer, note, createdAt, updatedAt, lastReviewedAt };
  }

  function counts(now: number): CardCounts {
    return db.prepare(`SELECT count(*) AS total,
      count(*) FILTER (WHERE paused=0 AND dueAt>?) AS flying,
      count(*) FILTER (WHERE paused=0 AND dueAt<=?) AS due,
      count(*) FILTER (WHERE paused=1) AS paused
      FROM knowledge_cards WHERE deletedAt IS NULL`).get(now, now) as unknown as CardCounts;
  }

  function query(input: CardQuery, now: number) {
    const bindings: (number | string)[] = input.filter === 'due' || input.filter === 'flying' ? [now] : [];
    let search = '';
    if (input.term) {
      search = `AND (instr(lower(question),lower(?))>0 OR instr(lower(answer),lower(?))>0
        OR instr(lower(excerpt),lower(?))>0 OR EXISTS (SELECT 1 FROM json_each(tagsJson) WHERE instr(lower(value),lower(?))>0))`;
      bindings.push(input.term, input.term, input.term, input.term);
    }
    const rows = db.prepare(`SELECT ${summaryColumns} FROM knowledge_cards WHERE deletedAt IS NULL AND ${filters[input.filter]} ${search}
      ORDER BY dueAt,id LIMIT ? OFFSET ?`).all(...bindings, cardPageSize + 1, input.offset) as unknown as SummaryRow[];
    return { items: rows.slice(0, cardPageSize).map((row) => summary(row, now)), hasMore: rows.length > cardPageSize };
  }

  function dailySummary(now: number) {
    const { start, end } = localDay(now);
    const reviewedToday = db.prepare('SELECT count(*) AS count FROM review_logs WHERE reviewedAt>=? AND reviewedAt<?')
      .get(start, end)?.count as number;
    const nextDueAt = db.prepare('SELECT min(dueAt) AS dueAt FROM knowledge_cards WHERE deletedAt IS NULL AND paused=0 AND dueAt>?')
      .get(now)?.dueAt as number | null;
    return { reviewedToday, nextDueAt };
  }

  function source(parcelId: string): CardSource {
    const row = db.prepare(`SELECT title AS sourceTitle, url AS sourceUrl FROM parcels
      WHERE id=? AND deletedAt IS NULL AND status IN ('reading','archived')`).get(parcelId);
    if (!row) throw new CardRuleError('NOT_FOUND', '请从阅读中或已归档的快递创建卡片。');
    return { parcelId, sourceTitle: row.sourceTitle as string, sourceUrl: row.sourceUrl as string };
  }

  function create(input: CardInput, now: number): KnowledgeCard {
    return transaction(db, () => {
      const id = randomUUID();
      const { stage, dueAt } = initialReview(input.firstReturn, now);
      const origin = input.parcelId ? source(input.parcelId) : input;
      db.prepare(`INSERT INTO knowledge_cards(id, parcelId, excerpt, question, answer, note, sourceTitle, sourceUrl,
        tagsJson, createdAt, updatedAt, stage, dueAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, input.parcelId, input.excerpt, input.question, input.answer, input.note, origin.sourceTitle,
          origin.sourceUrl, JSON.stringify(input.tags), now, now, stage, dueAt);
      return get(id, now);
    });
  }

  function change(command: Exclude<CardCommand, { action: 'openSource' }>, now: number): void {
    transaction(db, () => {
      const { action, id } = command;
      if (action === 'undoRemove') {
        const result = db.prepare('UPDATE knowledge_cards SET deletedAt=NULL, updatedAt=? WHERE id=? AND deletedAt BETWEEN ? AND ?')
          .run(now, id, now - cardUndoMs, now);
        if (!result.changes) conflict('撤销时限已结束，或卡片已恢复。');
        return;
      }
      const current = getRow(id);
      switch (action) {
        case 'edit': {
          const { excerpt, question, answer, note, sourceTitle, sourceUrl, tags } = command.text;
          db.prepare(`UPDATE knowledge_cards SET excerpt=?, question=?, answer=?, note=?, sourceTitle=?, sourceUrl=?,
            tagsJson=?, updatedAt=? WHERE id=?`).run(excerpt, question, answer, note,
            current.parcelId ? current.sourceTitle : sourceTitle, current.parcelId ? current.sourceUrl : sourceUrl, JSON.stringify(tags), now, id);
          return;
        }
        case 'reset': {
          const { stage, dueAt } = initialReview(command.firstReturn, now);
          db.prepare(`UPDATE knowledge_cards SET stage=?, dueAt=?, cycleVersion=cycleVersion+1, notifiedDueAt=NULL,
            updatedAt=? WHERE id=?`).run(stage, dueAt, now, id);
          return;
        }
        case 'pause':
          db.prepare('UPDATE knowledge_cards SET paused=1, cycleVersion=cycleVersion+1, updatedAt=? WHERE id=? AND paused=0')
            .run(now, id);
          return;
        case 'resume':
          db.prepare('UPDATE knowledge_cards SET paused=0, updatedAt=? WHERE id=? AND paused=1').run(now, id);
          return;
        case 'remove':
          db.prepare('UPDATE knowledge_cards SET deletedAt=?, cycleVersion=cycleVersion+1, updatedAt=? WHERE id=?').run(now, now, id);
      }
    });
  }

  function nextDue(now: number): CardRow | undefined {
    return db.prepare(`SELECT ${fullColumns} FROM knowledge_cards WHERE deletedAt IS NULL
      AND paused=0 AND dueAt<=? ORDER BY dueAt,id LIMIT 1`).get(now) as unknown as CardRow | undefined;
  }

  function reviewable(cycle: CardCycle, now: number): CardRow {
    const row = getRow(cycle.id);
    if (row.paused || row.dueAt > now || row.dueAt !== cycle.dueAt || row.cycleVersion !== cycle.cycleVersion) {
      conflict('这轮复习已经更新，请返回列表重新开始。');
    }
    return row;
  }

  function score(cycle: CardCycle, rating: Rating, now: number) {
    return transaction(db, () => {
      const row = reviewable(cycle, now);
      const next = nextReview(row.stage, rating, now);
      db.prepare(`INSERT INTO review_logs(id, cardId, cycleVersion, cycleDueAt, questionSnapshot, reviewedAt,
        rating, oldStage, newStage, oldInterval, newInterval, nextDueAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(randomUUID(), row.id, row.cycleVersion, row.dueAt, row.question, now, rating,
          row.stage, next.stage, reviewIntervals[row.stage], next.interval, next.dueAt);
      db.prepare(`UPDATE knowledge_cards SET stage=?, dueAt=?, lastReviewedAt=?, updatedAt=?,
        cycleVersion=cycleVersion+1, notifiedDueAt=NULL WHERE id=?`).run(next.stage, next.dueAt, now, now, row.id);
      return next;
    });
  }

  function claimNotifications(now: number, attempt = true): number {
    return Number(db.prepare(`UPDATE knowledge_cards SET notifiedDueAt=dueAt,
      notificationAttemptAt=CASE WHEN ? THEN ? ELSE notificationAttemptAt END
      WHERE deletedAt IS NULL AND paused=0 AND dueAt<=? AND (notifiedDueAt IS NULL OR notifiedDueAt<>dueAt)`)
      .run(attempt ? 1 : 0, now, now).changes);
  }

  return { create, get, source, counts, query, dailySummary, change, nextDue, reviewable, score, claimNotifications };
}
