import { createPermission } from '@backstage/plugin-permission-common';

/** Lets a person see the list of documents. @public */
export const designReviewReadPermission = createPermission({
  name: 'design-review.read',
  attributes: { action: 'read' },
});

/** Every permission of this plugin. @public */
export const designReviewPermissions = [designReviewReadPermission];
