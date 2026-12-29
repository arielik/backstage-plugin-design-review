import { LoggerService } from '@backstage/backend-plugin-api';
import {
  NotificationSendOptions,
  NotificationService,
} from '@backstage/plugin-notifications-node';
import { DesignReviewItem } from 'backstage-plugin-design-review-common';
import { Store } from './store';

/** Marks that the first complete list was recorded. A document id always holds a colon after a path. */
const BASELINE = 'baseline';
/** More new proposals than this in one round are one message: a repository joined, or an outage ended. */
const ONE_BY_ONE = 5;

export const EVERYONE = 'everyone';

export interface AnnouncerOptions {
  recipients: string[];
  notifications: NotificationService;
  store: Store;
  logger: LoggerService;
}

/** Tells people about each document that becomes `Proposed`, once. */
export class Announcer {
  constructor(private readonly o: AnnouncerOptions) {}

  async announce(items: DesignReviewItem[]): Promise<void> {
    const { recipients, store, logger } = this.o;
    if (!recipients.length) return;
    const known = await store.announced();
    const fresh = items.filter(
      i => i.status === 'Proposed' && !known.has(i.id),
    );
    if (!known.has(BASELINE)) {
      // Everything that is proposed on the first day is old news.
      await store.markAnnounced([...fresh.map(i => i.id), BASELINE]);
      return;
    }
    if (!fresh.length) return;
    try {
      if (fresh.length > ONE_BY_ONE) {
        await this.send({
          title: `${fresh.length} new proposals to review`,
          link: '/design-review?status=Proposed',
        });
        await store.markAnnounced(fresh.map(i => i.id));
        return;
      }
      for (const item of fresh) {
        await this.send({
          title: `New proposal: ${item.title}`,
          description: item.project,
          link: `/design-review/document?id=${encodeURIComponent(item.id)}`,
          scope: `design-review:${item.id}`,
        });
        await store.markAnnounced([item.id]);
      }
    } catch (e) {
      // Not marked, so the next round tries again.
      logger.warn(`Could not send a notification: ${e}`);
    }
  }

  private async send(payload: NotificationSendOptions['payload']) {
    const { recipients, notifications } = this.o;
    await notifications.send({
      recipients: recipients.includes(EVERYONE)
        ? { type: 'broadcast' }
        : { type: 'entity', entityRef: recipients },
      payload: { severity: 'normal', topic: 'design-review', ...payload },
    });
  }
}
