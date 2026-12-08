import { formatUtcOffset, parcelPresets, resolveParcelSchedule } from '../shared/parcel-time';
import type { ParcelSchedule } from '../shared/parcel-time';
import type { Parcel } from '../shared/parcels';

export interface ParcelDraft {
  item?: Parcel;
  url: string;
  title: string;
  note: string;
  kind: ParcelSchedule['kind'] | 'keep';
  local: string;
  offsetMinutes?: number;
}

export function newParcelDraft(url = ''): ParcelDraft {
  return { url, title: '', note: '', kind: 'tomorrow', local: '' };
}

export function editParcelDraft(item: Parcel): ParcelDraft {
  return { item, url: item.url, title: item.title, note: item.note, kind: 'keep', local: '' };
}

export function draftSchedule(draft: ParcelDraft): ParcelSchedule | null {
  if (draft.kind === 'keep') return null;
  if (draft.kind === 'custom') return { kind: 'custom', local: draft.local, offsetMinutes: draft.offsetMinutes };
  return { kind: draft.kind };
}

export function ParcelForm({ draft, busy, onDraft, onSubmit, onCancel, onClipboard }: {
  draft: ParcelDraft;
  busy: boolean;
  onDraft: (next: ParcelDraft) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onClipboard: () => void;
}) {
  const custom = draft.kind === 'custom' && draft.local ? resolveParcelSchedule({ kind: 'custom', local: draft.local }, 0) : undefined;
  return <form className="post-form" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
    <fieldset disabled={busy}>
      <legend>{draft.item ? '编辑快递' : '新建快递'}</legend>
      <label htmlFor="parcel-url">网页链接</label>
      <div className="post-input-row">
        <input id="parcel-url" name="url" type="url" required maxLength={8192} autoComplete="off"
          readOnly={Boolean(draft.item)} placeholder="https://…" value={draft.url}
          onChange={(event) => onDraft({ ...draft, url: event.target.value })} />
        {!draft.item && <button type="button" onClick={onClipboard}>从剪贴板导入</button>}
      </div>
      <label htmlFor="parcel-title">标题 <span>选填，默认用域名</span></label>
      <input id="parcel-title" name="title" maxLength={300} value={draft.title}
        onChange={(event) => onDraft({ ...draft, title: event.target.value })} />
      <label htmlFor="parcel-note">给未来自己的备注</label>
      <textarea id="parcel-note" name="note" rows={2} maxLength={2000} value={draft.note}
        onChange={(event) => onDraft({ ...draft, note: event.target.value })} />
      {draft.item?.status !== 'archived' && <>
        <label htmlFor="parcel-schedule">送达时间</label>
        <select id="parcel-schedule" name="schedule" value={draft.kind} onChange={(event) => {
          const kind = event.target.value;
          if (kind === 'keep' || Object.hasOwn(parcelPresets, kind)) {
            onDraft({ ...draft, kind: kind as ParcelDraft['kind'], offsetMinutes: undefined });
          }
        }}>
          {draft.item && <option value="keep">保留原送达时间</option>}
          {Object.entries(parcelPresets).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        {draft.kind === 'custom' && <>
          <label htmlFor="parcel-local">本地日期与时间</label>
          <input id="parcel-local" name="local" type="datetime-local" step="1" required value={draft.local}
            onChange={(event) => onDraft({ ...draft, local: event.target.value, offsetMinutes: undefined })} />
          {custom && !custom.ok && custom.choices && <>
            <label htmlFor="parcel-offset">选择本地时间的 UTC 偏移</label>
            <select id="parcel-offset" required value={draft.offsetMinutes ?? ''} onChange={(event) => onDraft({
              ...draft, offsetMinutes: event.target.value === '' ? undefined : Number(event.target.value),
            })}>
              <option value="">请选择</option>
              {custom.choices.map((choice) => <option key={choice.dueAt} value={choice.offsetMinutes}>{formatUtcOffset(choice.offsetMinutes)}</option>)}
            </select>
          </>}
        </>}
      </>}
      <div className="post-actions">
        <button type="submit" className="post-primary">{draft.item ? '保存修改' : '寄出快递'}</button>
        <button type="button" onClick={onCancel}>取消</button>
      </div>
    </fieldset>
  </form>;
}
