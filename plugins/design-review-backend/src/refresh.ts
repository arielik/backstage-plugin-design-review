import {
  AuthService,
  LoggerService,
  UrlReaderService,
} from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  composeItems,
  DesignReviewItem,
  LandedDocument,
  parseDocument,
  ProposedDocument,
} from 'backstage-plugin-design-review-common';
import {
  ChangeRequestProvider,
  HostChangeRequest,
} from 'backstage-plugin-design-review-node';
import { Announcer } from './announce';
import { DesignReviewConfig, fingerprint } from './config';
import { classify, findFolders, Folder } from './folders';
import { isApplied, openFollowUps } from './follow-ups';
import { Store, StoredFolder, StoredRequest } from './store';

const PARALLEL = 5;

async function inParallel<T>(items: T[], work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let next = queue.shift(); next; next = queue.shift())
        await work(next);
    }),
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** The id of a document is its repository and its path. */
const repoOf = (d: Pick<LandedDocument, 'id' | 'path'>) =>
  d.id.slice(0, -d.path.length - 1);
const errorName = (e: unknown) => (e as Error | undefined)?.name;

export interface RefresherOptions {
  config: DesignReviewConfig;
  store: Store;
  catalog: CatalogService;
  auth: AuthService;
  reader: UrlReaderService;
  integrations: ScmIntegrationRegistry;
  providers: ChangeRequestProvider[];
  announcer: Announcer;
  logger: LoggerService;
  now?: () => Date;
}

/** Reads default branches and open change requests into the database. */
export class Refresher {
  private readonly now: () => Date;

  constructor(private readonly o: RefresherOptions) {
    this.now = o.now ?? (() => new Date());
  }

  async refreshLanded(): Promise<void> {
    const { config, store, catalog, auth, integrations, logger } = this.o;
    const started = Date.now();
    const { items: entities } = await catalog.getEntities(
      {
        fields: ['kind', 'metadata', 'spec.owner', 'relations'],
      },
      { credentials: await auth.getOwnServiceCredentials() },
    );
    if (!entities.length) {
      // An empty catalog is one that has not loaded yet. Do not drop the list.
      logger.warn('The catalog is empty, so no repository was read');
      return;
    }
    const folders = findFolders(entities, config, integrations);
    const stored = new Map((await store.folders()).map(f => [f.folder.url, f]));
    const probes = new Map<string, Promise<string | undefined>>();
    const { isOn } = await store.settings.read();

    await inParallel(folders, async folder => {
      const last = stored.get(folder.url);
      if (!isOn(folder)) {
        // Keep it in the table, so that the settings page can turn it on.
        if (!last)
          await store.saveFolder({ folder, documents: [], skipped: 0 });
        return;
      }
      await store.saveFolder(await this.readFolder(folder, last, probes));
    });
    const current = new Set(folders.map(f => f.url));
    await store.removeFolders([...stored.keys()].filter(u => !current.has(u)));
    await this.markSeen();
    await this.settle();
    await this.announce();
    logger.info(`Read ${folders.length} folders in ${Date.now() - started} ms`);
  }

  private async readFolder(
    folder: Folder,
    last: StoredFolder | undefined,
    probes: Map<string, Promise<string | undefined>>,
  ): Promise<StoredFolder> {
    const { reader, config, integrations, logger } = this.o;
    const lastSuccessAt = this.now().toISOString();
    const print = fingerprint(config, folder.skipPaths);
    const kept = {
      documents: last?.documents ?? [],
      skipped: last?.skipped ?? 0,
      etag: last?.etag,
      fingerprint: last?.fingerprint,
    };
    try {
      // The GitLab reader's etag is the newest commit of the folder by date. A branch that
      // merges after a newer commit does not change it, so on GitLab it proves nothing.
      const provesNoChange =
        last?.fingerprint === print &&
        integrations.byUrl(folder.url)?.type !== 'gitlab';
      const tree = await reader.readTree(folder.url, {
        etag: provesNoChange ? last?.etag : undefined,
        filter: path => path.endsWith('.md'),
      });
      const documents: LandedDocument[] = [];
      let skipped = 0;
      for (const file of await tree.files()) {
        const path = file.path.replace(/^\/+/, '');
        const type = classify(path, folder, config);
        if (type === 'skipped') skipped++;
        if (type !== 'document' && type !== 'misnamed') continue;
        const content = (await file.content()).toString('utf8');
        if (!content.trim()) {
          // A symbolic link comes out of an archive as an empty file.
          skipped++;
          continue;
        }
        const full = [folder.path, path].filter(Boolean).join('/');
        documents.push(
          this.document(
            folder,
            full,
            integrations.resolveUrl({
              url: `/${full}`,
              base: folder.probeUrl,
            }),
            content,
            type === 'misnamed',
          ),
        );
      }
      documents.sort((a, b) => a.path.localeCompare(b.path));
      return {
        folder,
        documents,
        skipped,
        etag: tree.etag || undefined,
        fingerprint: print,
        lastSuccessAt,
      };
    } catch (e) {
      if (errorName(e) === 'NotModifiedError')
        return { folder, ...kept, lastSuccessAt };
      let error: string | undefined = message(e);
      if (errorName(e) === 'NotFoundError') {
        // Hosts answer "not found" for a missing folder and also for a
        // repository that the token may not read. Only the first is normal.
        if (!probes.has(folder.repo))
          probes.set(folder.repo, this.probe(folder.probeUrl));
        error = await probes.get(folder.repo);
        if (!error)
          return {
            folder,
            documents: [],
            skipped: 0,
            fingerprint: print,
            lastSuccessAt,
          };
      }
      logger.warn(`Could not read ${folder.url}: ${error}`);
      return { folder, ...kept, lastSuccessAt: last?.lastSuccessAt, error };
    }
  }

  private async probe(url: string): Promise<string | undefined> {
    try {
      await this.o.reader.readUrl(url);
      return undefined;
    } catch (e) {
      return `The repository cannot be read: ${message(e)}`;
    }
  }

  private document(
    folder: Folder,
    path: string,
    url: string,
    content: string,
    misnamed: boolean,
  ): LandedDocument {
    const { config } = this.o;
    const doc = parseDocument(content, path.split('/').pop()!, {
      approvalRecord: config.approvalRecord,
    });
    if (misnamed)
      doc.warnings.push(
        'The file name does not follow the pattern for this kind of document.',
      );
    return {
      ...doc,
      id: `${folder.repo}:${path}`,
      kind: folder.kind,
      project: folder.project,
      path,
      url,
    };
  }

  async refreshChangeRequests(): Promise<void> {
    const { store, providers, logger } = this.o;
    const byRepo = new Map<string, Folder[]>();
    for (const { folder } of await this.folders()) {
      const repo = folder.repo.toLowerCase();
      byRepo.set(repo, [...(byRepo.get(repo) ?? []), folder]);
    }
    const stored = await store.requests();
    const states = new Map((await store.providers()).map(p => [p.name, p]));
    for (const provider of providers) {
      try {
        await this.readProvider(
          provider,
          byRepo,
          new Map(
            stored
              .filter(r => r.provider === provider.name)
              .map(r => [r.key, r]),
          ),
        );
      } catch (e) {
        const error = `${provider.name}: ${message(e)}`;
        logger.warn(`Could not list change requests: ${error}`);
        await store.saveProvider({
          name: provider.name,
          lastSuccessAt: states.get(provider.name)?.lastSuccessAt,
          errors: [error],
        });
      }
    }
    await this.markSeen();
    await this.announce();
  }

  private async readProvider(
    provider: ChangeRequestProvider,
    byRepo: Map<string, Folder[]>,
    stored: Map<string, StoredRequest>,
  ) {
    const { config, store, logger } = this.o;
    const results: StoredRequest[] = [];
    const errors: string[] = [];
    const open = await provider.listOpen();
    await inParallel(open, async request => {
      const folders = (
        byRepo.get(`${request.host}/${request.project}`.toLowerCase()) ?? []
      ).filter(f => !f.branch || f.branch === request.targetBranch);
      if (!folders.length) return;
      const print = fingerprint(
        config,
        folders.map(f => [f.path, f.kind, f.skipPaths]),
      );
      const last = stored.get(request.key);
      const { title, draft, url, label, key } = request;
      if (
        last &&
        last.headSha === request.headSha &&
        last.fingerprint === print
      ) {
        // Titles and draft flags change without a push.
        results.push({
          ...last,
          documents: last.documents.map(d => ({
            ...d,
            request: { ...d.request, title, draft, url, label },
          })),
        });
        return;
      }
      try {
        results.push({
          key,
          provider: provider.name,
          headSha: request.headSha,
          fingerprint: print,
          ...(await this.readRequest(provider, request, folders)),
        });
      } catch (e) {
        errors.push(`${request.project} ${label}: ${message(e)}`);
        if (last) results.push(last);
      }
    });
    if (errors.length)
      logger.warn(
        `Could not read ${errors.length} change requests: ${errors[0]}`,
      );
    await store.saveRequests(
      {
        name: provider.name,
        lastSuccessAt: this.now().toISOString(),
        errors: errors.sort(),
      },
      results,
    );
  }

  private async readRequest(
    provider: ChangeRequestProvider,
    request: HostChangeRequest,
    folders: Folder[],
  ): Promise<Pick<StoredRequest, 'documents' | 'contents'>> {
    const { files, pushedAt } = await provider.describe(request);
    const { key, label, title, url, draft } = request;
    const documents: ProposedDocument[] = [];
    const contents: Record<string, string> = {};
    for (const file of files) {
      const folder = folders.find(
        f => !f.path || file.path.startsWith(`${f.path}/`),
      );
      if (!folder) continue;
      const inside = folder.path
        ? file.path.slice(folder.path.length + 1)
        : file.path;
      const type = classify(inside, folder, this.o.config);
      if (type !== 'document' && type !== 'misnamed') continue;
      const read =
        file.change === 'deleted'
          ? { content: '', url }
          : await provider.readFile(request, file.path);
      const document = this.document(
        folder,
        file.path,
        read.url,
        read.content,
        type === 'misnamed',
      );
      contents[document.id] = read.content;
      documents.push({
        ...document,
        change: file.change,
        previousPath: file.previousPath,
        request: { key, label, title, url, draft, pushedAt },
      });
    }
    return { documents, contents };
  }

  /** The text of a document, from the version that its row shows. */
  async content(item: DesignReviewItem): Promise<string> {
    if (item.landed) {
      const file = await this.o.reader.readUrl(item.url);
      return (await file.buffer()).toString('utf8');
    }
    const key = item.requests[0].key;
    const stored = (await this.o.store.requests()).find(r => r.key === key);
    const text = stored?.contents[item.id];
    if (text === undefined) throw new NotFoundError('The document is gone');
    return text;
  }

  /** The folders of the repositories that are turned on. */
  async folders(): Promise<StoredFolder[]> {
    const { store } = this.o;
    const { isOn } = await store.settings.read();
    return (await store.folders()).filter(f => isOn(f.folder));
  }

  /** The list as people see it, before permissions. */
  async items(): Promise<DesignReviewItem[]> {
    const { store } = this.o;
    const settings = await store.settings.read();
    const [folders, requests, seen] = await Promise.all([
      this.folders(),
      store.requests(),
      store.firstSeen(),
    ]);
    const entityOf = new Map(folders.map(f => [f.folder.repo, f.folder]));
    return composeItems(
      folders.flatMap(f => f.documents),
      requests.flatMap(r => r.documents.filter(d => entityOf.has(repoOf(d)))),
      {
        now: this.now(),
        idleAfterDays: settings.get('idleAfterDays').value,
      },
    )
      .map(item => {
        const folder = entityOf.get(repoOf(item));
        return {
          ...item,
          entityRef: folder?.entityRef,
          owner: folder?.owner,
          firstSeenAt: seen.get(item.id),
        };
      })
      .sort(
        (a, b) =>
          a.project.localeCompare(b.project) || a.path.localeCompare(b.path),
      );
  }

  /** Closes the follow-ups of the review sessions that the files show by now. */
  async settle(): Promise<void> {
    const { sessions } = this.o.store;
    const open = openFollowUps(await sessions.all());
    if (!open.length) return;
    const items = await this.items();
    for (const f of open)
      if (isApplied(f, items)) await sessions.close(f.outcome.id);
  }

  private async announce() {
    // The first list counts as old news, so wait until every source was read once.
    const { store, providers, announcer } = this.o;
    const read = await store.providers();
    if (
      (await store.folders()).length &&
      providers.every(p => read.find(r => r.name === p.name)?.lastSuccessAt)
    )
      await announcer.announce(await this.items());
  }

  private async markSeen() {
    const pending = (await this.items()).filter(
      i => !i.firstSeenAt && (i.status === 'Proposed' || i.status === 'Draft'),
    );
    await this.o.store.markSeen(
      pending.map(i => i.id),
      this.now().toISOString(),
    );
  }
}
