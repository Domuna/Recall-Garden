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
INSERT INTO schema_migrations(version, appliedAt) VALUES (1, 1700000000000);
INSERT INTO parcels(id,url,urlCanonical,title,note,createdAt,updatedAt,dueAt,status,deliveredAt,openedAt,archivedAt)
  VALUES('11111111-1111-4111-8111-111111111111','https://example.org/garden?chapter=2','https://example.org/garden?chapter=2',
    '本地知识库整理笔记','Phase 02 测试资料',1700000000000,1700000003000,1700000005000,'archived',1700000001000,1700000002000,1700000003000);
