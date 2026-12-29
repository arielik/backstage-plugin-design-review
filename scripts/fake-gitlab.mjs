#!/usr/bin/env node
// A stand-in for the parts of the GitLab REST API that Backstage and this plugin read.
// It serves the git repositories in a folder, so the plugin can be tried on real documents
// without a token. Every remote branch that is not merged stands for one open merge request.
//
//   node scripts/fake-gitlab.mjs <folder with clones> [--port 7999] [--group internal] [--merge-requests <clone>]
import { execFile } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { promisify } from 'node:util';

const run = promisify(execFile);
const args = process.argv.slice(2);
const option = (name, fallback) =>
  args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const root = resolve(args[0] ?? '.');
const port = Number(option('--port', '7999'));
const group = option('--group', 'internal');
const token = 'read-only';
const origin = `http://127.0.0.1:${port}`;

const git = async (dir, ...cmd) =>
  (
    await run('git', ['-C', dir, ...cmd], {
      encoding: 'buffer',
      maxBuffer: 1 << 30,
    })
  ).stdout;
const text = async (dir, ...cmd) =>
  (await git(dir, ...cmd)).toString('utf8').trim();

const repos = readdirSync(root)
  .filter(n => existsSync(join(root, n, '.git')))
  .map((name, i) => ({ id: i + 1, name, dir: join(root, name) }));
// A second clone of one repository, with all its branches.
const withBranches = option('--merge-requests');
if (withBranches) {
  const dir = resolve(withBranches);
  const known = repos.find(r => dir.endsWith(`/${r.name}`));
  if (known) Object.assign(known, { dir, remote: true });
}
for (const r of repos) {
  r.branch = r.remote
    ? 'develop'
    : await text(r.dir, 'branch', '--show-current');
  r.head = r.remote ? 'origin/develop' : 'HEAD';
}
const ref = (r, name) => (!name || name === r.branch ? r.head : name);
const find = id =>
  repos.find(r => String(r.id) === id || `${group}/${r.name}` === id);

async function requests() {
  const all = [];
  for (const r of repos.filter(x => x.remote)) {
    const branches = (
      await text(
        r.dir,
        'branch',
        '-r',
        '--no-merged',
        r.head,
        '--format=%(refname:short) %(objectname)',
      )
    )
      .split('\n')
      .filter(b => b && !/ ->|origin\/(HEAD|main|master) /.test(b));
    branches.sort().forEach((line, i) => {
      const [branch, sha] = line.split(' ');
      all.push({
        iid: i + 1,
        project_id: r.id,
        title: branch.replace('origin/', ''),
        web_url: `${origin}/${group}/${r.name}/-/merge_requests/${i + 1}`,
        draft: false,
        sha,
        target_branch: r.branch,
        references: { full: `${group}/${r.name}!${i + 1}` },
      });
    });
  }
  return all;
}

const counts = {};
createServer(async (req, res) => {
  const url = new URL(req.url, origin);
  const parts = url.pathname
    .replace('/api/v4/', '')
    .split('/')
    .map(decodeURIComponent);
  const q = url.searchParams;
  const send = (code, body, headers = {}) => {
    res.writeHead(code, { 'content-type': 'application/json', ...headers });
    res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const kind = `${parts[0]} ${parts
    .slice(2)
    .filter(p => /^[a-z_]+$/.test(p))
    .join('/')}`;
  counts[kind] = (counts[kind] ?? 0) + 1;
  try {
    if (parts[0] === 'counts') return send(200, counts);
    if (parts[0] === 'groups') {
      if (req.headers['private-token'] !== token)
        return send(401, { message: '401 Unauthorized' });
      return send(200, await requests(), { 'x-next-page': '' });
    }
    const r = parts[0] === 'projects' && find(parts[1]);
    if (!r) return send(404, { message: '404 Project Not Found' });
    if (parts.length === 2)
      return send(200, { id: r.id, default_branch: r.branch });
    if (parts[2] === 'merge_requests') {
      const mr = (await requests()).find(
        m => m.project_id === r.id && String(m.iid) === parts[3],
      );
      const lines = (
        await text(
          r.dir,
          'diff',
          '-M',
          '--name-status',
          `${r.head}...${mr.sha}`,
        )
      )
        .split('\n')
        .filter(Boolean);
      return send(
        200,
        lines.map(line => {
          const [type, from, to = from] = line.split('\t');
          return {
            old_path: from,
            new_path: to,
            new_file: type === 'A',
            deleted_file: type === 'D',
            renamed_file: type[0] === 'R',
          };
        }),
        { 'x-next-page': '' },
      );
    }
    if (parts[3] === 'commits' && parts[4])
      return send(200, {
        committed_date: await text(
          r.dir,
          'show',
          '-s',
          '--format=%cI',
          parts[4],
        ),
      });
    if (parts[3] === 'commits') {
      const id = await text(
        r.dir,
        'log',
        '-1',
        '--format=%H',
        ref(r, q.get('ref_name')),
        '--',
        q.get('path') ?? '.',
      );
      return send(200, id ? [{ id }] : []);
    }
    if (parts[3] === 'archive') {
      const tar = await git(
        r.dir,
        'archive',
        `--prefix=${r.name}/`,
        ref(r, q.get('sha')),
        ...(q.get('path') ? [q.get('path')] : []),
      );
      return send(200, gzipSync(tar, { level: 1 }), {
        'content-type': 'application/gzip',
      });
    }
    if (parts[3] === 'files')
      return send(
        200,
        await git(r.dir, 'show', `${ref(r, q.get('ref'))}:${parts[4]}`),
        { 'content-type': 'text/plain' },
      );
    return send(404, { message: '404 Not Found' });
  } catch (e) {
    return send(404, { message: `404 ${String(e.message).split('\n')[0]}` });
  }
}).listen(port, '127.0.0.1', () => {
  console.log(
    `${repos.length} repositories on ${origin}, group "${group}", token "${token}"`,
  );
});
