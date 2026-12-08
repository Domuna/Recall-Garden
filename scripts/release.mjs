import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(version)) throw new Error('Unsupported release version');
const folder = 'Recall Garden-win32-x64';
const directory = join(root, 'out', version);
const payload = join(directory, folder);
const stem = `Recall-Garden-${version}-win-x64`;
const installer = `${stem}-setup.exe`;
const portable = `${stem}-portable.zip`;
const compiler = process.env.RECALL_GARDEN_MAKENSIS ?? join(root, 'out/release-tools/nsis-3.13/makensis.exe');
await access(compiler).catch(() => { throw new Error('Set RECALL_GARDEN_MAKENSIS to the path to NSIS makensis.exe'); });
await access(join(payload, 'Recall Garden.exe'));

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) throw result.error ?? new Error(`${command} exited with ${result.status}`);
}

const staging = await mkdtemp(join(directory, '.release-'));
try {
  run(compiler, ['/INPUTCHARSET', 'UTF8', `/DVERSION=${version}`, `/DPE_VERSION=${version.split('-')[0]}`,
    `/DOUTPUT=${join(staging, installer)}`, `/DPAYLOAD=${payload}`,
    `/DICON=${join(root, 'src/renderer/assets/brand/application.ico')}`, join(root, 'scripts/installer.nsi')]);
  run('tar.exe', ['-a', '-cf', join(staging, portable), '-C', directory, folder]);
  const files = [installer, portable];
  const lines = await Promise.all(files.map(async (file) => {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(join(staging, file))) hash.update(chunk);
    return `${hash.digest('hex')}  ${file}`;
  }));
  await writeFile(join(staging, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
  for (const file of [...files, 'SHA256SUMS.txt']) await rename(join(staging, file), join(directory, file));
} finally { await rm(staging, { recursive: true, force: true, maxRetries: 3 }); }
