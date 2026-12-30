import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { InputError, NotFoundError } from '@backstage/errors';
import {
  DesignReviewItem,
  OutcomeInput,
  Result,
  RESULTS,
  SESSION_STATES,
  SessionEntry,
  SessionsResponse,
  SessionState,
} from 'backstage-plugin-design-review-common';
import express from 'express';
import { Announcer } from './announce';
import { followUpCommand, openFollowUps } from './follow-ups';
import { SessionChange, SessionStore, StoredEntry } from './session-store';

export interface Viewer {
  credentials: BackstageCredentials;
  /** The documents that this person may see. */
  items: DesignReviewItem[];
  mayRead(entityRef: string): boolean;
}

export interface SessionRoutesOptions {
  sessions: SessionStore;
  commands: Partial<Record<Result, string>>;
  baseUrl: string;
  viewer(req: express.Request): Promise<Viewer>;
  mayManage(credentials: BackstageCredentials): Promise<boolean>;
  /** Fails unless a signed-in person with the permission asks. Answers who it is. */
  organiser(req: express.Request): Promise<string>;
  /** Closes the follow-ups that the files show already. */
  settle(): Promise<void>;
  announcer: Pick<Announcer, 'sessionPlanned' | 'outcomeRecorded'>;
}

/** Text from a request: trimmed, on one line, and not longer than the column. */
function text(value: unknown, name: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new InputError(`${name} must be text`);
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length > max)
    throw new InputError(`${name} is longer than ${max} characters`);
  return clean || undefined;
}

function needed(value: unknown, name: string, max: number): string {
  const found = text(value, name, max);
  if (!found) throw new InputError(`${name} is missing`);
  return found;
}

function webLink(value: unknown): string | undefined {
  const url = text(value, 'The link', 1000);
  if (url && !/^https?:\/\/[^\s]+$/i.test(url))
    throw new InputError('The link must start with http:// or https://');
  return url;
}

function readSession(body: any, items: DesignReviewItem[]): SessionChange {
  const startsAt = new Date(needed(body?.startsAt, 'The date', 40));
  if (Number.isNaN(startsAt.getTime()))
    throw new InputError('The date is not a valid date and time');
  const state: SessionState = body.state ?? 'planned';
  if (!SESSION_STATES.includes(state))
    throw new InputError(`The state must be: ${SESSION_STATES.join(', ')}`);
  if (!Array.isArray(body.entries) || body.entries.length > 100)
    throw new InputError('entries must be a list of at most 100 entries');
  return {
    title: needed(body.title, 'The title', 200),
    startsAt: startsAt.toISOString(),
    place: text(body.place, 'The place', 500),
    state,
    entries: body.entries.map((e: any) => {
      if (e?.id) return { id: String(e.id) };
      if (!e?.itemId)
        return {
          title: needed(e?.title, 'The title of a topic', 500),
          url: webLink(e?.url),
        };
      const item = items.find(i => i.id === e.itemId);
      if (!item) throw new InputError(`No such document: ${e.itemId}`);
      return {
        itemId: item.id,
        entityRef: item.entityRef,
        title: item.title.slice(0, 500),
      };
    }),
  };
}

function readOutcome(body: any): OutcomeInput {
  const result: Result = body?.result;
  if (!RESULTS.includes(result))
    throw new InputError(`The outcome must be one of: ${RESULTS.join(', ')}`);
  const outcome = {
    result,
    decidedBy: text(body.decidedBy, 'Decided by', 200),
    note: text(body.note, 'The note', 2000),
    until: result === 'deferred' ? text(body.until, 'Until', 500) : undefined,
  };
  if (result !== 'no-decision' && !outcome.decidedBy)
    throw new InputError('Say who decided');
  if (!['accepted', 'no-decision'].includes(result) && !outcome.note)
    throw new InputError('Say why, in the note');
  if (result === 'deferred' && !outcome.until)
    throw new InputError('Say what the document waits for');
  return outcome;
}

export function addSessionRoutes(
  router: express.Router,
  o: SessionRoutesOptions,
) {
  const asSeenBy = (viewer: Viewer, entry: StoredEntry): SessionEntry => {
    const { id, itemId, entityRef, title, url } = entry;
    if (itemId && !(entityRef && viewer.mayRead(entityRef)))
      return { id, type: 'hidden', title: '', outcomes: [] };
    const item = viewer.items.find(i => i.id === itemId);
    const outcomes = entry.outcomes.map(
      ({ closedAt, closedBy, ...outcome }) => outcome,
    );
    if (!itemId) return { id, type: 'topic', title, url, outcomes };
    return item
      ? { id, type: 'document', title: item.title, item, outcomes }
      : { id, type: 'missing', title, outcomes };
  };

  router.get('/sessions', async (req, res) => {
    const viewer = await o.viewer(req);
    const sessions = await o.sessions.all();
    const body: SessionsResponse = {
      canManage: await o.mayManage(viewer.credentials),
      sessions: sessions.map(({ createdBy, createdAt, ...s }) => ({
        ...s,
        entries: s.entries.map(e => asSeenBy(viewer, e)),
      })),
      followUps: openFollowUps(sessions).flatMap(f => {
        const entry = asSeenBy(viewer, f.entry);
        if (entry.type === 'hidden') return [];
        return [
          {
            sessionId: f.session.id,
            sessionTitle: f.session.title,
            title: entry.title,
            item: entry.item,
            outcome: entry.outcomes[0],
            expected: f.expected,
            command: followUpCommand(o.commands, f, entry.item, o.baseUrl),
          },
        ];
      }),
    };
    res.json(body);
  });

  router.post('/sessions', async (req, res) => {
    const by = await o.organiser(req);
    const { items } = await o.viewer(req);
    const session = readSession(req.body, items);
    const id = await o.sessions.create(session, by);
    if (session.state === 'planned')
      await o.announcer.sessionPlanned(id, session);
    res.status(201).json({ id });
  });

  router.put('/sessions/:id', async (req, res) => {
    await o.organiser(req);
    const { items } = await o.viewer(req);
    const { version } = req.body ?? {};
    if (!Number.isInteger(version)) throw new InputError('version is missing');
    const change = readSession(req.body, items);
    await o.sessions.update(req.params.id, version, change);
    res.json({ id: req.params.id });
  });

  router.post('/sessions/:id/entries/:entry/outcomes', async (req, res) => {
    const by = await o.organiser(req);
    const viewer = await o.viewer(req);
    const session = (await o.sessions.all()).find(s => s.id === req.params.id);
    const entry = session?.entries.find(e => e.id === req.params.entry);
    if (!session || !entry || asSeenBy(viewer, entry).type === 'hidden')
      throw new NotFoundError('No such entry');
    if (session.state === 'cancelled')
      throw new InputError('This session was cancelled');
    const revision = viewer.items.find(i => i.id === entry.itemId)?.revision;
    const outcome = readOutcome(req.body);
    await o.sessions.record(entry.id, outcome, revision, by);
    await o.settle();
    await o.announcer.outcomeRecorded(session.id, entry.title, outcome);
    res.status(201).json({});
  });

  router.post('/follow-ups/:outcome/close', async (req, res) => {
    const by = await o.organiser(req);
    const viewer = await o.viewer(req);
    const open = openFollowUps(await o.sessions.all()).find(
      f =>
        String(f.outcome.id) === req.params.outcome &&
        asSeenBy(viewer, f.entry).type !== 'hidden',
    );
    if (!open) throw new NotFoundError('No such open follow-up');
    await o.sessions.close(open.outcome.id, by);
    res.json({});
  });
}
