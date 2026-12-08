import type { DatabaseSync } from 'node:sqlite';
import { parsePortableSettings } from '../shared/settings';
import type { PortableSettings } from '../shared/settings';

export function readPortableSettings(db: DatabaseSync): PortableSettings | undefined {
  const row = db.prepare('SELECT value FROM garden_settings WHERE id=1').get();
  if (!row) return;
  const value = parsePortableSettings(JSON.parse(String(row.value)));
  if (!value) throw new Error('Invalid stored settings');
  return value;
}

export function writePortableSettings(db: DatabaseSync, settings: PortableSettings): void {
  db.prepare('INSERT INTO garden_settings(id,value) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value')
    .run(JSON.stringify(settings));
}
