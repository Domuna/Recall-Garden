import { appendFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseAppearance } from '../shared/appearance';
import type { AppearanceSettings } from '../shared/appearance';
import type { Rect } from '../shared/island';
import { isHotkeyMode } from '../shared/hotkeys';
import type { HotkeyPreferences } from './os/hotkeys';

export interface Preferences {
  alwaysOnTop: boolean;
  appearance?: AppearanceSettings;
  position?: { displayId: number; bounds: Rect };
  hotkeys?: HotkeyPreferences;
  panel?: PanelPlacement;
  guideSeen?: boolean;
}

export interface PanelPlacement {
  mode: 'dock' | 'free';
  displayId: number;
  bounds: Rect;
}

const defaultPreferences: Preferences = { alwaysOnTop: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function parsePreferences(value: unknown): Preferences | undefined {
  if (!isRecord(value) || typeof value.alwaysOnTop !== 'boolean') return undefined;
  const { alwaysOnTop, position } = value;
  const appearance = parseAppearance(value.appearance);
  const settings: Preferences = appearance ? { alwaysOnTop, appearance } : { alwaysOnTop };
  if (isRecord(value.hotkeys)) {
    settings.hotkeys = {};
    if (isHotkeyMode(value.hotkeys.parcel)) settings.hotkeys.parcel = value.hotkeys.parcel;
    if (isHotkeyMode(value.hotkeys.card)) settings.hotkeys.card = value.hotkeys.card;
  }
  if (typeof value.guideSeen === 'boolean') settings.guideSeen = value.guideSeen;
  const panel = value.panel;
  if (isRecord(panel) && (panel.mode === 'dock' || panel.mode === 'free') && isInteger(panel.displayId)
    && isRecord(panel.bounds)) {
    const { x, y, width, height } = panel.bounds;
    if (isInteger(x) && isInteger(y) && isInteger(width) && isInteger(height) && width > 0 && height > 0) {
      settings.panel = { mode: panel.mode, displayId: panel.displayId, bounds: { x, y, width, height } };
    }
  }
  if (position === undefined) return settings;
  if (!isRecord(position) || !isInteger(position.displayId) || !isRecord(position.bounds)) return undefined;
  const { x, y, width, height } = position.bounds;
  if (!isInteger(x) || !isInteger(y) || !isInteger(width) || !isInteger(height) || width <= 0 || height <= 0) {
    return undefined;
  }
  return { ...settings, position: { displayId: position.displayId, bounds: { x, y, width, height } } };
}

export function createPreferencesStore(directory: string) {
  const path = join(directory, 'window-state.json');
  const logPath = join(directory, 'phase00.log');

  function record(event: string): void {
    const line = `[phase00] ${new Date().toISOString()} ${event}`;
    console.info(line);
    try {
      appendFileSync(logPath, `${line}\n`, 'utf8');
    } catch {
      console.error('[phase00] diagnostic log unavailable');
    }
  }

  function read(): Preferences {
    try {
      const result = parsePreferences(JSON.parse(readFileSync(path, 'utf8')));
      if (result) return result;
      record('invalid window-state data');
    } catch (error) {
      if (!(isRecord(error) && error.code === 'ENOENT')) record('window-state read failed');
    }
    return defaultPreferences;
  }

  function save(preferences: Preferences): boolean {
    try {
      writeFileSync(`${path}.tmp`, `${JSON.stringify(preferences)}\n`, 'utf8');
      renameSync(`${path}.tmp`, path);
      return true;
    } catch {
      record('window-state write failed');
      return false;
    }
  }

  return { record, read, save };
}
