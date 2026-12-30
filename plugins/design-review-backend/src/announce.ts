import { LoggerService } from '@backstage/backend-plugin-api';
import {
  NotificationSendOptions,
  NotificationService,
} from '@backstage/plugin-notifications-node';
import {
  DesignReviewItem,
  Outcome,
  RESULT_TEXT,
} from 'backstage-plugin-design-review-common';
import { EVERYONE } from './settings';
import { Store } from './store';

/** Marks that the first complete list was recorded. A document id always holds a colon after a path. */
const BASELINE = 'baseline';
/** More new proposals than this in one round are one message: a repository joined, or an outage ended. */
const ONE_BY_ONE = 5;

type Payload = NotificationSendOptions['payload'];

export interface AnnouncerOptions {
  notifications: NotificationService;
  store: Store;
  logger: LoggerService;
}

/** Tells people what happened, as the settings say. */
export class Announcer {
  constructor(private readonly o: AnnouncerOptions) {}

  /** Tells about each document that becomes `Proposed`, once. */
  async announce(items: DesignReviewItem[]): Promise<void> {
    const { store, logger } = this.o;
    const recipients = await this.recipients('notifyProposals');
    const known = await store.announced();
    const fresh = items.filter(
      i => i.status === 'Proposed' && !known.has(i.id),
    );
    if (!known.has(BASELINE) || !recipients.length) {
      // Everything that is proposed on the first day is old news, and so is what
      // happened while nobody wanted to hear of it.
      await store.markAnnounced([...fresh.map(i => i.id), BASELINE]);
      return;
    }
    if (!fresh.length) return;
    try {
      if (fresh.length > ONE_BY_ONE) {
        await this.send(recipients, {
          title: `${fresh.length} new proposals to review`,
          link: '/design-review?status=Proposed',
        });
        await store.markAnnounced(fresh.map(i => i.id));
        return;
      }
      for (const item of fresh) {
        await this.send(recipients, {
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

  async sessionPlanned(
    id: string,
    s: { title: string; startsAt: string; place?: string },
  ) {
    const at = `${s.startsAt.slice(0, 16).replace('T', ' ')} UTC`;
    await this.tell('notifySessions', {
      title: `Review session planned: ${s.title}`,
      description: s.place ? `${at}, ${s.place}` : at,
      link: `/design-review/sessions/${id}`,
    });
  }

  async outcomeRecorded(
    sessionId: string,
    title: string,
    { result, decidedBy }: Pick<Outcome, 'result' | 'decidedBy'>,
  ) {
    await this.tell('notifyOutcomes', {
      title: `${RESULT_TEXT[result]}: ${title}`,
      description: decidedBy && `Decided by ${decidedBy}`,
      link: `/design-review/sessions/${sessionId}`,
    });
  }

  /** The work is saved already, so a message that fails must not fail the request. */
  private async tell(
    key: 'notifySessions' | 'notifyOutcomes',
    payload: Payload,
  ) {
    try {
      const recipients = await this.recipients(key);
      if (recipients.length) await this.send(recipients, payload);
    } catch (e) {
      this.o.logger.warn(`Could not send a notification: ${e}`);
    }
  }

  private async recipients(
    key: 'notifyProposals' | 'notifySessions' | 'notifyOutcomes',
  ) {
    return (await this.o.store.settings.read()).get(key).value;
  }

  private async send(recipients: string[], payload: Payload) {
    await this.o.notifications.send({
      recipients: recipients.includes(EVERYONE)
        ? { type: 'broadcast' }
        : { type: 'entity', entityRef: recipients },
      payload: { severity: 'normal', topic: 'design-review', ...payload },
    });
  }
}
