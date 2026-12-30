import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  createBackendModule,
  createServiceFactory,
  UrlReaderService,
} from '@backstage/backend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { NotFoundError, NotModifiedError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { notificationService } from '@backstage/plugin-notifications-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { ItemsResponse } from 'backstage-plugin-design-review-common';
import {
  ChangeRequestProvider,
  changeRequestsExtensionPoint,
  HostChangeRequest,
} from 'backstage-plugin-design-review-node';
import request from 'supertest';
import plugin from './index';

const HOST = 'https://git.example.com';
const entity = (
  name: string,
  annotations: Record<string, string> = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    annotations: {
      'backstage.io/managed-by-location': `url:${HOST}/team/${name}/-/blob/main/catalog-info.yaml`,
      ...annotations,
    },
  },
  spec: { owner: 'group:default/team' },
});
const adr = (status: string, title = 'T') =>
  `---\nstatus: ${status}\ndate: 2026-01-02\n---\n# ${title}\n`;

/** Files by `repo/path`. A repository that is not listed answers "not found", as a git host does. */
class FakeHost {
  files: Record<string, string> = {};
  denied = new Set<string>();
  broken = false;
  downloads = 0;
  /** What a real GitLab answers after a late merge: other files, and the same etag. */
  fixedEtag?: string;

  reader(): UrlReaderService {
    const parse = (url: string) => {
      const [, repo, path] =
        /\/team\/([^/]+)\/-\/(?:blob|tree)\/main\/?(.*)$/.exec(url)!;
      return { repo, path };
    };
    const check = (repo: string) => {
      if (this.broken) throw new Error('500 from the host');
      if (this.denied.has(repo)) throw new NotFoundError('404 Project');
    };
    return {
      readUrl: async url => {
        check(parse(url).repo);
        const { repo, path } = parse(url);
        const text = this.files[`${repo}/${path}`] ?? '';
        return { buffer: async () => Buffer.from(text) };
      },
      search: async () => ({ files: [], etag: '' }),
      readTree: async (url, options) => {
        const { repo, path } = parse(url);
        check(repo);
        const prefix = `${repo}/${path}/`;
        const found = Object.entries(this.files).filter(([f]) =>
          f.startsWith(prefix),
        );
        if (!found.length) throw new NotFoundError('404 Tree');
        const etag = this.fixedEtag ?? JSON.stringify(found);
        if (options?.etag === etag) throw new NotModifiedError();
        this.downloads++;
        return {
          etag,
          archive: async () => {
            throw new Error('unused');
          },
          dir: async () => '',
          files: async () =>
            found.map(([f, text]) => ({
              path: f.slice(prefix.length),
              content: async () => Buffer.from(text),
            })),
        };
      },
    };
  }
}

type Task = () => Promise<void>;

/** A catalog that hides some entities from people, but not from the plugin itself. */
function catalogHiding(entities: Entity[], hidden: string[]) {
  const catalog = catalogServiceMock({ entities });
  const all = catalog.getEntitiesByRefs.bind(catalog);
  catalog.getEntitiesByRefs = async (req, options) => {
    const { items } = await all(req, options);
    const person = (options as any)?.credentials?.principal?.type === 'user';
    return {
      items: items.map((e, i) =>
        person && hidden.includes(req.entityRefs[i]) ? undefined : e,
      ),
    };
  };
  return createServiceFactory({
    service: catalogServiceRef,
    deps: {},
    factory: () => catalog,
  });
}

async function start(options: {
  host: FakeHost;
  entities: Entity[];
  provider?: ChangeRequestProvider;
  allow?: boolean;
  hidden?: string[];
  config?: object;
  send?: jest.Mock;
}) {
  const tasks: Record<string, Task> = {};
  const scheduler = mockServices.scheduler.mock({
    scheduleTask: async (task: any) => {
      tasks[task.id] = task.fn;
    },
  });
  const { server } = await startTestBackend({
    features: [
      plugin,
      catalogHiding(options.entities, options.hidden ?? []),
      scheduler.factory,
      createServiceFactory({
        service: notificationService,
        deps: {},
        factory: () => ({ send: options.send ?? jest.fn() }),
      }),
      mockServices.urlReader.mock(options.host.reader()).factory,
      mockServices.permissions.mock({
        authorize: async () => [
          {
            result:
              options.allow === false
                ? AuthorizeResult.DENY
                : AuthorizeResult.ALLOW,
          },
        ],
      }).factory,
      mockServices.rootConfig.factory({
        data: {
          integrations: {
            gitlab: [{ host: 'git.example.com', apiBaseUrl: `${HOST}/api/v4` }],
          },
          ...options.config,
        },
      }),
      ...(options.provider
        ? [
            createBackendModule({
              pluginId: 'design-review',
              moduleId: 'fake',
              register(env) {
                env.registerInit({
                  deps: { ext: changeRequestsExtensionPoint },
                  async init({ ext }) {
                    ext.addProvider(options.provider!);
                  },
                });
              },
            }),
          ]
        : []),
    ],
  });
  return {
    tasks,
    landed: () => tasks['design-review-landed'](),
    requests: () => tasks['design-review-change-requests'](),
    get: () =>
      request(server)
        .get('/api/design-review/items')
        .set('Authorization', mockCredentials.user.header()),
    server,
  };
}
const rows = (body: ItemsResponse) =>
  body.items.map(i => `${i.project}/${i.path} ${i.status}`);

describe('design-review backend', () => {
  let host: FakeHost;
  beforeEach(() => {
    host = new FakeHost();
    host.files = {
      'one/adr/0001-a.md': adr('Accepted'),
      'one/adr/0002-b.md': adr('Proposed'),
      'one/adr/README.md': 'skip me',
      'one/adr/0003-link.md': '',
      'one/docs/designs/old/x.md': '# X\n\n**Status:** agreed\n',
      'one/src/notes.md': 'not in a governed folder',
    };
  });

  it('lists documents with no git host module and no annotation', async () => {
    const t = await start({ host, entities: [entity('one')] });
    await t.landed();
    const { body, status } = await t.get();
    expect(status).toBe(200);
    expect(rows(body)).toEqual([
      'team/one/adr/0001-a.md Accepted',
      'team/one/adr/0002-b.md Proposed',
      'team/one/docs/designs/old/x.md null',
    ]);
    expect(body.items[2].statusText).toBe('agreed');
    expect(body.items[0]).toMatchObject({
      entityRef: 'component:default/one',
      owner: 'group:default/team',
      url: `${HOST}/team/one/-/blob/main/adr/0001-a.md`,
    });
    expect(body.items[1].firstSeenAt).toBeDefined();
    expect(body.sources).toMatchObject([{ documents: 3, skippedFiles: 2 }]);
    expect(body.changeRequests.available).toBe(false);
    expect(Object.keys(t.tasks)).toEqual(['design-review-landed']);
  });

  it('does not download a folder that did not change', async () => {
    const t = await start({
      host,
      entities: [entity('one')],
      config: { integrations: { gitea: [{ host: 'git.example.com' }] } },
    });
    await t.landed();
    const before = host.downloads;
    await t.landed();
    expect(host.downloads).toBe(before);
    expect((await t.get()).body.items).toHaveLength(3);
    host.files['one/adr/0002-b.md'] = adr('Accepted');
    await t.landed();
    expect((await t.get()).body.items[1].status).toBe('Accepted');
  });

  it('sees a branch that GitLab merged after a newer commit', async () => {
    host.fixedEtag = 'newest-commit-by-date';
    const t = await start({ host, entities: [entity('one')] });
    await t.landed();
    host.files['one/adr/0002-b.md'] = adr('Accepted');
    await t.landed();
    expect((await t.get()).body.items[1].status).toBe('Accepted');
  });

  it.each(['denied', 'broken'])(
    'keeps the last good list when a repository is %s',
    async how => {
      const t = await start({ host, entities: [entity('one')] });
      await t.landed();
      if (how === 'denied') host.denied.add('one');
      else host.broken = true;
      await t.landed();
      const { body } = await t.get();
      expect(body.items).toHaveLength(3);
      expect(body.sources[0].error).toBeDefined();
      expect(body.sources[0].lastSuccessAt).toBeDefined();
    },
  );

  it('drops the documents of a folder that was deleted', async () => {
    const t = await start({ host, entities: [entity('one')] });
    await t.landed();
    delete host.files['one/docs/designs/old/x.md'];
    await t.landed();
    expect((await t.get()).body.items).toHaveLength(2);
  });

  it('reads a folder once when several entities point to it', async () => {
    const adrs = 'backstage.io/adr-location';
    host.files = { 'one/decisions/0001-a.md': adr('Accepted') };
    const t = await start({
      host,
      entities: [
        entity('one', { [adrs]: 'decisions' }),
        entity('two', { [adrs]: `${HOST}/team/one/-/tree/main/decisions` }),
      ],
    });
    await t.landed();
    const { body } = await t.get();
    expect(rows(body)).toEqual(['team/one/decisions/0001-a.md Accepted']);
    expect(body.items[0].entityRef).toBe('component:default/one');
  });

  it('follows the folders that a repository declares', async () => {
    host.files = {
      'one/rfcs/a.md': adr('Draft'),
      'one/rfcs/old/b.md': adr('Draft'),
    };
    const t = await start({
      host,
      entities: [
        entity('one', {
          'design-review/paths-design': 'rfcs',
          'design-review/skip-paths': 'rfcs/old',
        }),
      ],
    });
    await t.landed();
    expect(rows((await t.get()).body)).toEqual(['team/one/rfcs/a.md Draft']);
  });

  it('serves the text of a listed document, and of nothing else', async () => {
    const t = await start({ host, entities: [entity('one')] });
    await t.landed();
    const read = (path: string) =>
      request(t.server)
        .get('/api/design-review/content')
        .query({ id: `git.example.com/team/one:${path}` })
        .set('Authorization', mockCredentials.user.header());
    expect((await read('adr/0001-a.md')).body.content).toContain('# T');
    expect((await read('src/notes.md')).status).toBe(404);
  });

  it('hides the documents of entities that the person may not see', async () => {
    host.files['two/adr/0001-secret.md'] = adr('Proposed', 'Secret');
    const t = await start({
      host,
      entities: [entity('one'), entity('two')],
      hidden: ['component:default/two'],
    });
    await t.landed();
    const { body } = await t.get();
    expect(body.items).toHaveLength(3);
    expect(JSON.stringify(body)).not.toContain('two');
    const text = await request(t.server)
      .get('/api/design-review/content')
      .query({ id: 'git.example.com/team/two:adr/0001-secret.md' })
      .set('Authorization', mockCredentials.user.header());
    expect(text.status).toBe(404);
  });

  it('refuses a person without the permission', async () => {
    const t = await start({ host, entities: [entity('one')], allow: false });
    expect((await t.get()).status).toBe(403);
  });

  it('refuses a request without a sign-in', async () => {
    const t = await start({ host, entities: [entity('one')] });
    const res = await request(t.server)
      .get('/api/design-review/items')
      .set('Authorization', mockCredentials.none.header());
    expect(res.status).toBe(401);
  });

  describe('with a module for a git host', () => {
    const mr = (over: Partial<HostChangeRequest> = {}): HostChangeRequest => ({
      key: 'one!1',
      label: '!1',
      title: 'Add an ADR',
      url: `${HOST}/team/one/-/merge_requests/1`,
      draft: false,
      host: 'git.example.com',
      project: 'team/one',
      targetBranch: 'main',
      headSha: 'a1',
      ...over,
    });
    const provider = (open: HostChangeRequest[]) => ({
      name: 'fake',
      listOpen: jest.fn(async () => open),
      describe: jest.fn(async () => ({
        files: [
          { path: 'adr/0009-new.md', change: 'added' as const },
          { path: 'src/main.ts', change: 'modified' as const },
        ],
        pushedAt: new Date().toISOString(),
      })),
      readFile: jest.fn(async (_r: HostChangeRequest, path: string) => ({
        content: adr('Proposed', 'New'),
        url: `${HOST}/${path}`,
      })),
    });

    it('shows a proposal before it lands, and drops it when the request closes', async () => {
      const open = [mr()];
      const p = provider(open);
      const t = await start({ host, entities: [entity('one')], provider: p });
      await t.landed();
      await t.requests();
      const item = (await t.get()).body.items.find((i: any) => !i.landed);
      expect(item).toMatchObject({
        title: 'New',
        status: 'Proposed',
        mark: 'not-landed',
        entityRef: 'component:default/one',
      });
      expect(p.readFile).toHaveBeenCalledTimes(1);
      const text = await request(t.server)
        .get('/api/design-review/content')
        .query({ id: item.id })
        .set('Authorization', mockCredentials.user.header());
      expect(text.body.content).toContain('# New');

      open[0] = mr({ title: 'Better title' });
      await t.requests();
      expect(p.describe).toHaveBeenCalledTimes(1);
      const again = (await t.get()).body.items.find((i: any) => !i.landed);
      expect(again.requests[0].title).toBe('Better title');

      open.length = 0;
      await t.requests();
      expect((await t.get()).body.items).toHaveLength(3);
    });

    it('ignores other target branches and repositories outside the catalog', async () => {
      const p = provider([
        mr({ targetBranch: 'feature' }),
        mr({ key: 'x!1', project: 'team/unknown' }),
      ]);
      const t = await start({ host, entities: [entity('one')], provider: p });
      await t.landed();
      await t.requests();
      expect(p.describe).not.toHaveBeenCalled();
    });

    it('keeps the proposals when the host cannot be read, and says so', async () => {
      const p = provider([mr()]);
      const t = await start({ host, entities: [entity('one')], provider: p });
      await t.landed();
      await t.requests();
      p.listOpen.mockRejectedValueOnce(new Error('GitLab answered 502'));
      await t.requests();
      const { body } = await t.get();
      expect(body.items.filter((i: any) => !i.landed)).toHaveLength(1);
      expect(body.changeRequests.errors).toEqual(['fake: GitLab answered 502']);
    });

    describe('that tells people about proposals', () => {
      const send = jest.fn();
      const open: HostChangeRequest[] = [];
      const begin = (notifyProposals?: string[]) =>
        start({
          host,
          entities: [entity('one')],
          provider: provider(open),
          send,
          config: { designReview: { notifyProposals } },
        });
      beforeEach(() => {
        send.mockReset();
        open.length = 0;
      });

      it('sends one message for a new proposal, and none for the first list', async () => {
        const t = await begin(['everyone']);
        await t.landed();
        host.files['one/adr/0004-early.md'] = adr('Proposed', 'Early');
        await t.landed(); // the change requests were not read yet
        await t.requests();
        expect(send).not.toHaveBeenCalled();
        open.push(mr());
        await t.requests();
        await t.requests();
        await t.landed();
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][0]).toMatchObject({
          recipients: { type: 'broadcast' },
          payload: {
            title: 'New proposal: New',
            description: 'team/one',
            link: '/design-review/document?id=git.example.com%2Fteam%2Fone%3Aadr%2F0009-new.md',
          },
        });
      });

      it('tells people when a draft becomes a proposal', async () => {
        host.files['one/adr/0002-b.md'] = adr('Draft', 'B');
        const t = await begin(['group:default/reviewers']);
        await t.landed();
        await t.requests();
        host.files['one/adr/0002-b.md'] = adr('Proposed', 'B');
        await t.landed();
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][0].recipients).toEqual({
          type: 'entity',
          entityRef: ['group:default/reviewers'],
        });
      });

      it('sends one message for many, and tries again after a failure', async () => {
        const t = await begin(['everyone']);
        await t.landed();
        await t.requests();
        for (let n = 10; n < 16; n++)
          host.files[`one/adr/00${n}-x.md`] = adr('Proposed');
        send.mockRejectedValueOnce(new Error('no notifications plugin'));
        await t.landed();
        await t.landed();
        await t.landed();
        expect(send).toHaveBeenCalledTimes(2);
        expect(send.mock.calls[1][0].payload.title).toBe(
          '6 new proposals to review',
        );
      });

      it('is silent by default', async () => {
        const t = await begin();
        await t.landed();
        await t.requests();
        open.push(mr());
        await t.requests();
        expect(send).not.toHaveBeenCalled();
      });

      it('refuses a recipient that is not a full reference', async () => {
        await expect(begin(['reviewers'])).rejects.toThrow(/notifyProposals/);
      });
    });
  });
});
