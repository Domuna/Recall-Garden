import { cardLimits } from '../shared/cards';
import type { CardCompose, CardText, KnowledgeCard } from '../shared/cards';
import { firstReturns, isFirstReturn } from '../shared/review';
import type { FirstReturn } from '../shared/review';

export interface CardDraft {
  card?: KnowledgeCard;
  text: CardText;
  tagText: string;
  parcelId: string | null;
  firstReturn: FirstReturn;
}

export function cardDraft(intent?: CardCompose, card?: KnowledgeCard): CardDraft {
  const source = card ?? intent?.source;
  const tags = card?.tags ?? [];
  return { card, text: { question: card?.question ?? '', answer: card?.answer ?? '', excerpt: card?.excerpt ?? intent?.excerpt ?? '',
    note: card?.note ?? '', sourceTitle: source?.sourceTitle ?? '', sourceUrl: source?.sourceUrl ?? '', tags },
  tagText: tags.join('，'), parcelId: source?.parcelId ?? null, firstReturn: 1 };
}

export const firstReturnLabels: Record<FirstReturn, string> = { 0: '立即待复习', 1: '1 天后', 3: '3 天后', 7: '7 天后' };

export function ReturnSelect({ value, onChange }: { value: FirstReturn; onChange: (value: FirstReturn) => void }) {
  return <select name="firstReturn" value={value} onChange={(event) => {
    const days = Number(event.target.value);
    if (isFirstReturn(days)) onChange(days);
  }}>
    {firstReturns.map((days) => <option value={days} key={days}>{firstReturnLabels[days]}</option>)}
  </select>;
}

export function CardEditor({ draft, busy, onChange, onSubmit, onCancel, onClipboard }: {
  draft: CardDraft; busy: boolean; onChange: (draft: CardDraft) => void;
  onSubmit: () => void; onCancel: () => void; onClipboard: () => void;
}) {
  const { text } = draft;
  const update = (key: Exclude<keyof CardText, 'tags'>, value: string) => onChange({ ...draft, text: { ...text, [key]: value } });
  return <form className="knowledge-editor" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
    <fieldset disabled={busy}>
      <legend>{draft.card ? '编辑知识卡片' : '新建知识回旋镖'}</legend>
      {draft.parcelId && <section className="knowledge-source">
        <strong>{text.sourceTitle}</strong>
        <span title={text.sourceUrl}>{text.sourceUrl}</span>
      </section>}
      <label>问题<textarea name="question" required maxLength={cardLimits.question} rows={2}
        value={text.question} onChange={(event) => update('question', event.target.value)} /></label>
      <label>参考答案<textarea name="answer" required maxLength={cardLimits.answer} rows={3}
        value={text.answer} onChange={(event) => update('answer', event.target.value)} /></label>
      {!draft.card && <label>首次返回<ReturnSelect value={draft.firstReturn} onChange={(firstReturn) => onChange({ ...draft, firstReturn })} /></label>}
      <label>原文摘录 <small>选填</small><textarea name="excerpt" maxLength={cardLimits.excerpt} rows={2}
        value={text.excerpt} onChange={(event) => update('excerpt', event.target.value)} /></label>
      <div className="knowledge-actions">
        <button type="button" onClick={onClipboard}>从剪贴板导入</button>
      </div>
      <details className="knowledge-extra">
        <summary>备注、标签与来源</summary>
        <label>自己的理解或备注<textarea name="note" maxLength={cardLimits.note} rows={2}
          value={text.note} onChange={(event) => update('note', event.target.value)} /></label>
        <label>标签 <small>最多 5 个，用逗号分隔</small><input name="tags" maxLength={205} value={draft.tagText}
          onChange={(event) => onChange({ ...draft, tagText: event.target.value })} /></label>
        {!draft.parcelId && <>
          <label>来源标题<input name="sourceTitle" maxLength={cardLimits.sourceTitle} value={text.sourceTitle}
            onChange={(event) => update('sourceTitle', event.target.value)} /></label>
          <label>来源网址<input name="sourceUrl" inputMode="url" maxLength={cardLimits.sourceUrl} value={text.sourceUrl}
            onChange={(event) => update('sourceUrl', event.target.value)} /></label>
        </>}
      </details>
      <div className="knowledge-actions">
        <button className="knowledge-primary" type="submit">{draft.card ? '保存修改' : '投出回旋镖'}</button>
        <button type="button" onClick={onCancel}>取消</button>
      </div>
    </fieldset>
  </form>;
}
