import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  DesignReviewItem,
  ItemsResponse,
} from 'backstage-plugin-design-review-common';

/** @public */
export interface DesignReviewApi {
  getItems(): Promise<ItemsResponse>;
  getContent(id: string): Promise<{ item: DesignReviewItem; content: string }>;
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

  private async get<T>(path: string): Promise<T> {
    const base = await this.deps.discoveryApi.getBaseUrl('design-review');
    const response = await this.deps.fetchApi.fetch(`${base}${path}`);
    if (!response.ok) throw await ResponseError.fromResponse(response);
    return response.json();
  }

  getItems() {
    return this.get<ItemsResponse>('/items');
  }

  getContent(id: string) {
    return this.get<{ item: DesignReviewItem; content: string }>(
      `/content?id=${encodeURIComponent(id)}`,
    );
  }
}
