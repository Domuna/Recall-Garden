import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hotkeyBindings } from '../src/shared/hotkeys';
import { createHotkeys } from '../src/main/os/hotkeys';

const os = vi.hoisted(() => ({ register: vi.fn(), unregister: vi.fn() }));
vi.mock('electron', () => ({ globalShortcut: os }));

const { parcel, card } = hotkeyBindings;
const triggers = { parcel: vi.fn(), card: vi.fn() };

beforeEach(() => {
  os.register.mockReset().mockReturnValue(true);
  os.unregister.mockReset();
});

describe('shortcut registration', () => {
  it('uses the backup automatically if the original fails and releases both owned registrations', () => {
    os.register.mockImplementation((key: string) => key !== parcel.primary);
    const shortcuts = createHotkeys({ initial: {}, triggers, persist: () => true, log: () => {} });
    expect(shortcuts.get('parcel')).toEqual({ accelerator: parcel.alternate, mode: 'auto' });
    expect(shortcuts.get('card').accelerator).toBe(card.primary);
    shortcuts.dispose();
    expect(os.unregister.mock.calls).toEqual([[parcel.alternate], [card.primary]]);
  });

  it('keeps the current binding when replacement fails and removes a new binding if persistence fails', () => {
    const persist = vi.fn().mockReturnValue(false);
    const shortcuts = createHotkeys({ initial: {}, triggers, persist, log: () => {} });
    os.register.mockReturnValueOnce(false);
    expect(shortcuts.update('parcel', 'alternate')).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    expect(persist).not.toHaveBeenCalled();
    expect(shortcuts.update('parcel', 'alternate')).toMatchObject({ ok: false, error: { code: 'IO' } });
    expect(os.unregister.mock.calls).toEqual([[parcel.alternate]]);
    expect(shortcuts.get('parcel').accelerator).toBe(parcel.primary);
    persist.mockReturnValue(true);
    expect(shortcuts.update('parcel', 'alternate')).toEqual({ ok: true, data: { accelerator: parcel.alternate, mode: 'alternate' } });
    expect(os.unregister.mock.calls).toEqual([[parcel.alternate], [parcel.primary]]);
    shortcuts.dispose();
  });
});
