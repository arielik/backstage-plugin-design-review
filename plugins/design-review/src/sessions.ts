import {
  DesignReviewItem,
  Outcome,
  Result,
  ReviewSession,
  SessionInput,
} from 'backstage-plugin-design-review-common';

export const RESULT_TEXT: Record<Result, string> = {
  accepted: 'Accepted',
  'accepted-with-condition': 'Accepted with a condition',
  'changes-requested': 'Changes requested',
  deferred: 'Deferred',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  'no-decision': 'No decision',
};

/** Who decided and why, on one line. */
export const outcomeDetails = (o: Outcome) =>
  [
    o.decidedBy && `by ${o.decidedBy}`,
    o.revision && `revision ${o.revision}`,
    o.until && `until: ${o.until}`,
    o.note,
  ]
    .filter(Boolean)
    .join(' · ');

/** In the time zone of the reader, with its name, because an agenda is read in many places. */
export const when = (startsAt: string) =>
  new Date(startsAt).toLocaleString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });

/** The value of a date and time field, which has no time zone of its own. */
export function toLocalField(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** The session as a save must send it when nothing on it changes. */
export const asInput = (s: ReviewSession): SessionInput => ({
  title: s.title,
  startsAt: s.startsAt,
  place: s.place,
  state: s.state,
  version: s.version,
  entries: s.entries.map(({ id }) => ({ id })),
});

/** The other planned session that waits to discuss each document, by document id. */
export function plannedElsewhere(
  sessions: ReviewSession[],
  exceptId?: string,
): Map<string, ReviewSession> {
  const found = new Map<string, ReviewSession>();
  for (const s of sessions)
    if (s.state === 'planned' && s.id !== exceptId)
      for (const e of s.entries)
        if (e.item && !e.outcomes.length) found.set(e.item.id, s);
  return found;
}

export const documentLink = (root: string, item: DesignReviewItem) =>
  `${root}/document?id=${encodeURIComponent(item.id)}`;
