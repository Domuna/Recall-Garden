import type { KnowledgeCard } from './cards';
import type { Parcel } from './parcels';
import type { Rating } from './review';

export const libraryTabs = { all: '全部内容', parcel: '阅读档案', card: '知识卡片', review: '复习记录' } as const;
export type LibraryTab = keyof typeof libraryTabs;
export type LibraryKind = Exclude<LibraryTab, 'all'>;
export const libraryPageSize = 24;
export interface LibraryQuery { tab: LibraryTab; term: string; tag: string; order: 'recent' | 'oldest'; offset: number }
export interface LibraryKey { kind: LibraryKind; id: string }
export interface LibraryItem extends LibraryKey { title: string; date: number; meta: string; tags: string[] }
export interface LibraryPage { items: LibraryItem[]; hasMore: boolean; tags: string[] }
export interface ReviewArchive {
  questionSnapshot: string; reviewedAt: number; rating: Rating; oldInterval: number; newInterval: number; nextDueAt: number;
}
export type LibraryDetail = { kind: 'parcel'; data: Parcel } | { kind: 'card'; data: KnowledgeCard }
  | { kind: 'review'; data: ReviewArchive };
export interface LibraryStats {
  archived: number; cards: number; reviews: number; today: number;
  days: { day: string; count: number }[]; scores: Record<Rating, number>;
}
export type LibraryAction = { kind: 'parcel'; id: string; action: 'manage' | 'reread' | 'compose' | 'source' }
  | { kind: 'card'; id: string; action: 'manage' | 'source' };
