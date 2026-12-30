import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import {
  LandedDocument,
  ProposedDocument,
} from 'backstage-plugin-design-review-common';
import { Knex } from 'knex';
import { Folder } from './folders';
import { SessionStore } from './session-store';
import { SettingDefaults, SettingsStore } from './settings';

export interface StoredFolder {
  folder: Folder;
  etag?: string;
  fingerprint?: string;
  documents: LandedDocument[];
  skipped: number;
  lastSuccessAt?: string;
  error?: string;
}

export interface StoredRequest {
  key: string;
  provider: string;
  headSha: string;
  fingerprint: string;
  documents: ProposedDocument[];
  /** The text of each document, by document id. */
  contents: Record<string, string>;
}

export interface ProviderState {
  name: string;
  lastSuccessAt?: string;
  errors: string[];
}

export class Store {
  static async create(
    database: DatabaseService,
    defaults: SettingDefaults,
  ): Promise<Store> {
    const knex = await database.getClient();
    if (!database.migrations?.skip)
      await knex.migrate.latest({
        directory: resolvePackagePath(
          'backstage-plugin-design-review-backend',
          'migrations',
        ),
      });
    return new Store(knex, defaults);
  }

  readonly sessions: SessionStore;
  readonly settings: SettingsStore;

  private constructor(private readonly db: Knex, defaults: SettingDefaults) {
    this.sessions = new SessionStore(db);
    this.settings = new SettingsStore(db, defaults);
  }

  async folders(): Promise<StoredFolder[]> {
    const rows = await this.db('design_review_folders').select();
    return rows.map(r => ({
      folder: JSON.parse(r.folder),
      etag: r.etag ?? undefined,
      fingerprint: r.fingerprint ?? undefined,
      documents: JSON.parse(r.documents),
      skipped: r.skipped,
      lastSuccessAt: r.last_success_at ?? undefined,
      error: r.error ?? undefined,
    }));
  }

  async saveFolder(f: StoredFolder): Promise<void> {
    await this.db('design_review_folders')
      .insert({
        url: f.folder.url,
        repo: f.folder.repo,
        folder: JSON.stringify(f.folder),
        etag: f.etag ?? null,
        fingerprint: f.fingerprint ?? null,
        documents: JSON.stringify(f.documents),
        skipped: f.skipped,
        last_success_at: f.lastSuccessAt ?? null,
        error: f.error ?? null,
      })
      .onConflict('url')
      .merge();
  }

  async removeFolders(urls: string[]): Promise<void> {
    for (const url of urls)
      await this.db('design_review_folders').where({ url }).delete();
  }

  async requests(): Promise<StoredRequest[]> {
    const rows = await this.db('design_review_requests').select();
    return rows.map(r => ({
      key: r.key,
      provider: r.provider,
      headSha: r.head_sha,
      fingerprint: r.fingerprint,
      documents: JSON.parse(r.documents),
      contents: JSON.parse(r.contents),
    }));
  }

  /** Replaces everything that one provider reported. */
  async saveRequests(state: ProviderState, requests: StoredRequest[]) {
    await this.db.transaction(async tx => {
      await tx('design_review_requests')
        .where({ provider: state.name })
        .delete();
      for (const r of requests)
        await tx('design_review_requests').insert({
          key: r.key,
          provider: r.provider,
          head_sha: r.headSha,
          fingerprint: r.fingerprint,
          documents: JSON.stringify(r.documents),
          contents: JSON.stringify(r.contents),
        });
      await this.writeProvider(tx, state);
    });
  }

  async saveProvider(state: ProviderState): Promise<void> {
    await this.writeProvider(this.db, state);
  }

  private async writeProvider(db: Knex, state: ProviderState) {
    await db('design_review_providers')
      .insert({
        name: state.name,
        last_success_at: state.lastSuccessAt ?? null,
        errors: JSON.stringify(state.errors),
      })
      .onConflict('name')
      .merge();
  }

  async providers(): Promise<ProviderState[]> {
    const rows = await this.db('design_review_providers').select();
    return rows.map(r => ({
      name: r.name,
      lastSuccessAt: r.last_success_at ?? undefined,
      errors: JSON.parse(r.errors),
    }));
  }

  async firstSeen(): Promise<Map<string, string>> {
    const rows = await this.db('design_review_first_seen').select();
    return new Map(rows.map(r => [r.id, r.first_seen_at]));
  }

  async markSeen(ids: string[], at: string): Promise<void> {
    for (const id of ids)
      await this.db('design_review_first_seen')
        .insert({ id, first_seen_at: at })
        .onConflict('id')
        .ignore();
  }

  async announced(): Promise<Set<string>> {
    const rows = await this.db('design_review_announced').select('id');
    return new Set(rows.map(r => r.id));
  }

  async markAnnounced(ids: string[]): Promise<void> {
    for (const id of ids)
      await this.db('design_review_announced')
        .insert({ id })
        .onConflict('id')
        .ignore();
  }
}
