import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import { join, resolve } from 'node:path';
import electron from 'electron';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const soak = process.argv.includes('--soak');
const current = join(root, 'out', 'performance', soak ? 'candidate-soak' : 'candidate');
const baseline = join(root, 'out', 'performance', 'baseline');
const baselineSource = join(root, 'out', 'performance', 'baseline-source');
const archive = join(root, 'out', 'performance', 'baseline.tar');
const benchmark = join(root, 'tests', 'performance-smoke.ts');

function run(file, args, options = {}) {
  const result = spawnSync(file, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.status !== 0) throw result.error ?? new Error(`${file} exited with ${result.status}`);
}

if (!soak) {
  await mkdir(baselineSource, { recursive: true });
  run('git', ['archive', '3505328', '--output', archive]);
  run('tar.exe', ['-xf', archive, '-C', baselineSource]);
  await cp(benchmark, join(baselineSource, 'tests', 'performance-smoke.ts'));
  run(process.execPath, [join(baselineSource, 'scripts', 'build.mjs')], { cwd: baselineSource });
}

const versions = [[root, current, '1.0.0-rc.1']];
if (!soak) versions.unshift([baselineSource, baseline, '0.5.0']);
for (const [source, target, label] of versions) {
  await mkdir(target, { recursive: true });
  for (const file of ['renderer', 'preload.cjs', ...(source === root ? ['brand'] : [])]) {
    await cp(join(source, 'dist', file), join(target, file), { recursive: true });
  }
  await writeFile(join(target, 'package.json'), JSON.stringify({ name: 'recall-garden-test', version: label, main: 'measure.cjs' }));
  await build({ configFile: false, build: { target: 'node24', outDir: target, emptyOutDir: false, minify: false,
    lib: { entry: join(source, 'tests', 'performance-smoke.ts'), formats: ['cjs'], fileName: () => 'measure.cjs' },
    rolldownOptions: { external: (id) => id === 'electron' || isBuiltin(id) } } });
  const profile = await mkdtemp(join(target, 'profile-'));
  try { run(electron, [target], { timeout: soak ? 720_000 : 90_000,
    env: { ...process.env, RECALL_GARDEN_SMOKE_PROFILE: profile, RECALL_GARDEN_SOAK: soak ? '1' : '' } }); }
  finally { await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
}
