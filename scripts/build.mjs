import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire, isBuiltin } from 'node:module';
import { dirname, resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
await mkdir(dist, { recursive: true });

for (const entry of ['main', 'preload']) {
  await build({
    configFile: false,
    build: {
      target: 'node24',
      outDir: dist,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: resolve(root, 'src', entry, 'index.ts'),
        formats: ['cjs'],
        fileName: () => `${entry}.cjs`,
      },
      rolldownOptions: { external: (id) => id === 'electron' || isBuiltin(id) },
    },
  });
}

await build({ configFile: resolve(root, 'vite.config.mts') });
const licenses = resolve(dist, 'licenses');
const require = createRequire(import.meta.url);
const brand = resolve(dist, 'brand');
await mkdir(brand, { recursive: true });
await Promise.all(['application.png', 'tray.png', 'tray@2x.png'].map((name) =>
  copyFile(resolve(root, 'src/renderer/assets/brand', name), resolve(brand, name))));
await mkdir(licenses, { recursive: true });
await copyFile(resolve(root, 'LICENSE'), resolve(licenses, 'Recall-Garden.txt'));
await copyFile(resolve(dirname(require.resolve('suncalc')), 'LICENSE'), resolve(licenses, 'SunCalc.txt'));
await Promise.all(['react', 'react-dom', 'scheduler'].map((name) =>
  copyFile(resolve(dirname(require.resolve(name)), 'LICENSE'), resolve(licenses, `${name}.txt`))));
await copyFile(resolve(dirname(require.resolve('vite/package.json')), 'LICENSE.md'), resolve(licenses, 'Vite.md'));
const { name, productName, version, description, license } = manifest;
await writeFile(resolve(dist, 'package.json'), JSON.stringify({
  name, productName, version, description, license, main: 'main.cjs',
}, null, 2) + '\n');
