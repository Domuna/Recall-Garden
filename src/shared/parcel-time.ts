export const parcelPresets = {
  now: '立即送达', tonight: '今晚 20:00', tomorrow: '明天 09:00', weekend: '本周末 09:00', custom: '自定义时间',
} as const;

export type ParcelSchedule = { kind: Exclude<keyof typeof parcelPresets, 'custom'> }
  | { kind: 'custom'; local: string; offsetMinutes?: number };

interface LocalChoice { dueAt: number; offsetMinutes: number }
type ScheduleResult = { ok: true; dueAt: number } | { ok: false; message: string; choices?: LocalChoice[] };

export function parseSchedule(value: unknown): ParcelSchedule | undefined {
  if (!value || typeof value !== 'object') return;
  const { kind, local, offsetMinutes } = value as Record<string, unknown>;
  if (kind === 'now' || kind === 'tonight' || kind === 'tomorrow' || kind === 'weekend') return { kind };
  if (kind !== 'custom' || typeof local !== 'string' || local.length > 19) return;
  if (offsetMinutes === undefined) return { kind, local };
  if (typeof offsetMinutes === 'number' && Number.isInteger(offsetMinutes) && Math.abs(offsetMinutes) <= 24 * 60) {
    return { kind, local, offsetMinutes };
  }
}

function localChoices(local: string): LocalChoice[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? 0);
  const wall = Date.UTC(year, month, day, hour, minute, second);
  const offsets = new Set([-36, -12, 0, 12, 36].map((delta) => -new Date(wall + delta * 3_600_000).getTimezoneOffset()));
  const choices: LocalChoice[] = [];
  for (const offsetMinutes of offsets) {
    const dueAt = wall - offsetMinutes * 60_000;
    const date = new Date(dueAt);
    if (date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
      && date.getHours() === hour && date.getMinutes() === minute && date.getSeconds() === second) {
      choices.push({ dueAt, offsetMinutes });
    }
  }
  return choices.sort((a, b) => a.dueAt - b.dueAt);
}

export function formatUtcOffset(minutes: number): string {
  const absolute = Math.abs(minutes);
  return `UTC${minutes < 0 ? '−' : '+'}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
}

export function resolveParcelSchedule(schedule: ParcelSchedule, now: number): ScheduleResult {
  if (schedule.kind === 'now') return { ok: true, dueAt: now };
  if (schedule.kind === 'custom') {
    const choices = localChoices(schedule.local);
    if (!choices.length) return { ok: false, message: '该本地时间无效或遇到时钟跳变，请重新选择。' };
    const selected = schedule.offsetMinutes === undefined && choices.length === 1 ? choices[0]
      : choices.find(({ offsetMinutes }) => offsetMinutes === schedule.offsetMinutes);
    if (!selected) return { ok: false, message: '请选择此本地时间所对应的 UTC 偏移。', choices };
    return selected.dueAt > now ? { ok: true, dueAt: selected.dueAt }
      : { ok: false, message: '自定义送达时间必须晚于现在。' };
  }

  const date = new Date(now);
  if (schedule.kind === 'tonight') {
    date.setHours(20, 0, 0, 0);
    if (date.getTime() <= now) return { ok: false, message: '今晚 20:00 已经过，请选择其他时间。' };
  } else {
    const days = schedule.kind === 'tomorrow' ? 1 : (6 - date.getDay() + 7) % 7;
    date.setDate(date.getDate() + days);
    date.setHours(9, 0, 0, 0);
    if (schedule.kind === 'weekend' && date.getTime() <= now) date.setDate(date.getDate() + 7);
  }
  return { ok: true, dueAt: date.getTime() };
}
