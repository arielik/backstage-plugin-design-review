/**
 * Lists documents that exist only in open GitLab merge requests.
 *
 * @packageDocumentation
 */
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { changeRequestsExtensionPoint } from 'backstage-plugin-design-review-node';
import { GitLabChangeRequests } from './provider';

/** @public */
export default createBackendModule({
  pluginId: 'design-review',
  moduleId: 'gitlab',
  register(env) {
    env.registerInit({
      deps: {
        changeRequests: changeRequestsExtensionPoint,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
      },
      async init({ changeRequests, config, logger }) {
        const integrations = ScmIntegrations.fromConfig(config);
        const groups =
          config.getOptionalConfigArray('designReview.gitlab') ?? [];
        if (!groups.length)
          logger.warn('No designReview.gitlab entry: no merge request is read');
        for (const c of groups) {
          const host = c.getString('host');
          const integration = integrations.gitlab.byHost(host);
          if (!integration)
            throw new Error(
              `No integrations.gitlab entry has the host ${host}`,
            );
          changeRequests.addProvider(
            new GitLabChangeRequests(
              integration.config,
              c.getString('group'),
              c.getString('token'),
            ),
          );
        }
      },
    });
  },
});
