import { createPermission } from '@backstage/plugin-permission-common';

/** Lets a person see the list of documents. @public */
export const designReviewReadPermission = createPermission({
  name: 'design-review.read',
  attributes: { action: 'read' },
});

/** Lets a person plan review sessions and record their outcomes. @public */
export const designReviewSessionManagePermission = createPermission({
  name: 'design-review.session.manage',
  attributes: { action: 'update' },
});

/** Lets a person change the settings of the plugin. @public */
export const designReviewSettingsManagePermission = createPermission({
  name: 'design-review.settings.manage',
  attributes: { action: 'update' },
});

/** Every permission of this plugin. @public */
export const designReviewPermissions = [
  designReviewReadPermission,
  designReviewSessionManagePermission,
  designReviewSettingsManagePermission,
];
