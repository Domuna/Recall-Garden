import { copyFile, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { packager } from '@electron/packager';

const root = resolve(import.meta.dirname, '..');
const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const require = createRequire(import.meta.url);
const checksums = JSON.parse(await readFile(require.resolve('electron/checksums.json'), 'utf8'));
const outputRoot = resolve(root, 'out');
const output = resolve(outputRoot, manifest.version);
if (dirname(output) !== outputRoot) throw new Error('Package output must be a version directory inside out');
await mkdir(output, { recursive: true });
const staging = await mkdtemp(join(output, '.pack-'));
const previous = join(staging, 'previous');
let safeToClean = true;

try {
  const [staged] = await packager({
    dir: resolve(root, 'dist'),
    out: staging,
    name: manifest.productName,
    executableName: 'Recall Garden',
    electronVersion: manifest.devDependencies.electron,
    download: { cacheRoot: process.env.electron_config_cache, checksums },
    platform: 'win32',
    arch: 'x64',
    icon: resolve(root, 'src/renderer/assets/brand/application.ico'),
    appVersion: manifest.version,
    buildVersion: `${manifest.version.split('-')[0]}.0`,
    win32metadata: { CompanyName: manifest.productName, FileDescription: manifest.productName, ProductName: manifest.productName },
    asar: true,
    prune: false,
  });
  if (!staged || dirname(resolve(staged)) !== staging) throw new Error('Unexpected staged package path');
  await copyFile(resolve(root, 'LICENSE'), join(staged, 'LICENSE.Recall-Garden.txt'));
  const target = join(output, basename(staged));
  let hasPrevious = false;
  try {
    await rename(target, previous);
    hasPrevious = true;
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw new Error(`Cannot replace ${target}. Exit the running copy of this version and retry.`, { cause: error });
    }
  }

  try {
    await rename(staged, target);
  } catch (error) {
    if (hasPrevious) {
      safeToClean = false;
      await rename(previous, target);
      safeToClean = true;
    }
    throw error;
  }
  console.log(target);
} finally {
  if (safeToClean) {
    await rm(staging, { recursive: true, force: true, maxRetries: 2 }).catch(() => {
      console.warn(`Packaging temporary files are still in use at ${staging}`);
    });
  } else {
    console.error(`Previous package preserved at ${previous}`);
  }
}
