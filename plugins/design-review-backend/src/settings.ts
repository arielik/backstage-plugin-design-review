import { ConflictError, InputError } from '@backstage/errors';
import {
  repositoryKey,
  Setting,
  SettingChange,
  SettingKey,
  SETTINGS,
  SettingValues,
} from 'backstage-plugin-design-review-common';
import { Knex } from 'knex';
import { Folder } from './folders';

export const EVERYONE = 'everyone';

/** What the configuration file says. */
export interface SettingDefaults extends SettingValues {
  include: string[];
  exclude: string[];
  /** Settings that the page may not change. */
  locked: string[];
}

export type RepositoryName = Pick<Folder, 'repo' | 'project'>;

/** Throws a plain sentence when a value is not a list of people to notify. */
export function checkRecipients(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 50)
    throw new InputError('Name at most 50 groups or people');
  for (const r of value)
    if (
      typeof r !== 'string' ||
      (r !== EVERYONE && !/^(user|group):[^/\s]+\/[^/\s]+$/.test(r))
    )
      throw new InputError(
        `"${r}" is not "${EVERYONE}" or a full reference such as group:default/reviewers`,
      );
  return value.includes(EVERYONE) ? [EVERYONE] : [...new Set<string>(value)];
}

const isBoolean = (value: unknown): boolean => {
  if (typeof value !== 'boolean')
    throw new InputError('The value must be true or false');
  return value;
};

const CHECKS: { [K in SettingKey]: (value: unknown) => SettingValues[K] } = {
  newRepositories: isBoolean,
  notifyProposals: checkRecipients,
  notifySessions: checkRecipients,
  notifyOutcomes: checkRecipients,
  idleAfterDays: value => {
    if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 365)
      throw new InputError('The days must be a whole number from 1 to 365');
    return Number(value);
  },
};

/** An entry of the file: `group/project`, `host/group/project`, or either with `/*` for a whole group. */
const names = (entry: string, r: RepositoryName) =>
  [r.repo, r.project].some(name =>
    entry.endsWith('/*')
      ? name.toLowerCase().startsWith(entry.slice(0, -1).toLowerCase())
      : name.toLowerCase() === entry.toLowerCase(),
  );

type Change = Pick<SettingChange, 'value' | 'changedBy' | 'changedAt'>;

/** The settings at one moment: the configuration file, and on top of it what the page changed. */
export class Settings {
  constructor(
    private readonly file: SettingDefaults,
    private readonly changes: Map<string, Change>,
  ) {}

  private setting<T>(key: string, fileValue: T, locked: boolean): Setting<T> {
    const change = locked ? undefined : this.changes.get(key);
    return change
      ? {
          value: change.value as T,
          fileValue,
          locked,
          changedBy: change.changedBy,
          changedAt: change.changedAt,
        }
      : { value: fileValue, fileValue, locked };
  }

  isLocked(key: string): boolean {
    const { locked } = this.file;
    // Without the switches, a change of this one would flip repositories that people know.
    if (key.startsWith('repo:') || key === 'newRepositories')
      return locked.includes('repositories') || locked.includes(key);
    return locked.includes(key);
  }

  get<K extends SettingKey>(key: K): Setting<SettingValues[K]> {
    return this.setting(key, this.file[key], this.isLocked(key));
  }

  repository(r: RepositoryName): Setting<boolean> {
    const { include, exclude } = this.file;
    const key = repositoryKey(r.repo);
    const listed = exclude.some(e => names(e, r))
      ? false
      : include.some(e => names(e, r)) || undefined;
    return this.setting(
      key,
      listed ?? this.get('newRepositories').value,
      this.isLocked(key),
    );
  }

  isOn = (r: RepositoryName) => this.repository(r).value;
}

/** The changes from the settings page. */
export class SettingsStore {
  constructor(
    private readonly db: Knex,
    private readonly file: SettingDefaults,
  ) {}

  /** Every row, oldest first: what a backup needs. */
  async all(db: Knex = this.db) {
    const rows = await db('design_review_settings').select().orderBy('id');
    return rows.map(r => ({
      key: r.key as string,
      value: r.value === null ? null : JSON.parse(r.value),
      kept: Boolean(r.kept),
      changedBy: r.changed_by as string,
      changedAt: r.changed_at as string,
    }));
  }

  async read(db: Knex = this.db): Promise<Settings> {
    const changes = new Map<string, Change>();
    for (const { key, ...change } of await this.all(db))
      if (change.value === null) changes.delete(key);
      else changes.set(key, change);
    return new Settings(this.file, changes);
  }

  /** What people changed, newest first. */
  async history(limit = Infinity): Promise<SettingChange[]> {
    return (await this.all())
      .filter(r => !r.kept)
      .reverse()
      .slice(0, limit)
      .map(({ kept, ...change }) => change);
  }

  /** Changes one setting. A value of null goes back to the configuration file. */
  async change(
    key: string,
    value: unknown,
    by: string,
    known: RepositoryName[],
  ): Promise<void> {
    const repo = known.find(r => repositoryKey(r.repo) === key);
    if (!repo && !SETTINGS.includes(key as SettingKey))
      throw new InputError(`There is no setting "${key}"`);
    const check = repo ? isBoolean : CHECKS[key as SettingKey];
    const clean = value === null ? null : check(value);
    await this.db.transaction(async tx => {
      const now = await this.read(tx);
      if (now.isLocked(key))
        throw new ConflictError(
          'This setting is locked in the configuration file',
        );
      const add = (k: string, v: unknown, kept: boolean) =>
        tx('design_review_settings').insert({
          key: k,
          value: v === null ? null : JSON.stringify(v),
          kept,
          changed_by: by,
          changed_at: new Date().toISOString(),
        });
      // The rule is for repositories that come later. Those that are here stay as they are.
      if (key === 'newRepositories')
        for (const r of known) {
          const { value: on, changedAt } = now.repository(r);
          if (!changedAt) await add(repositoryKey(r.repo), on, true);
        }
      await add(key, clean, false);
    });
  }
}
