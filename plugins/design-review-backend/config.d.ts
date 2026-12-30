import { HumanDuration } from '@backstage/types';

export interface Config {
  designReview?: {
    /** The kinds of documents to list. Default: ADRs and designs. */
    kinds?: Array<{
      id: string;
      title: string;
      /** Folders to read, from the root of each repository. */
      paths: string[];
      /** A regular expression for a well-formed file name. Other files get a warning. */
      fileName?: string;
      /** Leave out files that do not match fileName. */
      onlyMatching?: boolean;
      /** Another entity annotation that names the folder. */
      pathAnnotation?: string;
    }>;
    /** Names of folders that are never read. */
    skipFolders?: string[];
    /** Names of files that are never read. */
    skipFiles?: string[];
    /** How to find out from the text of a document who accepted it. */
    approvalRecord?: {
      /** A regular expression with the named group "by" and, optionally, "validation". */
      pattern: string;
      /** Values of "by" that mean the owner of the decision. */
      ownerValues: string[];
    };
    /**
     * Which repositories of the catalog to read. An entry is group/project, host/group/project,
     * or either with /* at the end for a whole group. exclude wins.
     */
    repositories?: {
      include?: string[];
      exclude?: string[];
      /** Read the repositories that neither list names. Default: true. */
      new?: boolean;
    };
    /**
     * Settings that the page may not change: repositories, newRepositories, notifyProposals,
     * notifySessions, notifyOutcomes, idleAfterDays. Default: none. All others in this file are
     * where the page starts from.
     */
    lockedSettings?: string[];
    /** Days without a push after which a change request is shown as idle. Default: 30. */
    idleAfterDays?: number;
    /**
     * Who gets a notification when a document becomes `Proposed`: "everyone", or references
     * such as group:default/reviewers. Default: nobody. Needs the notifications plugin.
     */
    notifyProposals?: string[];
    /** Who gets a notification when a review session is planned. Default: nobody. */
    notifySessions?: string[];
    /** Who gets a notification when an outcome is recorded. Default: nobody. */
    notifyOutcomes?: string[];
    /**
     * Commands that change the status of a file, shown on the follow-up list of the review
     * sessions. Placeholders: {path}, {by}, {date}, {note}, {until}, {revision}, {session} and
     * {link}. Put each one in quotes: characters that could end a quoted string are removed.
     */
    followUpCommands?: {
      accepted?: string;
      deferred?: string;
      rejected?: string;
      withdrawn?: string;
    };
    schedule?: {
      /** How often to read default branches. Default: 10 minutes. */
      landed?: HumanDuration;
      /** How often to read open change requests. Default: 5 minutes. */
      changeRequests?: HumanDuration;
    };
  };
}
