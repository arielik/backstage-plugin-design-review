import { createHash } from 'node:crypto';
import { readDurationFromConfig, Config } from '@backstage/config';
import { HumanDuration } from '@backstage/types';
import {
  ApprovalRecordOptions,
  DocumentKind,
  Result,
  RESULT_STATUS,
} from 'backstage-plugin-design-review-common';
import { EVERYONE } from './announce';

export interface DesignReviewConfig {
  kinds: DocumentKind[];
  skipFolders: string[];
  skipFiles: string[];
  approvalRecord?: ApprovalRecordOptions;
  idleAfterDays: number;
  landedEvery: HumanDuration;
  changeRequestsEvery: HumanDuration;
  /** Who hears about a new proposal. Empty: nobody. */
  notify: string[];
  /** Command templates for the follow-up list. */
  followUpCommands: Partial<Record<Result, string>>;
  /** Where people open Backstage. */
  appUrl: string;
}

const DEFAULT_KINDS: DocumentKind[] = [
  {
    id: 'adr',
    title: 'ADRs',
    paths: ['adr', 'decisions'],
    fileName: '^\\d{4}-.+\\.md$',
    pathAnnotation: 'backstage.io/adr-location',
  },
  { id: 'design', title: 'Designs', paths: ['docs/designs'] },
];

function checkedPattern(pattern: string, key: string): string {
  try {
    return new RegExp(pattern).source;
  } catch (e) {
    throw new Error(`designReview.${key} is not a regular expression: ${e}`);
  }
}

export function readConfig(root: Config): DesignReviewConfig {
  const c = root.getOptionalConfig('designReview');
  const kinds = c?.getOptionalConfigArray('kinds')?.map(k => {
    const id = k.getString('id');
    if (!/^[a-z][a-z0-9-]*$/.test(id))
      throw new Error(`designReview.kinds: "${id}" is not a valid id`);
    const fileName = k.getOptionalString('fileName');
    return {
      id,
      title: k.getString('title'),
      paths: k.getStringArray('paths'),
      fileName: fileName && checkedPattern(fileName, 'kinds.fileName'),
      onlyMatching: k.getOptionalBoolean('onlyMatching'),
      pathAnnotation: k.getOptionalString('pathAnnotation'),
    };
  });
  const approval = c?.getOptionalConfig('approvalRecord');
  const duration = (key: string, fallback: HumanDuration) =>
    c?.has(key) ? readDurationFromConfig(c, { key }) : fallback;
  return {
    kinds: kinds ?? DEFAULT_KINDS,
    skipFolders: c?.getOptionalStringArray('skipFolders') ?? [
      'archive',
      'wip',
      'reviews',
    ],
    skipFiles: c?.getOptionalStringArray('skipFiles') ?? [
      'README.md',
      'index.md',
      'TEMPLATE.md',
    ],
    approvalRecord: approval && {
      pattern: checkedPattern(
        approval.getString('pattern'),
        'approvalRecord.pattern',
      ),
      ownerValues: approval.getStringArray('ownerValues'),
    },
    idleAfterDays: c?.getOptionalNumber('idleAfterDays') ?? 30,
    landedEvery: duration('schedule.landed', { minutes: 10 }),
    changeRequestsEvery: duration('schedule.changeRequests', { minutes: 5 }),
    followUpCommands: Object.fromEntries(
      Object.keys(RESULT_STATUS).flatMap(result => {
        const command = c?.getOptionalString(`followUpCommands.${result}`);
        return command ? [[result, command]] : [];
      }),
    ),
    appUrl: (root.getOptionalString('app.baseUrl') ?? '').replace(/\/$/, ''),
    notify: (c?.getOptionalStringArray('notifyProposals') ?? []).map(r => {
      if (r !== EVERYONE && !/^(user|group):[^/]+\/[^/]+$/.test(r))
        throw new Error(
          `designReview.notifyProposals: "${r}" is not "${EVERYONE}" or a full reference such as group:default/reviewers`,
        );
      return r;
    }),
  };
}

/** Changes whenever stored results must be read again. Raise PARSER with the parser. */
const PARSER = 2;
export const fingerprint = (
  config: DesignReviewConfig,
  extra: unknown = null,
) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        PARSER,
        config.kinds,
        config.skipFolders,
        config.skipFiles,
        config.approvalRecord,
        extra,
      ]),
    )
    .digest('hex');
