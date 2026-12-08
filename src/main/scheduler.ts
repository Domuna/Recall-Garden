import type { DatabaseSync } from 'node:sqlite';
import type { createCardStore } from './cards/store';
import type { createParcelStore } from './parcels/store';
import { transaction } from './database';

export interface DueNotice { parcels: number; cards: number }

export function notificationWindowOpen(db: DatabaseSync, now: number): boolean {
  const since = now - 59_999;
  return !db.prepare(`SELECT 1 FROM parcels WHERE notificationAttemptAt BETWEEN ? AND ?
    UNION ALL SELECT 1 FROM knowledge_cards WHERE notificationAttemptAt BETWEEN ? AND ? LIMIT 1`).get(since, now, since, now);
}

export function reconcileDue(db: DatabaseSync, parcels: ReturnType<typeof createParcelStore>,
  cards: ReturnType<typeof createCardStore>, now: number, alerts = { parcelAlerts: true, cardAlerts: true }) {
  return transaction(db, () => {
    const arrived = parcels.deliver(now);
    const notice: DueNotice = { parcels: 0, cards: 0 };
    if (!alerts.parcelAlerts) parcels.claimNotifications(now, false);
    if (!alerts.cardAlerts) cards.claimNotifications(now, false);
    if (notificationWindowOpen(db, now)) {
      if (alerts.parcelAlerts) notice.parcels = parcels.claimNotifications(now);
      if (alerts.cardAlerts) notice.cards = cards.claimNotifications(now);
    }
    return { arrived, notice, pendingParcels: parcels.countDue(), cardCounts: cards.counts(now) };
  });
}
