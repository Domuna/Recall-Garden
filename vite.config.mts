import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const renderer = resolve(import.meta.dirname, 'src/renderer');

export default defineConfig({
  root: renderer,
  base: './',
  oxc: { jsx: { runtime: 'automatic' } },
  build: {
    assetsInlineLimit: 0,
    outDir: resolve(import.meta.dirname, 'dist/renderer'),
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        widget: resolve(renderer, 'widget.html'),
        panel: resolve(renderer, 'panel.html'),
      },
    },
  },
});
