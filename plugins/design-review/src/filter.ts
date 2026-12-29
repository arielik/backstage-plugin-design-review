import {
  DesignReviewItem,
  STATUSES,
} from 'backstage-plugin-design-review-common';

export const NO_STATUS = 'No status';
export const REFERENCE = 'Reference';

/** The groups above the list. Every row is in exactly one of them. */
export const GROUPS = [
  'Proposed',
  'Draft',
  'Accepted',
  ...STATUSES.filter(s => !['Proposed', 'Draft', 'Accepted'].includes(s)),
  REFERENCE,
  NO_STATUS,
];

export function groupOf(item: DesignReviewItem): string {
  if (item.status) return item.status;
  return item.documentClass === 'reference' ? REFERENCE : NO_STATUS;
}

export const FILTERS = [
  'kind',
  'status',
  'component',
  'landed',
  'accepted',
  'q',
] as const;
export type Filters = Partial<Record<(typeof FILTERS)[number], string>>;

const accepted: Record<string, (i: DesignReviewItem) => boolean> = {
  owner: i => i.approval?.byOwner === true,
  other: i => i.approval?.byOwner === false,
  // `n/a` says that this approval needs no check, for example because a person gave it.
  'other-open': i =>
    i.approval?.byOwner === false &&
    !['validated', 'n/a'].includes(i.approval.validation ?? ''),
  unknown: i => i.status === 'Accepted' && !i.approval,
};

const landed: Record<string, (i: DesignReviewItem) => boolean> = {
  yes: i => i.landed,
  no: i => !i.landed,
  review: i => i.requests.length > 0,
};

export function applyFilters(
  items: DesignReviewItem[],
  f: Filters,
): DesignReviewItem[] {
  const words = (f.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(i => {
    const text = [i.title, i.path, i.project, i.statusText, i.gate]
      .join(' ')
      .toLowerCase();
    return (
      (!f.kind || i.kind === f.kind) &&
      (!f.status || groupOf(i) === f.status) &&
      (!f.component || i.entityRef === f.component) &&
      (!f.landed || (landed[f.landed]?.(i) ?? true)) &&
      (!f.accepted || (accepted[f.accepted]?.(i) ?? true)) &&
      words.every(w => text.includes(w))
    );
  });
}

/** Each number equals the rows that a click on it selects, with the other filters as they are. */
export function countGroups(items: DesignReviewItem[], f: Filters) {
  const rows = applyFilters(items, { ...f, status: undefined });
  return GROUPS.map(name => ({
    name,
    count: rows.filter(i => groupOf(i) === name).length,
  })).filter(g => g.count > 0 || g.name === f.status);
}

/** Pending documents first, the longest waiting on top; then the newest decisions. */
export function sortItems(items: DesignReviewItem[]): DesignReviewItem[] {
  const rank = (i: DesignReviewItem) => {
    const r = ['Proposed', 'Draft'].indexOf(i.status ?? '');
    if (r >= 0) return r;
    return i.status ? 2 : 3;
  };
  return [...items].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank) return byRank;
    const [x, y] = [waitingSince(a) ?? '', waitingSince(b) ?? ''];
    return rank(a) < 2 ? x.localeCompare(y) : y.localeCompare(x);
  });
}

/** The filing date in the file, or the day the plugin first saw it when that is earlier or alone. */
export function waitingSince(item: DesignReviewItem): string | undefined {
  const dates = [item.date, item.firstSeenAt?.slice(0, 10)].filter(
    (d): d is string => /^\d{4}-\d{2}-\d{2}$/.test(d ?? ''),
  );
  return dates.sort()[0];
}

export function daysSince(date: string, now: Date = new Date()): number {
  return Math.max(
    0,
    Math.floor((now.getTime() - Date.parse(date)) / 86_400_000),
  );
}
