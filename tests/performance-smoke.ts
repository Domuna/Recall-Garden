import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, Menu, screen } from 'electron';
import { createDesktop } from '../src/main/windows/desktop';
import { openDatabase } from '../src/main/database';
import { createCardStore } from '../src/main/cards/store';
import { createLibraryStore } from '../src/main/library/store';
import { createParcelStore } from '../src/main/parcels/store';

const profile = process.env.RECALL_GARDEN_SMOKE_PROFILE;
assert(profile);
app.setPath('userData', profile);
writeFileSync(join(profile, 'window-state.json'), '{"alwaysOnTop":false,"guideSeen":true}');

async function waitFor(check: () => boolean | Promise<boolean>) {
  for (let attempt = 0; attempt < 300; attempt++) {
    if (await check()) return;
    await delay(15);
  }
  throw new Error('Timed out waiting for a visible window or route');
}

async function sample(count = 5, interval = 1000) {
  const values = [];
  app.getAppMetrics();
  for (let index = 0; index < count; index++) {
    await delay(interval);
    const metrics = app.getAppMetrics();
    const command = `Get-Process -Id ${metrics.map(({ pid }) => pid).join(',')} -ErrorAction SilentlyContinue | ForEach-Object { $_.PrivateMemorySize64 };`;
    const privateBytes = execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command],
      { encoding: 'utf8', windowsHide: true }).trim().split(/\s+/).filter(Boolean).map(Number);
    assert.equal(privateBytes.length, metrics.length);
    values.push({ cpu: metrics.reduce((sum, process) => sum + process.cpu.percentCPUUsage, 0),
      workingMiB: metrics.reduce((sum, process) => sum + process.memory.workingSetSize / 1024, 0),
      privateMiB: privateBytes.reduce((sum, bytes) => sum + bytes / 1048576, 0), processes: metrics.length });
  }
  return values;
}

function queryArchive() {
  const db = openDatabase(':memory:');
  const cards = createCardStore(db);
  const parcels = createParcelStore(db);
  const library = createLibraryStore(db);
  const now = Date.now();
  try {
    for (let index = 0; index < 1000; index++) {
      const time = now - index;
      const parcel = parcels.create({ title: `阅读 ${index}`, note: '像素档案', url: `https://example.org/book/${index}`,
        schedule: { kind: 'now' } }, time).parcel;
      parcels.finishOpen(parcel, time);
      parcels.change({ action: 'archive', id: parcel.id }, time);
      cards.create({ question: `知识 ${index}`, answer: '阅读与主动回忆', excerpt: '', note: '', sourceTitle: parcel.title,
        sourceUrl: parcel.url, tags: ['像素'], firstReturn: 0, parcelId: parcel.id }, time);
      const review = cards.nextDue(time);
      assert(review);
      cards.score(review, 'good', time);
    }
    assert.deepEqual([library.stats(now).archived, library.stats(now).cards, library.stats(now).reviews], [1000, 1000, 1000]);
    const query = { tab: 'all', term: '', tag: '', order: 'recent', offset: 0 } as const;
    return Array.from({ length: 30 }, () => {
      const start = performance.now();
      assert.equal(library.page(query, now).items.length, 24);
      const firstPage = performance.now();
      assert.equal(library.page({ ...query, term: '回忆', tag: '像素' }, now).items.length, 24);
      const filtered = performance.now();
      assert.equal(library.stats(now).reviews, 1000);
      return { firstPageMs: firstPage - start, filteredMs: filtered - firstPage, statsMs: performance.now() - filtered };
    });
  } finally { db.close(); }
}

void app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  const started = performance.now();
  const desktop = createDesktop(Date.now, true);
  void desktop.load();
  const widget = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden');
  const panel = BrowserWindow.getAllWindows().find((window) => window !== widget);
  assert(widget && panel);
  await waitFor(() => widget.isVisible());
  const startupMs = performance.now() - started;
  const scale = screen.getDisplayMatching(widget.getBounds()).scaleFactor;
  if (process.env.RECALL_GARDEN_SOAK) {
    const start = Date.now();
    const visible = await sample(20, 15_000);
    widget.close();
    await waitFor(() => !widget.isVisible());
    const hidden = await sample(20, 15_000);
    writeFileSync(join(__dirname, 'soak.json'), JSON.stringify({ elapsedSec: (Date.now() - start) / 1000, scale, visible, hidden }, null, 2));
    console.info('[phase06] Continuous visible/hidden sample PASS');
    app.quit();
    return;
  }
  const untouched = await sample();
  const cycles = [];
  const routes = { post: '明日快递', field: '知识回旋镖', pond: '知识钓鱼池', library: '知识档案', settings: '小岛设置' };
  for (let index = 0; index < 10; index++) {
    for (const [route, title] of Object.entries(routes)) {
      const before = performance.now();
      await widget.webContents.executeJavaScript(`window.recallGarden.openPanel('${route}')`);
      await waitFor(async () => panel.isVisible() && await panel.webContents.executeJavaScript(
        `document.querySelector('main h1')?.textContent === ${JSON.stringify(title)} &&
         [...document.querySelectorAll('main section')].some(node => node.getClientRects().length > 0)`));
      cycles.push({ route, ms: performance.now() - before });
      await panel.webContents.executeJavaScript('window.recallGarden.hidePanel()');
      await waitFor(() => !panel.isVisible());
    }
  }
  await delay(2000);
  const after50Cycles = await sample();
  widget.close();
  await waitFor(() => !widget.isVisible());
  await delay(2000);
  const hidden = await sample();
  writeFileSync(join(__dirname, 'results.json'), JSON.stringify({ startupMs, scale, untouched, after50Cycles, hidden, cycles,
    query: queryArchive(), electron: process.versions.electron, node: process.versions.node }, null, 2));
  console.info('[phase06] Performance sample with 50 panel cycles PASS');
  app.quit();
}).catch((error: unknown) => { console.error(error); app.exit(1); });
