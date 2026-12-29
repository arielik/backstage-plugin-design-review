import { followUpCommand, OpenFollowUp } from './follow-ups';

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
