import { useCallback, useEffect, useRef, useState } from 'react';
import type { WidgetAppearance } from '../shared/appearance';
import type { Result } from '../shared/ipc-contract';
import type { ReviewAnswer, ReviewOutcome, ReviewPrompt, ReviewSummary } from '../shared/cards';
import { CardReview, returnDate } from './card-review';
import { PondScene } from './pond-scene';
import './pond.css';

type Round = { kind: 'idle' }
  | { kind: 'casting' | 'hooked'; prompt: ReviewPrompt }
  | { kind: 'review'; prompt: ReviewPrompt; answer?: ReviewAnswer }
  | { kind: 'releasing' | 'done'; outcome: ReviewOutcome };

const emptyRound: Round = { kind: 'idle' };
const motionTimes = { casting: 360, hooked: 450, releasing: 560 };

export function PondPanel() {
  const desktop = window.recallGarden;
  const api = desktop.cards;
  const [mode, setMode] = useState<'fishing' | 'plain'>('fishing');
  const [round, setRound] = useState<Round>(emptyRound);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [operationError, setOperationError] = useState('');
  const [sessionDone, setSessionDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [appearance, setAppearance] = useState<WidgetAppearance>({ theme: 'day', animations: false, visible: false });
  const [reduceMotion, setReduceMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const mounted = useRef(false);
  const operation = useRef(false);
  const initialMode = useRef(true);
  const version = useRef(0);
  const motion = appearance.animations && appearance.visible && !reduceMotion;
  const isRoundActive = 'prompt' in round;
  const due = summary?.due ?? 0;

  const refresh = useCallback(async () => {
    const request = ++version.current;
    try {
      const result = await api.reviewSummary();
      if (!mounted.current || version.current !== request) return;
      if (result.ok) {
        if (initialMode.current) {
          initialMode.current = false;
          setMode(result.data.pondMode);
        }
        setSummary(result.data);
        setSummaryError('');
      } else {
        setSummary(null);
        setSummaryError(result.error.message);
      }
    } catch {
      if (!mounted.current || version.current !== request) return;
      setSummary(null);
      setSummaryError('暂时无法读取池塘的复习进度，请重试。');
    }
  }, [api]);

  useEffect(() => {
    mounted.current = true;
    let appearanceArrived = false;
    const cancelChange = api.onChanged(() => void refresh());
    const cancelAppearance = desktop.onWidgetAppearanceChanged((next) => {
      appearanceArrived = true;
      if (mounted.current) setAppearance(next);
    });
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const changeMotion = () => setReduceMotion(media.matches);
    media.addEventListener('change', changeMotion);
    void refresh();
    void desktop.getWidgetAppearance().then((result) => {
      if (mounted.current && !appearanceArrived && result.ok) setAppearance(result.data);
    }).catch(() => {});
    return () => {
      mounted.current = false;
      version.current++;
      cancelChange();
      cancelAppearance();
      media.removeEventListener('change', changeMotion);
    };
  }, [api, desktop, refresh]);

  useEffect(() => {
    let next: Round;
    if (round.kind === 'casting') next = { kind: motion ? 'hooked' : 'review', prompt: round.prompt };
    else if (round.kind === 'hooked') next = { kind: 'review', prompt: round.prompt };
    else if (round.kind === 'releasing') next = { kind: 'done', outcome: round.outcome };
    else return;
    const timer = window.setTimeout(() => setRound((current) => current === round ? next : current),
      motion ? motionTimes[round.kind] : 0);
    return () => window.clearTimeout(timer);
  }, [round, motion]);

  async function run<T>(action: () => Promise<Result<T>>, accept: (value: T) => void, expire = false) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setOperationError('');
    try {
      const result = await action();
      if (!mounted.current) return;
      if (result.ok) accept(result.data);
      else {
        setOperationError(result.error.message);
        if (expire && (result.error.code === 'CONFLICT' || result.error.code === 'NOT_FOUND')) {
          setRound(emptyRound);
          void refresh();
        }
      }
    } catch {
      if (mounted.current) setOperationError('复习操作未完成，请重试。');
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function startReview() {
    if (isRoundActive || !due) return;
    void run(api.beginReview, (prompt) => {
      if (prompt) setRound({ kind: mode === 'fishing' && motion ? 'casting' : 'review', prompt });
      else {
        setRound(emptyRound);
        void refresh();
      }
    });
  }

  function leaveRound(nextMode?: typeof mode) {
    const finish = () => {
      setRound(emptyRound);
      setOperationError('');
      if (nextMode) setMode(nextMode);
      else setSessionDone(0);
    };
    if ('prompt' in round) void run(() => api.cancelReview(round.prompt.token), finish);
    else finish();
  }

  function skip() {
    if (round.kind === 'casting' || round.kind === 'hooked') setRound({ kind: 'review', prompt: round.prompt });
    if (round.kind === 'releasing') setRound({ kind: 'done', outcome: round.outcome });
  }

  const ready = round.kind === 'review' || round.kind === 'done';
  return <section className="knowledge pond" aria-label="池塘复习">
    <div className="pond-summary">
      <div>
        <span>待复习</span>
        <strong data-pond-due={summary?.due}>{summary?.due ?? '—'}{summary && <small> 条</small>}</strong>
      </div>
      <div className="pond-daily">
        <span>今日已复习 <strong data-pond-today={summary?.reviewedToday}>{summary?.reviewedToday ?? '—'}</strong> 条</span>
        {summary && <small>{summary.reviewedToday >= summary.dailyGoal ? '已达建议量，可以继续' : `每日建议 ${summary.dailyGoal} 条`}</small>}
      </div>
    </div>
    <div className="pond-mode" role="group" aria-label="复习模式">
      <button type="button" aria-pressed={mode === 'fishing'} disabled={busy}
        onClick={() => { if (mode !== 'fishing') leaveRound('fishing'); }}>钓鱼复习</button>
      <button type="button" aria-pressed={mode === 'plain'} disabled={busy}
        onClick={() => { if (mode !== 'plain') leaveRound('plain'); }}>普通复习</button>
    </div>
    {mode === 'fishing' && <PondScene theme={appearance.theme} motion={motion} due={due} phase={round.kind} />}
    {summaryError && <div className="knowledge-notice is-error" role="alert">
      <p>{summaryError}</p><button type="button" onClick={() => void refresh()}>重试读取</button>
    </div>}
    {operationError && <p className="knowledge-notice is-error" role="alert">{operationError}</p>}
    {!summary && !summaryError && <p role="status">正在读取池塘进度…</p>}
    {(round.kind === 'casting' || round.kind === 'hooked' || round.kind === 'releasing') &&
      <div className="pond-transition">
        <p role="status">{round.kind === 'casting' ? '抛竿中…' : round.kind === 'hooked' ? '鱼儿上钩' : '本轮已评分，正在放回鱼儿…'}</p>
        <div className="knowledge-actions">
          <button type="button" disabled={busy} onClick={skip}>跳过动画</button>
          {isRoundActive && <button type="button" disabled={busy} onClick={() => leaveRound()}>收竿取消</button>}
        </div>
      </div>}
    {round.kind === 'idle' && <div className="pond-dock-controls">
      <button className="knowledge-primary pond-start" type="button" disabled={busy || !due || Boolean(summaryError)} onClick={startReview}>
        {mode === 'fishing' ? '抛竿' : '开始复习'}
      </button>
      {summary && !due && <p className="knowledge-empty">
        {summary.nextDueAt === null ? '池塘暂时没有待复习的知识。' : <>下次返回 <time>{returnDate.format(summary.nextDueAt)}</time></>}
      </p>}
    </div>}
    {ready && <CardReview review={round.kind === 'review' ? { prompt: round.prompt, answer: round.answer } : { outcome: round.outcome }}
      busy={busy} mode={mode} canContinue={due > 0 && !summaryError} closeLabel="结束本次复习"
      onReveal={(token) => void run(() => api.reveal(token), (answer) => {
        if (round.kind === 'review') setRound({ ...round, answer });
      }, true)}
      onScore={(token, rating) => void run(() => api.score(token, rating), (outcome) => {
        setSessionDone((count) => count + 1);
        setRound({ kind: mode === 'fishing' && motion ? 'releasing' : 'done', outcome });
        void refresh();
      }, true)} onNext={startReview} onClose={() => leaveRound()} />}
    {sessionDone > 0 && <p className="pond-session" aria-live="polite">本次已完成 {sessionDone} 条</p>}
  </section>;
}
