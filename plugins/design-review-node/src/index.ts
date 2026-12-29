/**
 * Extension point for modules that read open change requests from a git host.
 *
 * @packageDocumentation
 */
import { createExtensionPoint } from '@backstage/backend-plugin-api';
import { ChangeRequest } from 'backstage-plugin-design-review-common';

/** An open pull request or merge request, as the host lists it. @public */
export interface HostChangeRequest extends Omit<ChangeRequest, 'pushedAt'> {
  /** Host name of the target repository, for example `git.example.com`. */
  host: string;
  /** Full path of the target repository, for example `group/project`. */
  project: string;
  targetBranch: string;
  /** Changes with every push. The plugin reads the files again only then. */
  headSha: string;
}

/** @public */
export interface ChangedFile {
  path: string;
  change: 'added' | 'modified' | 'deleted' | 'renamed';
  previousPath?: string;
}

/** Reads open change requests from one git host. It never writes. @public */
export interface ChangeRequestProvider {
  /** Stable name, used as the key of the stored results. */
  name: string;
  /** All open change requests. Throw when the list is not complete. */
  listOpen(): Promise<HostChangeRequest[]>;
  /** The changed files and the time of the last push. */
  describe(
    request: HostChangeRequest,
  ): Promise<{ files: ChangedFile[]; pushedAt?: string }>;
  /** One file as the change request leaves it. */
  readFile(
    request: HostChangeRequest,
    path: string,
  ): Promise<{ content: string; url: string }>;
}

/** @public */
export interface ChangeRequestsExtensionPoint {
  addProvider(provider: ChangeRequestProvider): void;
}

/** @public */
export const changeRequestsExtensionPoint =
  createExtensionPoint<ChangeRequestsExtensionPoint>({
    id: 'design-review.change-requests',
  });
