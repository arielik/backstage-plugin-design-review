import { createBackend } from '@backstage/backend-defaults';

// Run with `yarn start` in this folder, beside scripts/fake-gitlab.mjs.
const backend = createBackend();
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(import('../src'));
backend.add(import('backstage-plugin-design-review-backend-module-gitlab'));
backend.start();
