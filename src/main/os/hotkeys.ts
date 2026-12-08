import { globalShortcut } from 'electron';
import { hotkeyBindings } from '../../shared/hotkeys';
import type { HotkeyAction, HotkeyMode, HotkeyState } from '../../shared/hotkeys';
import type { Result } from '../../shared/ipc-contract';

const actions = ['parcel', 'card'] as const;
export type HotkeyPreferences = Partial<Record<HotkeyAction, HotkeyMode>>;

export function createHotkeys(options: {
  initial: HotkeyPreferences;
  triggers: Record<HotkeyAction, () => void>;
  persist: (action: HotkeyAction, mode: HotkeyMode) => boolean;
  log: (event: string) => void;
}) {
  const state: Record<HotkeyAction, HotkeyState> = {
    parcel: { accelerator: null, mode: options.initial.parcel ?? 'auto' },
    card: { accelerator: null, mode: options.initial.card ?? 'auto' },
  };

  function select(action: HotkeyAction, mode: HotkeyMode): string | null {
    const { primary, alternate } = hotkeyBindings[action];
    const candidates = mode === 'alternate' ? [alternate] : [primary, alternate];
    for (const candidate of candidates) {
      if (candidate === state[action].accelerator) return candidate;
      try {
        if (globalShortcut.register(candidate, options.triggers[action])) return candidate;
      } catch {
        // Continue to the backup when registration is unavailable.
      }
    }
    return null;
  }

  for (const action of actions) {
    const accelerator = select(action, state[action].mode);
    state[action].accelerator = accelerator;
    options.log(accelerator ? action + ' shortcut registered ' + accelerator : action + ' shortcut unavailable');
  }

  function update(action: HotkeyAction, mode: HotkeyMode): Result<HotkeyState> {
    const accelerator = select(action, mode);
    if (!accelerator) return { ok: false, error: { code: 'CONFLICT', message: '快捷键无法注册。可保留当前选择并使用手动入口。' } };
    const previous = state[action].accelerator;
    if (!options.persist(action, mode)) {
      if (accelerator !== previous) globalShortcut.unregister(accelerator);
      return { ok: false, error: { code: 'IO', message: '无法保存快捷键设置。' } };
    }
    if (previous && previous !== accelerator) globalShortcut.unregister(previous);
    state[action] = { accelerator, mode };
    options.log(action + ' shortcut registered ' + accelerator);
    return { ok: true, data: state[action] };
  }

  return {
    get: (action: HotkeyAction) => state[action],
    update,
    dispose() {
      for (const action of actions) {
        const accelerator = state[action].accelerator;
        if (accelerator) globalShortcut.unregister(accelerator);
      }
    },
  };
}
