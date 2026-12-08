import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const evidence = resolve(import.meta.dirname, '../../out/release-evidence');
const mode = process.argv[2];
const source = join(evidence, 'source-profile');
const destination = join(evidence, 'restore-profile');
const installed = join(evidence, 'install-profile');
const database = join(mode === 'seed' ? source : mode?.endsWith('-install') ? installed : destination, 'recall-garden.sqlite');
const seeding = mode === 'seed' || mode === 'seed-install';
assert(existsSync(database), 'Launch the packaged app with the isolated fixture profile first');
const db = new DatabaseSync(database, { readOnly: !seeding });
const parcel = 'e0000000-0000-4000-8000-000000000001';
const card = 'e0000000-0000-4000-8000-000000000002';
const review = 'e0000000-0000-4000-8000-000000000003';
const selectCounts = (snapshot) => [snapshot.parcels.length, snapshot.cards.length, snapshot.reviews.length];
try {
  if (seeding) {
    const now = Date.now() - 60000;
    const due = now + 3 * 86400000;
    const url = 'https://example.org/phase06';
    const settings = { parcelAlerts: false, cardAlerts: false, dailyGoal: 7, pondMode: 'plain', startHidden: false,
      size: 'large', theme: 'night', animations: false };
    db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
    db.prepare(`INSERT INTO parcels (id,url,urlCanonical,title,note,createdAt,updatedAt,dueAt,status,deliveredAt,openedAt,archivedAt)
      VALUES (?,?,?,?,?,?,?,?,'archived',?,?,?)`).run(parcel,url,url,'候选版验收 · 阅读档案','测试用 “纸张”\n& 星光',now,now,now,now,now,now);
    db.prepare(`INSERT INTO knowledge_cards (id,parcelId,excerpt,question,answer,note,sourceTitle,sourceUrl,tagsJson,createdAt,updatedAt,
      stage,dueAt,cycleVersion,lastReviewedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,1,?)`)
      .run(card,parcel,'原文摘录','像素风为何使用整数边缘？','减少边缘插值。','测试资料','候选版验收 · 阅读档案',url,'["像素"]',now,now,due,now);
    db.prepare(`INSERT INTO review_logs (id,cardId,cycleVersion,cycleDueAt,questionSnapshot,reviewedAt,rating,oldStage,
      newStage,oldInterval,newInterval,nextDueAt) VALUES (?,?,0,?,?,?,'good',0,1,1,3,?)`)
      .run(review,card,now,'像素风为何使用整数边缘？',now,due);
    db.prepare('INSERT INTO garden_settings VALUES (1,?)').run(JSON.stringify(settings));
    db.exec('COMMIT');
    console.log('Isolated Phase 06 fixture seeded');
  } else {
    const actual = ['parcels', 'knowledge_cards', 'review_logs'].map((table) => Object.values(db.prepare(`SELECT count(*) FROM ${table}`).get())[0]);
    assert.deepEqual(actual, mode === 'restored' || mode === 'check-install' ? [1, 1, 1] : [0, 0, 0]);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    if (mode === 'restored') {
      const exported = JSON.parse(readFileSync(join(evidence, 'native-backup.json'), 'utf8'));
      assert.equal(exported.schemaVersion, 1);
      assert.deepEqual(selectCounts(exported), [1, 1, 1]);
      assert.match(exported.parcels[0].note, /“纸张”\n& 星光/u);
      assert.equal(db.prepare('SELECT parcelId FROM knowledge_cards').get().parcelId, parcel);
      assert.equal(db.prepare('SELECT cardId FROM review_logs').get().cardId, card);
      assert.deepEqual(JSON.parse(db.prepare('SELECT value FROM garden_settings WHERE id=1').get().value), exported.settings);
      const recovery = join(destination, 'recovery');
      const backups = readdirSync(recovery).filter((name) => name.startsWith('before-restore-'));
      assert.equal(backups.length, 1);
      assert.deepEqual(selectCounts(JSON.parse(readFileSync(join(recovery, backups[0]), 'utf8'))), [0, 0, 0]);
    } else if (mode === 'cancelled') {
      assert(!existsSync(join(destination, 'recovery')));
    } else {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
      assert.equal(db.prepare('SELECT parcelId FROM knowledge_cards').get().parcelId, parcel);
      assert.equal(db.prepare('SELECT cardId FROM review_logs').get().cardId, card);
      assert.equal(JSON.parse(db.prepare('SELECT value FROM garden_settings WHERE id=1').get().value).dailyGoal, 7);
    }
    console.log(`Native Phase 06 backup ${mode} PASS ${JSON.stringify(actual)}`);
  }
} finally { db.close(); }
