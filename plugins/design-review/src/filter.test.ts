import { DesignReviewItem } from 'backstage-plugin-design-review-common';
import {
  applyFilters,
  countGroups,
  groupOf,
  sortItems,
  waitingSince,
} from './filter';

const item = (over: Partial<DesignReviewItem>): DesignReviewItem => ({
  id: Math.random().toString(),
  kind: 'adr',
  project: 'team/one',
  path: 'adr/0001-a.md',
  url: 'u',
  title: 'A title',
  status: 'Accepted',
  warnings: [],
  landed: true,
  requests: [],
  ...over,
});
const items = [
  item({}),
  item({ status: 'Proposed', date: '2026-01-05' }),
  item({ status: 'Proposed', date: '2026-01-02', landed: false }),
  item({ kind: 'design', status: null }),
  item({ kind: 'design', status: null, documentClass: 'reference' }),
  item({ approval: { by: 'rule', byOwner: false, validation: 'pending' } }),
];

describe('filters', () => {
  it('makes every count equal to the rows it selects', () => {
    for (const f of [{}, { kind: 'adr' }, { landed: 'yes' }, { q: 'title' }]) {
      const groups = countGroups(items, f);
      expect(groups.length).toBeGreaterThan(0);
      for (const g of groups)
        expect(applyFilters(items, { ...f, status: g.name })).toHaveLength(
          g.count,
        );
      expect(groups.reduce((n, g) => n + g.count, 0)).toBe(
        applyFilters(items, f).length,
      );
    }
  });

  it('never counts a reference document as one without a status', () => {
    expect(items.map(groupOf).filter(g => g === 'Reference')).toHaveLength(1);
  });

  it('finds what someone else accepted and the owner still has to check', () => {
    const person = item({
      approval: { by: 'jane', byOwner: false, validation: 'n/a' },
    });
    const all = [...items, person];
    expect(applyFilters(all, { accepted: 'other-open' })).toEqual([items[5]]);
    expect(applyFilters(all, { accepted: 'other' })).toHaveLength(2);
  });

  it('puts the longest waiting proposal first', () => {
    expect(sortItems(items)[0].date).toBe('2026-01-02');
  });

  it('uses the first sighting when a file has no date', () => {
    expect(waitingSince(item({ firstSeenAt: '2026-01-09T01:00:00Z' }))).toBe(
      '2026-01-09',
    );
  });
});
