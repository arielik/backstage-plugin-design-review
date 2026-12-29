import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { ConflictError } from '@backstage/errors';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DesignReviewItem,
  ReviewSession,
  SessionsResponse,
} from 'backstage-plugin-design-review-common';
import { Route, Routes } from 'react-router-dom';
import { DesignReviewApi, designReviewApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { DesignReviewPage } from './DesignReviewPage';

const doc = (n: number, over: Partial<DesignReviewItem> = {}) =>
  ({
    id: `h/team/one:adr/000${n}.md`,
    kind: 'adr',
    project: 'team/one',
    path: `adr/000${n}.md`,
    url: 'u',
    title: `Decision ${n}`,
    status: 'Proposed',
    date: `2026-01-0${n}`,
    warnings: [],
    landed: true,
    requests: [],
    ...over,
  } as DesignReviewItem);
const items = [doc(1), doc(2), doc(3), doc(4, { status: 'Accepted' })];
const outcome = {
  id: 9,
  result: 'accepted' as const,
  decidedBy: 'jane',
  recordedBy: 'user:default/olga',
  recordedAt: '2026-01-20T15:00:00Z',
};
const session = (over: Partial<ReviewSession> = {}): ReviewSession => ({
  id: 's1',
  title: 'January review',
  startsAt: '2026-01-20T15:00:00.000Z',
  state: 'planned',
  version: 3,
  entries: [
    {
      id: 'e1',
      type: 'document',
      title: 'Decision 1',
      item: items[0],
      outcomes: [outcome],
    },
    { id: 'e2', type: 'topic', title: 'Naming', outcomes: [] },
  ],
  ...over,
});

async function render(path: string, over: Partial<SessionsResponse> = {}) {
  const api = {
    getItems: jest.fn(async () => ({ items })),
    getSessions: jest.fn(async () => ({
      sessions: [session()],
      followUps: [],
      canManage: true,
      ...over,
    })),
    saveSession: jest.fn(async () => 's1'),
    recordOutcome: jest.fn(async () => {}),
    closeFollowUp: jest.fn(async () => {}),
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[[designReviewApiRef, api as unknown as DesignReviewApi]]}
    >
      <Routes>
        <Route path="/design-review/*" element={<DesignReviewPage />} />
      </Routes>
    </TestApiProvider>,
    {
      routeEntries: [`/design-review${path}`],
      mountedRoutes: {
        '/design-review': rootRouteRef,
        '/catalog/:namespace/:kind/:name': entityRouteRef,
      },
    },
  );
  return api;
}
const click = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('button', { name }));

describe('review sessions', () => {
  it('lists sessions and what is left to do after them', async () => {
    const api = await render('/sessions', {
      followUps: [
        {
          sessionId: 's1',
          sessionTitle: 'January review',
          title: 'Decision 1',
          item: items[0],
          outcome,
          expected: 'Accepted',
          command: 'accept "adr/0001.md"',
        },
      ],
    });
    expect(await screen.findByText('Follow-up (1)')).toBeInTheDocument();
    expect(screen.getByText('accept "adr/0001.md"')).toBeInTheDocument();
    // The command runs in this repository.
    expect(screen.getByText('team/one')).toBeInTheDocument();
    expect(screen.getByText('2 items')).toBeInTheDocument();
    await click('Take off the list');
    expect(api.closeFollowUp).toHaveBeenCalledWith(9);
  });

  it('shows a reader the agenda, but nothing to change', async () => {
    await render('/sessions/s1', { canManage: false });
    expect(await screen.findByText('Decision 1')).toBeInTheDocument();
    expect(screen.getByText('by jane')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /record|correct|edit|done/i }),
    ).toBeNull();
  });

  it('records an outcome with everything that it needs', async () => {
    const api = await render('/sessions/s1');
    await click('Record outcome');
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: /Outcome/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Deferred' }),
    );
    await userEvent.type(dialog.getByLabelText(/Decided by/), 'jane');
    await userEvent.type(dialog.getByLabelText(/Waits for/), 'the load test');
    await userEvent.type(dialog.getByLabelText(/Why/), 'too early');
    await userEvent.click(dialog.getByRole('button', { name: 'Record' }));
    expect(api.recordOutcome).toHaveBeenCalledWith('s1', 'e2', {
      result: 'deferred',
      decidedBy: 'jane',
      note: 'too early',
      until: 'the load test',
    });
  });

  it('closes a session without losing its agenda', async () => {
    const api = await render('/sessions/s1');
    await click('Mark as done');
    expect(api.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        state: 'done',
        version: 3,
        entries: [{ id: 'e1' }, { id: 'e2' }],
      }),
      's1',
    );
  });

  it('plans a session: picks, orders and adds a topic', async () => {
    const other = session({
      id: 's2',
      title: 'Other',
      entries: [
        {
          id: 'x',
          type: 'document',
          title: 'Decision 3',
          item: items[2],
          outcomes: [],
        },
      ],
    });
    const api = await render('/sessions/new', { sessions: [other] });
    const picker = await screen.findByRole('list', {
      name: 'Documents to add',
    });
    expect(within(picker).queryByText('Decision 4')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Add: Decision 3' }),
    ).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/^Title/), 'February');
    await click('Add: Decision 1');
    await click('Add: Decision 2');
    await click('Move up: Decision 2');
    await userEvent.type(screen.getByLabelText('Topic'), 'Naming');
    await click('Add topic');
    await click('Save');
    expect(api.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'February',
        entries: [
          { itemId: items[1].id },
          { itemId: items[0].id },
          { title: 'Naming', url: undefined },
        ],
      }),
      undefined,
    );
  });

  it('keeps the form when somebody else was faster', async () => {
    const api = await render('/sessions/s1/edit');
    api.saveSession.mockRejectedValue(new ConflictError('Load it again'));
    expect(
      await screen.findByRole('button', { name: 'Remove: Decision 1' }),
    ).toBeDisabled();
    await click('Remove: Naming');
    await click('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent('Load it again');
    expect(screen.getByLabelText(/^Title/)).toHaveValue('January review');
  });

  it('gives the form to organisers only', async () => {
    await render('/sessions/new', { canManage: false });
    expect(
      await screen.findByText('Only organisers plan sessions'),
    ).toBeInTheDocument();
  });
});
