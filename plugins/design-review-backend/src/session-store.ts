import { randomUUID } from 'node:crypto';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import {
  Outcome,
  OutcomeInput,
  ReviewSession,
  SessionState,
} from 'backstage-plugin-design-review-common';
import { Knex } from 'knex';

export interface StoredOutcome extends Outcome {
  closedAt?: string;
  closedBy?: string;
}

export interface StoredEntry {
  id: string;
  itemId?: string;
  entityRef?: string;
  title: string;
  url?: string;
  /** Newest first. */
  outcomes: StoredOutcome[];
}

export interface StoredSession extends Omit<ReviewSession, 'entries'> {
  createdBy: string;
  createdAt: string;
  entries: StoredEntry[];
}

export interface SessionChange {
  title: string;
  startsAt: string;
  place?: string;
  state: SessionState;
  /** Entries with an `id` exist already and keep their content. */
  entries: Array<{ id: string } | Omit<StoredEntry, 'id' | 'outcomes'>>;
}

const SESSIONS = 'design_review_sessions';
const ENTRIES = 'design_review_entries';
const OUTCOMES = 'design_review_outcomes';

const columns = (c: SessionChange) => ({
  title: c.title,
  starts_at: c.startsAt,
  place: c.place ?? null,
  state: c.state,
});

/** A document waits for one planned session at a time, and is on an agenda once. */
function refuseDoubles(
  all: StoredSession[],
  sessionId: string,
  change: SessionChange,
) {
  const own = all.find(s => s.id === sessionId)?.entries ?? [];
  const wanted = change.entries.flatMap<Omit<StoredEntry, 'id'>>(e =>
    'id' in e ? own.filter(o => o.id === e.id) : [{ ...e, outcomes: [] }],
  );
  const seen = new Set<string>();
  for (const { itemId, title, outcomes } of wanted) {
    if (!itemId) continue;
    if (seen.has(itemId))
      throw new InputError(`"${title}" is on this agenda twice`);
    seen.add(itemId);
    if (change.state !== 'planned' || outcomes.length) continue;
    const other = all.find(
      s =>
        s.id !== sessionId &&
        s.state === 'planned' &&
        s.entries.some(e => e.itemId === itemId && !e.outcomes.length),
    );
    if (other)
      throw new ConflictError(
        `"${title}" is already on the agenda of "${other.title}"`,
      );
  }
}

/** Review sessions, their agendas and their outcomes. */
export class SessionStore {
  constructor(private readonly db: Knex) {}

  /** Every session, the earliest first. */
  async all(db: Knex = this.db): Promise<StoredSession[]> {
    // One after the other: a transaction has a single connection.
    const sessions = await db(SESSIONS).orderBy('starts_at');
    const entries = await db(ENTRIES).orderBy('position');
    const outcomes = await db(OUTCOMES).orderBy('id', 'desc');
    return sessions.map(s => ({
      id: s.id,
      title: s.title,
      startsAt: s.starts_at,
      place: s.place ?? undefined,
      state: s.state,
      version: s.version,
      createdBy: s.created_by,
      createdAt: s.created_at,
      entries: entries
        .filter(e => e.session_id === s.id)
        .map(e => ({
          id: e.id,
          itemId: e.item_id ?? undefined,
          entityRef: e.entity_ref ?? undefined,
          title: e.title,
          url: e.url ?? undefined,
          outcomes: outcomes
            .filter(o => o.entry_id === e.id)
            .map(o => ({
              id: o.id,
              result: o.result,
              decidedBy: o.decided_by ?? undefined,
              note: o.note ?? undefined,
              until: o.until ?? undefined,
              revision: o.revision ?? undefined,
              recordedBy: o.recorded_by,
              recordedAt: o.recorded_at,
              closedAt: o.closed_at ?? undefined,
              closedBy: o.closed_by ?? undefined,
            })),
        })),
    }));
  }

  async create(change: SessionChange, by: string): Promise<string> {
    const id = randomUUID();
    await this.db.transaction(async tx => {
      const all = await this.all(tx);
      refuseDoubles(all, id, change);
      await tx(SESSIONS).insert({
        ...columns(change),
        id,
        version: 1,
        created_by: by,
        created_at: new Date().toISOString(),
      });
      await this.writeEntries(tx, id, [], change);
    });
    return id;
  }

  /** Replaces the session and its agenda, unless somebody else saved it in the meantime. */
  async update(id: string, version: number, change: SessionChange) {
    await this.db.transaction(async tx => {
      const updated = await tx(SESSIONS)
        .where({ id, version })
        .update({ ...columns(change), version: version + 1 });
      const all = await this.all(tx);
      const current = all.find(s => s.id === id);
      if (!current) throw new NotFoundError('No such session');
      if (!updated)
        throw new ConflictError(
          'Somebody else changed this session. Load it again, then repeat your change',
        );
      refuseDoubles(all, id, change);
      await this.writeEntries(tx, id, current.entries, change);
    });
  }

  private async writeEntries(
    tx: Knex,
    sessionId: string,
    current: StoredEntry[],
    change: SessionChange,
  ) {
    const kept = new Set<string>();
    for (const [position, e] of change.entries.entries()) {
      if ('id' in e) {
        if (kept.has(e.id) || !current.some(c => c.id === e.id))
          throw new InputError(`Entry ${e.id} is not on this agenda`);
        kept.add(e.id);
        await tx(ENTRIES).where({ id: e.id }).update({ position });
      } else {
        await tx(ENTRIES).insert({
          id: randomUUID(),
          session_id: sessionId,
          position,
          item_id: e.itemId ?? null,
          entity_ref: e.entityRef ?? null,
          title: e.title,
          url: e.url ?? null,
        });
      }
    }
    for (const e of current.filter(c => !kept.has(c.id))) {
      if (e.outcomes.length)
        throw new InputError(
          `"${e.title}" has an outcome, so it stays on the agenda`,
        );
      await tx(ENTRIES).where({ id: e.id }).delete();
    }
  }

  async record(
    entryId: string,
    outcome: OutcomeInput,
    revision: number | undefined,
    by: string,
  ) {
    await this.db(OUTCOMES).insert({
      entry_id: entryId,
      result: outcome.result,
      decided_by: outcome.decidedBy ?? null,
      note: outcome.note ?? null,
      until: outcome.until ?? null,
      revision: revision ?? null,
      recorded_by: by,
      recorded_at: new Date().toISOString(),
    });
  }

  /** Takes an outcome off the follow-up list. Without `by`, the plugin saw it in the file. */
  async close(outcomeId: number, by?: string): Promise<void> {
    await this.db(OUTCOMES)
      .where({ id: outcomeId, closed_at: null })
      .update({ closed_at: new Date().toISOString(), closed_by: by ?? null });
  }
}
