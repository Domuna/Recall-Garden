import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, clipboard, powerMonitor } from 'electron';
import type { WebContents } from 'electron';
import { createDesktop } from '../src/main/windows/desktop';
import { dayMs } from '../src/shared/review';
import { islandFishLimit } from '../src/shared/fish';
import type { CardOverview, KnowledgeCard } from '../src/shared/cards';

const profile = process.env.RECALL_GARDEN_SMOKE_PROFILE;
assert(profile, 'Run through npm run smoke:knowledge');
app.setPath('userData', profile);

const reopen = process.argv.includes('--smoke-reopen');
const databasePath = join(profile, 'recall-garden.sqlite');
const clockPath = join(profile, 'knowledge-clock.json');
const parcelId = '11111111-1111-4111-8111-111111111111';
const linkedQuestion = '为什么要先回想，再看答案？';
const linkedAnswer = '主动提取记忆能发现薄弱点。';
const overviewQuery = { term: '', filter: 'all', offset: 0 };
let now = reopen ? Number(readFileSync(clockPath, 'utf8')) : Date.now();

async function waitFor(label: string, predicate: () => unknown | Promise<unknown>) {
  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await delay(60);
  }
  throw Error('Timed out: ' + label);
}

async function click(contents: WebContents, label: string) {
  const literal = JSON.stringify(label);
  await contents.executeJavaScript(`(() => {
    const button = [...document.querySelectorAll('button')].find((el) => !el.closest('[hidden]') && !el.disabled
      && (el.textContent.trim() === ${literal} || el.getAttribute('aria-label') === ${literal}));
    if (!button) throw Error('Button unavailable: ' + ${literal});
    button.click();
  })()`);
}

function input(contents: WebContents, field: string, value: string) {
  return contents.executeJavaScript(`(() => {
    const field = document.querySelector(${JSON.stringify('[name="' + field + '"]')});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
  })()`);
}

async function capture(window: BrowserWindow, name: string) {
  await window.webContents.executeJavaScript(`new Promise((resolve) => {
    const timeout = setTimeout(resolve, 400);
    requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timeout); resolve(); }));
  })`);
  const screenshot = await window.webContents.capturePage();
  assert(!screenshot.isEmpty());
  writeFileSync(join(__dirname, name), screenshot.toPNG());
}

function readDB<T>(query: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try { return query(db); } finally { db.close(); }
}

async function main() {
  if (!reopen) {
    const legacy = new DatabaseSync(databasePath);
    try { legacy.exec(readFileSync(join(__dirname, 'phase02.sql'), 'utf8')); } finally { legacy.close(); }
  }
  await app.whenReady();
  const desktop = createDesktop(() => now);
  await desktop.load();
  const widget = BrowserWindow.getAllWindows().find((win) => win.getTitle() === 'Recall Garden');
  const panel = BrowserWindow.getAllWindows().find((win) => win.getTitle() === 'Recall Garden · 功能面板');
  assert(widget && panel);
  const panelWindow = panel;
  const contents = panel.webContents;
  const widgetView = widget.webContents;
  const evaluate = (script: string) => contents.executeJavaScript(script);
  const call = (method: string, ...args: unknown[]) => evaluate(`window.recallGarden.cards.${method}(${args.map((arg) => JSON.stringify(arg)).join(',')})`);
  async function openScene(label: string, heading: string) {
    await waitFor('scene available', () => widgetView.executeJavaScript(`Boolean(document.querySelector('.scene-target'))`));
    await widgetView.executeJavaScript(`document.querySelector(${JSON.stringify('.scene-target[aria-label="' + label + '"]')})
      .dispatchEvent(new MouseEvent('click', {bubbles:true}))`);
    await waitFor(heading, () => panelWindow.isVisible() && evaluate(`document.querySelector('h1')?.textContent === ${JSON.stringify(heading)}`));
  }
  async function overview(): Promise<CardOverview> {
    const result = await call('overview', overviewQuery);
    assert(result.ok, 'read cards over active field IPC');
    return result.data as CardOverview;
  }
  async function createViaBridge(question: string, firstReturn: 0 | 1 | 3 | 7): Promise<KnowledgeCard> {
    const result = await call('create', { question, answer: '隔离测试答案', note: '', excerpt: '',
      sourceUrl: '', sourceTitle: '', tags: [], parcelId: null, firstReturn });
    assert(result.ok);
    return result.data as KnowledgeCard;
  }
  async function counts(flying: number, due: number) {
    await waitFor('island knowledge counts ' + flying + '/' + due, () => widgetView.executeJavaScript(`(() => {
      const state = document.querySelector('.widget-knowledge')?.dataset;
      const pond = document.querySelector('.widget-pond')?.dataset;
      return Number(state?.flying ?? 0) === ${flying} && Number(state?.due ?? 0) === ${due}
        && Number(pond?.count ?? 0) === ${due} && document.querySelectorAll('.knowledge-fish').length === ${Math.min(islandFishLimit, due)};
    })()`));
  }

  if (reopen) {
    await openScene('草坪', '知识回旋镖');
    const state = await overview();
    assert(state.items.some((item) => item.question === linkedQuestion && item.stage === 1 && item.status === 'flying'));
    assert(state.items.some((item) => item.question === '退出期间到期' && item.status === 'due'));
    assert.equal(readDB((db) => db.prepare('SELECT count(*) AS n FROM review_logs').get()?.n), 2);
    const notice = () => readDB((db) => db.prepare('SELECT notifiedDueAt,notificationAttemptAt FROM knowledge_cards WHERE question=?').get('退出期间到期'));
    const before = notice();
    assert.equal(before?.notificationAttemptAt, now);
    now += 100_000;
    powerMonitor.emit('resume');
    assert.deepEqual(notice(), before);
    await counts(2, 1);
    console.info('[phase03] Knowledge desktop smoke reopen PASS (real process restart, injected UTC clock, no duplicate notification)');
    app.quit();
    return;
  }

  assert.equal(readDB((db) => db.prepare('PRAGMA user_version').get()?.user_version), 3);
  assert.equal(readDB((db) => db.prepare('SELECT note FROM parcels WHERE id=?').get(parcelId)?.note), 'Phase 02 测试资料');
  assert.equal(await widgetView.executeJavaScript(`Boolean(document.querySelector('.widget-pond'))`), false);
  assert.equal((await widgetView.executeJavaScript(`window.recallGarden.cards.overview({term:'',filter:'all',offset:0})`)).error.code, 'FORBIDDEN');

  await openScene('邮局', '明日快递');
  await waitFor('archive tab', () => evaluate(`Boolean(document.querySelector('.post-tabs [data-status=archived]'))`));
  await evaluate(`document.querySelector('.post-tabs [data-status=archived]').click()`);
  await waitFor('migrated parcel appears', () => evaluate(`document.querySelector('.post-list h2')?.textContent === '本地知识库整理笔记'`));
  await capture(panel, '01-parcel-source.png');
  await click(contents, '创建知识回旋镖');
  await waitFor('linked draft', () => evaluate(`document.querySelector('.knowledge-editor .knowledge-source')?.textContent.includes('本地知识库整理笔记')`));
  await input(contents, 'question', linkedQuestion);
  await input(contents, 'answer', linkedAnswer);
  const originalClipboard = clipboard.readText;
  try {
    clipboard.readText = async () => '读完后合上笔记，先写下自己记得的内容。';
    await click(contents, '从剪贴板导入');
    await waitFor('clipboard becomes excerpt', () => evaluate(`document.querySelector('[name=excerpt]')?.value.includes('合上笔记')`));
  } finally { clipboard.readText = originalClipboard; }
  await capture(panel, '02-linked-draft.png');
  await click(contents, '投出回旋镖');
  await counts(1, 0);
  const linked = (await overview()).items.find((item) => item.question === linkedQuestion);
  assert(linked && linked.stage === 0 && linked.status === 'flying');
  const detail = await call('detail', linked.id);
  assert(detail.ok && detail.data.parcelId === parcelId && detail.data.sourceUrl === 'https://example.org/garden?chapter=2');
  assert.equal(readDB((db) => db.prepare('SELECT status FROM parcels WHERE id=?').get(parcelId)?.status), 'archived');
  await waitFor('rendered flying entry', () => evaluate(`document.querySelector('.knowledge-list')?.textContent.includes(${JSON.stringify(linkedQuestion)})`));
  assert.equal(await evaluate(`document.querySelector('.knowledge-list').textContent.includes(${JSON.stringify(linkedAnswer)})`), false);
  await capture(panel, '03-flying.png');

  const hotkey = (await overview()).shortcut;
  console.info('[phase03] card shortcut registered:', hotkey.accelerator ?? 'unavailable');
  assert.equal((await call('create', { question: '', sourceUrl: 'file:///C:/private.txt' })).error.code, 'VALIDATION');
  const beforeReturn = await call('beginReview');
  assert(beforeReturn.ok && beforeReturn.data === null);

  now = linked.dueAt;
  powerMonitor.emit('resume');
  await counts(0, 1);
  const marker = readDB((db) => db.prepare('SELECT notifiedDueAt,notificationAttemptAt FROM knowledge_cards WHERE id=?').get(linked.id));
  assert.equal(marker?.notifiedDueAt, linked.dueAt);
  assert.equal(marker?.notificationAttemptAt, now);
  await capture(widget, '04-island-returned.png');
  await openScene('池塘', '知识钓鱼池');
  await waitFor('pond uses same due count', () => evaluate(`document.querySelector('[data-pond-due]')?.dataset.pondDue === '1'`));
  await openScene('草坪', '知识回旋镖');
  const first = await call('beginReview');
  assert(first.ok && first.data.question === linkedQuestion && !('answer' in first.data));
  assert.equal((await call('score', first.data.token, 'good')).error.code, 'CONFLICT');
  await click(contents, '关闭面板');
  await openScene('草坪', '知识回旋镖');
  assert.equal((await call('reveal', first.data.token)).error.code, 'CONFLICT');
  assert.equal((await overview()).counts.due, 1);
  assert.equal(readDB((db) => db.prepare('SELECT count(*) AS n FROM review_logs').get()?.n), 0);

  await waitFor('review action ready', () => evaluate(`[...document.querySelectorAll('.knowledge button')].some(b=>b.textContent==='开始复习' && !b.disabled)`));
  await click(contents, '开始复习');
  await waitFor('prompt before answer', () => evaluate(`Boolean(document.querySelector('.knowledge-review h2')) && !document.querySelector('.knowledge-review').textContent.includes(${JSON.stringify(linkedAnswer)})`));
  await capture(panel, '05-review-question.png');
  await click(contents, '翻开答案');
  await waitFor('answer revealed', () => evaluate(`document.querySelector('.knowledge-review .knowledge-text')?.textContent === ${JSON.stringify(linkedAnswer)}`));
  await capture(panel, '06-review-answer.png');
  await click(contents, '记住了');
  await waitFor('review result', () => evaluate(`document.querySelector('.knowledge-review h2')?.textContent === '本轮复习完成'`));
  await counts(1, 0);
  await capture(panel, '07-review-rescheduled.png');
  const rescheduled = readDB((db) => db.prepare('SELECT stage,dueAt FROM knowledge_cards WHERE id=?').get(linked.id));
  assert.equal(rescheduled?.stage, 1);
  assert.equal(rescheduled?.dueAt, now + 3 * dayMs);
  await click(contents, '下一张');
  await waitFor('review queue finished', () => evaluate(`Boolean(document.querySelector('.knowledge-tabs'))`));

  await widgetView.executeJavaScript(`(() => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', '拖入的选中文字');
    document.querySelector('.scene-target[aria-label=草坪]').dispatchEvent(new DragEvent('drop', {bubbles:true,cancelable:true,dataTransfer:transfer}));
  })()`);
  await waitFor('text drop becomes an unsaved excerpt', () => evaluate(`document.querySelector('[name=excerpt]')?.value === '拖入的选中文字'`));
  assert.equal((await overview()).counts.total, 1);
  await click(contents, '取消');

  const concurrent = await createViaBridge('重复评分测试', 0);
  const trial = await call('beginReview');
  assert(trial.ok && trial.data.question === concurrent.question);
  assert((await call('reveal', trial.data.token)).ok);
  const result = await Promise.all([call('score', trial.data.token, 'hard'), call('score', trial.data.token, 'hard')]);
  assert.equal(result.filter((outcome) => outcome.ok).length, 1);
  assert.equal(result.find((outcome) => !outcome.ok)?.error.code, 'CONFLICT');
  assert.equal(readDB((db) => db.prepare('SELECT count(*) AS n FROM review_logs WHERE cardId=?').get(concurrent.id)?.n), 1);
  const pending = await createViaBridge('退出期间到期', 1);
  // Keep the concurrent card later than the restart clock so only the exit test is overdue.
  assert((await call('change', { action: 'reset', id: concurrent.id, firstReturn: 7 })).ok);
  writeFileSync(clockPath, String(pending.dueAt + 5000));
  console.info('[phase03] Knowledge desktop smoke initial PASS (migration, source, review, badges, IPC and injected clipboard/drop/resume)');
  app.quit();
}

process.once('uncaughtException', fail);
function fail(error: unknown) {
  console.error('[phase03] Knowledge desktop smoke FAIL', error);
  app.exit(1);
}
void main().catch(fail);
