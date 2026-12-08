import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import electron from 'electron';

const mode = process.argv[2] ?? 'dev';
if (mode !== 'dev' && mode !== 'packaged') throw new Error('Use dev or packaged');

const root = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const directory = await mkdtemp(join(tmpdir(), 'recall-garden-p00-'));
try {
  const executable = mode === 'packaged'
    ? join(root, 'out', version, 'Recall Garden-win32-x64', 'Recall Garden.exe')
    : electron;
  const args = mode === 'dev' ? [join(root, 'dist')] : [];
  for (const phase of ['write', 'read']) {
    const run = spawnSync(executable, [
      ...args, `--sqlite-smoke=${phase}`, `--sqlite-token=${basename(directory)}`,
    ], { encoding: 'utf8', timeout: 30_000, windowsHide: true });
    if (run.stdout) process.stdout.write(run.stdout);
    if (run.stderr) process.stderr.write(run.stderr);
    const expected = `packaged=${mode === 'packaged'}`;
    if (run.error || run.status !== 0 || !run.stdout?.includes(expected)) {
      throw run.error ?? new Error(`SQLite ${phase} failed (exit ${run.status}, expected ${expected})`);
    }
  }
} finally {
  await rm(directory, { recursive: true, force: true, maxRetries: 3 });
}
