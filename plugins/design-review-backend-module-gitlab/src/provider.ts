import { GitLabIntegrationConfig } from '@backstage/integration';
import {
  ChangedFile,
  ChangeRequestProvider,
  HostChangeRequest,
} from 'backstage-plugin-design-review-node';

/** The fields that this module reads, from the GitLab REST API. */
interface MergeRequest {
  iid: number;
  project_id: number;
  title: string;
  web_url: string;
  draft: boolean;
  sha: string | null;
  target_branch: string;
  references: { full: string };
}
interface Diff {
  old_path: string;
  new_path: string;
  new_file: boolean;
  renamed_file: boolean;
  deleted_file: boolean;
}

type GitLabRequest = HostChangeRequest & { projectId: number; iid: number };

/** Reads open merge requests of one GitLab group. */
export class GitLabChangeRequests implements ChangeRequestProvider {
  readonly name: string;

  constructor(
    private readonly integration: Pick<
      GitLabIntegrationConfig,
      'host' | 'apiBaseUrl'
    >,
    private readonly group: string,
    private readonly token: string,
    private readonly fetchApi: typeof fetch = fetch,
  ) {
    this.name = `gitlab:${integration.host}/${group}`;
  }

  private async get(path: string): Promise<Response> {
    const res = await this.fetchApi(`${this.integration.apiBaseUrl}${path}`, {
      headers: { 'PRIVATE-TOKEN': this.token },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok)
      throw new Error(`GitLab answered ${res.status} to ${path.split('?')[0]}`);
    return res;
  }

  private async pages<T>(path: string): Promise<T[]> {
    const all: T[] = [];
    let page = '1';
    while (page) {
      const sep = path.includes('?') ? '&' : '?';
      const res = await this.get(`${path}${sep}per_page=100&page=${page}`);
      all.push(...((await res.json()) as T[]));
      page = res.headers.get('x-next-page') ?? '';
    }
    return all;
  }

  async listOpen(): Promise<GitLabRequest[]> {
    const list = await this.pages<MergeRequest>(
      `/groups/${encodeURIComponent(
        this.group,
      )}/merge_requests?state=opened&scope=all`,
    );
    // A merge request without commits has no sha and no files.
    return list.flatMap(mr =>
      mr.sha
        ? [
            {
              key: `${this.integration.host}/${mr.references.full}`,
              label: `!${mr.iid}`,
              title: mr.title,
              url: mr.web_url,
              draft: mr.draft,
              host: this.integration.host,
              project: mr.references.full.replace(/!\d+$/, ''),
              targetBranch: mr.target_branch,
              headSha: mr.sha,
              projectId: mr.project_id,
              iid: mr.iid,
            },
          ]
        : [],
    );
  }

  async describe(request: HostChangeRequest) {
    const { projectId, iid, headSha } = request as GitLabRequest;
    const [diffs, commit] = await Promise.all([
      this.pages<Diff>(`/projects/${projectId}/merge_requests/${iid}/diffs`),
      this.get(`/projects/${projectId}/repository/commits/${headSha}`).then(
        res => res.json() as Promise<{ committed_date: string }>,
      ),
    ]);
    const files = diffs.map((d): ChangedFile => {
      if (d.deleted_file) return { path: d.old_path, change: 'deleted' };
      if (d.new_file) return { path: d.new_path, change: 'added' };
      if (d.renamed_file)
        return {
          path: d.new_path,
          change: 'renamed',
          previousPath: d.old_path,
        };
      return { path: d.new_path, change: 'modified' };
    });
    return { files, pushedAt: new Date(commit.committed_date).toISOString() };
  }

  /**
   * Reads through the target project. GitLab keeps the commits of every merge
   * request there, also of one that comes from a fork.
   */
  async readFile(request: HostChangeRequest, path: string) {
    const { projectId, headSha, url } = request as GitLabRequest;
    const res = await this.get(
      `/projects/${projectId}/repository/files/${encodeURIComponent(
        path,
      )}/raw?ref=${headSha}`,
    );
    const project = url.replace(/\/-\/merge_requests\/.*$/, '');
    return {
      content: await res.text(),
      url: `${project}/-/blob/${headSha}/${path
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`,
    };
  }
}
