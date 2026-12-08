import { ipcMain } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import type { Result } from '../shared/ipc-contract';

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });
export const error = (code: 'FORBIDDEN' | 'VALIDATION' | 'IO' | 'NOT_FOUND' | 'CONFLICT', message: string) =>
  ({ ok: false, error: { code, message } }) as const;
export const badInput = error('VALIDATION', '请求参数无效。');
export type Accepts = (event: IpcMainInvokeEvent) => boolean;

export function scopedIpc(accepts: Accepts, onError: (reason: unknown) => Result<never>) {
  const handlers: string[] = [];
  return {
    add<T>(channel: string, run: (args: unknown[], event: IpcMainInvokeEvent) => Result<T> | Promise<Result<T>>) {
      ipcMain.handle(channel, async (event, ...args: unknown[]) => {
        if (!accepts(event)) return error('FORBIDDEN', '当前窗口无权执行此操作。');
        try { return await run(args, event); }
        catch (reason) { return onError(reason); }
      });
      handlers.push(channel);
    },
    dispose() { for (const channel of handlers) ipcMain.removeHandler(channel); },
  };
}
