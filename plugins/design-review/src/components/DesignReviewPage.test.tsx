import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import {
  DesignReviewItem,
  ItemsResponse,
} from 'backstage-plugin-design-review-common';
import { DesignReviewApi, designReviewApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { DesignReviewPage } from './DesignReviewPage';
import { resolveLink } from './DocumentView';

const doc = (n: number, over: Partial<DesignReviewItem>): DesignReviewItem => ({
  id: `h/team/one:adr/000${n}.md`,
  kind: 'adr',
  project: 'team/one',
  path: `adr/000${n}.md`,
  url: `https://git.example.com/team/one/-/blob/main/adr/000${n}.md`,
  title: `Decision ${n}`,
  status: 'Accepted',
  warnings: [],
  landed: true,
  requests: [],
  entityRef: 'component:default/one',
  ...over,
});
const request = {
  key: 'k',
  label: '!7',
  title: 'Add it',
  url: 'https://git.example.com/mr/7',
  draft: false,
  idle: false,
};
const response: ItemsResponse = {
  items: [
    doc(1, {}),
    doc(2, {
      status: 'Proposed',
      landed: false,
      mark: 'not-landed',
      requests: [request],
    }),
    doc(3, { kind: 'design', status: null, statusText: 'agreed' }),
  ],
  kinds: [
    { id: 'adr', title: 'ADRs' },
    { id: 'design', title: 'Designs' },
  ],
  sources: [
    {
      project: 'team/one',
      url: 'u',
      documents: 2,
      skippedFiles: 4,
      lastSuccessAt: new Date().toISOString(),
    },
  ],
  changeRequests: {
    available: true,
    lastSuccessAt: new Date().toISOString(),
    errors: [],
  },
};

const render = (over: Partial<ItemsResponse> = {}, path = '/design-review') => {
  const data = { ...response, ...over };
  const api: Partial<DesignReviewApi> = {
    getItems: async () => data,
    getContent: async id => ({
      item: data.items.find(i => i.id === id)!,
      content: '---\nstatus: Proposed\n---\n# Hello\n\n[next](0003.md)\n',
    }),
  };
  return renderInTestApp(
    <TestApiProvider apis={[[designReviewApiRef, api]]}>
      <Routes>
        <Route path="/design-review/*" element={<DesignReviewPage />} />
      </Routes>
    </TestApiProvider>,
    {
      routeEntries: [path],
      mountedRoutes: {
        '/design-review': rootRouteRef,
        '/catalog/:namespace/:kind/:name': entityRouteRef,
      },
    },
  );
};

describe('DesignReviewPage', () => {
  it('shows counts and every document', async () => {
    await render();
    expect(await screen.findByText('3 documents')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Proposed: 1' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Not landed')).toBeInTheDocument();
    expect(screen.getByText('Author wrote: agreed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /!7/ })).toBeInTheDocument();
  });

  it('filters by a click on a count, and clears it with a second click', async () => {
    await render();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Proposed: 1' }),
    );
    expect(await screen.findByText('1 document')).toBeInTheDocument();
    expect(screen.queryByText('Decision 1')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Proposed: 1' }));
    expect(await screen.findByText('3 documents')).toBeInTheDocument();
  });

  it('says which repository could not be read', async () => {
    await render({
      sources: [{ ...response.sources[0], error: 'no access' }],
    });
    expect(
      await screen.findByText(/may be out of date \(1\)/),
    ).toBeInTheDocument();
  });

  it('shows the text of a document that has not landed', async () => {
    await render(
      {},
      `/design-review/document?id=${encodeURIComponent(response.items[1].id)}`,
    );
    const heading = await screen.findByRole('heading', { name: 'Hello' });
    expect(heading).toBeInTheDocument();
    expect(screen.queryByText(/status: Proposed/)).not.toBeInTheDocument();
    expect(
      within(document.body).getByRole('link', { name: /next/ }),
    ).toHaveAttribute(
      'href',
      'https://git.example.com/team/one/-/blob/main/adr/0003.md',
    );
  });
});

describe('a design with a revision', () => {
  const design = doc(4, {
    kind: 'design',
    status: 'Superseded',
    revision: 3,
    lastChange: { revision: '3', date: '2026-02-01', text: 'One queue' },
    supersededBy: ['adr/0001.md', 'docs/guides/gone.md'],
  });
  const items = [...response.items, design];

  it('shows the revision and the successor in the list', async () => {
    await render({ items });
    expect(await screen.findByText(/· revision 3/)).toBeInTheDocument();
    expect(
      screen.getByText('adr/0001.md, docs/guides/gone.md'),
    ).toBeInTheDocument();
  });

  it('shows the last change, and links to a successor that it knows', async () => {
    await render(
      { items },
      `/design-review/document?id=${encodeURIComponent(design.id)}`,
    );
    expect(await screen.findByText('2026-02-01: One queue')).toBeVisible();
    expect(
      await screen.findByRole('link', { name: 'Decision 1' }),
    ).toHaveAttribute('href', expect.stringContaining('adr%2F0001.md'));
    expect(screen.getByText('docs/guides/gone.md')).toBeInTheDocument();
  });
});

describe('resolveLink', () => {
  it('drops links that could run code', () => {
    // eslint-disable-next-line no-script-url
    expect(resolveLink('javascript:alert(1)', 'https://a.example/x')).toBe('');
    expect(resolveLink('#part', 'https://a.example/x')).toBe('#part');
  });
});
