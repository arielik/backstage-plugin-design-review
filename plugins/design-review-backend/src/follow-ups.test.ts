import {
  followUpCommand,
  isApplied,
  OpenFollowUp,
  openFollowUps,
} from './follow-ups';

const followUp = {
  session: { id: 's1', title: 'January review' },
  entry: {},
  outcome: {
    id: 1,
    result: 'rejected',
    decidedBy: 'jane',
    note: 'too "costly"; $(rm -rf ~) `id` \\ | \n x',
    recordedAt: '2026-01-05T10:00:00Z',
  },
  expected: 'Rejected',
} as unknown as OpenFollowUp;
const item = { path: 'adr/0001-a.md' } as any;

describe('followUpCommand', () => {
  it('fills the template, and lets no value leave its quotes', () => {
    const command = followUpCommand(
      {
        rejected: 'set "{path}" --by "{by}" --why "{note}" --see "{link}" {x}',
      },
      followUp,
      item,
      'https://b.example',
    );
    expect(command).toBe(
      'set "adr/0001-a.md" --by "jane" --why "too costly ; (rm -rf ~) id x" --see "https://b.example/design-review/sessions/s1" {x}',
    );
    expect(command!.replace(/"[^"]*"/g, '')).not.toMatch(/[$`|\\]/);
  });

  it('has no command without a template or a document', () => {
    expect(followUpCommand({}, followUp, item, '')).toBeUndefined();
    expect(
      followUpCommand({ rejected: 'x' }, followUp, undefined, ''),
    ).toBeUndefined();
  });
});

describe('openFollowUps', () => {
  const session = (title: string, id: number, result: string) =>
    ({
      title,
      entries: [{ itemId: 'a', outcomes: [{ id, result }] }],
    } as any);

  it('counts only the newest outcome when two sessions decided on one document', () => {
    const early = session('early', 1, 'accepted');
    const late = session('late', 2, 'rejected');
    for (const sessions of [
      [early, late],
      [late, early],
    ])
      expect(openFollowUps(sessions).map(f => f.expected)).toEqual([
        'Rejected',
      ]);
    expect(
      openFollowUps([early, session('late', 2, 'changes-requested')]),
    ).toEqual([]);
  });

  it('waits until the change landed', () => {
    const [f] = openFollowUps([session('s', 1, 'rejected')]);
    const file = { id: 'a', status: 'Rejected', landed: false } as any;
    expect(isApplied(f, [file])).toBe(false);
    expect(isApplied(f, [{ ...file, landed: true }])).toBe(true);
  });
});
