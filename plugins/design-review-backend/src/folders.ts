import {
  ANNOTATION_LOCATION,
  ANNOTATION_SOURCE_LOCATION,
  Entity,
  getEntitySourceLocation,
  RELATION_OWNED_BY,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { ScmIntegrationRegistry } from '@backstage/integration';
import parseGitUrl from 'git-url-parse';
import { DocumentKind } from 'backstage-plugin-design-review-common';
import { DesignReviewConfig } from './config';

/** One folder of one repository that may hold documents. */
export interface Folder {
  url: string;
  /** `host/group/project`: what identifies the repository. */
  repo: string;
  project: string;
  branch: string;
  kind: string;
  path: string;
  /** Folders inside it that the repository asks to leave out. */
  skipPaths: string[];
  /** A file that exists when the repository can be read. */
  probeUrl: string;
  entityRef: string;
  owner?: string;
}

const list = (value?: string) =>
  (value ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
const trimPath = (path: string) =>
  path.replace(/^\.?\/+|\/+$/g, '').replace(/^\.$/, '');

function describe(url: string) {
  const g = parseGitUrl(url);
  return {
    repo: `${new URL(url).host}/${g.full_name}`,
    project: g.full_name,
    branch: g.ref,
    path: trimPath(g.filepath),
  };
}

function base(entity: Entity): string | undefined {
  const { annotations = {} } = entity.metadata;
  try {
    if (
      !annotations[ANNOTATION_SOURCE_LOCATION] &&
      !annotations[ANNOTATION_LOCATION]
    )
      return undefined;
    const location = getEntitySourceLocation(entity);
    return location.type === 'url' ? location.target : undefined;
  } catch {
    return undefined;
  }
}

/** Prefers the entity that stands for the repository as a whole. */
function score(entity: Entity, project: string, kinds: DocumentKind[]) {
  const name = project.split('/').pop()!;
  const annotations = entity.metadata.annotations ?? {};
  return (
    (entity.kind === 'Component' ? 8 : 0) +
    (entity.metadata.name === name ? 4 : 0) +
    (entity.metadata.name.endsWith(name) ? 2 : 0) +
    (kinds.some(k => k.pathAnnotation && annotations[k.pathAnnotation]) ? 1 : 0)
  );
}

/**
 * Lists the folders to read. Each folder appears once, however many entities
 * point to it.
 */
export function findFolders(
  entities: Entity[],
  config: DesignReviewConfig,
  integrations: ScmIntegrationRegistry,
): Folder[] {
  const located = entities.flatMap(entity => {
    const url = base(entity);
    // Without an integration there is no way to tell a repository from a page.
    if (!url || !integrations.byUrl(url)) return [];
    return [{ entity, url, ...describe(url) }];
  });

  const main = new Map<string, (typeof located)[number]>();
  for (const l of located) {
    const best = main.get(l.repo);
    if (
      !best ||
      score(l.entity, l.project, config.kinds) >
        score(best.entity, best.project, config.kinds)
    )
      main.set(l.repo, l);
  }

  const folders = new Map<string, Folder>();
  const add = (
    kind: string,
    target: string,
    from: (typeof located)[number],
  ) => {
    const { repo, project, branch, path } = describe(target);
    const owner = main.get(repo) ?? from;
    const annotations = owner.entity.metadata.annotations ?? {};
    const key = [repo, path].join('\n');
    if (folders.has(key)) return;
    const { spec, relations } = owner.entity;
    folders.set(key, {
      url: target,
      repo,
      project,
      branch,
      kind,
      path,
      skipPaths: list(annotations['design-review/skip-paths']).map(trimPath),
      probeUrl: annotations[ANNOTATION_LOCATION]?.startsWith('url:')
        ? annotations[ANNOTATION_LOCATION].slice(4)
        : owner.url,
      entityRef: stringifyEntityRef(owner.entity),
      owner:
        relations?.find(r => r.type === RELATION_OWNED_BY)?.targetRef ??
        (typeof spec?.owner === 'string' ? spec.owner : undefined),
    });
  };

  for (const l of located) {
    const annotations = l.entity.metadata.annotations ?? {};
    for (const kind of config.kinds) {
      const declared = [
        ...list(annotations[`design-review/paths-${kind.id}`]),
        ...(kind.pathAnnotation ? list(annotations[kind.pathAnnotation]) : []),
      ];
      // Only the main entity of a repository stands for its default folders.
      const paths =
        declared.length || main.get(l.repo) !== l ? declared : kind.paths;
      for (const path of paths) {
        const target = /^https?:/.test(path)
          ? path
          : integrations.resolveUrl({
              url: `/${trimPath(path)}`,
              base: l.url,
            });
        if (integrations.byUrl(target)) add(kind.id, target, l);
      }
    }
  }
  return [...folders.values()];
}

/** Decides whether a file is a document. The path is relative to its folder. */
export function classify(
  path: string,
  folder: Pick<Folder, 'kind' | 'path' | 'skipPaths'>,
  config: DesignReviewConfig,
): 'document' | 'misnamed' | 'skipped' | 'other' {
  if (!path.endsWith('.md')) return 'other';
  const parts = path.split('/');
  const name = parts.pop()!;
  const full = [folder.path, path].filter(Boolean).join('/');
  if (
    config.skipFiles.includes(name) ||
    parts.some(p => config.skipFolders.includes(p)) ||
    folder.skipPaths.some(p => full === p || full.startsWith(`${p}/`))
  )
    return 'skipped';
  const kind = config.kinds.find(k => k.id === folder.kind);
  if (!kind?.fileName || new RegExp(kind.fileName).test(name))
    return 'document';
  return kind.onlyMatching ? 'skipped' : 'misnamed';
}
