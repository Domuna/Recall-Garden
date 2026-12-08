import { shell } from 'electron';
import { libraryIpc } from '../../shared/ipc-contract';
import { libraryTabs } from '../../shared/library';
import type { LibraryDetail, LibraryKey, LibraryQuery } from '../../shared/library';
import { isId, normalizeWebLink } from '../../shared/parcels';
import type { Parcel } from '../../shared/parcels';
import type { CardSource } from '../../shared/cards';
import { isRecord } from '../../shared/settings';
import { CardRuleError } from '../cards/store';
import type { createCardStore } from '../cards/store';
import { ParcelRuleError } from '../parcels/store';
import type { createParcelStore } from '../parcels/store';
import { badInput, error, ok, scopedIpc } from '../scoped-ipc';
import type { Accepts } from '../scoped-ipc';
import type { createLibraryStore } from './store';

function keyOf(value: unknown): LibraryKey | undefined {
  if (!isRecord(value) || !isId(value.id) || (value.kind !== 'parcel' && value.kind !== 'card' && value.kind !== 'review')) return;
  return { kind: value.kind, id: value.id };
}

function queryOf(value: unknown): LibraryQuery | undefined {
  if (!isRecord(value)) return;
  const { tab, term, tag, order, offset } = value;
  if (typeof tab !== 'string' || !Object.hasOwn(libraryTabs, tab) || typeof term !== 'string' || term.length > 200
    || typeof tag !== 'string' || tag.length > 40 || (order !== 'recent' && order !== 'oldest') ||
    typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) return;
  return { tab: tab as LibraryQuery['tab'], term: term.trim(), tag: tag.trim(), order, offset };
}

export function createLibraryController(store: ReturnType<typeof createLibraryStore> | undefined, options: {
  accepts: Accepts; now: () => number; restoring: () => boolean;
  parcels: ReturnType<typeof createParcelStore> | undefined; cards: ReturnType<typeof createCardStore> | undefined;
  inspectParcel: (parcel: Parcel, edit: boolean) => void; inspectCard: (id: string) => void;
  compose: (source: CardSource) => void; changed: () => void; log: (line: string) => void;
}) {
  const offline = error('IO', '无法读取档案，请检查本地数据库后重试。');
  const missing = error('NOT_FOUND', '这项档案已变更，请刷新。');
  const ipc = scopedIpc(options.accepts, (reason) => {
    if (reason instanceof CardRuleError || reason instanceof ParcelRuleError) return error(reason.code, reason.message);
    options.log('library operation failed');
    return offline;
  });

  ipc.add(libraryIpc.page, (args) => {
    const query = args.length === 1 ? queryOf(args[0]) : undefined;
    if (!query) return badInput;
    return store ? ok(store.page(query, options.now())) : offline;
  });
  ipc.add(libraryIpc.stats, (args) => args.length ? badInput : store ? ok(store.stats(options.now())) : offline);
  ipc.add<LibraryDetail>(libraryIpc.detail, (args) => {
    const req = args.length === 1 ? keyOf(args[0]) : undefined;
    if (!req) return badInput;
    if (!store || !options.parcels || !options.cards) return offline;
    if (req.kind === 'card') return ok({ kind: 'card', data: options.cards.get(req.id, options.now()) });
    if (req.kind === 'parcel') {
      const item = options.parcels.get(req.id);
      return item.status === 'archived' ? ok({ kind: 'parcel', data: item }) : missing;
    }
    const item = store.review(req.id);
    return item ? ok({ kind: 'review', data: item }) : missing;
  });
  ipc.add(libraryIpc.act, async (args) => {
    const request = args[0];
    const item = args.length === 1 ? keyOf(request) : undefined;
    if (!item || !isRecord(request) || item.kind === 'review') return badInput;
    if (options.restoring()) return error('CONFLICT', '正在恢复数据，请稍后重试。');
    if (!options.cards || !options.parcels) return offline;
    const { id } = item;
    const { action } = request;
    let url: string;
    if (item.kind === 'parcel') {
      const parcel = options.parcels.get(id);
      if (parcel.status !== 'archived') return missing;
      switch (action) {
        case 'manage': options.inspectParcel(parcel, true); return ok(null);
        case 'reread':
          options.parcels.change({ action: 'reread', id }, options.now());
          options.changed();
          options.inspectParcel(options.parcels.get(id), false);
          return ok(null);
        case 'compose': options.compose(options.cards.source(id)); return ok(null);
        case 'source': url = parcel.url; break;
        default: return badInput;
      }
    } else {
      const card = options.cards.get(id, options.now());
      if (action === 'manage') { options.inspectCard(id); return ok(null); }
      if (action !== 'source') return badInput;
      url = card.sourceUrl;
    }
    const link = normalizeWebLink(url);
    if (!link) return error('VALIDATION', '来源没有可打开的网页地址。');
    try { await shell.openExternal(link.href); }
    catch { return error('IO', '系统浏览器未能打开来源。'); }
    return ok(null);
  });
  return ipc.dispose;
}
