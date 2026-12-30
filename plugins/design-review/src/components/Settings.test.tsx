import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsResponse } from 'backstage-plugin-design-review-common';
import { Route, Routes } from 'react-router-dom';
import { DesignReviewApi, designReviewApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { DesignReviewPage } from './DesignReviewPage';

const plain = <T,>(value: T) => ({ value, fileValue: value, locked: false });
const changed = {
  changedBy: 'user:default/olga',
  changedAt: '2026-01-20T15:00:00Z',
};
const repo = (name: string, over: object = {}) => ({
  repo: `h/team/${name}`,
  project: `team/${name}`,
  documents: 3,
  ...plain(true),
  ...over,
});
const settings: SettingsResponse = {
  canManage: true,
  settings: {
    newRepositories: plain(true),
    notifyProposals: { ...plain(['everyone']), locked: true },
    notifySessions: plain<string[]>([]),
    notifyOutcomes: plain<string[]>([]),
    idleAfterDays: { ...plain(30), value: 9, ...changed },
  },
  repositories: [
    repo('one'),
    repo('two', { value: false, ...changed }),
    repo('three', { error: 'no access' }),
  ],
  history: [{ key: 'repo:h/team/two', value: false, ...changed }],
};

async function render(answer: SettingsResponse = settings, path = '/settings') {
  const api = {
    getItems: async () => ({ items: [], sources: [] }),
    getSessions: async () => ({ sessions: [], followUps: [] }),
    getSettings: jest.fn(async () => answer),
    changeSetting: jest.fn(async () => {}),
  };
  const catalog = {
    getEntities: async () => ({
      items: [{ kind: 'Group', metadata: { name: 'reviewers' } }],
    }),
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [designReviewApiRef, api as unknown as DesignReviewApi],
        [catalogApiRef, catalog as any],
      ]}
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

describe('the settings page', () => {
  it('turns a repository off, and another one back to the default', async () => {
    const api = await render();
    expect(
      await screen.findByText('Repositories (2 of 3 on)'),
    ).toBeInTheDocument();
    expect(screen.getByText('no access')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Read team/one' }),
    );
    expect(api.changeSetting).toHaveBeenCalledWith('repo:h/team/one', false);
    await userEvent.click(
      screen.getByRole('button', { name: 'Use the default: team/two' }),
    );
    expect(api.changeSetting).toHaveBeenCalledWith('repo:h/team/two', null);
  });

  it('picks a group from the catalog, and saves on demand', async () => {
    const api = await render();
    const field = await screen.findByRole('textbox', {
      name: 'Planned sessions',
    });
    await userEvent.type(field, 'review');
    await userEvent.click(
      await screen.findByText('group:default/reviewers', { selector: 'li' }),
    );
    expect(api.changeSetting).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(api.changeSetting).toHaveBeenCalledWith('notifySessions', [
      'group:default/reviewers',
    ]);
  });

  it('locks what the file locks, and shows who changed what', async () => {
    await render();
    expect(
      await screen.findByRole('textbox', { name: 'New proposals' }),
    ).toBeDisabled();
    expect(
      screen.getByText('Locked in the configuration file'),
    ).toBeInTheDocument();
    const row = screen.getByRole('cell', { name: 'h/team/two' }).closest('tr')!;
    expect(within(row).getByText('olga')).toBeInTheDocument();
    expect(within(row).getByText('off')).toBeInTheDocument();
  });

  it('has a tab only for people who may use it', async () => {
    await render({ canManage: false }, '/sessions');
    await screen.findByText('No review sessions yet');
    expect(
      screen.queryByRole('tab', { name: 'Settings' }),
    ).not.toBeInTheDocument();
  });

  it('shows the tab to the others', async () => {
    await render(settings, '/sessions');
    expect(
      await screen.findByRole('tab', { name: 'Settings' }),
    ).toBeInTheDocument();
  });
});
