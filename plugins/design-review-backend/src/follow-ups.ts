import {
  DesignReviewItem,
  RESULT_STATUS,
  Result,
  Status,
} from 'backstage-plugin-design-review-common';
import { StoredEntry, StoredOutcome, StoredSession } from './session-store';

export interface OpenFollowUp {
  session: StoredSession;
  entry: StoredEntry;
  outcome: StoredOutcome;
  expected: Status;
}

/** Decisions that no file shows yet. Only the newest outcome about a document counts. */
export function openFollowUps(sessions: StoredSession[]): OpenFollowUp[] {
  const newest = new Map<string, Omit<OpenFollowUp, 'expected'>>();
  for (const session of sessions)
    for (const entry of session.entries) {
      const [outcome] = entry.outcomes;
      if (!entry.itemId || !outcome) continue;
      const known = newest.get(entry.itemId);
      if (!known || known.outcome.id < outcome.id)
        newest.set(entry.itemId, { session, entry, outcome });
    }
  return [...newest.values()].flatMap(f => {
    const expected = RESULT_STATUS[f.outcome.result];
    return expected && !f.outcome.closedAt ? [{ ...f, expected }] : [];
  });
}

/** The status counts on the default branch only, as everywhere in this plugin. */
export const isApplied = (f: OpenFollowUp, items: DesignReviewItem[]) =>
  items.some(
    i => i.id === f.entry.itemId && i.landed && i.status === f.expected,
  );

/**
 * Fills a command template. People copy the result into a shell, and the values come from
 * documents and forms, so every character that could leave a quoted string is removed.
 */
export function followUpCommand(
  templates: Partial<Record<Result, string>>,
  f: OpenFollowUp,
  item: DesignReviewItem | undefined,
  baseUrl: string,
): string | undefined {
  const template = templates[f.outcome.result];
  if (!template || !item) return undefined;
  const values: Record<string, string | undefined> = {
    path: item.path,
    by: f.outcome.decidedBy,
    date: f.outcome.recordedAt.slice(0, 10),
    note: f.outcome.note ?? 'decided in the review session',
    until: f.outcome.until,
    revision: f.outcome.revision?.toString() ?? 'none',
    session: f.session.title,
    link: `${baseUrl}/design-review/sessions/${f.session.id}`,
  };
  return template.replace(/\{(\w+)\}/g, (all, name) =>
    name in values
      ? (values[name] ?? '')
          .replace(/["'`$\\|!\p{Cc}]+/gu, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : all,
  );
}
