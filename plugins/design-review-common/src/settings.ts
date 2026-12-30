/** The settings that the page can change, besides the switch of each repository. @public */
export const SETTINGS = [
  'newRepositories',
  'notifyProposals',
  'notifySessions',
  'notifyOutcomes',
  'idleAfterDays',
] as const;

/** @public */
export type SettingKey = (typeof SETTINGS)[number];

/** @public */
export interface SettingValues {
  /** Whether a repository that joins the catalog is read. */
  newRepositories: boolean;
  /** Who hears about a document that becomes Proposed: "everyone", or entity references. */
  notifyProposals: string[];
  /** Who hears about a planned review session. */
  notifySessions: string[];
  /** Who hears about an outcome that was recorded in a session. */
  notifyOutcomes: string[];
  /** Days without a push after which a change request is idle. */
  idleAfterDays: number;
}

/** One value, and where it comes from. @public */
export interface Setting<T> {
  value: T;
  /** What the configuration file says. */
  fileValue: T;
  /** True when only the configuration file may set it. */
  locked: boolean;
  /** Set when the page changed it. */
  changedBy?: string;
  changedAt?: string;
}

/** @public */
export interface RepositorySetting extends Setting<boolean> {
  /** `host/group/project` */
  repo: string;
  project: string;
  /** Documents at the last read. */
  documents: number;
  lastSuccessAt?: string;
  error?: string;
}

/** One change. A value of null went back to the configuration file. @public */
export interface SettingChange {
  key: string;
  value: unknown;
  changedBy: string;
  changedAt: string;
}

/** The answer of `GET /settings`. @public */
export type SettingsResponse =
  | { canManage: false }
  | {
      canManage: true;
      settings: { [K in SettingKey]: Setting<SettingValues[K]> };
      repositories: RepositorySetting[];
      /** Newest first. */
      history: SettingChange[];
    };

/** The key of the switch of one repository. @public */
export const repositoryKey = (repo: string) => `repo:${repo}`;
