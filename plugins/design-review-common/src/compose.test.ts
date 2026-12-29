import { composeItems } from './compose';
import { LandedDocument, ProposedDocument, Status } from './types';

const landed = (path: string, status: Status | null): LandedDocument => ({
  id: `p:${path}`,
  kind: 'adr',
  project: 'p',
  path,
  url: `https://example.com/${path}`,
  title: path,
  status,
  warnings: [],
});
const proposed = (
  path: string,
  status: Status | null,
  over: Partial<ProposedDocument> = {},
  request: Partial<ProposedDocument['request']> = {},
): ProposedDocument => ({
  ...landed(path, status),
  change: 'added',
  request: {
    key: '1',
    label: '!1',
    title: 't',
    url: 'u',
    draft: false,
    pushedAt: '2026-01-10T00:00:00Z',
    ...request,
  },
  ...over,
});
const compose = (l: LandedDocument[], p: ProposedDocument[]) =>
  composeItems(l, p, {
    now: new Date('2026-01-20T00:00:00Z'),
    idleAfterDays: 30,
  });
const A = 'adr/0001-a.md';

describe('composeItems', () => {
  it('lists a new document from a change request as not landed', () => {
    expect(compose([], [proposed(A, 'Proposed')])).toMatchObject([
      {
        status: 'Proposed',
        landed: false,
        mark: 'not-landed',
        requests: [{ label: '!1', idle: false }],
      },
    ]);
  });

  it('never shows an acceptance before it lands', () => {
    const approval = { by: 'owner', byOwner: true };
    const [row] = compose([], [proposed(A, 'Accepted', { approval })]);
    expect(row).toMatchObject({ status: 'Proposed', mark: 'acceptance-ready' });
    expect(row.approval).toBeUndefined();
    expect(
      compose(
        [landed(A, 'Proposed')],
        [proposed(A, 'Accepted', { change: 'modified' })],
      ),
    ).toMatchObject([
      { status: 'Proposed', landed: true, mark: 'acceptance-ready' },
    ]);
  });

  it('keeps the landed status while a change is in review', () => {
    expect(
      compose(
        [landed(A, 'Accepted')],
        [proposed(A, 'Superseded', { change: 'modified' })],
      ),
    ).toMatchObject([{ status: 'Accepted', mark: 'change-in-review' }]);
  });

  it('shows one row with both links when two requests change one file', () => {
    const rows = compose(
      [],
      [
        proposed(A, 'Draft', {}, { label: '!1', pushedAt: '2026-01-01' }),
        proposed(A, 'Proposed', {}, { label: '!2', pushedAt: '2026-01-09' }),
      ],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('Proposed');
    expect(rows[0].requests.map(r => r.label)).toEqual(['!2', '!1']);
  });

  it('follows a rename to the landed document', () => {
    const rows = compose(
      [landed(A, 'Accepted')],
      [
        proposed('adr/0001-b.md', 'Accepted', {
          change: 'renamed',
          previousPath: A,
        }),
      ],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ path: A, mark: 'change-in-review' });
  });

  it('does not list a deleted document that never landed', () => {
    expect(compose([], [proposed(A, null, { change: 'deleted' })])).toEqual([]);
  });

  it('marks a request without a recent push as idle', () => {
    const [row] = compose(
      [],
      [proposed(A, 'Proposed', {}, { pushedAt: '2025-12-01' })],
    );
    expect(row.requests[0].idle).toBe(true);
  });

  it('warns when two files share a number, but not for two dated designs', () => {
    const rows = compose(
      [
        landed('adr/0007-a.md', 'Accepted'),
        landed('docs/2026-01-02-x.md', null),
        landed('docs/2026-01-03-y.md', null),
      ],
      [proposed('adr/0007-b.md', 'Proposed')],
    );
    expect(rows.map(r => r.warnings.length)).toEqual([1, 0, 0, 1]);
  });
});
