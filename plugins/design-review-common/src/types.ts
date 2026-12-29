/** The only values a document may carry in `status`. @public */
export const STATUSES = [
  'Draft',
  'Proposed',
  'Accepted',
  'Deferred',
  'Superseded',
  'Withdrawn',
  'Rejected',
] as const;

/** @public */
export type Status = (typeof STATUSES)[number];

/** A kind of document, such as ADRs or designs. @public */
export interface DocumentKind {
  /** Short id, used in URLs and in the `design-review/paths-<id>` annotation. */
  id: string;
  title: string;
  /** Folders to read, from the root of a repository. */
  paths: string[];
  /** A regular expression that a well-named file matches. Others get a warning. */
  fileName?: string;
  /** Skip files that do not match `fileName` instead of listing them with a warning. */
  onlyMatching?: boolean;
  /** Another annotation that names the folder, for example `backstage.io/adr-location`. */
  pathAnnotation?: string;
}

/** Who accepted a document, read from its approval record. @public */
export interface Approval {
  by: string;
  /** False when `by` is not one of the configured owner words, for example an agent. */
  byOwner: boolean;
  validation?: string;
}

/** The newest row of the changelog table in a document. @public */
export interface LastChange {
  revision?: string;
  date?: string;
  /** What is different for the reader. */
  text: string;
  /** The status after the change, as written in the row. */
  status?: string;
}

/** What one version of a file says about itself. @public */
export interface ParsedDocument {
  title: string;
  /** Null when the file has no valid status. */
  status: Status | null;
  /** The author's own words, when they are not one of the seven values. */
  statusText?: string;
  date?: string;
  /** What a pending document waits for. */
  gate?: string;
  deferredUntil?: string;
  supersededBy?: string[];
  /** Counts the landed versions of the text, from 1. */
  revision?: number;
  lastChange?: LastChange;
  /** For example `reference`: says what a document is, not whether it was approved. */
  documentClass?: string;
  approval?: Approval;
  warnings: string[];
}

/** A document on the default branch of a repository. @public */
export interface LandedDocument extends ParsedDocument {
  id: string;
  kind: string;
  project: string;
  path: string;
  url: string;
}

/** An open pull request or merge request that touches documents. @public */
export interface ChangeRequest {
  /** Unique across hosts. */
  key: string;
  /** What people call it, for example `!67`. */
  label: string;
  title: string;
  url: string;
  /** The host's own draft flag. It does not set the status of a document. */
  draft: boolean;
  /** Time of the last push. */
  pushedAt?: string;
}

/** One document as an open change request would leave it. @public */
export interface ProposedDocument extends LandedDocument {
  change: 'added' | 'modified' | 'deleted' | 'renamed';
  /** Path before a rename. */
  previousPath?: string;
  request: ChangeRequest;
}

/** @public */
export type Mark = 'not-landed' | 'acceptance-ready' | 'change-in-review';

/** One row of the list. @public */
export interface DesignReviewItem extends LandedDocument {
  landed: boolean;
  mark?: Mark;
  requests: Array<ChangeRequest & { idle: boolean }>;
  /** When the plugin first read the document as Draft or Proposed. */
  firstSeenAt?: string;
  entityRef?: string;
  owner?: string;
}

/** The state of one repository at the last read. @public */
export interface SourceStatus {
  project: string;
  url: string;
  documents: number;
  skippedFiles: number;
  lastSuccessAt?: string;
  error?: string;
}

/** The answer of `GET /items`. @public */
export interface ItemsResponse {
  items: DesignReviewItem[];
  kinds: Array<Pick<DocumentKind, 'id' | 'title'>>;
  sources: SourceStatus[];
  changeRequests: {
    /** False when no module for a git host is installed. */
    available: boolean;
    lastSuccessAt?: string;
    errors: string[];
  };
}
