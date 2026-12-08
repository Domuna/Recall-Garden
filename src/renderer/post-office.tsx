import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeWebLink, parcelStatuses } from '../shared/parcels';
import type { Parcel, ParcelCommand, ParcelCompose, ParcelOverview, ParcelStatus } from '../shared/parcels';
import { resolveParcelSchedule } from '../shared/parcel-time';
import type { Result } from '../shared/ipc-contract';
import { draftSchedule, editParcelDraft, newParcelDraft, ParcelForm } from './parcel-form';
import type { ParcelDraft } from './parcel-form';
import './post-office.css';

const statuses = Object.keys(parcelStatuses) as ParcelStatus[];
const dateLabel = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' });
const emptyText: Record<ParcelStatus, string> = {
  delivered: '暂时没有待签收的快递。', scheduled: '暂时没有运输中的快递。',
  reading: '拆开快递后，网页会留在这里，直到你标记读完。', archived: '标记读完的快递会归档在这里。',
};

interface Feedback { message: string; error?: boolean }

export function PostOffice({ active }: { active: boolean }) {
  const api = window.recallGarden.parcels;
  const [overview, setOverview] = useState<ParcelOverview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<ParcelStatus>('delivered');
  const [draft, setDraft] = useState<ParcelDraft | null>(null);
  const [duplicate, setDuplicate] = useState<Parcel | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState<string | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<ParcelCompose | null>(null);
  const [offeredLink, setOfferedLink] = useState('');
  const [offeredInspect, setOfferedInspect] = useState<ParcelCompose['inspect']>();
  const lastCompose = useRef(0);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    if (!active) return;
    const id = ++requestId.current;
    try {
      const result = await api.overview();
      if (requestId.current !== id) return;
      if (result.ok) { setOverview(result.data); setLoadError(''); }
      else setLoadError(result.error.message);
    } catch {
      if (requestId.current === id) setLoadError('无法读取快递，请重试。');
    }
  }, [active, api]);

  useEffect(() => {
    if (!active) return;
    let listening = true;
    const cancelChange = api.onChanged(() => void refresh());
    const cancelCompose = api.onCompose(setIncoming);
    void refresh();
    void api.getCompose().then((result) => {
      if (listening && result.ok && result.data) setIncoming((before) => {
        const next = result.data;
        return next && next.serial > (before?.serial ?? 0) ? next : before;
      });
    }).catch(() => { if (listening) setFeedback({ message: '无法恢复新建入口，请从邮局点击新建。', error: true }); });
    return () => { listening = false; requestId.current++; cancelChange(); cancelCompose(); };
  }, [active, api, refresh]);

  useEffect(() => {
    if (!incoming || incoming.serial <= lastCompose.current) return;
    lastCompose.current = incoming.serial;
    if (incoming.inspect) {
      if (draft) setOfferedInspect(incoming.inspect);
      else {
        setTab(incoming.inspect.parcel.status);
        if (incoming.inspect.edit) setDraft(editParcelDraft(incoming.inspect.parcel));
      }
      return;
    }
    if (draft?.item || (draft?.url && incoming.url && draft.url !== incoming.url)) {
      if (incoming.url) setOfferedLink(incoming.url);
      else setFeedback({ message: '当前快递仍在编辑。保存或取消后可新建。' });
    } else if (draft && incoming.url) {
      setDraft({ ...draft, url: incoming.url });
    } else if (!draft) {
      setDraft(newParcelDraft(incoming.url));
      setFeedback(null);
    }
  }, [incoming, draft]);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  useEffect(() => {
    if (!feedback || feedback.error) return;
    const timer = window.setTimeout(() => setFeedback(null), 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function run<T>(action: () => Promise<Result<T>>, success: (data: T) => void) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await action();
      if (result.ok) success(result.data);
      else setFeedback({ message: result.error.message, error: true });
    } catch {
      setFeedback({ message: '邮局操作未完成，请重试。', error: true });
    } finally {
      setBusy(false);
    }
  }

  function changeDraft(next: ParcelDraft) { setDraft(next); setDuplicate(null); }

  function submit(confirmedDuplicateId?: string) {
    if (!draft) return;
    const schedule = draftSchedule(draft);
    if (schedule) {
      const preview = resolveParcelSchedule(schedule, Date.now());
      if (!preview.ok) { setFeedback({ message: preview.message, error: true }); return; }
    }
    if (draft.item) {
      const { id } = draft.item;
      void run(() => api.change({ action: 'edit', id, title: draft.title, note: draft.note, schedule }), () => {
        setDraft(null);
        if (schedule) setTab(schedule.kind === 'now' ? 'delivered' : 'scheduled');
        setFeedback({ message: '已保存修改。' });
      });
      return;
    }
    if (!schedule || !normalizeWebLink(draft.url)) {
      setFeedback({ message: '请输入有效的 HTTP 或 HTTPS 网页链接。', error: true });
      return;
    }
    void run(() => api.create({ url: draft.url, title: draft.title, note: draft.note, schedule, confirmedDuplicateId }), (result) => {
      if (result.outcome === 'duplicate') { setDuplicate(result.parcel); return; }
      setDraft(null);
      setDuplicate(null);
      setTab(result.parcel.status);
      setFeedback({ message: result.parcel.status === 'delivered' ? '快递已送达，可以拆开。' : '快递已寄出。' });
    });
  }

  function change(action: Exclude<ParcelCommand['action'], 'edit'>, id: string) {
    void run(() => api.change({ id, action }), () => {
      if (action === 'open') { setTab('reading'); setFeedback({ message: '已交给系统浏览器。' }); }
      if (action === 'archive') { setTab('archived'); setFeedback({ message: '已归档。' }); }
      if (action === 'reread') { setTab('delivered'); setFeedback({ message: '已放回待签收。' }); }
      if (action === 'remove') { setArmed(null); setUndo(id); setFeedback({ message: '已删除快递。' }); }
      if (action === 'undoRemove') { setUndo(null); setFeedback({ message: '已恢复快递。' }); }
    });
  }

  const items = overview?.items ?? [];
  const group = items.filter((parcel) => parcel.status === tab);
  return <section className="post-office" aria-label="明日快递">
    <div className="post-toolbar">
      {!draft && <button className="post-primary" type="button" disabled={Boolean(loadError)}
        onClick={() => { changeDraft(newParcelDraft()); setFeedback(null); }}>新建快递</button>}
      {overview && <span className="post-hint">{overview.shortcut.accelerator ?? '快捷键未注册，仍可手动新建。'}</span>}
    </div>
    {overview?.notifications === 'link-needed' && <div className="post-notices">
      <span>Windows 通知尚未登记。</span>
      <button type="button" onClick={() => void window.recallGarden.openPanel('settings')}>前往设置</button>
    </div>}
    {overview?.notifications === 'unavailable' && <p className="post-hint">Windows 通知可在打包版配置。</p>}
    {offeredInspect && <div className="post-notices">
      <span>图书馆请求打开「{offeredInspect.parcel.title}」。</span>
      <button type="button" onClick={() => {
        setTab(offeredInspect.parcel.status);
        setDraft(offeredInspect.edit ? editParcelDraft(offeredInspect.parcel) : null);
        setDuplicate(null);
        setOfferedInspect(undefined);
      }}>打开并替换当前草稿</button>
      <button type="button" onClick={() => setOfferedInspect(undefined)}>保留草稿</button>
    </div>}
    {offeredLink && <div className="post-notices">
      <span>已收到另一个网页链接，当前快递仍在编辑。</span>
      <button type="button" onClick={() => { changeDraft(newParcelDraft(offeredLink)); setOfferedLink(''); }}>用此链接新建</button>
      <button type="button" onClick={() => setOfferedLink('')}>保留当前草稿</button>
    </div>}
    {draft && <ParcelForm draft={draft} busy={busy} onDraft={changeDraft} onSubmit={() => submit()}
      onCancel={() => { setDraft(null); setDuplicate(null); setFeedback(null); }}
      onClipboard={() => void run(api.readClipboardLink, (url) => {
        changeDraft({ ...draft, url });
        setFeedback({ message: '链接已填入，确认寄出后保存。' });
      })} />}
    {duplicate && <div className="post-notices" aria-live="polite">
      <p>已有同一链接的快递「{duplicate.title}」。</p>
      <button type="button" disabled={busy} onClick={() => changeDraft(editParcelDraft(duplicate))}>编辑已有快递</button>
      <button type="button" disabled={busy} onClick={() => submit(duplicate.id)}>仍然寄出</button>
      <button type="button" onClick={() => setDuplicate(null)}>取消重复创建</button>
    </div>}
    {loadError && <div className="post-notices is-error" role="alert">{loadError} <button type="button" onClick={() => void refresh()}>重试</button></div>}
    {feedback && <p className={feedback.error ? 'post-feedback is-error' : 'post-feedback'} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
    {undo && <button type="button" disabled={busy} onClick={() => change('undoRemove', undo)}>撤销删除</button>}

    <nav className="post-tabs" aria-label="快递状态">
      {statuses.map((status) => <button key={status} type="button" aria-pressed={tab === status} data-status={status}
        onClick={() => { setTab(status); setArmed(null); }}>
        {parcelStatuses[status]} <span>{items.filter((item) => item.status === status).length}</span>
      </button>)}
    </nav>
    {!overview && !loadError && <p className="post-empty" role="status">正在读取邮局…</p>}
    {overview && group.length === 0 && <p className="post-empty">{emptyText[tab]}</p>}
    <ul className="post-list" aria-label={parcelStatuses[tab]}>
      {group.map((item) => <li key={item.id} data-parcel-id={item.id}>
        <h2>{item.title}</h2>
        <p className="post-host" title={item.url}>{normalizeWebLink(item.url)?.hostname}</p>
        <p className="post-when">{item.status === 'scheduled' ? '计划送达' : item.status === 'archived' ? '归档于' : '送达于'}{' '}
          <time>{dateLabel.format(item.status === 'archived' ? item.archivedAt ?? item.dueAt : item.deliveredAt ?? item.dueAt)}</time></p>
        {item.note && <p className="post-note">{item.note}</p>}
        <div className="post-actions">
          {item.status === 'scheduled' && <button type="button" disabled={busy} onClick={() => change('open', item.id)}>提前签收</button>}
          {item.status === 'delivered' && <button type="button" className="post-primary" disabled={busy} onClick={() => change('open', item.id)}>拆开阅读</button>}
          {item.status === 'reading' && <>
            <button type="button" className="post-primary" disabled={busy} onClick={() => change('archive', item.id)}>标记读完</button>
            <button type="button" disabled={busy} onClick={() => change('open', item.id)}>再次打开</button>
          </>}
          {item.status === 'archived' && <button type="button" disabled={busy} onClick={() => change('reread', item.id)}>重新阅读</button>}
          {(item.status === 'reading' || item.status === 'archived') &&
            <button type="button" disabled={busy} onClick={() => void run(() => window.recallGarden.cards.fromParcel(item.id), () => {})}>
              创建知识回旋镖
            </button>}
          <button type="button" disabled={busy} onClick={() => { changeDraft(editParcelDraft(item)); setFeedback(null); }}>编辑</button>
          <button type="button" disabled={busy} onClick={() => void run(() => api.copyLink(item.id), () => setFeedback({ message: '链接已复制。' }))}>复制链接</button>
          {armed === item.id ? <>
            <button type="button" className="post-delete" disabled={busy} onClick={() => change('remove', item.id)}>确认删除</button>
            <button type="button" onClick={() => setArmed(null)}>保留</button>
          </> : <button type="button" disabled={busy} onClick={() => setArmed(item.id)}>删除</button>}
        </div>
      </li>)}
    </ul>
  </section>;
}
