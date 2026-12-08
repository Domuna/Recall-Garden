import { hotkeyBindings } from '../shared/hotkeys';
import type { HotkeyAction, HotkeyMode, HotkeyState } from '../shared/hotkeys';

export function ShortcutPicker({ action, state, busy, onChange }: {
  action: HotkeyAction; state: HotkeyState; busy: boolean; onChange: (mode: HotkeyMode) => void;
}) {
  const { primary, alternate } = hotkeyBindings[action];
  return <details className="shortcut-options">
    <summary>{state.accelerator ? '新建快捷键 ' + state.accelerator : '快捷键未注册 · 手动新建可用'}</summary>
    <button type="button" disabled={busy} aria-pressed={state.mode === 'auto'} onClick={() => onChange('auto')}>自动 · {primary} 优先</button>
    <button type="button" disabled={busy} aria-pressed={state.mode === 'alternate'} onClick={() => onChange('alternate')}>使用备用 · {alternate}</button>
  </details>;
}
