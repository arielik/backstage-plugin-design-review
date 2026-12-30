import { DesignReviewItem, Status } from './types';

/** What a session can decide about one entry of its agenda. @public */
export const RESULTS = [
  'accepted',
  'accepted-with-condition',
  'changes-requested',
  'deferred',
  'rejected',
  'withdrawn',
  'no-decision',
] as const;

/** @public */
export type Result = (typeof RESULTS)[number];

/** The status that the file must show after a result. The others change no status. @public */
export const RESULT_STATUS: Partial<Record<Result, Status>> = {
  accepted: 'Accepted',
  deferred: 'Deferred',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/** @public */
export const SESSION_STATES = ['planned', 'done', 'cancelled'] as const;

/** @public */
export type SessionState = (typeof SESSION_STATES)[number];

/** One decision. It is never changed: a correction is a new record. @public */
export interface Outcome {
  id: number;
  result: Result;
  /** Who decided. It can be another person than the one who recorded it. */
  decidedBy?: string;
  note?: string;
  /** What ends the wait of a deferred document. */
  until?: string;
  /** The revision of the document when the outcome was recorded. */
  revision?: number;
  recordedBy: string;
  recordedAt: string;
}

/** One line of an agenda. @public */
export interface SessionEntry {
  id: string;
  /**
   * `document`: see `item`. `topic`: something without a file. `missing`: a document that is no
   * longer in the list. `hidden`: a document that this person may not read.
   */
  type: 'document' | 'topic' | 'missing' | 'hidden';
  title: string;
  url?: string;
  item?: DesignReviewItem;
  /** Newest first. The first one counts. */
  outcomes: Outcome[];
}

/** @public */
export interface ReviewSession {
  id: string;
  title: string;
  /** ISO 8601, in UTC. */
  startsAt: string;
  /** A room or a link. */
  place?: string;
  state: SessionState;
  /** Rises with each save. A save of an older version is refused. */
  version: number;
  entries: SessionEntry[];
}

/** A decision that the file does not show yet. @public */
export interface FollowUp {
  sessionId: string;
  sessionTitle: string;
  title: string;
  item?: DesignReviewItem;
  outcome: Outcome;
  expected: Status;
  /** The command that changes the file, when one is configured. */
  command?: string;
}

/** The answer of `GET /sessions`. @public */
export interface SessionsResponse {
  sessions: ReviewSession[];
  followUps: FollowUp[];
  /** Whether this person may plan sessions and record outcomes. */
  canManage: boolean;
}

/** An entry to keep (`id`), a document to add (`itemId`), or a topic to add (`title`). @public */
export interface EntryInput {
  id?: string;
  itemId?: string;
  title?: string;
  url?: string;
}

/** The whole session, as it must be after the save. @public */
export interface SessionInput {
  title: string;
  startsAt: string;
  place?: string;
  state?: SessionState;
  /** The version that the change started from. Needed for a session that exists. */
  version?: number;
  /** In the order of the agenda. */
  entries: EntryInput[];
}

/** @public */
export interface OutcomeInput {
  result: Result;
  decidedBy?: string;
  note?: string;
  until?: string;
}

/** What people read for each result. @public */
export const RESULT_TEXT: Record<Result, string> = {
  accepted: 'Accepted',
  'accepted-with-condition': 'Accepted with a condition',
  'changes-requested': 'Changes requested',
  deferred: 'Deferred',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  'no-decision': 'No decision',
};
