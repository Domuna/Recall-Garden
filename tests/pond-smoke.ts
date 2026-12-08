import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, powerMonitor } from 'electron';
import type { WebContents } from 'electron';
import { createDesktop } from '../src/main/windows/desktop';
import { createCardStore } from '../src/main/cards/store';
import { dayMs } from '../src/shared/review';
import { islandFishLimit, pondFishLimit } from '../src/shared/fish';
import type { KnowledgeCard, ReviewSummary } from '../src/shared/cards';

const profile = process.env.RECALL_GARDEN_SMOKE_PROFILE;
assert(profile, 'Run through npm run smoke:pond');
app.setPath('userData', profile);
const database = join(profile, 'recall-garden.sqlite');
const expectedPath = join(profile, 'pond-expected.json');
const reopen = process.argv.includes('--smoke-reopen');
const question = '一个像素为什么需要对齐？';
const answer = '对齐可以保留像素边缘的清晰度。';

async function waitFor(label: string, condition: () => unknown | Promise<unknown>, maxMs = 7000) {
  const expires = Date.now() + maxMs;
  while (Date.now() < expires) {
    if (await condition()) return;
    await delay(25);
  }
  throw new Error('Timed out: ' + label);
}

function button(contents: WebContents, label: string, times = 1) {
  const literal = JSON.stringify(label);
  return contents.executeJavaScript(`(() => {
    const button = [...document.querySelectorAll('button')].find((item) => !item.closest('[hidden]') &&
      (item.textContent.trim() === ${literal} || item.getAttribute('aria-label') === ${literal}));
    if (!button || button.disabled) throw Error('Unavailable: ' + ${literal});
    for (let i=0; i<${times}; i++) button.click();
  })()`);
}

async function capture(window: BrowserWindow, filename: string) {
  await window.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(resolve))');
  const surface = await window.webContents.capturePage();
  assert(!surface.isEmpty());
  writeFileSync(join(__dirname, filename), surface.toPNG());
}

function inspect<T>(query: (db: DatabaseSync) => T, writable = false) {
  const db = new DatabaseSync(database, { readOnly: !writable });
  try { return query(db); } finally { db.close(); }
}

async function main() {
  const initialTime = new Date(2026, 11, 7, 14, 0).getTime();
  const expected = reopen ? JSON.parse(readFileSync(expectedPath, 'utf8')) as { now: number; reviewCount: number; due: number } : null;
  let now = expected?.now ?? initialTime;
  await app.whenReady();
  const desktop = createDesktop(() => now);
  await desktop.load();
  const widget = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden');
  const panel = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden · 功能面板');
  assert(widget && panel);
  const pane = panel;
  const contents = panel.webContents;
  const widgetView = widget.webContents;
  const run = (script: string) => contents.executeJavaScript(script);
  const call = (method: string, ...args: unknown[]) =>
    run(`window.recallGarden.cards.${method}(${args.map((arg) => JSON.stringify(arg)).join(',')})`);
  const click = (label: string, count?: number) => button(contents, label, count);
  const logCount = () => Number(inspect((db) => db.prepare('SELECT count(*) AS n FROM review_logs').get()?.n));
  const currentQuestion = () => run('document.querySelector(".knowledge-review h2")?.textContent');

  async function open(scene: string, title: string) {
    const selector = JSON.stringify('.scene-target[aria-label="' + scene + '"]');
    await waitFor('island input ready', () => widgetView.executeJavaScript(`Boolean(document.querySelector(${selector}))`));
    await widgetView.executeJavaScript(`document.querySelector(${selector}).dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    await waitFor(title, () => pane.isVisible() && run(`document.querySelector('h1')?.textContent === ${JSON.stringify(title)}`));
  }

  async function setAppearance(theme: 'day' | 'night', animations: boolean) {
    const result = await run(`window.recallGarden.setThemeSettings(${JSON.stringify({ theme, animations, location: { mode: 'clock' } })})`);
    assert(result.ok);
    await waitFor('appearance ' + theme + ' ' + animations, () => run(`(() => {
      const pond = document.querySelector('.pond-scene');
      return pond?.dataset.theme === '${theme}' && pond.dataset.motion === '${animations ? 'on' : 'off'}';
    })()`));
  }

  async function seed(title: string, firstReturn: 0 | 1 = 0): Promise<KnowledgeCard> {
    now++;
    const result = await call('create', { question: title, answer, note: '', excerpt: '', sourceUrl: '', sourceTitle: '',
      tags: [], parcelId: null, firstReturn });
    assert(result.ok, 'seed through grass production IPC');
    return result.data as KnowledgeCard;
  }

  async function summary(): Promise<ReviewSummary> {
    const result = await call('reviewSummary');
    assert(result.ok, 'read amount from the shared review service');
    return result.data as ReviewSummary;
  }

  async function checkAmounts(due: number, today: number, fishing = true) {
    await waitFor('rendered amount and fish ' + due + '/' + today, () => run(`(() => {
      const due = document.querySelector('[data-pond-due]')?.dataset.pondDue;
      const today = document.querySelector('[data-pond-today]')?.dataset.pondToday;
      return due === '${due}' && today === '${today}' &&
        document.querySelectorAll('[data-pond-fish]').length === ${fishing ? Math.min(due, pondFishLimit) : 0};
    })()`));
    await waitFor('island due amount ' + due, () => widgetView.executeJavaScript(`(() => {
      const field = Number(document.querySelector('.widget-knowledge')?.dataset.due ?? 0);
      const pond = Number(document.querySelector('.widget-pond')?.dataset.count ?? 0);
      return field === ${due} && pond === ${due} && document.querySelectorAll('.knowledge-fish').length === ${Math.min(due, islandFishLimit)};
    })()`));
  }

  async function phase(value: string) {
    await waitFor('pond scene ' + value, () => run(`document.querySelector('.pond-scene')?.dataset.phase === ${JSON.stringify(value)}`));
  }

  if (expected) {
    await open('池塘', '知识钓鱼池');
    await checkAmounts(expected.due, expected.reviewCount);
    assert.equal(logCount(), expected.reviewCount);
    const earliest = await call('beginReview');
    assert(earliest.ok && earliest.data?.question.startsWith('知识索引'));
    assert((await call('cancelReview', earliest.data.token)).ok);
    now += 14 * dayMs / 24;
    powerMonitor.emit('resume');
    await checkAmounts(expected.due, 0);
    now += dayMs;
    powerMonitor.emit('resume');
    await waitFor('overdue cards replenish fish', async () => (await summary()).due > expected.due);
    assert.equal(logCount(), expected.reviewCount);
    const existing = (await summary()).due;
    await open('草坪', '知识回旋镖');
    for (let count = existing; count < 100; count++) await seed('任务鱼验证 ' + count);
    await open('池塘', '知识钓鱼池');
    await checkAmounts(100, 0);
    await capture(panel, '09-hundred.png');
    for (let count = 0; count < 100; count++) {
      const next = await call('beginReview');
      assert(next.ok && next.data);
      assert((await call('reveal', next.data.token)).ok);
      assert((await call('score', next.data.token, 'hard')).ok);
    }
    await checkAmounts(0, 100);
    assert.equal(logCount(), expected.reviewCount + 100);
    console.info('[phase05] Pond caps covered 0, 1, 3, 5, 8, 9 and 100; all 100 reviews completed');
    console.info('[phase04] Pond desktop smoke reopen PASS (restart, local date rollover, return after injected resume)');
    app.quit();
    return;
  }

  await open('池塘', '知识钓鱼池');
  await setAppearance('day', true);
  await checkAmounts(0, 0);
  assert.equal((await summary()).nextDueAt, null);
  assert(await run(`document.querySelector('.pond-start').disabled`));
  assert.equal((await widgetView.executeJavaScript('window.recallGarden.cards.beginReview()')).error.code, 'FORBIDDEN');
  assert.equal((await call('overview', { term: '', filter: 'all', offset: 0 })).error.code, 'FORBIDDEN');
  await capture(panel, '01-empty.png');

  await open('草坪', '知识回旋镖');
  const first = await seed(question);
  await open('池塘', '知识钓鱼池');
  await checkAmounts(1, 0);
  await click('抛竿', 4);
  await phase('casting');
  await capture(panel, '03-cast.png');
  await phase('hooked');
  await capture(panel, '04-hook.png');
  await phase('review');
  assert.equal(await currentQuestion(), question);
  assert(!await run(`document.querySelector('.knowledge-review').textContent.includes(${JSON.stringify(answer)})`));
  const repeated = await Promise.all([call('beginReview'), call('beginReview')]);
  assert(repeated[0]?.ok && repeated[1]?.ok);
  assert.equal(repeated[0].data.token, repeated[1].data.token);
  const token = repeated[0].data.token as string;
  assert.equal((await call('score', token, 'good')).error.code, 'CONFLICT');
  await setAppearance('night', true);
  assert.equal(await currentQuestion(), question);
  assert.equal((await call('beginReview')).data.token, token);
  await click('翻开答案');
  await waitFor('answer visible', () => run(`document.querySelector('.pond .knowledge-text')?.textContent === ${JSON.stringify(answer)}`));
  await capture(panel, '05-answer.png');

  inspect((db) => db.exec("CREATE TRIGGER fail_review BEFORE UPDATE OF lastReviewedAt ON knowledge_cards BEGIN SELECT RAISE(ABORT,'injected test failure'); END"), true);
  await click('记住了');
  await waitFor('database error is visible', () => run(`Boolean(document.querySelector('.pond [role=alert]'))`));
  assert.equal(logCount(), 0);
  await checkAmounts(1, 0);
  await phase('review');
  inspect((db) => db.exec('DROP TRIGGER fail_review'), true);
  await click('记住了', 4);
  await phase('releasing');
  await capture(panel, '06-release.png');
  await checkAmounts(0, 1);
  assert.equal((await call('score', token, 'good')).error.code, 'CONFLICT');
  assert.equal(logCount(), 1);
  assert.equal((await summary()).nextDueAt, now + 3 * dayMs);
  await phase('done');
  await capture(panel, '07-completed.png');
  await click('结束本次复习');
  await waitFor('next return timestamp shown', () => run(`Boolean(document.querySelector('.pond-dock-controls time'))`));

  await open('草坪', '知识回旋镖');
  const seeded: KnowledgeCard[] = [];
  for (let index = 1; index <= 9; index++) {
    seeded.push(await seed('知识索引 ' + index));
    if ([3, 5, 8].includes(index)) {
      await open('池塘', '知识钓鱼池');
      await checkAmounts(index, 1);
      await open('草坪', '知识回旋镖');
    }
  }
  await open('池塘', '知识钓鱼池');
  await checkAmounts(9, 1);
  await capture(panel, '02-night.png');
  await setAppearance('day', true);
  await capture(panel, '02-day.png');
  console.info('[phase04] Renderer verified zero, one, and nine due cards with at most eight fish');

  await click('抛竿');
  await phase('casting');
  const closedToken = (await call('beginReview')).data.token;
  await click('关闭面板');
  await waitFor('panel hidden during cast', () => !pane.isVisible());
  await open('池塘', '知识钓鱼池');
  assert.equal((await call('reveal', closedToken)).error.code, 'CONFLICT');
  await checkAmounts(9, 1);

  await click('抛竿');
  await phase('casting');
  await click('跳过动画');
  await phase('review');
  assert.equal(await run(`getComputedStyle(document.querySelector('.pond-fish.is-hooked')).animationName`), 'none');
  assert.equal(await currentQuestion(), seeded[0]?.question);
  const switchedToken = (await call('beginReview')).data.token;
  await click('普通复习');
  await checkAmounts(9, 1, false);
  assert.equal((await call('reveal', switchedToken)).error.code, 'CONFLICT');
  await click('开始复习');
  await waitFor('ordinary prompt', async () => await currentQuestion() === seeded[0]?.question);
  await capture(panel, '08-plain.png');
  await click('翻开答案');
  await waitFor('ordinary answer shown', () => run(`Boolean(document.querySelector('.knowledge-review [aria-label=掌握程度]'))`));
  await click('有点模糊');
  await checkAmounts(8, 2, false);
  await waitFor('ordinary score result', async () => await currentQuestion() === '本轮复习完成');

  await click('下一张');
  await waitFor('next ordinary prompt', async () => await currentQuestion() === seeded[1]?.question);
  const staleToken = (await call('beginReview')).data.token;
  await open('邮局', '明日快递');
  assert.equal((await call('reveal', staleToken)).error.code, 'FORBIDDEN');
  await open('池塘', '知识钓鱼池');
  assert.equal((await call('reveal', staleToken)).error.code, 'CONFLICT');
  await checkAmounts(8, 2);
  await click('抛竿');
  await phase('casting');
  const hiddenToken = (await call('beginReview')).data.token;
  widget.close();
  await waitFor('widget and pond hidden', () => !pane.isVisible() && !widget.isVisible());
  assert.equal(logCount(), 2);
  desktop.showWidget();
  await open('池塘', '知识钓鱼池');
  await checkAmounts(8, 2);
  assert.equal((await call('score', hiddenToken, 'again')).error.code, 'CONFLICT');

  await setAppearance('night', false);
  await click('抛竿');
  await phase('review');
  assert.equal(await currentQuestion(), seeded[1]?.question);
  assert.equal(await run(`getComputedStyle(document.querySelector('.pond-glints')).animationName`), 'none');
  await click('翻开答案');
  await waitFor('again option available', () => run(`Boolean(document.querySelector('.knowledge-review [aria-label=掌握程度]'))`));
  await click('忘记了');
  await phase('done');
  await checkAmounts(7, 3);
  const ratings = inspect((db) => db.prepare('SELECT cardId, rating, oldInterval, newInterval FROM review_logs ORDER BY cycleDueAt, cardId').all());
  assert.deepEqual(ratings.map((row) => ({ ...row })), [{ cardId: first.id, rating: 'good', oldInterval: 1, newInterval: 3 },
    { cardId: seeded[0]?.id, rating: 'hard', oldInterval: 1, newInterval: 1 },
    { cardId: seeded[1]?.id, rating: 'again', oldInterval: 1, newInterval: 1 }]);

  await setAppearance('day', true);
  contents.debugger.attach('1.3');
  await contents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await waitFor('Windows Chromium reduced motion applied', () => run(`document.querySelector('.pond-scene').dataset.motion === 'off'`));
  await click('下一张');
  await phase('review');
  const pauseToken = (await call('beginReview')).data.token;
  assert((await call('reveal', pauseToken)).ok);
  const paused = seeded[2];
  assert(paused);
  inspect((db) => {
    const cards = createCardStore(db);
    cards.change({ id: paused.id, action: 'pause' }, now);
    cards.change({ id: paused.id, action: 'resume' }, now);
  }, true);
  assert.equal((await call('score', pauseToken, 'hard')).error.code, 'CONFLICT');
  assert.equal(logCount(), 3);
  contents.debugger.detach();

  await open('草坪', '知识回旋镖');
  const grass = await call('overview', { term: '', filter: 'all', offset: 0 });
  assert(grass.ok && grass.data.counts.flying === 3 && grass.data.counts.due === 7);
  for (let index = 0; index < 3; index++) {
    now++;
    const next = await call('beginReview');
    assert(next.ok && next.data);
    assert((await call('reveal', next.data.token)).ok);
    assert((await call('score', next.data.token, 'hard')).ok);
  }
  await open('池塘', '知识钓鱼池');
  await checkAmounts(4, 6);
  assert(await run(`document.querySelector('.pond-daily').textContent.includes('已达建议量，可以继续') && !document.querySelector('.pond-start').disabled`));
  writeFileSync(expectedPath, JSON.stringify({ now, reviewCount: logCount(), due: 4 }));
  console.info('[phase04] Pond desktop smoke initial PASS (animations, shared modes, transactions, counts, and cancellation)');
  app.quit();
}

function fail(error: unknown) {
  console.error('[phase04] Pond desktop smoke FAIL', error);
  app.exit(1);
}
process.once('uncaughtException', fail);
void main().catch(fail);
