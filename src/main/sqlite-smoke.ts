import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { createParcelStore } from './parcels/store';
import { openDatabase } from './database';
import { createCardStore } from './cards/store';

export async function runSqliteSmoke(mode: string, token: string | undefined): Promise<void> {
  if (!/^(write|read)$/.test(mode) || !token || !/^recall-garden-p00-[a-zA-Z0-9]{6}$/.test(token)) {
    throw new Error('Invalid SQLite smoke-test arguments');
  }
  const directory = join(app.getPath('temp'), token);
  if (!existsSync(directory)) throw new Error('Run the SQLite smoke test through npm');
  const profile = join(directory, 'electron-profile');
  mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
  await app.whenReady();

  const { DatabaseSync } = await import('node:sqlite');
  const writing = mode === 'write';
  const db = new DatabaseSync(join(directory, 'probe.sqlite'), { readOnly: !writing });
  let version: unknown;
  try {
    if (writing) {
      db.exec('BEGIN; CREATE TABLE probe (id INTEGER PRIMARY KEY, value TEXT NOT NULL) STRICT');
      db.prepare('INSERT INTO probe (id, value) VALUES (?, ?)').run(1, 'phase-00');
      db.exec('COMMIT');
    }
    if (db.prepare('SELECT value FROM probe WHERE id = ?').get(1)?.value !== 'phase-00') {
      throw new Error('SQLite smoke value mismatch');
    }
    version = db.prepare('SELECT sqlite_version() AS version').get()?.version;
  } finally {
    db.close();
  }
  const garden = openDatabase(join(directory, 'parcel-probe.sqlite'));
  const parcels = createParcelStore(garden);
  const cards = createCardStore(garden);
  try {
    if (writing) parcels.create({ url: 'https://example.org/parcel-probe', title: 'Parcel probe', note: '', schedule: { kind: 'now' } }, Date.now());
    const entries = parcels.list();
    if (entries.length !== 1 || entries[0]?.title !== 'Parcel probe' || parcels.countDue() !== 1) {
      throw new Error('Parcel persistence probe mismatch');
    }
    console.info(`[phase02] Parcel SQLite ${mode} PASS (packaged=${app.isPackaged})`);
    if (writing) {
      const now = Date.now();
      cards.create({ question: 'Knowledge probe', answer: 'Recall', excerpt: '', note: '', tags: [],
        sourceTitle: '', sourceUrl: '', parcelId: null, firstReturn: 0 }, now);
      const cycle = cards.nextDue(now);
      if (!cycle) throw new Error('SQLite knowledge probe found no review cycle');
      cards.score(cycle, 'good', now);
    }
    const item = cards.query({ term: '', filter: 'all', offset: 0 }, Date.now()).items[0];
    const review = garden.prepare('SELECT rating,newInterval,nextDueAt FROM review_logs').get();
    if (!item || item.question !== 'Knowledge probe' || item.stage !== 1 || review?.rating !== 'good'
      || review.newInterval !== 3 || review.nextDueAt !== item.dueAt) {
      throw new Error('Knowledge persistence probe mismatch');
    }
    console.info(`[phase03] Knowledge SQLite ${mode} PASS (packaged=${app.isPackaged})`);
  } finally {
    garden.close();
  }
  console.info(`[phase00] SQLite ${mode} PASS (Electron ${process.versions.electron}, Node ${process.versions.node}, SQLite ${version}, packaged=${app.isPackaged})`);
}
