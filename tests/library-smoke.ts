import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, dialog, powerMonitor, shell } from 'electron';
import type { WebContents } from 'electron';
import { createDesktop } from '../src/main/windows/desktop';
import { openDatabase } from '../src/main/database';
import { createCardStore } from '../src/main/cards/store';
import { createParcelStore } from '../src/main/parcels/store';
import { validateBackup } from '../src/main/backup/store';
import type { StudySettings } from '../src/shared/settings';

const profile = process.env.RECALL_GARDEN_SMOKE_PROFILE;
assert(profile, 'Run through npm run smoke:library');
app.setPath('userData', profile);
const database = join(profile, 'recall-garden.sqlite');
const snapshotFile = join(profile, '花园-备份.json');
const invalidFile = join(profile, '无效-备份.json');
const reopen = process.argv.includes('--smoke-reopen');
const now = new Date(2026, 11, 7, 12).getTime();
const cardInput = { question: '一块像素的边缘如何清晰？', answer: '答案：使用整数坐标与采样。', excerpt: '原文摘录',
  note: '中文 “引号” \n& 文本', sourceTitle: '', sourceUrl: '', tags: ['像素', '绘图'], parcelId: null, firstReturn: 0 } as const;

async function waitFor(label: string, condition: () => unknown | Promise<unknown>) {
  const expires = Date.now() + 6500;
  while (Date.now() < expires) {
    if (await condition()) return;
    await delay(45);
  }
  throw new Error('Timed out: ' + label);
}

async function capture(panel: BrowserWindow, name: string) {
  await panel.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const screenshot = await panel.webContents.capturePage();
  assert(!screenshot.isEmpty());
  writeFileSync(join(__dirname, name), screenshot.toPNG());
}

async function click(contents: WebContents, label: string) {
  const literal = JSON.stringify(label);
  await waitFor('button ' + label, () => contents.executeJavaScript(`(() => {
    const target = [...document.querySelectorAll('button')].find((item)=>!item.closest('[hidden]') && item.textContent.trim()===${literal});
    if (!target || target.disabled) return false;
    target.scrollIntoView({block:'nearest'}); target.click(); return true;
  })()`));
}

async function field(contents: WebContents, name: string, value: string) {
  await waitFor('field ' + name, () => contents.executeJavaScript(`Boolean(document.querySelector(${JSON.stringify('[name="' + name + '"]')}))`));
  return contents.executeJavaScript(`(() => {
    const element = document.querySelector(${JSON.stringify('[name="' + name + '"]')});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element),'value').set.call(element,${JSON.stringify(value)});
    element.dispatchEvent(new Event(element.tagName==='SELECT'?'change':'input',{bubbles:true}));
  })()`);
}

function useDatabase<T>(run: (db: ReturnType<typeof openDatabase>) => T): T {
  const db = openDatabase(database);
  try { return run(db); } finally { db.close(); }
}

async function main() {
  await app.whenReady();
  const desktop = createDesktop(() => now);
  await desktop.load();
  const widget = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden');
  const panel = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden · 功能面板');
  assert(widget && panel);
  const pane = panel;
  const widgetView = widget.webContents;
  const contents = panel.webContents;
  const run = (script: string) => contents.executeJavaScript(script);
  const call = (root: string, method: string, ...args: unknown[]) =>
    run(`window.recallGarden.${root}.${method}(${args.map((arg) => JSON.stringify(arg)).join(',')})`);
  const press = (label: string) => click(contents, label);
  const page = () => call('library', 'page', { tab: 'all', term: '', tag: '', order: 'recent', offset: 0 });

  async function open(scene: string, heading: string) {
    const selector = JSON.stringify('.quick-nav button');
    await waitFor('widget ready', () => widgetView.executeJavaScript(`Boolean(document.querySelector(${selector}))`));
    await pressWidget(scene);
    await waitFor(heading, () => pane.isVisible() && run(`document.querySelector('h1')?.textContent===${JSON.stringify(heading)}`));
  }

  function pressWidget(scene: string) { return click(widgetView, scene); }
  const settings = () => call('settings', 'get');
  const choose = (path: string) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); };

  if (reopen) {
    assert(!widget.isVisible(), 'tray-only policy persists on a real process restart');
    desktop.showWidget();
    await open('设置', '小岛设置');
    const actual = await settings();
    assert(actual.ok && actual.data.study.dailyGoal === 7 && actual.data.study.pondMode === 'plain' && actual.data.study.startHidden);
    assert.equal(actual.data.autostart, 'unavailable');
    await open('图书馆', '知识档案');
    const stats = await call('library', 'stats');
    assert(stats.ok && stats.data.archived === 2 && stats.data.cards === 2 && stats.data.reviews === 2);
    await open('池塘', '知识钓鱼池');
    await waitFor('restored plain mode', () => run(`document.querySelector('.pond-mode button:last-child')?.getAttribute('aria-pressed')==='true'`));
    console.info('[phase05] Library desktop smoke reopen PASS (tray startup, settings, archives and pool)');
    app.quit();
    return;
  }

  await open('图书馆', '知识档案');
  await waitFor('library empty', () => run(`document.querySelector('.archive .knowledge-empty')?.textContent.includes('还没有档案')`));
  assert.equal(await run(`getComputedStyle(document.querySelector('.archive-tabs')).display`), 'grid',
    'archive styles are loaded on first open from a file URL');
  assert((await page()).ok);
  assert.equal((await widgetView.executeJavaScript(`window.recallGarden.library.stats()`)).error.code, 'FORBIDDEN');
  const data = useDatabase((db) => {
    const parcels = createParcelStore(db);
    const cards = createCardStore(db);
    const archive = (title: string, url: string, created: number) => {
      const parcel = parcels.create({ url, title, note: '读毕 · 编校', schedule: { kind: 'now' } }, created).parcel;
      parcels.finishOpen(parcel, created);
      parcels.change({ action: 'archive', id: parcel.id }, created);
      return parcel;
    };
    const parcel = archive('等距像素与深度', 'https://example.org/iso', now - 86_400_000);
    archive('纸张色彩观察', 'https://example.org/paper', now - 2000);
    const openLater = parcels.create({ title: '延迟打开测试', note: '', url: 'https://example.org/open', schedule: { kind: 'now' } }, now).parcel;
    const card = cards.create({ ...cardInput, tags: [...cardInput.tags], parcelId: parcel.id }, now - 86_400_000);
    cards.score(cards.nextDue(now - 86_400_000)!, 'again', now - 86_400_000);
    cards.score(cards.nextDue(now)!, 'good', now);
    cards.create({ ...cardInput, tags: ['阅读'], question: '为什么需要主观回忆？', firstReturn: 0 }, now);
    return { parcel, card, openLater };
  });
  powerMonitor.emit('resume');
  await waitFor('unified archive renders', () => run(`document.querySelectorAll('[data-archive-kind]').length === 6`));
  assert(!await run(`document.querySelector('.archive .knowledge-list').textContent.includes('答案：')`));
  await capture(panel, '01-library.png');
  await press('知识足迹');
  await waitFor('seven days displayed', () => run(`document.querySelectorAll('.archive-trend li').length === 7`));
  await capture(panel, '02-footprints.png');
  const stats = await call('library', 'stats');
  assert(stats.ok && stats.data.reviews === 2 && stats.data.cards === 2 && stats.data.today === 1);
  await press('知识卡片');
  await field(contents, 'library-search', '整数坐标');
  await field(contents, 'library-tag', '像素');
  await waitFor('search and tags restrict cards', () => run(`document.querySelectorAll('[data-archive-kind=card]').length === 1`));
  await press(cardInput.question);
  await waitFor('answer is collapsed by default', () => run(`Boolean(document.querySelector('.archive-detail details:not([open])'))`));
  await press('在草坪管理卡片');
  await waitFor('linked grass detail', () => run(`document.querySelector('.knowledge-detail h2')?.textContent === ${JSON.stringify(cardInput.question)}`));
  await press('编辑');
  await field(contents, 'question', '修改后的像素问题');
  await press('保存修改');
  await open('图书馆', '知识档案');
  await waitFor('original card changes in archive', () => run(`document.querySelector('.archive .knowledge-list')?.textContent.includes('修改后的像素问题')`));

  await press('等距像素与深度');
  await waitFor('article detail', () => run(`Boolean(document.querySelector('.archive-detail'))`));
  await press('在邮局编辑');
  await waitFor('linked archive editor', () => run(`document.querySelector('.post-form input[name=title]')?.value === '等距像素与深度'`));
  await field(contents, 'title', '等距像素 · 校订');
  await press('保存修改');
  await open('图书馆', '知识档案');
  await waitFor('renamed archived article', () => run(`document.querySelector('.archive .knowledge-list')?.textContent.includes('等距像素 · 校订')`));
  await press('等距像素 · 校订');
  await press('创建知识回旋镖');
  await waitFor('linked archive card draft', () => run(`document.querySelector('.knowledge-editor .knowledge-source')?.textContent.includes('等距像素 · 校订')`));

  await open('设置', '小岛设置');
  await waitFor('appearance controls visible', () => run(`Boolean(document.querySelector('#theme'))`));
  await capture(panel, '03-appearance.png');
  assert((await settings()).data.autostart === 'unavailable');
  assert.equal((await call('settings', 'autostart', true)).error.code, 'IO');
  await press('复习');
  await waitFor('review settings ready', () => run(`Boolean(document.querySelector('[name=dailyGoal]'))`));
  await field(contents, 'dailyGoal', '7');
  await field(contents, 'pondMode', 'plain');
  await press('保存复习设置');
  await waitFor('saved study policy', async () => (await settings()).data.study.dailyGoal === 7);
  await capture(panel, '03-review-settings.png');
  const policy: StudySettings = { ...(await settings()).data.study, startHidden: true, parcelAlerts: false, cardAlerts: false };
  assert((await call('settings', 'study', policy)).ok);
  await press('桌面');
  await capture(panel, '04-desktop-settings.png');
  await press('提醒');
  await capture(panel, '05-alert-settings.png');
  await press('快捷键');
  await capture(panel, '06-hotkeys.png');
  await press('关于');
  await waitFor('actual package version displayed', () => run(`document.body.textContent.includes(${JSON.stringify('Recall Garden ' + app.getVersion())})`));
  await capture(panel, '07-about.png');

  await open('池塘', '知识钓鱼池');
  await waitFor('plain mode and seven-item goal', () => run(`document.querySelector('.pond-mode button:last-child')?.getAttribute('aria-pressed')==='true'
    && document.querySelector('.pond-daily')?.textContent.includes('7 条')`));
  await open('设置', '小岛设置');
  await press('数据');
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: snapshotFile });
  await press('导出 JSON 备份');
  await waitFor('actual exported file UI', () => run(`document.body.textContent.includes('已导出备份')`));
  await capture(panel, '08-export.png');
  const snapshot = validateBackup(JSON.parse(readFileSync(snapshotFile, 'utf8')));
  assert.equal(snapshot.settings.dailyGoal, 7);
  assert.equal(snapshot.cards.length, 2);
  assert.equal(snapshot.reviews.length, 2);
  assert(!('location' in snapshot.settings));
  assert(snapshot.cards.some((card) => card.note === cardInput.note));

  writeFileSync(invalidFile, '{期望失败');
  choose(invalidFile);
  assert.equal((await call('backup', 'preview')).error.code, 'VALIDATION');
  writeFileSync(invalidFile, JSON.stringify({ ...snapshot, schemaVersion: 88 }));
  assert.equal((await call('backup', 'preview')).error.code, 'VALIDATION');
  choose(snapshotFile);
  const cancelled = await call('backup', 'preview');
  assert(cancelled.ok && cancelled.data);
  assert((await call('backup', 'discard', cancelled.data.token)).ok);
  assert.equal((await call('backup', 'commit', cancelled.data.token)).error.code, 'CONFLICT');

  await open('草坪', '知识回旋镖');
  const extra = await call('cards', 'create', { ...cardInput, question: '仅存在于替换前备份' });
  assert(extra.ok);
  const oldReview = await call('cards', 'beginReview');
  assert(oldReview.ok && oldReview.data);
  await open('邮局', '明日快递');
  let releaseOpen: (() => void) | undefined;
  shell.openExternal = () => new Promise<void>((resolve) => { releaseOpen = resolve; });
  await run(`window.rgInFlight=window.recallGarden.parcels.change({action:'open',id:${JSON.stringify(data.openLater.id)}}); true`);
  await waitFor('native open intentionally pending', () => !!releaseOpen);
  await open('设置', '小岛设置');
  const waiting = await call('backup', 'preview');
  assert(waiting.ok && waiting.data);
  assert.equal((await call('backup', 'commit', waiting.data.token)).error.code, 'CONFLICT');
  releaseOpen?.();
  assert((await run('window.rgInFlight')).ok);
  assert.equal(useDatabase((db) => db.prepare('SELECT notifiedDueAt IS NOT NULL AS marked, notificationAttemptAt FROM knowledge_cards WHERE id=?')
    .get(extra.data.id)?.notificationAttemptAt), null);

  useDatabase((db) => db.exec("CREATE TRIGGER fail_restore BEFORE INSERT ON knowledge_cards BEGIN SELECT RAISE(ABORT,'test'); END"));
  const failed = await call('backup', 'commit', waiting.data.token);
  assert(!failed.ok && failed.error.code === 'IO' && failed.error.message.includes('已回滚'));
  useDatabase((db) => db.exec('DROP TRIGGER fail_restore'));
  assert.equal(useDatabase((db) => db.prepare('SELECT count(*) AS n FROM knowledge_cards').get()?.n), 3);
  await press('数据');
  await press('选择备份并预览');
  await waitFor('visible preview', () => run(`Boolean(document.querySelector('[aria-label=恢复预览]'))`));
  await capture(panel, '09-preview.png');
  await press('确认整体恢复');
  await waitFor('restored with a recovery path', () => run(`document.body.textContent.includes('恢复完成 · 替换前备份')`));
  await capture(panel, '10-restored.png');
  const rescuePath = await run(`document.querySelector('.system-settings [role=status] .knowledge-text').textContent`);
  const rescue = validateBackup(JSON.parse(readFileSync(rescuePath, 'utf8')));
  assert(rescue.cards.some((item) => item.id === extra.data.id));
  assert.equal((await call('backup', 'commit', waiting.data.token)).error.code, 'CONFLICT');
  assert.equal(useDatabase((db) => db.prepare('SELECT count(*) AS n FROM review_logs').get()?.n), 2);

  await open('草坪', '知识回旋镖');
  assert.equal((await call('cards', 'reveal', oldReview.data.token)).error.code, 'CONFLICT');
  assert.equal((await call('cards', 'overview', { term: '', filter: 'all', offset: 0 })).data.counts.total, 2);
  await open('池塘', '知识钓鱼池');
  assert.equal((await call('cards', 'reviewSummary')).data.due, 1);
  await open('邮局', '明日快递');
  assert.equal((await call('parcels', 'overview')).data.items.length, 3);
  await open('图书馆', '知识档案');
  assert.equal((await page()).data.items.length, 6);
  console.info('[phase05] Library desktop smoke initial PASS (archive links, statistics, settings, safe restore with failure and write race)');
  app.quit();
}

function fail(reason: unknown) {
  console.error('[phase05] Library desktop smoke FAIL', reason);
  app.exit(1);
}
process.once('uncaughtException', fail);
void main().catch(fail);
