import { DesignReviewItem } from 'backstage-plugin-design-review-common';
import { findSuccessor } from './successor';

const item = (project: string, path: string) =>
  ({ project, path } as DesignReviewItem);
const old = item('team/one', 'docs/designs/2026-01-02-old.md');
const items = [
  item('team/two', 'adr/0007-other.md'),
  item('team/one', 'adr/0007-queue.md'),
  item('team/one', 'docs/designs/2026-02-01-new.md'),
  item('team/two', 'docs/designs/2026-02-01-new.md'),
];

it.each([
  ['ADR-0007', 1],
  ['two:ADR-0007', 0],
  ['docs/designs/2026-02-01-new.md', 2],
  ['two:docs/designs/2026-02-01-new.md', 3],
])('finds %s', (reference, at) => {
  expect(findSuccessor(reference, old, items)).toBe(items[at]);
});

it.each(['ADR-0008', 'three:ADR-0007', 'docs/guides/queue.md'])(
  'does not guess for %s',
  reference => {
    expect(findSuccessor(reference, old, items)).toBeUndefined();
  },
);
