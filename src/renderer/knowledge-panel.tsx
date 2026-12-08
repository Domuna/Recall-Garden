import { useCallback, useEffect, useRef, useState } from 'react';
import { cardFilters, cardPageSize, parseCardText } from '../shared/cards';
import type { CardCommand, CardCompose, CardFilter, CardOverview, KnowledgeCard } from '../shared/cards';
import type { Result } from '../shared/ipc-contract';
import { reviewIntervals } from '../shared/review';
import type { FirstReturn } from '../shared/review';
import { CardEditor, cardDraft, ReturnSelect } from './card-editor';
import type { CardDraft } from './card-editor';
import { CardReview, returnDate } from './card-review';
import type { ReviewView } from './card-review';
import './knowledge.css';

type View = { kind: 'list' } | { kind: 'editor'; draft: CardDraft }
  | { kind: 'detail'; card: KnowledgeCard } | { kind: 'review'; review: ReviewView };
interface Feedback { message: string; error?: boolean }

function CardDetail({ card, busy, change, edit, close }: {
  card: KnowledgeCard; busy: boolean; change: (command: CardCommand) => void; edit: () => void; close: () => void;
}) {
  const [reset, setReset] = useState<FirstReturn | null>(null);
  const [remove, setRemove] = useState(false);
  return <article className="knowledge-detail">
    <h2>{card.question}</h2>
    <p className="knowledge-hint">{cardFilters[card.status]} · {reviewIntervals[card.stage]} 天档 · <time>{returnDate.format(card.dueAt)}</time></p>
    <h3>参考答案</h3>
    <p className="knowledge-text">{card.answer}</p>
    {card.excerpt && <><h3>原文摘录</h3><p className="knowledge-text">{card.excerpt}</p></>}
    {card.note && <><h3>自己的理解</h3><p className="knowledge-text">{card.note}</p></>}
    {card.tags.length > 0 && <p className="knowledge-hint">{card.tags.join(' · ')}</p>}
    {(card.sourceTitle || card.sourceUrl) && <div className="knowledge-source">
      {card.sourceTitle && <strong>{card.sourceTitle}</strong>}
      {card.sourceUrl && <><span>{card.sourceUrl}</span>
        <button type="button" disabled={busy} onClick={() => change({ action: 'openSource', id: card.id })}>打开来源</button></>}
    </div>}
    <div className="knowledge-actions">
      <button type="button" disabled={busy} onClick={edit}>编辑</button>
      <button type="button" disabled={busy} onClick={() => change({ action: card.status === 'paused' ? 'resume' : 'pause', id: card.id })}>
        {card.status === 'paused' ? '恢复' : '暂停'}
      </button>
      <button type="button" disabled={busy} onClick={() => setReset(1)}>重置返回</button>
      <button type="button" disabled={busy} onClick={() => setRemove(true)}>删除</button>
      <button type="button" onClick={close}>返回列表</button>
    </div>
    {reset !== null && <div className="knowledge-notice">
      <label>新的返回时间 <ReturnSelect value={reset} onChange={setReset} /></label>
      <button type="button" disabled={busy} onClick={() => { change({ action: 'reset', id: card.id, firstReturn: reset }); setReset(null); }}>确认重置</button>
      <button type="button" onClick={() => setReset(null)}>取消</button>
    </div>}
    {remove && <div className="knowledge-notice">
      <p>删除这张知识卡片？</p>
      <button type="button" disabled={busy} onClick={() => change({ action: 'remove', id: card.id })}>确认删除</button>
      <button type="button" onClick={() => setRemove(false)}>保留卡片</button>
    </div>}
  </article>;
}

export function KnowledgePanel({ active }: { active: boolean }) {
  const api = window.recallGarden.cards;
  const [view, setView] = useState<View>({ kind: 'list' });
  const [overview, setOverview] = useState<CardOverview | null>(null);
  const [filter, setFilter] = useState<CardFilter>('all');
  const [term, setTerm] = useState('');
  const [offset, setOffset] = useState(0);
  const [failure, setFailure] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<CardCompose | null>(null);
  const [offered, setOffered] = useState<CardCompose | null>(null);
  const seen = useRef(0);
  const request = useRef(0);
  const inOperation = useRef(false);

  const refresh = useCallback(async () => {
    if (!active) return;
    const version = ++request.current;
    try {
      const result = await api.overview({ term, filter, offset });
      if (request.current !== version) return;
      if (result.ok) {
        setOverview(result.data);
        setFailure('');
        if (!result.data.items.length && offset > 0) setOffset(0);
      } else setFailure(result.error.message);
    } catch {
      if (request.current === version) setFailure('无法读取知识卡片，请重试。');
    }
  }, [active, api, term, filter, offset]);

  useEffect(() => {
    if (!active) return;
    const unsubscribe = api.onChanged(() => void refresh());
    const timer = window.setTimeout(() => void refresh(), 100);
    return () => { request.current++; window.clearTimeout(timer); unsubscribe(); };
  }, [active, api, refresh]);

  useEffect(() => {
    if (!active) {
      setView((current) => current.kind === 'review' ? { kind: 'list' } : current);
      return;
    }
    let listening = true;
    const receive = (next: CardCompose) => setIncoming((old) => !old || next.serial > old.serial ? next : old);
    const unsubscribe = api.onCompose(receive);
    void api.getCompose().then((result) => { if (listening && result.ok && result.data) receive(result.data); })
      .catch(() => { if (listening) setFeedback({ message: '无法恢复新建入口，请手动新建。', error: true }); });
    return () => { listening = false; unsubscribe(); };
  }, [active, api]);

  useEffect(() => {
    if (!active || !incoming || incoming.serial <= seen.current) return;
    seen.current = incoming.serial;
    if (incoming.inspectId) {
      if (view.kind === 'editor') setOffered(incoming);
      else void api.detail(incoming.inspectId).then((result) => {
        if (seen.current !== incoming.serial) return;
        if (result.ok) setView({ kind: 'detail', card: result.data });
        else setFeedback({ message: result.error.message, error: true });
      }).catch(() => { setFeedback({ message: '无法打开档案卡片。', error: true }); });
      return;
    }
    if (view.kind === 'editor') {
      if (incoming.source || incoming.excerpt) setOffered(incoming);
      else setFeedback({ message: '当前草稿仍在编辑。' });
    } else {
      setView({ kind: 'editor', draft: cardDraft(incoming) });
      setFeedback(null);
    }
  }, [active, api, incoming, view.kind]);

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

  async function run<T>(action: () => Promise<Result<T>>, success: (result: T) => void) {
    if (inOperation.current) return;
    inOperation.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await action();
      if (result.ok) success(result.data);
      else setFeedback({ message: result.error.message, error: true });
    } catch {
      setFeedback({ message: '知识回旋镖操作未完成，请重试。', error: true });
    } finally {
      inOperation.current = false;
      setBusy(false);
    }
  }

  function openEditor(draft = cardDraft()) {
    setFeedback(null);
    setOffered(null);
    setView({ kind: 'editor', draft });
  }

  function resetQuery(next: CardFilter) {
    setFilter(next);
    setTerm('');
    setOffset(0);
  }

  function save(draft: CardDraft) {
    const tags = draft.tagText.split(/[,，]/).map((part) => part.trim()).filter(Boolean);
    const text = parseCardText({ ...draft.text, tags });
    if (!text) {
      setFeedback({ message: '请填写有效问答和 HTTP(S) 来源。标签最多 5 个，每个最多 40 字。', error: true });
      return;
    }
    if (draft.card) {
      const { id } = draft.card;
      void run(() => api.change({ action: 'edit', id, text }), () => {
        setView({ kind: 'list' });
        setFeedback({ message: '已保存修改。' });
      });
    } else {
      void run(() => api.create({ ...text, parcelId: draft.parcelId, firstReturn: draft.firstReturn }), (card) => {
        resetQuery(card.status);
        setView({ kind: 'list' });
        setFeedback({ message: card.status === 'due' ? '知识已返回，可以开始复习。' : '回旋镖已投出。' });
      });
    }
  }

  function change(command: CardCommand) {
    void run(() => api.change(command), () => {
      if (command.action === 'openSource') return;
      if (command.action === 'remove') setUndo(command.id);
      if (command.action === 'undoRemove') setUndo(null);
      setView({ kind: 'list' });
      setFeedback({ message: command.action === 'remove' ? '已删除卡片。'
        : command.action === 'undoRemove' ? '已恢复卡片。' : '已更新返回安排。' });
    });
  }

  function beginReview() {
    void run(api.beginReview, (prompt) => {
      setView(prompt ? { kind: 'review', review: { prompt } } : { kind: 'list' });
      if (!prompt) setFeedback({ message: '暂时没有待复习的知识。' });
    });
  }

  function closeView() {
    if (view.kind === 'review' && 'prompt' in view.review) void api.cancelReview(view.review.prompt.token);
    setView({ kind: 'list' });
    setFeedback(null);
    setOffered(null);
  }

  const counts = overview?.counts;
  return <section className="knowledge" aria-label="知识回旋镖">
    {failure && <div className="knowledge-notice is-error" role="alert">{failure} <button type="button" onClick={() => void refresh()}>重试</button></div>}
    {feedback && <p className={feedback.error ? 'knowledge-notice is-error' : 'knowledge-notice'} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
    {undo && <button type="button" disabled={busy} onClick={() => change({ action: 'undoRemove', id: undo })}>撤销删除</button>}
    {offered && <div className="knowledge-notice"><p>已收到新的来源或摘录，当前草稿仍在编辑。</p>
      <button type="button" disabled={busy} onClick={() => {
        const inspectId = offered.inspectId;
        if (inspectId) void run(() => api.detail(inspectId), (card) => { setOffered(null); setView({ kind: 'detail', card }); });
        else openEditor(cardDraft(offered));
      }}>{offered.inspectId ? '打开卡片并替换当前草稿' : '使用新内容另建'}</button>
      <button type="button" onClick={() => setOffered(null)}>保留草稿</button>
    </div>}
    {view.kind === 'editor' && <CardEditor draft={view.draft} busy={busy}
      onChange={(draft) => setView({ kind: 'editor', draft })} onCancel={closeView} onSubmit={() => save(view.draft)}
      onClipboard={() => void run(api.readClipboard, (excerpt) => {
        setView({ kind: 'editor', draft: { ...view.draft, text: { ...view.draft.text, excerpt } } });
        setFeedback({ message: '摘录已填入草稿。' });
      })} />}
    {view.kind === 'detail' && <CardDetail key={view.card.id} card={view.card} busy={busy} change={change}
      edit={() => openEditor(cardDraft(undefined, view.card))} close={closeView} />}
    {view.kind === 'review' && <CardReview review={view.review} busy={busy} onClose={closeView} onNext={beginReview}
      onReveal={(token) => void run(() => api.reveal(token), (answer) => {
        if ('prompt' in view.review) setView({ kind: 'review', review: { prompt: view.review.prompt, answer } });
      })}
      onScore={(token, rating) => void run(() => api.score(token, rating), (outcome) => setView({ kind: 'review', review: { outcome } }))} />}
    {view.kind === 'list' && <>
      {counts && <dl className="knowledge-counts">
        <div><dt>知识总数</dt><dd>{counts.total}</dd></div>
        <div><dt>飞行中</dt><dd>{counts.flying}</dd></div>
        <div><dt>待复习</dt><dd>{counts.due}</dd></div>
      </dl>}
      <div className="knowledge-actions knowledge-toolbar">
        <button className="knowledge-primary knowledge-new" type="button" disabled={Boolean(failure)} onClick={() => openEditor()}>新建知识回旋镖</button>
        <button type="button" disabled={busy || !counts?.due} onClick={beginReview}>开始复习</button>
      </div>
      {overview && <>
        <p className="knowledge-hint">今日已复习 {overview.reviewedToday} 条 · 建议 {overview.dailyGoal} 条</p>
        {!counts?.due && overview.nextDueAt !== null && <p className="knowledge-hint">下次返回 <time>{returnDate.format(overview.nextDueAt)}</time></p>}
        <p className="knowledge-hint">{overview.shortcut.accelerator ?? '快捷键未注册，仍可手动新建。'}</p>
      </>}
      {overview?.notifications === 'link-needed' && <div className="knowledge-notice">
        <button type="button" onClick={() => void window.recallGarden.openPanel('settings')}>前往设置开启系统通知</button>
      </div>}
      <label className="knowledge-search">搜索卡片<input type="search" name="card-search" value={term} maxLength={200}
        placeholder="问题、答案、原文或标签" onChange={(event) => { setTerm(event.target.value); setOffset(0); }} /></label>
      <nav className="knowledge-tabs" aria-label="知识状态筛选">
        {(Object.keys(cardFilters) as CardFilter[]).map((item) => <button type="button" key={item} data-filter={item}
          aria-pressed={filter === item} onClick={() => { setFilter(item); setOffset(0); }}>{cardFilters[item]}</button>)}
      </nav>
      {!overview && !failure && <p role="status">正在读取知识卡片…</p>}
      {overview?.items.length === 0 && <p className="knowledge-empty">{term ? '没有找到匹配的卡片。' : '这里暂时没有卡片。'}</p>}
      <ul className="knowledge-list">
        {overview?.items.map((item) => <li key={item.id} data-card-id={item.id}>
          <h2><button className="knowledge-question" type="button" disabled={busy}
            onClick={() => void run(() => api.detail(item.id), (card) => setView({ kind: 'detail', card }))}>{item.question}</button></h2>
          <p className="knowledge-hint">{cardFilters[item.status]} · {returnDate.format(item.dueAt)}</p>
          {(item.sourceTitle || item.tags.length > 0) && <p className="knowledge-hint">{[item.sourceTitle, ...item.tags].filter(Boolean).join(' · ')}</p>}
        </li>)}
      </ul>
      {(offset > 0 || overview?.hasMore) && <div className="knowledge-actions">
        <button type="button" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - cardPageSize))}>上一页</button>
        <button type="button" disabled={!overview?.hasMore} onClick={() => setOffset(offset + cardPageSize)}>下一页</button>
      </div>}
    </>}
  </section>;
}
