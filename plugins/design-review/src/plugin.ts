import {
  createApiFactory,
  createPlugin,
  createRoutableExtension,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { designReviewApiRef, DesignReviewClient } from './api';
import { rootRouteRef } from './routes';

/** @public */
export const designReviewPlugin = createPlugin({
  id: 'design-review',
  routes: { root: rootRouteRef },
  apis: [
    createApiFactory({
      api: designReviewApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new DesignReviewClient(deps),
    }),
  ],
});

/** The page with every document. @public */
export const DesignReviewPage = designReviewPlugin.provide(
  createRoutableExtension({
    name: 'DesignReviewPage',
    component: () =>
      import('./components/DesignReviewPage').then(m => m.DesignReviewPage),
    mountPoint: rootRouteRef,
  }),
);
