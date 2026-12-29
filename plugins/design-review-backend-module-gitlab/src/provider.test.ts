import { GitLabChangeRequests } from './provider';

const integration = {
  host: 'git.example.com',
  apiBaseUrl: 'https://git.example.com/api/v4',
};
const mr = {
  iid: 7,
  project_id: 3,
  title: 'Add an ADR',
  web_url: 'https://git.example.com/team/sub/one/-/merge_requests/7',
  draft: true,
  sha: 'abc',
  target_branch: 'main',
  references: { full: 'team/sub/one!7' },
};

function fake(routes: Record<string, unknown>) {
  const calls: Array<{ path: string; headers: any; method?: string }> = [];
  const api = (async (url: string, init: RequestInit) => {
    const path = url.slice(integration.apiBaseUrl.length);
    calls.push({ path, headers: init.headers, method: init.method });
    if (!(path in routes)) return new Response('{}', { status: 404 });
    const [body, next = ''] = routes[path] as [unknown, string?];
    return new Response(
      typeof body === 'string' ? body : JSON.stringify(body),
      { headers: { 'x-next-page': next } },
    );
  }) as unknown as typeof fetch;
  return {
    calls,
    client: new GitLabChangeRequests(integration, 'team/sub', 'secret', api),
  };
}
const list = (page: number) =>
  `/groups/team%2Fsub/merge_requests?state=opened&scope=all&per_page=100&page=${page}`;

describe('GitLabChangeRequests', () => {
  it('lists every page and leaves out requests without commits', async () => {
    const { client, calls } = fake({
      [list(1)]: [[mr], '2'],
      [list(2)]: [[{ ...mr, iid: 8, sha: null }]],
    });
    expect(await client.listOpen()).toMatchObject([
      {
        key: 'git.example.com/team/sub/one!7',
        label: '!7',
        project: 'team/sub/one',
        host: 'git.example.com',
        headSha: 'abc',
        draft: true,
      },
    ]);
    expect(calls).toHaveLength(2);
    expect(calls.every(c => (c.method ?? 'GET') === 'GET')).toBe(true);
    expect(calls[0].headers['PRIVATE-TOKEN']).toBe('secret');
  });

  it('describes changed files and reads one through the target project', async () => {
    const { client } = fake({
      [list(1)]: [[mr]],
      '/projects/3/merge_requests/7/diffs?per_page=100&page=1': [
        [
          { old_path: 'a', new_path: 'a', new_file: true },
          { old_path: 'b', new_path: 'c', renamed_file: true },
          { old_path: 'd', new_path: 'd', deleted_file: true },
          { old_path: 'e', new_path: 'e' },
        ],
      ],
      '/projects/3/repository/commits/abc': [
        { committed_date: '2026-01-02T03:04:05.000+02:00' },
      ],
      '/projects/3/repository/files/adr%2F0001-a.md/raw?ref=abc': ['# A'],
    });
    const [request] = await client.listOpen();
    expect(await client.describe(request)).toEqual({
      pushedAt: '2026-01-02T01:04:05.000Z',
      files: [
        { path: 'a', change: 'added' },
        { path: 'c', change: 'renamed', previousPath: 'b' },
        { path: 'd', change: 'deleted' },
        { path: 'e', change: 'modified' },
      ],
    });
    expect(await client.readFile(request, 'adr/0001-a.md')).toEqual({
      content: '# A',
      url: 'https://git.example.com/team/sub/one/-/blob/abc/adr/0001-a.md',
    });
  });

  it('fails instead of returning a short list, and keeps the token out of the message', async () => {
    const { client } = fake({ [list(1)]: [[mr], '2'] });
    await expect(client.listOpen()).rejects.toThrow('GitLab answered 404');
    await expect(client.listOpen()).rejects.not.toThrow('secret');
  });
});
