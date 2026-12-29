import { DesignReviewItem, LandedDocument, ProposedDocument } from './types';

/** @public */
export interface ComposeOptions {
  now: Date;
  /** Days without a push after which a change request counts as idle. */
  idleAfterDays: number;
}

/**
 * Joins the files on default branches with the files in open change requests.
 *
 * Nothing counts as accepted before it lands. The statuses of two change
 * requests are never merged: the file on the default branch wins, and a file
 * that exists only in change requests takes the status of the newest push.
 *
 * @public
 */
export function composeItems(
  landed: LandedDocument[],
  proposed: ProposedDocument[],
  options: ComposeOptions,
): DesignReviewItem[] {
  const idleBefore = options.now.getTime() - options.idleAfterDays * 86_400_000;
  const items = new Map<string, DesignReviewItem>();
  const idAt = new Map<string, string>();
  for (const doc of landed) {
    items.set(doc.id, { ...doc, landed: true, requests: [] });
    idAt.set(`${doc.project}\n${doc.path}`, doc.id);
  }

  const newestFirst = [...proposed].sort((a, b) =>
    (b.request.pushedAt ?? '').localeCompare(a.request.pushedAt ?? ''),
  );
  for (const { change, previousPath, request, ...doc } of newestFirst) {
    const pushed = request.pushedAt ? Date.parse(request.pushedAt) : NaN;
    const withIdle = { ...request, idle: pushed < idleBefore };
    const renamedFrom =
      previousPath && idAt.get(`${doc.project}\n${previousPath}`);
    const existing = items.get(renamedFrom || doc.id);

    if (existing) {
      existing.requests.push(withIdle);
      if (!existing.landed) continue;
      const accepts =
        change !== 'deleted' &&
        doc.status === 'Accepted' &&
        (existing.status === 'Proposed' || existing.status === 'Draft');
      if (accepts) existing.mark = 'acceptance-ready';
      else existing.mark ??= 'change-in-review';
    } else if (change !== 'deleted') {
      const accepted = doc.status === 'Accepted';
      const { approval, ...rest } = doc;
      items.set(doc.id, {
        ...rest,
        status: accepted ? 'Proposed' : doc.status,
        landed: false,
        mark: accepted ? 'acceptance-ready' : 'not-landed',
        requests: [withIdle],
      });
    }
  }
  return warnDuplicates([...items.values()]);
}

/** Two files with one number, such as 0042-a.md and 0042-b.md, both stay in the list. */
function warnDuplicates(items: DesignReviewItem[]): DesignReviewItem[] {
  const byNumber = new Map<string, DesignReviewItem[]>();
  for (const item of items) {
    const number = /(?:^|\/)(\d{4})-(?!\d{2}-)[^/]*$/.exec(item.path)?.[1];
    if (!number) continue;
    const key = [item.project, item.kind, number].join('\n');
    byNumber.set(key, [...(byNumber.get(key) ?? []), item]);
  }
  for (const [key, same] of byNumber) {
    if (same.length < 2) continue;
    const warning = `${same.length} files share the number ${
      key.split('\n')[2]
    }.`;
    for (const item of same) item.warnings = [...item.warnings, warning];
  }
  return items;
}
