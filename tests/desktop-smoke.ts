import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, Menu, powerMonitor, screen, session } from 'electron';
import type { WebContents } from 'electron';
import { createDesktop } from '../src/main/windows/desktop';
import { islandSizes } from '../src/shared/appearance';
import { islandHeight, islandWidth, sceneModules } from '../src/shared/island';
import { parsePreferences } from '../src/main/preferences';

const profile = process.env.RECALL_GARDEN_SMOKE_PROFILE;
assert(profile, 'Run desktop smoke through npm');
process.once('uncaughtException', (error) => {
  console.error('[phase01] Uncaught desktop smoke exception', error);
  app.exit(1);
});
app.setPath('userData', profile);
const forcedDpi = process.env.RECALL_GARDEN_SMOKE_DPI;
if (forcedDpi) app.commandLine.appendSwitch('force-device-scale-factor', forcedDpi);
const restartState = process.argv.includes('--smoke-reopen')
  ? parsePreferences(JSON.parse(readFileSync(join(profile, 'window-state.json'), 'utf8')))
  : undefined;

async function waitFor<T>(label: string, predicate: () => T | Promise<T>): Promise<NonNullable<T>> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const value = await predicate();
    if (value) return value;
    await delay(50);
  }
  throw new Error(`Timed out: ${label}`);
}

async function panelTitle(contents: WebContents, title: string): Promise<void> {
  await waitFor(title, () => contents.executeJavaScript(`document.querySelector('h1')?.textContent === ${JSON.stringify(title)}`));
}

async function saveOwnSurface(window: BrowserWindow, name: string): Promise<void> {
  const surface = await window.webContents.capturePage();
  assert.equal(surface.isEmpty(), false);
  const png = surface.toPNG();
  if (window.getTitle() === 'Recall Garden') {
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const bitmap = surface.toBitmap();
    for (const corner of [0, width - 1, (height - 1) * width, height * width - 1]) {
      assert.equal(bitmap[corner * 4 + 3], 0, `${name}: transparent corner`);
    }
  }
  writeFileSync(join(__dirname, forcedDpi ? `dpi-${forcedDpi}-${name}` : name), png);
}

function withinWorkArea(widget: BrowserWindow, panel: BrowserWindow): void {
  const { workArea } = screen.getDisplayMatching(widget.getBounds());
  const { x, y, width, height } = panel.getBounds();
  assert(x >= workArea.x - 1 && y >= workArea.y - 1 && x + width <= workArea.x + workArea.width + 1
    && y + height <= workArea.y + workArea.height + 1, 'native panel is within the active Windows work area');
}

async function select(contents: WebContents, query: string, value: string): Promise<void> {
  const selector = JSON.stringify(query);
  await waitFor(`enabled ${query}`, () => contents.executeJavaScript(`document.querySelector(${selector})?.matches(':enabled')`));
  await contents.executeJavaScript(`(() => {
    const select = document.querySelector(${selector});
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
}

async function applyTheme(panel: BrowserWindow, widget: BrowserWindow, theme: 'night' | 'day') {
  await select(panel.webContents, '#theme', theme);
  await panel.webContents.executeJavaScript(`document.querySelector('.settings-save').click()`);
  await waitFor(`apply ${theme}`, () => widget.webContents.executeJavaScript(`document.querySelector('main').dataset.theme === '${theme}'`));
}

async function checkFreePanel(widget: BrowserWindow, panel: BrowserWindow) {
  const bounds = panel.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const next = { ...bounds, x: area.x + 8, y: area.y + 8, width: 430, height: 430 };
  const event = { preventDefault() {} };
  assert.equal(panel.isResizable(), true);
  assert.equal(await panel.webContents.executeJavaScript(`getComputedStyle(document.querySelector('#panel-title')).cursor`), 'move');
  assert.equal(await panel.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.panel-close')).getPropertyValue('app-region')`), 'no-drag');
  panel.emit('will-move', event, next);
  panel.setPosition(next.x, next.y);
  panel.emit('moved');
  panel.emit('will-resize', event, next, { edge: 'bottom-right' });
  panel.setSize(next.width, next.height);
  panel.emit('resized');
  const placed = panel.getBounds();
  const saved = parsePreferences(JSON.parse(readFileSync(join(profile!, 'window-state.json'), 'utf8')));
  assert.equal(saved?.panel?.mode, 'free');
  assert.deepEqual(saved?.panel?.bounds, placed);
  widget.setPosition(area.x + 70, area.y + 70);
  await delay(100);
  assert.deepEqual(panel.getBounds(), placed);
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.setSize('extraLarge')`)).ok, true);
  assert.deepEqual(panel.getBounds(), placed);
  await panel.webContents.executeJavaScript(`window.recallGarden.hidePanel()`);
  await widget.webContents.executeJavaScript(`window.recallGarden.openPanel('library')`);
  await panelTitle(panel.webContents, '知识档案');
  assert.deepEqual(panel.getBounds(), placed);
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.settings.dockPanel()`)).error.code, 'FORBIDDEN');
  await widget.webContents.executeJavaScript(`window.recallGarden.openPanel('settings')`);
  await panelTitle(panel.webContents, '小岛设置');
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.settings.dockPanel()`)).ok, true);
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.settings.resetPanelSize()`)).ok, true);
  withinWorkArea(widget, panel);
  assert(Math.abs(panel.getBounds().width - 400) <= 2);
  panel.emit('will-move', event, next);
  panel.setPosition(next.x, next.y);
  panel.emit('moved');
  console.info('[phase06] Panel dock, synthetic native move/resize, settings commands and free positioning PASS');
}

async function sampleResources() {
  await delay(2_000);
  app.getAppMetrics();
  const samples = [];
  for (let sample = 0; sample < 5; sample++) {
    await delay(1_000);
    const metrics = app.getAppMetrics();
    samples.push({
      processes: metrics.length,
      cpuPercent: metrics.reduce((sum, metric) => sum + metric.cpu.percentCPUUsage, 0),
      workingSetKiB: metrics.reduce((sum, metric) => sum + metric.memory.workingSetSize, 0),
    });
  }
  return samples;
}

async function checkAppearance(widget: BrowserWindow, panel: BrowserWindow) {
  await widget.webContents.executeJavaScript(`document.querySelector('.quick-nav button:last-child').click()`);
  await panelTitle(panel.webContents, '小岛设置');
  await waitFor('appearance form loaded', () => panel.webContents.executeJavaScript(`Boolean(document.querySelector('#theme'))`));
  assert.equal((await widget.webContents.executeJavaScript(`window.recallGarden.setSize('extraLarge')`)).error.code, 'FORBIDDEN');
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.setSize('invalid')`)).error.code, 'VALIDATION');
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.setThemeSettings({
    theme:'auto', animations:true, location:{mode:'coordinates',latitude:91,longitude:0}
  })`)).error.code, 'VALIDATION');

  await applyTheme(panel, widget, 'day');
  for (const [key, { scale }] of Object.entries(islandSizes)) {
    await select(panel.webContents, 'select[aria-label="小岛尺寸"]', key);
    await waitFor(`saved ${key}`, () => panel.webContents.executeJavaScript(`window.recallGarden.getAppearance()
      .then((value) => value.data?.size === '${key}')`));
    const area = screen.getDisplayMatching(widget.getBounds()).workArea;
    const applied = Math.min(scale, area.width / islandWidth, area.height / islandHeight);
    const expectedWidth = Math.floor(islandWidth * applied);
    const expectedHeight = Math.floor(islandHeight * applied);
    await waitFor(`native ${key} size`, () => {
      const bounds = widget.getBounds();
      return Math.abs(bounds.width - expectedWidth) <= 2 && Math.abs(bounds.height - expectedHeight) <= 2;
    }).catch((cause: unknown) => {
      const { width, height } = widget.getBounds();
      throw new Error(`${key}: expected ${expectedWidth}×${expectedHeight} DIP, got ${width}×${height}`, { cause });
    });
    const actual = widget.getContentBounds();
    await waitFor(`layout ${key}`, () => widget.webContents.executeJavaScript(`Math.abs(innerWidth - ${actual.width}) <= 1`));
    withinWorkArea(widget, panel);
    for (const { point, label, route } of sceneModules) {
      for (const [x, y] of [point, [label.x + label.width / 2, label.y + label.height / 2]] as const) {
        const ariaLabel = await widget.webContents.executeJavaScript(`document
          .elementFromPoint(${x} * innerWidth / ${islandWidth}, ${y} * innerHeight / ${islandHeight})
          ?.closest('[role=button]')?.getAttribute('aria-label')`);
        const names = { post: '邮局', field: '草坪', pond: '池塘', library: '图书馆' };
        assert.equal(ariaLabel, names[route], `${key} ${route} hit alignment`);
      }
    }
    await saveOwnSurface(widget, `widget-day-${key}.png`);
    console.info(`[phase01] Native bounds, transparency and scene hits PASS (${key})`);
  }

  await panel.webContents.executeJavaScript(`Array.from(document.querySelectorAll('button')).find((b) => b.textContent === '恢复标准').click()`);
  await waitFor('restore standard option', () => panel.webContents.executeJavaScript(`document.querySelector('select[aria-label="小岛尺寸"]').value === 'standard'`));
  await applyTheme(panel, widget, 'night');
  await saveOwnSurface(widget, 'widget-night-standard.png');
  await saveOwnSurface(panel, 'panel-settings.png');
  await widget.webContents.executeJavaScript(`document.querySelector('.quick-nav button:nth-of-type(4)').click()`);
  await panelTitle(panel.webContents, '知识钓鱼池');
  await saveOwnSurface(panel, 'panel-pond.png');

  await panel.webContents.executeJavaScript(`document.querySelector('.panel-close').click()`);
  await waitFor('dismiss panel before profiling', () => !panel.isVisible());
  await waitFor('visible motion', () => widget.webContents.executeJavaScript(`document.querySelector('svg.island').dataset.motion === 'on'`));
  const visible = forcedDpi ? [] : await sampleResources();
  widget.close();
  await waitFor('hidden motion paused', () => widget.webContents.executeJavaScript(`document.querySelector('svg.island').dataset.motion === 'off'`));
  assert(!widget.isVisible());
  const hidden = forcedDpi ? [] : await sampleResources();
  if (!forcedDpi) {
    const metrics = { platform: process.platform, electron: process.versions.electron, sampleIntervalMilliseconds: 1000, visible, hidden };
    writeFileSync(join(__dirname, 'resource-baseline.json'), `${JSON.stringify(metrics, null, 2)}\n`);
    console.info(`[phase01] Resource samples ${JSON.stringify(metrics)}`);
  }
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  let networkRequests = 0;
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, resolve) => {
    networkRequests++;
    resolve({ cancel: true });
  });
  const desktop = createDesktop();
  await desktop.load();
  const widget = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden');
  const panel = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden · 功能面板');
  assert(widget && panel);
  await waitFor('widget ready', () => widget.isVisible());
  assert(!widget.isAlwaysOnTop());
  assert(!panel.isVisible());
  assert(widget.getNativeWindowHandle().length > 0);
  await waitFor('React widget', () => widget.webContents.executeJavaScript(`document.querySelectorAll('.scene-target').length === 4`));
  if (process.argv.includes('--smoke-reopen')) {
    assert(restartState?.appearance && restartState.position);
    assert.equal(restartState.appearance.size, 'large');
    assert.equal(restartState.appearance.theme, 'night');
    assert.equal(restartState.appearance.animations, false);
    assert.deepEqual(restartState.appearance.location, { mode: 'coordinates', latitude: 0, longitude: 0 });
    const restored = widget.getBounds();
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      assert(Math.abs(restartState.position.bounds[side] - restored[side]) <= 2, `persisted ${side} survived native restart`);
    }
    assert.equal(restartState.panel?.mode, 'free');
    await widget.webContents.executeJavaScript(`window.recallGarden.openPanel('settings')`);
    await panelTitle(panel.webContents, '小岛设置');
    const restoredPanel = panel.getBounds();
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      assert(Math.abs(restartState.panel!.bounds[side] - restoredPanel[side]) <= 2, `persisted panel ${side} survived native restart`);
    }
    await waitFor('theme restored', () => widget.webContents.executeJavaScript(`document.querySelector('main').dataset.theme === 'night'`));
    assert.equal(await widget.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.breeze')).animationName`), 'none');
    assert.equal(await widget.webContents.executeJavaScript(`Boolean(document.querySelector('.knowledge-fish'))`), false);
    assert.equal(networkRequests, 0);
    widget.emit('move');
    widget.destroy();
    await delay(100);
    assert(widget.isDestroyed());
    desktop.showWidget();
    console.info('[phase01] Pending shape update after window destruction PASS');
    console.info('[phase01] Desktop smoke reopen PASS');
    app.quit();
    return;
  }
  assert.deepEqual(await widget.webContents.executeJavaScript(`[
    typeof require, typeof process, window.recallGarden.invoke, window.recallGarden.readFile
  ]`), ['undefined', 'undefined', undefined, undefined]);
  assert.equal((await widget.webContents.executeJavaScript(`window.recallGarden.openPanel('__proto__')`)).error.code, 'VALIDATION');
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.openPanel('post')`)).error.code, 'FORBIDDEN');
  assert.equal((await widget.webContents.executeJavaScript('window.recallGarden.getPanelRoute()')).error.code, 'FORBIDDEN');

  await saveOwnSurface(widget, 'widget-at-startup.png');
  for (const [x, y, route, label, title] of [
    [128, 152, 'post', '邮局', '明日快递'], [230, 160, 'field', '草坪', '知识回旋镖'],
    [297, 221, 'pond', '池塘', '知识钓鱼池'], [145, 240, 'library', '图书馆', '知识档案'],
  ] as const) {
    const picked: string | undefined = await widget.webContents.executeJavaScript(`(() => {
      const node = document.elementFromPoint(${x} * innerWidth / 460, ${y} * innerHeight / 354);
      node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return node?.closest('[role=button]')?.getAttribute('aria-label');
    })()`);
    assert.equal(picked, label);
    assert.deepEqual(await panel.webContents.executeJavaScript('window.recallGarden.getPanelRoute()'), {
      ok: true, data: route,
    });
    await panelTitle(panel.webContents, title);
    await waitFor('panel visible', () => panel.isVisible());
    assert.equal(BrowserWindow.getAllWindows().length, 2);
  }
  await widget.webContents.executeJavaScript(`document.querySelector('.quick-nav button:nth-of-type(2)').click()`);
  await panelTitle(panel.webContents, '明日快递');
  await saveOwnSurface(panel, 'panel-post.png');

  const initial = widget.getBounds();
  const area = screen.getDisplayMatching(initial).workArea;
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const midX = area.x + Math.floor((area.width - initial.width) / 2);
  const midY = area.y + Math.floor((area.height - initial.height) / 2);
  const edges = [
    ['left', area.x, midY], ['top', midX, area.y],
    ['right', right - initial.width, midY], ['bottom', midX, bottom - initial.height],
  ] as const;
  for (const [name, x, y] of edges) {
    await panel.webContents.executeJavaScript(`document.querySelector('button').click()`);
    await waitFor(`${name}: close panel`, () => !panel.isVisible());
    widget.setPosition(x, y);
    const island = widget.getBounds();
    assert(Math.abs(island.x - x) <= 1 && Math.abs(island.y - y) <= 1, `${name}: widget reached edge`);

    await widget.webContents.executeJavaScript(`document.querySelector('.quick-nav button:nth-of-type(3)').click()`);
    await waitFor(`${name}: open panel`, () => panel.isVisible());
    await panelTitle(panel.webContents, '知识回旋镖');
    const bounds = panel.getBounds();
    assert(bounds.x >= area.x - 1 && bounds.y >= area.y - 1 && bounds.x + bounds.width <= right + 1
      && bounds.y + bounds.height <= bottom + 1, `${name}: panel within the Windows work area`);
    const gap = Math.max(bounds.x - island.x - island.width, island.x - bounds.x - bounds.width);
    const room = Math.max(island.x - area.x, right - island.x - island.width);
    // Windows rounds the bounding edges of the two native windows independently.
    if (room >= bounds.width + 8) assert(Math.abs(gap - 8) <= 2, `${name}: native panel gap ${gap} DIP (target 8 DIP)`);
    assert.equal(BrowserWindow.getAllWindows().length, 2);
    console.info(`[phase00] Native panel bounds PASS (${name})`);
  }

  await panel.webContents.executeJavaScript(`window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))`);
  await waitFor('Escape hides the panel', () => !panel.isVisible());
  await widget.webContents.executeJavaScript(`document.querySelector('.scene-target').dispatchEvent(new KeyboardEvent('keydown', {key: ' ', bubbles: true, cancelable: true}))`);
  await panelTitle(panel.webContents, '明日快递');
  await waitFor('Space reopens the panel', () => panel.isVisible());
  await panel.webContents.executeJavaScript(`document.querySelector('button').click()`);
  await waitFor('close button hides only the panel', () => !panel.isVisible() && widget.isVisible());
  await checkAppearance(widget, panel);
  desktop.showWidget();
  await waitFor('widget restored', () => widget.isVisible());
  await waitFor('restored motion', () => widget.webContents.executeJavaScript(`document.querySelector('svg.island').dataset.motion === 'on'`));
  await widget.webContents.executeJavaScript(`document.querySelector('.quick-nav button:last-child').click()`);
  await panelTitle(panel.webContents, '小岛设置');
  await checkFreePanel(widget, panel);
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.setThemeSettings({
    theme: 'night', animations: false, location: {mode: 'coordinates', latitude: 0, longitude: 0}
  })`)).ok, true);
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.setSize('large')`)).ok, true);
  await waitFor('motion disabled', () => widget.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.breeze')).animationName === 'none'`));
  const saved = JSON.parse(readFileSync(join(profile, 'window-state.json'), 'utf8'));
  assert.deepEqual(saved.position.bounds, widget.getBounds());
  powerMonitor.emit('resume');
  assert.match(readFileSync(join(profile, 'phase00.log'), 'utf8'), /powerMonitor\.resume\r?\n/);
  assert.equal(networkRequests, 0);
  const scale = screen.getDisplayMatching(widget.getBounds()).scaleFactor;
  if (forcedDpi) assert.equal(scale, Number(forcedDpi));
  console.info(`[phase01] Desktop smoke initial PASS (displays=${screen.getAllDisplays().length}, scale=${scale})`);
  app.quit();
}).catch((error: unknown) => {
  console.error('[phase00] Desktop smoke FAIL', error);
  app.exit(1);
});
