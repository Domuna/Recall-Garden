import { useCallback, useEffect, useRef, useState } from 'react';
import { libraryPageSize, libraryTabs } from '../shared/library';
import type { LibraryAction, LibraryDetail, LibraryItem, LibraryPage, LibraryStats, LibraryTab } from '../shared/library';
import { cardFilters } from '../shared/cards';
import { ratings, reviewIntervals } from '../shared/review';
import type { Rating } from '../shared/review';
import { returnDate } from './card-review';
import './library.css';

function Footprints({ data }: { data: LibraryStats }) {
  const maximum = Math.max(1, ...data.days.map(({ count }) => count));
  return <section className="archive-footprints" aria-label="知识足迹">
    <dl className="archive-totals">
      <div><dt>已归档文章</dt><dd>{data.archived}</dd></div>
      <div><dt>有效知识卡片</dt><dd>{data.cards}</dd></div>
      <div><dt>累计复习</dt><dd>{data.reviews}</dd></div>
      <div><dt>今日复习</dt><dd>{data.today}</dd></div>
    </dl>
    <h2>最近 7 天复习</h2>
    <ol className="archive-trend">
      {data.days.map(({ day, count }) => <li key={day}>
        <span>{count}</span>
        <div className="archive-bar-track"><div className="archive-bar" style={{ height: (100 * count / maximum) + '%' }} /></div>
        <time dateTime={day}>{day.slice(5).replace('-', '/')}</time>
      </li>)}
    </ol>
    <h2>复习评分分布</h2>
    {!data.reviews ? <p className="knowledge-empty">完成一次复习后会显示评分分布。</p> :
      <dl className="archive-ratings">{(Object.keys(ratings) as Rating[]).map((rating) => <div key={rating}>
        <dt>{ratings[rating]}</dt><dd>{data.scores[rating]} 次 · {(100 * data.scores[rating] / data.reviews).toFixed(1)}%</dd>
      </div>)}</dl>}
    {data.reviews > 0 && <p className="knowledge-hint">评分比例按每次自评记录计算。</p>}
  </section>;
}

function ArchiveDetail({ detail, act, back, busy }: {
  detail: LibraryDetail; act: (action: LibraryAction) => void; back: () => void; busy: boolean;
}) {
  return <article className="archive-detail">
    <button className="archive-back" type="button" onClick={back}>返回档案</button>
    {detail.kind === 'parcel' && (() => {
      const item = detail.data;
      return <>
        <h2>{item.title}</h2>
        <p className="knowledge-hint">读完时间 <time>{returnDate.format(item.archivedAt ?? item.updatedAt)}</time></p>
        <p className="knowledge-text">{item.url}</p>
        {item.note && <p className="knowledge-text">{item.note}</p>}
        <div className="knowledge-actions">
          <button type="button" onClick={() => act({ kind: 'parcel', id: item.id, action: 'source' })} disabled={busy}>打开原文</button>
          <button type="button" onClick={() => act({ kind: 'parcel', id: item.id, action: 'reread' })} disabled={busy}>重新阅读</button>
          <button className="knowledge-primary" type="button" onClick={() => act({ kind: 'parcel', id: item.id, action: 'compose' })} disabled={busy}>创建知识回旋镖</button>
          <button type="button" onClick={() => act({ kind: 'parcel', id: item.id, action: 'manage' })} disabled={busy}>在邮局编辑</button>
        </div>
      </>;
    })()}
    {detail.kind === 'card' && (() => {
      const card = detail.data;
      return <>
        <h2>{card.question}</h2>
        <p className="knowledge-hint">{cardFilters[card.status]} · {reviewIntervals[card.stage]} 天档 · <time>{returnDate.format(card.dueAt)}</time></p>
        {card.tags.length > 0 && <p>{card.tags.join(' · ')}</p>}
        <details><summary>查看参考答案</summary><p className="knowledge-text">{card.answer}</p></details>
        {card.excerpt && <details><summary>原文摘录</summary><p className="knowledge-text">{card.excerpt}</p></details>}
        {card.note && <p className="knowledge-text">{card.note}</p>}
        {(card.sourceTitle || card.sourceUrl) && <p className="knowledge-text">{[card.sourceTitle, card.sourceUrl].filter(Boolean).join('\n')}</p>}
        <div className="knowledge-actions">
          <button className="knowledge-primary" type="button" onClick={() => act({ kind: 'card', id: card.id, action: 'manage' })} disabled={busy}>在草坪管理卡片</button>
          {card.sourceUrl && <button type="button" onClick={() => act({ kind: 'card', id: card.id, action: 'source' })} disabled={busy}>打开来源</button>}
        </div>
      </>;
    })()}
    {detail.kind === 'review' && <>
      <h2>{detail.data.questionSnapshot}</h2>
      <dl className="archive-review">
        <dt>复习时间</dt><dd><time>{returnDate.format(detail.data.reviewedAt)}</time></dd>
        <dt>评分</dt><dd>{ratings[detail.data.rating]}</dd>
        <dt>调整间隔</dt><dd>{detail.data.oldInterval} 天 → {detail.data.newInterval} 天</dd>
        <dt>下次返回</dt><dd><time>{returnDate.format(detail.data.nextDueAt)}</time></dd>
      </dl>
    </>}
  </article>;
}

export function LibraryPanel() {
  const api = window.recallGarden.library;
  const [tab, setTab] = useState<LibraryTab>('all');
  const [term, setTerm] = useState('');
  const [tag, setTag] = useState('');
  const [order, setOrder] = useState<'recent' | 'oldest'>('recent');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<LibraryPage | null>(null);
  const [detail, setDetail] = useState<LibraryDetail | null>(null);
  const [footprints, setFootprints] = useState(false);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++revision.current;
    setProblem('');
    try {
      if (footprints) {
        const result = await api.stats();
        if (revision.current !== request) return;
        if (result.ok) setStats(result.data);
        else setProblem(result.error.message);
      } else {
        const result = await api.page({ tab, term, tag, order, offset });
        if (revision.current !== request) return;
        if (result.ok) {
          setPage(result.data);
          if (!result.data.items.length && offset) setOffset(0);
        } else setProblem(result.error.message);
      }
    } catch {
      if (revision.current === request) setProblem('知识图书馆读取失败，请重试。');
    }
  }, [api, tab, term, tag, order, offset, footprints]);

  useEffect(() => {
    const unsubscribe = api.onChanged(() => { if (!detail) void refresh(); });
    const timer = window.setTimeout(() => void refresh(), 100);
    return () => { revision.current++; window.clearTimeout(timer); unsubscribe(); };
  }, [api, detail, refresh]);

  async function inspect(item: LibraryItem) {
    setProblem('');
    setBusy(true);
    try {
      const result = await api.detail({ id: item.id, kind: item.kind });
      if (result.ok) setDetail(result.data);
      else setProblem(result.error.message);
    } catch { setProblem('无法打开档案。'); }
    finally { setBusy(false); }
  }

  async function act(action: LibraryAction) {
    setBusy(true);
    setProblem('');
    try {
      const result = await api.act(action);
      if (!result.ok) setProblem(result.error.message);
    } catch { setProblem('档案操作未完成，请重试。'); }
    finally { setBusy(false); }
  }

  return <section className="knowledge archive" aria-label="知识图书馆">
    {!detail && <nav className="archive-tabs" aria-label="图书馆栏目">
      {(Object.keys(libraryTabs) as LibraryTab[]).map((item) => <button type="button" key={item} data-library-tab={item}
        aria-pressed={!footprints && tab === item} onClick={() => {
          if (!footprints && tab === item) return;
          setPage(null); setTab(item); setTag(''); setOffset(0); setFootprints(false);
        }}>
        {libraryTabs[item]}
      </button>)}
      <button type="button" aria-pressed={footprints}
        onClick={() => { if (!footprints) { setStats(null); setFootprints(true); } }}>知识足迹</button>
    </nav>}
    {problem && <div className="knowledge-notice is-error" role="alert">{problem}
      <button type="button" onClick={() => { setDetail(null); void refresh(); }}>重试读取</button>
    </div>}
    {detail ? <ArchiveDetail detail={detail} busy={busy} act={(action) => void act(action)} back={() => setDetail(null)} /> : footprints ?
      (stats ? <Footprints data={stats} /> : !problem && <p role="status">正在读取知识足迹…</p>) : <>
      <label className="knowledge-search">搜索档案<input name="library-search" type="search" value={term} maxLength={200}
        placeholder="标题、链接、问答、摘录或标签" onChange={(event) => { setTerm(event.target.value); setOffset(0); }} /></label>
      <div className="archive-filter">
        <label>时间顺序 <select aria-label="时间顺序" value={order} onChange={(event) => { setOrder(event.target.value === 'oldest' ? 'oldest' : 'recent'); setOffset(0); }}>
          <option value="recent">最近在前</option><option value="oldest">最早在前</option>
        </select></label>
        {(tab === 'all' || tab === 'card') && <label>知识标签 <input name="library-tag" list="archive-tags" maxLength={40} value={tag}
          onChange={(event) => { setTag(event.target.value); setOffset(0); }} placeholder="全部标签" />
          <datalist id="archive-tags">{page?.tags.map((item) => <option value={item} key={item} />)}</datalist></label>}
      </div>
      {!page && !problem && <p role="status">正在读取档案…</p>}
      {page?.items.length === 0 && <p className="knowledge-empty">{term || tag ? '没有找到符合条件的档案。' : '这个栏目还没有档案。'}</p>}
      <ul className="knowledge-list">
        {page?.items.map((item) => <li key={item.kind + ':' + item.id} data-archive-kind={item.kind}>
          <p className="archive-kind">{libraryTabs[item.kind]}</p>
          <h2><button type="button" className="knowledge-question" disabled={busy} onClick={() => void inspect(item)}>{item.title}</button></h2>
          <p className="knowledge-hint"><time>{returnDate.format(item.date)}</time> · {item.meta}</p>
          {item.tags.length > 0 && <p className="knowledge-hint">{item.tags.join(' · ')}</p>}
        </li>)}
      </ul>
      {(offset > 0 || page?.hasMore) && <div className="knowledge-actions">
        <button type="button" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - libraryPageSize))}>上一页</button>
        <button type="button" disabled={!page?.hasMore} onClick={() => setOffset(offset + libraryPageSize)}>下一页</button>
      </div>}
    </>}
  </section>;
}
