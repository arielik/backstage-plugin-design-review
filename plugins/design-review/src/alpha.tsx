/**
 * The same plugin for the new Backstage frontend system.
 *
 * @packageDocumentation
 */
import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  NavItemBlueprint,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  compatWrapper,
  convertLegacyRouteRef,
} from '@backstage/core-compat-api';
import Icon from '@material-ui/icons/AssignmentTurnedInOutlined';
import { designReviewApiRef, DesignReviewClient } from './api';
import { rootRouteRef } from './routes';

const routeRef = convertLegacyRouteRef(rootRouteRef);

const api = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: designReviewApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new DesignReviewClient(deps),
    }),
});

const page = PageBlueprint.make({
  params: {
    path: '/design-review',
    title: 'Design review',
    routeRef,
    noHeader: true,
    loader: () =>
      import('./components/DesignReviewPage').then(m =>
        compatWrapper(<m.DesignReviewPage />),
      ),
  },
});

const navItem = NavItemBlueprint.make({
  params: { title: 'Design review', icon: Icon, routeRef },
});

/** @alpha */
export default createFrontendPlugin({
  pluginId: 'design-review',
  title: 'Design review',
  routes: { root: routeRef },
  extensions: [api, page, navItem],
});
