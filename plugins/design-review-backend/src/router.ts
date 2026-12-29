import {
  AuthService,
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  designReviewReadPermission,
  designReviewSessionManagePermission,
  ItemsResponse,
  SourceStatus,
} from 'backstage-plugin-design-review-common';
import express from 'express';
import Router from 'express-promise-router';
import { DesignReviewConfig } from './config';
import { Refresher } from './refresh';
import { addSessionRoutes } from './session-routes';
import { Store } from './store';

export interface RouterOptions {
  config: DesignReviewConfig;
  store: Store;
  refresher: Refresher;
  catalog: CatalogService;
  auth: AuthService;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  hasProviders: boolean;
}

export function createRouter(o: RouterOptions): express.Router {
  const router = Router();
  router.use(express.json());

  async function may(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ) {
    const [decision] = await o.permissions.authorize([{ permission }], {
      credentials,
    });
    return decision.result === AuthorizeResult.ALLOW;
  }
  const mayManage = (credentials: BackstageCredentials) =>
    may(credentials, designReviewSessionManagePermission);

  /** Checks the permission, then finds what this person may see. */
  async function visibleTo(req: express.Request) {
    const credentials = await o.httpAuth.credentials(req, {
      allow: ['user', 'service'],
    });
    if (!(await may(credentials, designReviewReadPermission)))
      throw new NotAllowedError('You may not read the list of documents');

    const [all, folders] = await Promise.all([
      o.refresher.items(),
      o.store.folders(),
    ]);
    // A person sees the documents of the entities that they may see.
    const refs = [...new Set(folders.map(f => f.folder.entityRef))];
    const found = refs.length
      ? await o.catalog.getEntitiesByRefs(
          { entityRefs: refs, fields: ['kind'] },
          { credentials },
        )
      : { items: [] };
    const visible = new Set(refs.filter((_, i) => found.items[i]));
    return {
      credentials,
      mayRead: (entityRef: string) => visible.has(entityRef),
      items: all.filter(i => i.entityRef && visible.has(i.entityRef)),
      folders: folders.filter(f => visible.has(f.folder.entityRef)),
      seesAll: visible.size === refs.length,
    };
  }

  router.get('/content', async (req, res) => {
    const { items } = await visibleTo(req);
    const item = items.find(i => i.id === req.query.id);
    if (!item) throw new NotFoundError('No such document');
    res.json({ item, content: await o.refresher.content(item) });
  });

  router.get('/items', async (req, res) => {
    const { items, folders, seesAll } = await visibleTo(req);
    const providers = await o.store.providers();

    const sources = new Map<string, SourceStatus>();
    for (const f of folders) {
      const s = sources.get(f.folder.repo) ?? {
        project: f.folder.project,
        url: f.folder.probeUrl,
        documents: 0,
        skippedFiles: 0,
        lastSuccessAt: f.lastSuccessAt,
      };
      s.documents += f.documents.length;
      s.skippedFiles += f.skipped;
      s.error ??= f.error;
      // The oldest read decides how old the data of a repository is.
      if (!f.lastSuccessAt || f.lastSuccessAt < (s.lastSuccessAt ?? ''))
        s.lastSuccessAt = f.lastSuccessAt;
      sources.set(f.folder.repo, s);
    }

    const read = providers.map(p => p.lastSuccessAt ?? '').sort()[0];
    const projects = new Set([...sources.values()].map(s => s.project));
    const body: ItemsResponse = {
      items,
      kinds: o.config.kinds.map(({ id, title }) => ({ id, title })),
      sources: [...sources.values()].sort((a, b) =>
        a.project.localeCompare(b.project),
      ),
      changeRequests: {
        available: o.hasProviders,
        lastSuccessAt: read || undefined,
        // An error names a project, so it follows the same rule.
        errors: providers
          .flatMap(p => p.errors)
          .filter(e => seesAll || projects.has(e.split(' ')[0])),
      },
    };
    res.json(body);
  });

  addSessionRoutes(router, {
    sessions: o.store.sessions,
    commands: o.config.followUpCommands,
    baseUrl: o.config.appUrl,
    viewer: visibleTo,
    mayManage,
    async organiser(req) {
      const credentials = await o.httpAuth.credentials(req, {
        allow: ['user'],
      });
      if (!(await mayManage(credentials)))
        throw new NotAllowedError('You may not manage review sessions');
      return credentials.principal.userEntityRef;
    },
    settle: () => o.refresher.settle(),
  });

  // Everything that only this database holds. A backup job may call it as a service.
  router.get('/export', async (req, res) => {
    const credentials = await o.httpAuth.credentials(req, {
      allow: ['user', 'service'],
    });
    if (!(await mayManage(credentials)))
      throw new NotAllowedError('You may not export the review sessions');
    res.json({
      exportedAt: new Date().toISOString(),
      sessions: await o.store.sessions.all(),
    });
  });

  return router;
}
