import { settingsIpc } from '../shared/ipc-contract';
import type { SystemSettings, StudySettings } from '../shared/settings';
import type { HotkeyAction, HotkeyMode, HotkeyState } from '../shared/hotkeys';
import type { Result } from '../shared/ipc-contract';
import { isHotkeyMode } from '../shared/hotkeys';
import { parseStudySettings } from '../shared/settings';
import { badInput, error, ok, scopedIpc } from './scoped-ipc';
import type { Accepts } from './scoped-ipc';

export function createSettingsController(options: {
  accepts: Accepts; get: () => SystemSettings; study: (input: StudySettings) => boolean;
  pinned: (active: boolean) => boolean; reset: () => boolean; autostart: (active: boolean) => boolean;
  shortcut: (action: HotkeyAction, mode: HotkeyMode) => Result<HotkeyState>; notifications: () => boolean;
  changed: () => void; log: (line: string) => void;
}) {
  const io = error('IO', '未能保存或应用设置。');
  const ipc = scopedIpc(options.accepts, () => { options.log('settings operation failed'); return io; });

  function changed(success: boolean) {
    if (!success) return io;
    options.changed();
    return ok(options.get());
  }

  ipc.add(settingsIpc.get, (args) => args.length ? badInput : ok(options.get()));
  ipc.add(settingsIpc.study, (args) => {
    const input = args.length === 1 ? parseStudySettings(args[0]) : undefined;
    return input ? changed(options.study(input)) : badInput;
  });
  ipc.add(settingsIpc.pinned, (args) => args.length === 1 && typeof args[0] === 'boolean' ? changed(options.pinned(args[0])) : badInput);
  ipc.add(settingsIpc.reset, (args) => args.length ? badInput : changed(options.reset()));
  ipc.add(settingsIpc.autostart, (args) => {
    if (args.length !== 1 || typeof args[0] !== 'boolean') return badInput;
    if (options.get().autostart === 'unavailable') return error('IO', '当前环境无法修改开机启动。请使用 Windows 打包版。');
    return changed(options.autostart(args[0]));
  });
  ipc.add(settingsIpc.shortcut, (args) => {
    const [action, mode] = args;
    if (args.length !== 2 || (action !== 'parcel' && action !== 'card') || !isHotkeyMode(mode)) return badInput;
    const result = options.shortcut(action, mode);
    if (result.ok) options.changed();
    return result;
  });
  ipc.add(settingsIpc.notifications, (args) => args.length ? badInput : changed(options.notifications()));
  return ipc.dispose;
}
