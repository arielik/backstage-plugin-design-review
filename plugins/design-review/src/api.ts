import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  DesignReviewItem,
  ItemsResponse,
  OutcomeInput,
  SessionInput,
  SessionsResponse,
  SettingsResponse,
} from 'backstage-plugin-design-review-common';

/** @public */
export interface DesignReviewApi {
  getItems(): Promise<ItemsResponse>;
  getContent(id: string): Promise<{ item: DesignReviewItem; content: string }>;
  getSessions(): Promise<SessionsResponse>;
  /** Creates a session, or replaces the one with this id. Answers the id. */
  saveSession(input: SessionInput, id?: string): Promise<string>;
  recordOutcome(
    sessionId: string,
    entryId: string,
    outcome: OutcomeInput,
  ): Promise<void>;
  closeFollowUp(outcomeId: number): Promise<void>;
  getSettings(): Promise<SettingsResponse>;
  /** Changes one setting. A value of null goes back to the configuration file. */
  changeSetting(key: string, value: unknown): Promise<void>;
}

/** @public */
export const designReviewApiRef = createApiRef<DesignReviewApi>({
  id: 'plugin.design-review.api',
});

/** @public */
export class DesignReviewClient implements DesignReviewApi {
  constructor(
    private readonly deps: { discoveryApi: DiscoveryApi; fetchApi: FetchApi },
  ) {}

  private async call<T>(
    path: string,
    method = 'GET',
    body?: object,
  ): Promise<T> {
    const base = await this.deps.discoveryApi.getBaseUrl('design-review');
    const response = await this.deps.fetchApi.fetch(`${base}${path}`, {
      method,
      ...(body && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    if (!response.ok) throw await ResponseError.fromResponse(response);
    return response.json();
  }

  getItems() {
    return this.call<ItemsResponse>('/items');
  }

  getContent(id: string) {
    return this.call<{ item: DesignReviewItem; content: string }>(
      `/content?id=${encodeURIComponent(id)}`,
    );
  }

  getSessions() {
    return this.call<SessionsResponse>('/sessions');
  }

  async saveSession(input: SessionInput, id?: string) {
    const saved = await this.call<{ id: string }>(
      id ? `/sessions/${id}` : '/sessions',
      id ? 'PUT' : 'POST',
      input,
    );
    return saved.id;
  }

  async recordOutcome(
    sessionId: string,
    entryId: string,
    outcome: OutcomeInput,
  ) {
    await this.call(
      `/sessions/${sessionId}/entries/${entryId}/outcomes`,
      'POST',
      outcome,
    );
  }

  async closeFollowUp(outcomeId: number) {
    await this.call(`/follow-ups/${outcomeId}/close`, 'POST', {});
  }

  getSettings() {
    return this.call<SettingsResponse>('/settings');
  }

  async changeSetting(key: string, value: unknown) {
    await this.call('/settings', 'POST', { key, value });
  }
}
