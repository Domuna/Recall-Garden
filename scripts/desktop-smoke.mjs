import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import electron from 'electron';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const parcels = process.argv[2] === '--parcels';
const knowledge = process.argv[2] === '--knowledge';
const pond = process.argv[2] === '--pond';
const library = process.argv[2] === '--library';
const smoke = parcels ? 'parcel-smoke' : knowledge ? 'knowledge-smoke' : pond ? 'pond-smoke' : library ? 'library-smoke' : 'desktop-smoke';
const fixture = join(root, 'out', smoke);
const dpi = process.argv[2]?.match(/^--dpi=(1|1\.25|1\.5)$/)?.[1];
if (process.argv[2] && !dpi && !parcels && !knowledge && !pond && !library) throw new Error('Use --library, --pond, --knowledge, --parcels, --dpi=1, --dpi=1.25 or --dpi=1.5');
await mkdir(fixture, { recursive: true });
await cp(join(root, 'dist/renderer'), join(fixture, 'renderer'), { recursive: true });
await cp(join(root, 'dist/brand'), join(fixture, 'brand'), { recursive: true });
await cp(join(root, 'dist/preload.cjs'), join(fixture, 'preload.cjs'));
if (knowledge) await cp(join(root, 'tests/fixtures/phase02.sql'), join(fixture, 'phase02.sql'));
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
await writeFile(join(fixture, 'package.json'), JSON.stringify({ name: 'recall-garden-test', version, main: 'desktop-smoke.cjs' }) + '\n');
await build({
  configFile: false,
  build: {
    target: 'node24', outDir: fixture, emptyOutDir: false, minify: false,
    lib: {
      entry: join(root, 'tests', `${smoke}.ts`),
      formats: ['cjs'], fileName: () => 'desktop-smoke.cjs',
    },
    rolldownOptions: { external: (id) => id === 'electron' || isBuiltin(id) },
  },
});

const profile = await mkdtemp(join(tmpdir(), 'recall-garden-desktop-test-'));
try {
  for (const mode of ['initial', 'reopen']) {
    if (parcels && mode === 'reopen') await delay(5_000);
    const run = spawnSync(electron, [fixture, `--smoke-${mode}`], {
      encoding: 'utf8', timeout: parcels ? 120_000 : 45_000,
      env: { ...process.env, RECALL_GARDEN_SMOKE_PROFILE: profile, RECALL_GARDEN_SMOKE_DPI: dpi ?? '' },
    });
    if (run.stdout) process.stdout.write(run.stdout);
    if (run.stderr) process.stderr.write(run.stderr);
    const marker = parcels ? 'Parcel desktop smoke' : knowledge ? 'Knowledge desktop smoke' : pond ? 'Pond desktop smoke'
      : library ? 'Library desktop smoke' : 'Desktop smoke';
    if (run.error || run.status !== 0 || !run.stdout?.includes(`${marker} ${mode} PASS`)) {
      throw run.error ?? new Error(`Desktop smoke ${mode} failed (exit ${run.status})`);
    }
  }
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
