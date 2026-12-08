import { useEffect, useRef } from 'react';
import type { ReviewAnswer, ReviewOutcome, ReviewPrompt } from '../shared/cards';
import { ratings } from '../shared/review';
import type { Rating } from '../shared/review';

export const returnDate = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' });

export type ReviewView = { prompt: ReviewPrompt; answer?: ReviewAnswer } | { outcome: ReviewOutcome };

export function CardReview({ review, busy, onReveal, onScore, onNext, onClose, mode = 'plain',
  canContinue = true, closeLabel }: {
  review: ReviewView; busy: boolean; onReveal: (token: string) => void;
  onScore: (token: string, rating: Rating) => void; onNext: () => void; onClose: () => void;
  mode?: 'plain' | 'fishing'; canContinue?: boolean; closeLabel?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const answerHeading = useRef<HTMLHeadingElement>(null);
  const cursor = 'outcome' in review ? review.outcome.dueAt : review.prompt.token;
  const showAnswer = 'answer' in review && review.answer !== undefined;
  useEffect(() => {
    if (showAnswer) answerHeading.current?.focus();
    else heading.current?.focus();
  }, [cursor, showAnswer]);

  if ('outcome' in review) return <section className="knowledge-review" aria-label="复习结果">
    <h2 ref={heading} tabIndex={-1}>本轮复习完成</h2>
    <p>下次返回间隔 <strong>{review.outcome.interval} 天</strong></p>
    <p><time>{returnDate.format(review.outcome.dueAt)}</time></p>
    <div className="knowledge-actions">
      <button className="knowledge-primary" type="button" disabled={busy || !canContinue} onClick={onNext}>下一张</button>
      <button type="button" disabled={busy} onClick={onClose}>{closeLabel ?? '返回列表'}</button>
    </div>
  </section>;

  const { prompt, answer } = review;
  return <section className="knowledge-review" aria-label={mode === 'fishing' ? '钓鱼复习问题及答案' : '普通卡片复习'}>
    <p className="knowledge-kicker">{mode === 'fishing' ? '鱼儿上钩 · 钓鱼复习' : '已返回 · 普通复习'}</p>
    <h2 ref={heading} tabIndex={-1}>{prompt.question}</h2>
    {answer ? <>
      <h3 ref={answerHeading} tabIndex={-1}>参考答案</h3>
      <p className="knowledge-text">{answer.answer}</p>
      {answer.excerpt && <details><summary>原文摘录</summary><p className="knowledge-text">{answer.excerpt}</p></details>}
      {answer.note && <details><summary>自己的理解</summary><p className="knowledge-text">{answer.note}</p></details>}
      {answer.sourceTitle && <p className="knowledge-hint">{answer.sourceTitle}</p>}
      <div className="knowledge-actions" aria-label="掌握程度">
        {(Object.keys(ratings) as Rating[]).map((rating) => <button type="button" key={rating} disabled={busy}
          className={rating === 'good' ? 'knowledge-primary' : undefined} onClick={() => onScore(prompt.token, rating)}>{ratings[rating]}</button>)}
      </div>
    </> : <>
      <p>先在心里回答，再翻开参考答案。</p>
      <button className="knowledge-primary" type="button" disabled={busy} onClick={() => onReveal(prompt.token)}>翻开答案</button>
    </>}
    <div className="knowledge-actions"><button type="button" onClick={onClose} disabled={busy}>{closeLabel ?? '结束本次复习'}</button></div>
  </section>;
}
