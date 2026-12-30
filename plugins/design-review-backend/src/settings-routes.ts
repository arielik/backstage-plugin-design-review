import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  RepositorySetting,
  SettingsResponse,
} from 'backstage-plugin-design-review-common';
import express from 'express';
import { SettingsStore } from './settings';
import { StoredFolder } from './store';

const HISTORY = 50;

export interface SettingsRoutesOptions {
  settings: SettingsStore;
  folders(): Promise<StoredFolder[]>;
  /** Fails unless this person or service may read the list. */
  reader(req: express.Request): Promise<BackstageCredentials>;
  mayManage(credentials: BackstageCredentials): Promise<boolean>;
  /** Fails unless a signed-in person with the permission asks. Answers who it is. */
  administrator(req: express.Request): Promise<string>;
  /** Reads the repositories again, without waiting for it. */
  refreshSoon(): void;
}

export function addSettingsRoutes(
  router: express.Router,
  o: SettingsRoutesOptions,
) {
  router.get('/settings', async (req, res) => {
    let body: SettingsResponse = { canManage: false };
    if (await o.mayManage(await o.reader(req))) {
      const settings = await o.settings.read();
      const repositories = new Map<string, RepositorySetting>();
      for (const f of await o.folders()) {
        const { repo, project } = f.folder;
        const r = repositories.get(repo) ?? {
          repo,
          project,
          ...settings.repository(f.folder),
          documents: 0,
          lastSuccessAt: f.lastSuccessAt,
        };
        r.documents += f.documents.length;
        r.error ??= f.error;
        repositories.set(repo, r);
      }
      body = {
        canManage: true,
        settings: {
          newRepositories: settings.get('newRepositories'),
          notifyProposals: settings.get('notifyProposals'),
          notifySessions: settings.get('notifySessions'),
          notifyOutcomes: settings.get('notifyOutcomes'),
          idleAfterDays: settings.get('idleAfterDays'),
        },
        repositories: [...repositories.values()].sort((a, b) =>
          a.project.localeCompare(b.project),
        ),
        history: await o.settings.history(HISTORY),
      };
    }
    res.json(body);
  });

  router.post('/settings', async (req, res) => {
    const by = await o.administrator(req);
    const { key, value } = req.body ?? {};
    if (typeof key !== 'string' || value === undefined)
      throw new InputError('Send a key and a value');
    await o.settings.change(
      key,
      value,
      by,
      (await o.folders()).map(f => f.folder),
    );
    // A repository that was off has old documents, or none.
    if (key.startsWith('repo:') && value !== false) o.refreshSoon();
    res.json({});
  });
}
