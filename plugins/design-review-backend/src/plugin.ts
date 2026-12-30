import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { notificationService } from '@backstage/plugin-notifications-node';
import { designReviewPermissions } from 'backstage-plugin-design-review-common';
import {
  ChangeRequestProvider,
  changeRequestsExtensionPoint,
} from 'backstage-plugin-design-review-node';
import { Announcer } from './announce';
import { readConfig } from './config';
import { Refresher } from './refresh';
import { createRouter } from './router';
import { Store } from './store';

/** The backend of the Design Review plugin. @public */
export const designReviewPlugin = createBackendPlugin({
  pluginId: 'design-review',
  register(env) {
    const providers: ChangeRequestProvider[] = [];
    env.registerExtensionPoint(changeRequestsExtensionPoint, {
      addProvider(provider) {
        if (providers.some(p => p.name === provider.name))
          throw new Error(`Two providers are named "${provider.name}"`);
        providers.push(provider);
      },
    });
    env.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        notifications: notificationService,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        reader: coreServices.urlReader,
        scheduler: coreServices.scheduler,
      },
      async init(d) {
        const config = readConfig(d.config);
        const store = await Store.create(d.database, config.settings);
        const announcer = new Announcer({ ...d, store });
        const refresher = new Refresher({
          ...d,
          config,
          store,
          providers,
          announcer,
          integrations: ScmIntegrations.fromConfig(d.config),
        });
        const tasks = ['design-review-landed'];
        if (providers.length) tasks.push('design-review-change-requests');
        d.permissionsRegistry.addPermissions(designReviewPermissions);
        d.httpRouter.use(
          createRouter({
            ...d,
            config,
            store,
            refresher,
            hasProviders: providers.length > 0,
            announcer,
            refreshSoon() {
              // It fails when the task runs already; then the next round does it.
              for (const id of tasks)
                d.scheduler.triggerTask(id).catch(e => d.logger.debug(`${e}`));
            },
          }),
        );
        await d.scheduler.scheduleTask({
          id: 'design-review-landed',
          frequency: config.landedEvery,
          timeout: { minutes: 30 },
          initialDelay: { seconds: 15 },
          fn: () => refresher.refreshLanded(),
        });
        if (providers.length)
          await d.scheduler.scheduleTask({
            id: 'design-review-change-requests',
            frequency: config.changeRequestsEvery,
            timeout: { minutes: 15 },
            initialDelay: { seconds: 60 },
            fn: () => refresher.refreshChangeRequests(),
          });
      },
    });
  },
});
