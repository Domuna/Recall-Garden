import { useEffect, useRef, useState } from 'react';
import type { Result } from '../shared/ipc-contract';
import type { BackupCounts, BackupPreview } from '../shared/backup';
import type { PondMode, SystemSettings } from '../shared/settings';
import { Settings } from './settings';
import { ShortcutPicker } from './shortcut-picker';
import icon from './assets/brand/application.png';
import './knowledge.css';
import './library.css';

const tabs = { appearance: '外观', desktop: '桌面', alerts: '提醒', review: '复习', keys: '快捷键', data: '数据', about: '关于' } as const;
type Tab = keyof typeof tabs;

function Counts({ counts }: { counts: BackupCounts }) {
  return <dl className="archive-ratings backup-counts">
    <div><dt>快递</dt><dd>{counts.parcels} 件</dd></div>
    <div><dt>知识卡片</dt><dd>{counts.cards} 张</dd></div>
    <div><dt>复习记录</dt><dd>{counts.reviews} 条</dd></div>
  </dl>;
}

function BackupSettings() {
  const api = window.recallGarden.backup;
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [result, setResult] = useState<{ path: string; counts: BackupCounts; label: string } | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function run<T>(request: () => Promise<Result<T>>, accept: (value: T) => void) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem('');
    try {
      const done = await request();
      if (done.ok) accept(done.data);
      else setProblem(done.error.message);
    } catch { setProblem('备份操作未完成，请重试。'); }
    finally { running.current = false; setBusy(false); }
  }

  return <fieldset className="settings-group" disabled={busy}>
    <legend>本地备份与恢复</legend>
    <p className="settings-help">JSON 文件包含快递、卡片、复习记录及可移植偏好。文件内容可直接读取，请存放在可信目录。</p>
    <div className="knowledge-actions">
      <button type="button" onClick={() => void run(api.export, (data) => {
        if (data) { setResult({ ...data, label: '已导出备份' }); setPreview(null); }
      })}>导出 JSON 备份</button>
      <button type="button" onClick={() => {
        setResult(null); setPreview(null);
        void run(api.preview, setPreview);
      }}>选择备份并预览</button>
    </div>
    {preview && <section className="knowledge-notice" aria-label="恢复预览">
      <strong>备份校验通过</strong>
      <p className="knowledge-text">{preview.path}</p>
      <p className="knowledge-hint">导出于 {new Date(preview.exportedAt).toLocaleString('zh-CN')}</p>
      <Counts counts={preview.counts} />
      <p>确认后会整体替换当前数据。程序会先保存一份替换前备份。</p>
      <div className="knowledge-actions">
        <button className="knowledge-primary" type="button" onClick={() => void run(() => api.commit(preview.token), (data) => {
          setResult({ ...data, label: data.restartRequired ? '恢复完成，请重启应用以刷新界面 · 替换前备份' : '恢复完成 · 替换前备份' });
          setPreview(null);
        })}>确认整体恢复</button>
        <button type="button" onClick={() => void run(() => api.discard(preview.token), () => setPreview(null))}>取消</button>
      </div>
    </section>}
    {problem && <p className="knowledge-notice is-error" role="alert">{problem}</p>}
    {result && <section className="knowledge-notice" role="status">
      <strong>{result.label}</strong><p className="knowledge-text">{result.path}</p><Counts counts={result.counts} />
    </section>}
  </fieldset>;
}

export function UnifiedSettings() {
  const desktop = window.recallGarden;
  const api = desktop.settings;
  const [tab, setTab] = useState<Tab>('appearance');
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [goal, setGoal] = useState('');
  const [pondMode, setPondMode] = useState<PondMode>('fishing');
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [appearanceKey, setAppearanceKey] = useState(0);
  const running = useRef(false);

  useEffect(() => {
    let active = true;
    const accept = (data: SystemSettings) => { setSettings(data); setGoal(String(data.study.dailyGoal)); setPondMode(data.study.pondMode); };
    const refresh = () => void api.get().then((result) => {
      if (!active) return;
      if (result.ok) accept(result.data);
      else setFeedback({ text: result.error.message, error: true });
    }).catch(() => { if (active) setFeedback({ text: '无法读取系统设置。', error: true }); });
    const cancel = api.onChanged(refresh);
    const cancelRestore = desktop.backup.onRestored(() => { setAppearanceKey((key) => key + 1); refresh(); });
    refresh();
    return () => { active = false; cancel(); cancelRestore(); };
  }, [api, desktop]);

  async function run<T>(operation: () => Promise<Result<T>>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const result = await operation();
      if (result.ok) setFeedback({ text: '设置已应用。' });
      else setFeedback({ text: result.error.message, error: true });
    } catch { setFeedback({ text: '设置操作未完成，请重试。', error: true }); }
    finally { running.current = false; setBusy(false); }
  }

  return <section className="knowledge system-settings" aria-label="统一设置">
    <nav className="system-tabs" aria-label="设置分组">
      {(Object.keys(tabs) as Tab[]).map((item) => <button type="button" key={item} data-settings-tab={item} aria-pressed={tab === item}
        onClick={() => { setTab(item); setFeedback(undefined); }}>{tabs[item]}</button>)}
    </nav>
    {tab === 'appearance' && <Settings key={appearanceKey} />}
    {!settings && tab !== 'appearance' && tab !== 'data' && <p role="status">正在读取设置…</p>}
    {tab === 'desktop' && settings && <fieldset className="settings-group system-group" disabled={busy}>
      <legend>桌面行为</legend>
      <label className="animation-switch"><input type="checkbox" checked={settings.pinned} onChange={(event) => void run(() => api.pinned(event.target.checked))} />窗口置顶</label>
      <label className="animation-switch"><input type="checkbox" checked={settings.study.startHidden}
        onChange={(event) => void run(() => api.study({ ...settings.study, startHidden: event.target.checked }))} />启动后仅在托盘运行</label>
      <label className="animation-switch"><input type="checkbox" checked={settings.autostart === 'on'} disabled={settings.autostart === 'unavailable'}
        onChange={(event) => void run(() => api.autostart(event.target.checked))} />开机启动</label>
      {settings.autostart === 'unavailable' && <p className="settings-help">开机启动仅在 Windows 打包版中可用。</p>}
      <button type="button" onClick={() => void run(api.resetIsland)}>恢复小岛默认位置及尺寸</button>
      <button type="button" onClick={() => void run(api.dockPanel)}>重新吸附到小岛</button>
      <button type="button" onClick={() => void run(api.resetPanelSize)}>恢复默认面板尺寸</button>
      <p className="settings-help">拖动面板标题后可独立移动。拖动窗口边缘可调节面板尺寸。</p>
    </fieldset>}
    {tab === 'alerts' && settings && <fieldset className="settings-group system-group" disabled={busy}>
      <legend>到期提醒</legend>
      <label className="animation-switch"><input type="checkbox" checked={settings.study.parcelAlerts}
        onChange={(event) => void run(() => api.study({ ...settings.study, parcelAlerts: event.target.checked }))} />快递送达提醒</label>
      <label className="animation-switch"><input type="checkbox" checked={settings.study.cardAlerts}
        onChange={(event) => void run(() => api.study({ ...settings.study, cardAlerts: event.target.checked }))} />知识复习提醒</label>
      {settings.notifications === 'link-needed' && <button type="button" onClick={() => void run(api.configureNotifications)}>配置 Windows 系统通知</button>}
      {settings.notifications === 'ready' && <p className="settings-help">当前版本已登记 Windows 通知入口。</p>}
      {settings.notifications === 'unavailable' && <p className="settings-help">可在 Windows 打包版配置通知。</p>}
      <p className="settings-help">Windows 勿扰或禁用通知时，仍可在小岛查看待办。完全退出后停止提醒，下次启动补查逾期。</p>
    </fieldset>}
    {tab === 'review' && settings && <form onSubmit={(event) => {
      event.preventDefault();
      void run(() => api.study({ ...settings.study, dailyGoal: Number(goal), pondMode }));
    }}>
      <fieldset className="settings-group system-group" disabled={busy}>
        <legend>复习建议</legend>
        <label>每日建议数量 <input name="dailyGoal" type="number" min={1} max={50} required value={goal} onChange={(event) => setGoal(event.target.value)} /></label>
        <label>池塘默认模式 <select name="pondMode" value={pondMode} onChange={(event) => setPondMode(event.target.value === 'plain' ? 'plain' : 'fishing')}>
          <option value="fishing">钓鱼复习</option><option value="plain">普通复习</option>
        </select></label>
        <button className="knowledge-primary" type="submit">保存复习设置</button>
        <p className="settings-help">建议数量用于提示。达到建议量后可继续复习。</p>
      </fieldset>
    </form>}
    {tab === 'keys' && settings && <fieldset className="settings-group system-group" disabled={busy}>
      <legend>实际注册的快捷键</legend>
      <strong>新建快递</strong>
      <ShortcutPicker action="parcel" state={settings.shortcuts.parcel} busy={busy} onChange={(mode) => void run(() => api.shortcut('parcel', mode))} />
      <strong>新建知识回旋镖</strong>
      <ShortcutPicker action="card" state={settings.shortcuts.card} busy={busy} onChange={(mode) => void run(() => api.shortcut('card', mode))} />
    </fieldset>}
    {tab === 'data' && <BackupSettings />}
    {tab === 'about' && settings && <section className="system-group" aria-label="关于 Recall Garden">
      <img className="brand-icon" src={icon} alt="" width={48} height={48} />
      <h2>Recall Garden {settings.version}</h2>
      <p>在桌面安排阅读并主动回忆的小岛。</p>
      <ul><li>邮局延后送达要读的网页。</li><li>草坪保存知识卡片，安排返回时间。</li>
        <li>池塘提供普通与钓鱼复习。</li><li>图书馆汇总已读文章、知识与复习记录。</li></ul>
      <p>知识与偏好保存于本地。导出和恢复由你主动操作。</p>
      <button type="button" onClick={() => void run(() => desktop.openPanel('help'))}>查看使用引导</button>
      <p className="settings-help">像素素材由本项目绘制。Electron 和 React 使用 MIT 许可，SQLite 为公有领域，SunCalc 使用 BSD-2-Clause 许可。</p>
    </section>}
    {feedback && <p className={feedback.error ? 'knowledge-notice is-error' : 'knowledge-notice'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </section>;
}
