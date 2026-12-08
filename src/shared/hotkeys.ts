export const hotkeyBindings = {
  parcel: { primary: 'Ctrl+Alt+R', alternate: 'Ctrl+Shift+F9' },
  card: { primary: 'Ctrl+Alt+K', alternate: 'Ctrl+Shift+F10' },
} as const;

export type HotkeyAction = keyof typeof hotkeyBindings;
export type HotkeyMode = 'auto' | 'alternate';
export interface HotkeyState { accelerator: string | null; mode: HotkeyMode }

export function isHotkeyMode(value: unknown): value is HotkeyMode {
  return value === 'auto' || value === 'alternate';
}
