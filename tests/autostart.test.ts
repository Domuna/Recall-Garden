import { beforeEach, describe, expect, it, vi } from 'vitest';
import { autostartStatus, setAutostart } from '../src/main/os/autostart';

const login = vi.hoisted(() => ({ isPackaged: false, getLoginItemSettings: vi.fn(), setLoginItemSettings: vi.fn() }));
vi.mock('electron', () => ({ app: login }));

describe('Windows login item adapter (simulated)', () => {
  beforeEach(() => {
    login.isPackaged = false;
    login.getLoginItemSettings.mockReset().mockReturnValue({ openAtLogin: false });
    login.setLoginItemSettings.mockReset();
  });

  it('keeps the runtime executable out of login items in development', () => {
    expect(autostartStatus()).toBe('unavailable');
    expect(setAutostart(true)).toBe(false);
    expect(login.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it.runIf(process.platform === 'win32')('writes the packaged executable, reads it back and unregisters it', () => {
    login.isPackaged = true;
    let enabled = false;
    login.getLoginItemSettings.mockImplementation(() => ({ openAtLogin: enabled }));
    login.setLoginItemSettings.mockImplementation((options: { openAtLogin: boolean }) => { enabled = options.openAtLogin; });
    expect(autostartStatus()).toBe('off');
    expect(setAutostart(true)).toBe(true);
    expect(login.setLoginItemSettings).toHaveBeenLastCalledWith({ path: process.execPath, args: [], name: 'Recall Garden', openAtLogin: true });
    expect(autostartStatus()).toBe('on');
    expect(setAutostart(false)).toBe(true);
    expect(autostartStatus()).toBe('off');
    login.setLoginItemSettings.mockImplementation(() => {});
    expect(setAutostart(true)).toBe(false);
  });
});
