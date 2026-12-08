import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, globalShortcut, powerMonitor, shell } from 'electron';
import type { WebContents } from 'electron';
import { createDesktop } from '../src/main/windows/desktop';
import type { Parcel } from '../src/shared/parcels';

const profile = process.env.RECALL_GARDEN_SMOKE_PROFILE;
assert(profile, 'Run through npm run smoke:parcels');
app.setPath('userData', profile);
const databasePath = join(profile, 'recall-garden.sqlite');

async function waitFor(label: string, condition: () => boolean | Promise<boolean>, limit = 5000): Promise<void> {
  const end = Date.now() + limit;
  while (Date.now() < end) {
    if (await condition()) return;
    await delay(120);
  }
  throw new Error(`Timed out: ${label}`);
}

async function click(contents: WebContents, label: string) {
  await contents.executeJavaScript(`(() => {
    const button = [...document.querySelectorAll('button')].find((el) => !el.closest('[hidden]')
      && (el.textContent.trim() === ${JSON.stringify(label)} || el.getAttribute('aria-label') === ${JSON.stringify(label)}));
    if (!button) throw Error('Button unavailable');
    button.click();
  })()`);
}

function input(contents: WebContents, name: string, value: string) {
  return contents.executeJavaScript(`(() => {
    const field = document.querySelector(${JSON.stringify(`[name="${name}"]`)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  })()`);
}

async function capture(window: BrowserWindow, name: string) {
  await window.webContents.executeJavaScript(`new Promise((resolve) => {
    const timeout = setTimeout(resolve, 400);
    requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timeout); resolve(); }));
  })`);
  const image = await window.webContents.capturePage();
  assert(!image.isEmpty(), 'screenshot must contain rendered pixels');
  writeFileSync(join(__dirname, name), image.toPNG());
}

function localTime(ms: number): string {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

async function items(panel: BrowserWindow): Promise<Parcel[]> {
  const result = await panel.webContents.executeJavaScript('window.recallGarden.parcels.overview()');
  assert(result.ok, 'read the post office through its production bridge');
  return result.data.items as Parcel[];
}

async function createScheduled(panel: BrowserWindow, title: string, path: string, milliseconds: number): Promise<Parcel> {
  const payload = {
    title, url: `https://example.org/${path}`, note: '自动化测试数据',
    schedule: { kind: 'custom', local: localTime(Date.now() + milliseconds) },
  };
  const result = await panel.webContents.executeJavaScript(`window.recallGarden.parcels.create(${JSON.stringify(payload)})`);
  assert(result.ok && result.data.outcome === 'created');
  return result.data.parcel as Parcel;
}

async function main(): Promise<void> {
  await app.whenReady();
  const desktop = createDesktop();
  await desktop.load();
  const widget = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden');
  const panel = BrowserWindow.getAllWindows().find((window) => window.getTitle() === 'Recall Garden · 功能面板');
  assert(widget && panel);
  await waitFor('island mounted', () => widget.webContents.executeJavaScript(`Boolean(document.querySelector('.scene-target'))`));
  const openPost = () => widget.webContents.executeJavaScript(`document.querySelector('.scene-target[aria-label="邮局"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  const postReady = () => waitFor('post office visible', () => panel.isVisible()
    && panel.webContents.executeJavaScript(`Boolean(document.querySelector('.post-office'))`));
  await openPost();
  await postReady();

  if (process.argv.includes('--smoke-reopen')) {
    const restored = await items(panel);
    assert(restored.some((item) => item.title === '像素地图参考' && item.status === 'archived'));
    assert(restored.some((item) => item.title === '退出后补查' && item.status === 'delivered'));
    await waitFor('startup overdue badge', () => widget.webContents.executeJavaScript(`document.querySelector('.widget-parcels')?.dataset.count === '1'`));
    const resumable = await createScheduled(panel, '恢复事件测试', 'resume', 2500);
    assert.equal(resumable.status, 'scheduled');
    await delay(2800);
    assert.equal((await items(panel)).find(({ id }) => id === resumable.id)?.status, 'scheduled');
    powerMonitor.emit('resume');
    powerMonitor.emit('resume');
    await waitFor('resume badge', () => widget.webContents.executeJavaScript(`document.querySelector('.widget-parcels')?.dataset.count === '2'`));
    assert.equal((await items(panel)).find(({ id }) => id === resumable.id)?.status, 'delivered');
    console.info('[phase02] Startup persistence, overdue reconciliation and injected resume PASS');
    console.info('[phase02] Parcel desktop smoke reopen PASS');
    app.quit();
    return;
  }

  assert.deepEqual(await items(panel), []);
  assert.equal(await widget.webContents.executeJavaScript(`document.querySelector('.widget-parcels') === null`), true);
  assert.equal((await widget.webContents.executeJavaScript(`window.recallGarden.parcels.overview()`)).error.code, 'FORBIDDEN');
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.parcels.create({
    url:'javascript:alert(1)',title:'',note:'',schedule:{kind:'now'}
  })`)).error.code, 'VALIDATION');
  assert.equal((await panel.webContents.executeJavaScript(`window.recallGarden.parcels.change({action:'archive',id:'invalid'})`)).error.code, 'VALIDATION');
  console.info(`[phase02] Ctrl + Alt + R registration: ${globalShortcut.isRegistered('Control+Alt+R')}`);

  let browserOpened = false;
  const path = '/parcel-demo?step=read';
  const server = createServer((request, response) => {
    if (request.url === path) browserOpened = true;
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><title>Recall Garden 本地验收</title><h1>Recall Garden 已打开测试网页</h1>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}${path}`;
    await click(panel.webContents, '关闭面板');
    await widget.webContents.executeJavaScript(`(() => {
      const transfer = new DataTransfer();
      transfer.setData('text/uri-list', ${JSON.stringify(url)});
      document.querySelector('.scene-target[aria-label="邮局"]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    })()`);
    await postReady();
    await waitFor('drop opens a draft with the URL', () => panel.webContents.executeJavaScript(`document.querySelector('#parcel-url')?.value === ${JSON.stringify(url)}`));
    await input(panel.webContents, 'title', '像素地图参考');
    await input(panel.webContents, 'note', '读完后记下三个构图细节。');
    await input(panel.webContents, 'schedule', 'custom');
    await waitFor('custom date field', () => panel.webContents.executeJavaScript(`Boolean(document.querySelector('#parcel-local'))`));
    const scheduledAt = Date.now();
    await input(panel.webContents, 'local', localTime(scheduledAt + 55_000));
    await waitFor('rendered custom form', () => panel.webContents.executeJavaScript(`
      document.querySelector('#parcel-schedule').value === 'custom' && document.querySelector('#parcel-note').value === '读完后记下三个构图细节。'
    `));
    await capture(panel, '01-create.png');
    await click(panel.webContents, '寄出快递');
    await waitFor('transport listing', () => panel.webContents.executeJavaScript(`document.querySelector('.post-list h2')?.textContent === '像素地图参考'`));
    const [item] = await items(panel);
    assert(item && item.status === 'scheduled');
    await capture(panel, '02-transit.png');
    widget.close();
    assert(!widget.isVisible());
    await waitFor('actual timed delivery', () => widget.webContents.executeJavaScript(`window.recallGarden.parcels.widgetState().then((r) => r.data?.dueCount === 1)`), 95_000);
    desktop.showWidget();
    await openPost();
    await postReady();
    await panel.webContents.executeJavaScript(`document.querySelector('.post-tabs [data-status="delivered"]').click()`);
    await waitFor('delivered card', () => panel.webContents.executeJavaScript(`document.querySelector('.post-list h2')?.textContent === '像素地图参考'`));
    assert.equal((await items(panel))[0]?.status, 'delivered');
    const db = new DatabaseSync(databasePath, { readOnly: true });
    try {
      const notified = db.prepare('SELECT dueAt, notifiedDueAt FROM parcels WHERE id=?').get(item.id);
      assert.equal(notified?.notifiedDueAt, notified?.dueAt);
    } finally { db.close(); }
    await capture(panel, '03-delivered.png');
    await capture(widget, '03-island-badge.png');
    console.info(`[phase02] Timed delivery observed after ${Math.round((Date.now() - scheduledAt) / 1000)}s with delivery and notification marker in SQLite`);

    const nativeOpen = shell.openExternal;
    try {
      shell.openExternal = async () => { throw new Error('Injected browser failure'); };
      await click(panel.webContents, '拆开阅读');
      await waitFor('display injected browser error', () => panel.webContents.executeJavaScript(`Boolean(document.querySelector('.post-feedback.is-error'))`));
      assert.equal((await items(panel))[0]?.status, 'delivered');
    } finally { shell.openExternal = nativeOpen; }
    await click(panel.webContents, '拆开阅读');
    await waitFor('default browser fetched the correct local URL', () => browserOpened, 12_000);
    await waitFor('reading record', async () => (await items(panel))[0]?.status === 'reading');
    await waitFor('reading tab', () => panel.webContents.executeJavaScript(`document.querySelector('.post-tabs [data-status="reading"]').getAttribute('aria-pressed') === 'true'`));
    await capture(panel, '04-reading.png');
    await click(panel.webContents, '标记读完');
    await waitFor('archive record', async () => (await items(panel))[0]?.status === 'archived');
    await waitFor('archive tab', () => panel.webContents.executeJavaScript(`document.querySelector('.post-tabs [data-status="archived"]').getAttribute('aria-pressed') === 'true'`));
    await capture(panel, '05-archived.png');
    await waitFor('badge cleared on archive', () => widget.webContents.executeJavaScript(`document.querySelector('.widget-parcels') === null`));
    const pending = await createScheduled(panel, '退出后补查', 'startup', 4000);
    assert.equal(pending.status, 'scheduled');
  } finally {
    server.closeAllConnections();
    server.close();
  }
  console.info('[phase02] Parcel desktop smoke initial PASS');
  app.quit();
}

function fail(error: unknown) {
  console.error('[phase02] Parcel desktop smoke FAIL', error);
  app.exit(1);
}
process.once('uncaughtException', fail);
void main().catch(fail);
