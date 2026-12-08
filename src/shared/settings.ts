import { isIslandSize, isThemeMode } from './appearance';
import type { IslandSize, ThemeMode } from './appearance';
import type { HotkeyAction, HotkeyState } from './hotkeys';
import type { ParcelNotificationStatus } from './parcels';

export type PondMode = 'fishing' | 'plain';
export interface StudySettings { parcelAlerts: boolean; cardAlerts: boolean; dailyGoal: number; pondMode: PondMode; startHidden: boolean }
export const defaultStudySettings: StudySettings = { parcelAlerts: true, cardAlerts: true, dailyGoal: 5, pondMode: 'fishing', startHidden: false };
export interface PortableSettings extends StudySettings { size: IslandSize; theme: ThemeMode; animations: boolean }
export interface SystemSettings {
  study: StudySettings;
  pinned: boolean;
  autostart: 'on' | 'off' | 'unavailable';
  shortcuts: Record<HotkeyAction, HotkeyState>;
  notifications: ParcelNotificationStatus;
  version: string;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseStudySettings(value: unknown): StudySettings | undefined {
  if (!isRecord(value)) return;
  const { parcelAlerts, cardAlerts, dailyGoal, pondMode, startHidden } = value;
  if (typeof parcelAlerts !== 'boolean' || typeof cardAlerts !== 'boolean' || typeof startHidden !== 'boolean'
    || typeof dailyGoal !== 'number' || !Number.isInteger(dailyGoal) || dailyGoal < 1 || dailyGoal > 50
    || (pondMode !== 'fishing' && pondMode !== 'plain')) return;
  return { parcelAlerts, cardAlerts, dailyGoal, pondMode, startHidden };
}

export function parsePortableSettings(value: unknown): PortableSettings | undefined {
  if (!isRecord(value)) return;
  const study = parseStudySettings(value);
  if (!study || !isIslandSize(value.size) || !isThemeMode(value.theme) || typeof value.animations !== 'boolean') return;
  return { ...study, size: value.size, theme: value.theme, animations: value.animations };
}
