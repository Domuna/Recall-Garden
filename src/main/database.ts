import { DatabaseSync } from 'node:sqlite';

export function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = run();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const versionOne = `
  CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, appliedAt INTEGER NOT NULL) STRICT;
  CREATE TABLE parcels (
    id TEXT PRIMARY KEY NOT NULL,
    url TEXT NOT NULL CHECK(length(url) BETWEEN 1 AND 8192),
    urlCanonical TEXT NOT NULL CHECK(length(urlCanonical) BETWEEN 1 AND 8192),
    title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 300),
    note TEXT NOT NULL CHECK(length(note) <= 2000),
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    dueAt INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('scheduled', 'delivered', 'reading', 'archived')),
    deliveredAt INTEGER,
    openedAt INTEGER,
    archivedAt INTEGER,
    deletedAt INTEGER,
    notifiedDueAt INTEGER,
    notificationAttemptAt INTEGER
  ) STRICT;
  CREATE INDEX parcels_due ON parcels(status, dueAt) WHERE deletedAt IS NULL;
  CREATE INDEX parcels_active_url ON parcels(urlCanonical) WHERE deletedAt IS NULL AND status <> 'archived';
  CREATE INDEX parcels_notification_attempt ON parcels(notificationAttemptAt) WHERE notificationAttemptAt IS NOT NULL;
  PRAGMA user_version = 1;
`;

const versionTwo = `
  CREATE TABLE knowledge_cards (
    id TEXT PRIMARY KEY NOT NULL,
    parcelId TEXT REFERENCES parcels(id) ON DELETE SET NULL,
    excerpt TEXT NOT NULL CHECK(length(excerpt) <= 10000),
    question TEXT NOT NULL CHECK(length(question) BETWEEN 1 AND 2000),
    answer TEXT NOT NULL CHECK(length(answer) BETWEEN 1 AND 10000),
    note TEXT NOT NULL CHECK(length(note) <= 2000),
    sourceTitle TEXT NOT NULL CHECK(length(sourceTitle) <= 300),
    sourceUrl TEXT NOT NULL CHECK(length(sourceUrl) <= 8192),
    tagsJson TEXT NOT NULL CHECK(json_valid(tagsJson) AND json_type(tagsJson) = 'array'),
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    stage INTEGER NOT NULL CHECK(stage BETWEEN 0 AND 5),
    dueAt INTEGER NOT NULL,
    cycleVersion INTEGER NOT NULL DEFAULT 0 CHECK(cycleVersion >= 0),
    paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1)),
    deletedAt INTEGER,
    notifiedDueAt INTEGER,
    notificationAttemptAt INTEGER,
    lastReviewedAt INTEGER
  ) STRICT;
  CREATE INDEX knowledge_due ON knowledge_cards(paused, dueAt, id) WHERE deletedAt IS NULL;
  CREATE INDEX knowledge_parcel ON knowledge_cards(parcelId) WHERE parcelId IS NOT NULL;
  CREATE INDEX knowledge_notification_attempt ON knowledge_cards(notificationAttemptAt)
    WHERE notificationAttemptAt IS NOT NULL;
  CREATE TABLE review_logs (
    id TEXT PRIMARY KEY NOT NULL,
    cardId TEXT NOT NULL REFERENCES knowledge_cards(id),
    cycleVersion INTEGER NOT NULL CHECK(cycleVersion >= 0),
    cycleDueAt INTEGER NOT NULL,
    questionSnapshot TEXT NOT NULL,
    reviewedAt INTEGER NOT NULL,
    rating TEXT NOT NULL CHECK(rating IN ('again','hard','good')),
    oldStage INTEGER NOT NULL CHECK(oldStage BETWEEN 0 AND 5),
    newStage INTEGER NOT NULL CHECK(newStage BETWEEN 0 AND 5),
    oldInterval INTEGER NOT NULL CHECK(oldInterval IN (1,3,7,14,30,60)),
    newInterval INTEGER NOT NULL CHECK(newInterval IN (1,3,7,14,30,60)),
    nextDueAt INTEGER NOT NULL,
    UNIQUE(cardId, cycleVersion)
  ) STRICT;
  CREATE INDEX review_card_time ON review_logs(cardId, reviewedAt);
  CREATE INDEX review_time ON review_logs(reviewedAt);
  PRAGMA user_version = 2;
`;

const versionThree = `
  CREATE TABLE garden_settings (
    id INTEGER PRIMARY KEY CHECK(id=1),
    value TEXT NOT NULL CHECK(json_valid(value) AND json_type(value)='object')
  ) STRICT;
  CREATE INDEX parcels_archive_time ON parcels(archivedAt,id) WHERE status='archived' AND deletedAt IS NULL;
  CREATE INDEX knowledge_archive_time ON knowledge_cards(updatedAt,id) WHERE deletedAt IS NULL;
  PRAGMA user_version = 3;
`;
const migrations: readonly string[] = [versionOne, versionTwo, versionThree];

export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON');
    transaction(db, () => {
      const installed = db.prepare('PRAGMA user_version').get()?.user_version;
      if (typeof installed !== 'number' || installed < 0 || installed > migrations.length) {
        throw new Error('Unsupported local database version');
      }
      for (const [index, sql] of migrations.entries()) {
        if (index < installed) continue;
        db.exec(sql);
        db.prepare('INSERT INTO schema_migrations(version, appliedAt) VALUES (?, ?)').run(index + 1, Date.now());
      }
    });
    db.exec('PRAGMA journal_mode = WAL');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
