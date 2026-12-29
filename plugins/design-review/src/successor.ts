import { DesignReviewItem } from 'backstage-plugin-design-review-common';

/**
 * Finds the document that a `superseded-by` value names: `ADR-0042` or a path from the root of
 * the repository, with `<repository>:` in front when it is in another one.
 */
export function findSuccessor(
  reference: string,
  from: DesignReviewItem,
  items: DesignReviewItem[],
): DesignReviewItem | undefined {
  const [, repository, target] = /^(?:([^:/]+):)?(.+)$/.exec(reference) ?? [];
  const number = /^ADR-(\d{4})$/.exec(target ?? '')?.[1];
  return items.find(
    i =>
      (repository
        ? i.project.split('/').pop() === repository
        : i.project === from.project) &&
      (number
        ? new RegExp(`(^|/)${number}-[^/]*$`).test(i.path)
        : i.path === target),
  );
}
