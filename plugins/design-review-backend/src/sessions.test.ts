import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { notificationService } from '@backstage/plugin-notifications-node';
import {
  EntryInput,
  OutcomeInput,
  SessionInput,
  SessionsResponse,
} from 'backstage-plugin-design-review-common';
import request from 'supertest';
import plugin from './index';

const HOST = 'https://git.example.com';
const ORGANISER = mockCredentials.user('user:default/olga');
const READER = mockCredentials.user('user:default/rui');
const adr = (status: string, more = '') =>
  `---\nstatus: ${status}\ndate: 2026-01-02\n${more}---\n# T\n`;
const id = (path: string, repo = 'one') =>
  `git.example.com/team/${repo}:${path}`;

const session = (
  title: string,
  entries: EntryInput[],
  over: Partial<SessionInput> = {},
): SessionInput => ({
  title,
  startsAt: '2026-01-20T15:00:00.000Z',
  entries,
  ...over,
});
const A = { itemId: id('adr/0001-a.md') };
const B = { itemId: id('adr/0002-b.md') };
const SECRET = { itemId: id('adr/0001-s.md', 'secret') };

async function start() {
  const files: Record<string, string> = {
    'one/adr/0001-a.md': adr('Proposed', 'revision: 4\n'),
    'one/adr/0002-b.md': adr('Proposed'),
    'secret/adr/0001-s.md': adr('Proposed'),
  };
  const entities = ['one', 'secret'].map(name => ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name,
      annotations: {
        'backstage.io/managed-by-location': `url:${HOST}/team/${name}/-/blob/main/catalog-info.yaml`,
      },
    },
    spec: { owner: 'group:default/team' },
  }));
  const catalog = catalogServiceMock({ entities });
  const all = catalog.getEntitiesByRefs.bind(catalog);
  const isReader = (credentials: any) =>
    credentials?.principal?.userEntityRef === 'user:default/rui';
  catalog.getEntitiesByRefs = async (req, options) => {
    const { items } = await all(req, options);
    return {
      items: items.map((e, i) =>
        isReader((options as any).credentials) &&
        req.entityRefs[i].endsWith('/secret')
          ? undefined
          : e,
      ),
    };
  };
  let refresh = async () => {};
  const { server } = await startTestBackend({
    features: [
      plugin,
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => catalog,
      }),
      createServiceFactory({
        service: notificationService,
        deps: {},
        factory: () => ({ send: jest.fn() }),
      }),
      mockServices.scheduler.mock({
        scheduleTask: async (task: any) => {
          refresh = task.fn;
        },
      }).factory,
      mockServices.urlReader.mock({
        readUrl: async () => ({ buffer: async () => Buffer.from('') }),
        search: async () => ({ files: [], etag: '' }),
        readTree: async url => {
          const [, repo, path] =
            /\/team\/([^/]+)\/-\/(?:blob|tree)\/main\/?(.*)$/.exec(url)!;
          const found = Object.entries(files).filter(([f]) =>
            f.startsWith(`${repo}/${path}/`),
          );
          if (!found.length) throw new NotFoundError('404 Tree');
          return {
            etag: '',
            archive: async () => {
              throw new Error('unused');
            },
            dir: async () => '',
            files: async () =>
              found.map(([f, content]) => ({
                path: f.slice(repo.length + path.length + 2),
                content: async () => Buffer.from(content),
              })),
          };
        },
      }).factory,
      mockServices.permissions.mock({
        authorize: async (requests, options) =>
          requests.map(r => ({
            result:
              r.permission.name === 'design-review.session.manage' &&
              isReader(options?.credentials)
                ? AuthorizeResult.DENY
                : AuthorizeResult.ALLOW,
          })) as any,
      }).factory,
      mockServices.rootConfig.factory({
        data: {
          app: { baseUrl: 'https://b.example/' },
          integrations: {
            gitlab: [{ host: 'git.example.com', apiBaseUrl: `${HOST}/api/v4` }],
          },
          designReview: {
            followUpCommands: {
              accepted: 'accept "{path}" "{by}" "{revision}" "{link}"',
            },
          },
        },
      }),
    ],
  });
  await refresh();
  const call = (
    method: 'get' | 'post' | 'put',
    path: string,
    body?: object,
    who = ORGANISER,
  ) =>
    request(server)
      [method](`/api/design-review${path}`)
      .set(
        'Authorization',
        mockCredentials.user.header(who.principal.userEntityRef),
      )
      .send(body);
  const list = async (who = ORGANISER): Promise<SessionsResponse> =>
    (await call('get', '/sessions', undefined, who)).body;
  return {
    files,
    refresh: () => refresh(),
    call,
    list,
    /** Creates a session and answers how the list shows it. */
    async plan(title: string, ...entries: EntryInput[]) {
      const made = await call('post', '/sessions', session(title, entries));
      expect([made.status, made.body.error?.message]).toEqual([201, undefined]);
      return (await list()).sessions.find(s => s.id === made.body.id)!;
    },
    decide: (
      s: { id: string },
      entry: string,
      outcome: Partial<OutcomeInput>,
    ) => call('post', `/sessions/${s.id}/entries/${entry}/outcomes`, outcome),
  };
}

describe('review sessions', () => {
  it('keeps the agenda in order, with documents and topics', async () => {
    const t = await start();
    const s = await t.plan('First', B, { title: ' Naming ', url: HOST }, A);
    expect(s).toMatchObject({ state: 'planned', version: 1 });
    expect(s.entries.map(e => [e.type, e.item?.path ?? e.title])).toEqual([
      ['document', 'adr/0002-b.md'],
      ['topic', 'Naming'],
      ['document', 'adr/0001-a.md'],
    ]);

    const [b, topic, a] = s.entries;
    const saved = await t.call(
      'put',
      `/sessions/${s.id}`,
      session('Renamed', [{ id: a.id }, { id: b.id }], { version: 1 }),
    );
    expect(saved.status).toBe(200);
    const [after] = (await t.list()).sessions;
    expect(after).toMatchObject({ title: 'Renamed', version: 2 });
    expect(after.entries.map(e => e.id)).toEqual([a.id, b.id]);
    expect(after.entries).not.toContainEqual(topic);
  });

  it('refuses the second of two saves that started from one version', async () => {
    const t = await start();
    const s = await t.plan('First', A);
    const keep = s.entries.map(e => ({ id: e.id }));
    const put = (title: string) =>
      t.call('put', `/sessions/${s.id}`, session(title, keep, { version: 1 }));
    expect((await put('Mine')).status).toBe(200);
    expect((await put('Yours')).status).toBe(409);
    expect((await t.list()).sessions[0].title).toBe('Mine');
  });

  it('puts a document on one planned agenda at a time, and once', async () => {
    const t = await start();
    const first = await t.plan('First', A);
    const again = await t.call('post', '/sessions', session('Second', [A]));
    expect(again.status).toBe(409);
    expect(again.body.error.message).toContain('First');
    expect(
      (await t.call('post', '/sessions', session('Twice', [B, B]))).status,
    ).toBe(400);
    expect((await t.list()).sessions).toHaveLength(1);

    // Discussed once: it may come back in a later session.
    await t.decide(first, first.entries[0].id, { result: 'no-decision' });
    await t.plan('Second', A);
  });

  it('lets only an organiser change something', async () => {
    const t = await start();
    const s = await t.plan('First', A);
    const entry = s.entries[0].id;
    const no = await Promise.all([
      t.call('post', '/sessions', session('x', []), READER),
      t.call(
        'put',
        `/sessions/${s.id}`,
        session('x', [], { version: 1 }),
        READER,
      ),
      t.call(
        'post',
        `/sessions/${s.id}/entries/${entry}/outcomes`,
        { result: 'accepted', decidedBy: 'rui' },
        READER,
      ),
      t.call('post', '/follow-ups/1/close', {}, READER),
      t.call('get', '/export', undefined, READER),
    ]);
    expect(no.map(r => r.status)).toEqual([403, 403, 403, 403, 403]);
    expect((await t.list(READER)).canManage).toBe(false);
    expect((await t.list()).canManage).toBe(true);
    expect((await t.list()).sessions[0].entries[0].outcomes).toEqual([]);
  });

  it('hides a document from people who may not read it', async () => {
    const t = await start();
    const s = await t.plan('First', SECRET, A);
    await t.decide(s, s.entries[0].id, {
      result: 'rejected',
      decidedBy: 'olga',
      note: 'a secret reason',
    });
    const seen = await t.list(READER);
    expect(seen.sessions[0].entries.map(e => e.type)).toEqual([
      'hidden',
      'document',
    ]);
    expect(seen.followUps).toEqual([]);
    expect(JSON.stringify(seen)).not.toMatch(/secret/);
    expect((await t.list()).followUps).toHaveLength(1);
  });

  it('keeps a decision on the follow-up list until the landed file shows it', async () => {
    const t = await start();
    const s = await t.plan('First', A, B);
    const [a, b] = s.entries;
    await t.decide(s, a.id, { result: 'accepted', decidedBy: 'jane' });
    await t.decide(s, b.id, {
      result: 'changes-requested',
      decidedBy: 'jane',
      note: 'add numbers',
    });
    const { followUps, sessions } = await t.list();
    expect(followUps).toHaveLength(1);
    expect(followUps[0]).toMatchObject({
      expected: 'Accepted',
      item: { status: 'Proposed' },
      command: `accept "adr/0001-a.md" "jane" "4" "https://b.example/design-review/sessions/${s.id}"`,
    });
    expect(sessions[0].entries[0].outcomes[0]).toMatchObject({
      result: 'accepted',
      revision: 4,
      recordedBy: 'user:default/olga',
    });

    t.files['one/adr/0001-a.md'] = adr('Accepted');
    await t.refresh();
    expect((await t.list()).followUps).toEqual([]);

    // A later change of the status does not open it again.
    t.files['one/adr/0001-a.md'] = adr(
      'Superseded',
      'superseded-by: ADR-0002\n',
    );
    await t.refresh();
    expect((await t.list()).followUps).toEqual([]);
  });

  it('corrects an outcome with a new record, and counts the newest', async () => {
    const t = await start();
    const s = await t.plan('First', A);
    const entry = s.entries[0].id;
    await t.decide(s, entry, { result: 'accepted', decidedBy: 'jane' });
    await t.decide(s, entry, {
      result: 'deferred',
      decidedBy: 'jane',
      note: 'too early',
      until: 'the load test',
    });
    const { sessions, followUps } = await t.list();
    expect(sessions[0].entries[0].outcomes.map(o => o.result)).toEqual([
      'deferred',
      'accepted',
    ]);
    expect(followUps.map(f => f.expected)).toEqual(['Deferred']);

    // An entry with an outcome is a record, so it stays.
    const drop = session('First', [], { version: 1 });
    expect((await t.call('put', `/sessions/${s.id}`, drop)).status).toBe(400);
    expect((await t.list()).sessions[0]).toMatchObject({ version: 1 });

    const { id: outcome } = followUps[0].outcome;
    expect((await t.call('post', `/follow-ups/${outcome}/close`)).status).toBe(
      200,
    );
    expect((await t.list()).followUps).toEqual([]);
  });

  it('keeps the title of a document that disappeared', async () => {
    const t = await start();
    const s = await t.plan('First', B);
    await t.decide(s, s.entries[0].id, { result: 'accepted', decidedBy: 'j' });
    delete t.files['one/adr/0002-b.md'];
    await t.refresh();
    const { sessions, followUps } = await t.list();
    expect(sessions[0].entries[0]).toMatchObject({
      type: 'missing',
      title: 'T',
    });
    expect(followUps).toHaveLength(1);
    expect(followUps[0].command).toBeUndefined();
  });

  it('refuses input that makes no sense', async () => {
    const t = await start();
    const bad: object[] = [
      session(' ', []),
      session('x', [], { startsAt: 'Tuesday' }),
      session('x', [{ itemId: 'nope' }]),
      // eslint-disable-next-line no-script-url
      session('x', [{ title: 't', url: 'javascript:alert(1)' }]),
      session('x', [{ id: 'not-on-it' }]),
      { title: 'x', startsAt: '2026-01-20T15:00:00Z' },
    ];
    for (const body of bad)
      expect((await t.call('post', '/sessions', body)).status).toBe(400);
    const s = await t.plan('First', A);
    for (const outcome of [
      { result: 'maybe' },
      { result: 'accepted' },
      { result: 'rejected', decidedBy: 'jane' },
      { result: 'deferred', decidedBy: 'jane', note: 'later' },
    ])
      expect(
        (await t.decide(s, s.entries[0].id, outcome as OutcomeInput)).status,
      ).toBe(400);
    expect((await t.list()).sessions).toHaveLength(1);
  });

  it('exports everything', async () => {
    const t = await start();
    const s = await t.plan('First', A);
    await t.decide(s, s.entries[0].id, { result: 'accepted', decidedBy: 'j' });
    const { body } = await t.call('get', '/export');
    expect(body.sessions).toMatchObject([
      {
        title: 'First',
        createdBy: 'user:default/olga',
        entries: [{ ...A, outcomes: [{ result: 'accepted' }] }],
      },
    ]);
  });
});
