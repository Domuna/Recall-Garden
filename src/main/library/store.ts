import type { DatabaseSync } from 'node:sqlite';
import { localDay } from '../../shared/local-day';
import { libraryPageSize } from '../../shared/library';
import type { LibraryItem, LibraryPage, LibraryQuery, LibraryStats, ReviewArchive } from '../../shared/library';

const queries = {
  parcel: `SELECT 'parcel' AS kind, p.id, p.title, p.archivedAt AS date, p.url AS meta, '[]' AS tagsJson
    FROM parcels p, filters f
    WHERE p.status='archived' AND p.deletedAt IS NULL AND f.tag='' AND
      (f.term='' OR instr(lower(p.title),f.term)>0 OR instr(lower(p.url),f.term)>0 OR instr(lower(p.note),f.term)>0)`,
  card: `SELECT 'card' AS kind, k.id, k.question AS title, k.updatedAt AS date,
    (CASE WHEN paused=1 THEN '已暂停' WHEN dueAt<=f.now THEN '待复习' ELSE '飞行中' END)
      || CASE WHEN sourceTitle='' THEN '' ELSE ' · ' || sourceTitle END AS meta, k.tagsJson
    FROM knowledge_cards k, filters f
    WHERE k.deletedAt IS NULL AND (f.tag='' OR EXISTS(SELECT 1 FROM json_each(k.tagsJson) WHERE lower(value)=f.tag))
      AND (f.term='' OR instr(lower(k.question),f.term)>0 OR instr(lower(k.answer),f.term)>0
        OR instr(lower(k.excerpt),f.term)>0 OR EXISTS(SELECT 1 FROM json_each(k.tagsJson) WHERE instr(lower(value),f.term)>0))`,
  review: `SELECT 'review' AS kind, r.id, r.questionSnapshot AS title, r.reviewedAt AS date,
    CASE r.rating WHEN 'again' THEN '忘记了' WHEN 'hard' THEN '有点模糊' ELSE '记住了' END AS meta, '[]' AS tagsJson
    FROM review_logs r, filters f WHERE f.tag='' AND (f.term='' OR instr(lower(r.questionSnapshot),f.term)>0)`,
};

type LibraryRow = Omit<LibraryItem, 'tags'> & { tagsJson: string };

export function createLibraryStore(db: DatabaseSync) {
  function page(query: LibraryQuery, now: number): LibraryPage {
    const selected = query.tab === 'all' ? Object.values(queries).join(' UNION ALL ') : queries[query.tab];
    const order = query.order === 'oldest' ? 'ASC' : 'DESC';
    const rows = db.prepare(`WITH filters AS (SELECT lower(?) AS term,lower(?) AS tag,? AS now)
      ${selected} ORDER BY date ${order},kind,id LIMIT ? OFFSET ?`)
      .all(query.term, query.tag, now, libraryPageSize + 1, query.offset) as unknown as LibraryRow[];
    const tags = query.tab === 'all' || query.tab === 'card' ? db.prepare(`SELECT DISTINCT t.value AS tag
      FROM knowledge_cards k, json_each(k.tagsJson) t WHERE k.deletedAt IS NULL ORDER BY tag COLLATE NOCASE LIMIT 60`)
      .all().map((row) => String(row.tag)) : [];
    return { items: rows.slice(0, libraryPageSize).map(({ tagsJson, ...row }) => ({ ...row, tags: JSON.parse(tagsJson) as string[] })),
      hasMore: rows.length > libraryPageSize, tags };
  }

  function review(id: string): ReviewArchive | undefined {
    return db.prepare(`SELECT questionSnapshot, reviewedAt, rating, oldInterval, newInterval, nextDueAt
      FROM review_logs WHERE id=?`).get(id) as unknown as ReviewArchive | undefined;
  }

  function stats(now: number): LibraryStats {
    const interval = db.prepare('SELECT count(*) AS n FROM review_logs WHERE reviewedAt>=? AND reviewedAt<?');
    const days = Array.from({ length: 7 }, (_, index) => {
      const { day, start, end } = localDay(now, index - 6);
      return { day, count: Number(interval.get(start, end)?.n) };
    });
    const scores = { again: 0, hard: 0, good: 0 };
    for (const row of db.prepare('SELECT rating,count(*) AS n FROM review_logs GROUP BY rating').all()) {
      scores[row.rating as keyof typeof scores] = Number(row.n);
    }
    return {
      archived: Number(db.prepare("SELECT count(*) AS n FROM parcels WHERE deletedAt IS NULL AND status='archived'").get()?.n),
      cards: Number(db.prepare('SELECT count(*) AS n FROM knowledge_cards WHERE deletedAt IS NULL').get()?.n),
      reviews: scores.again + scores.hard + scores.good, today: days.at(-1)?.count ?? 0, days, scores,
    };
  }

  return { page, review, stats };
}
