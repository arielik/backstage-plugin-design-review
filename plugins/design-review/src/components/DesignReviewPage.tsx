import { Content, Header, Page } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import Tab from '@material-ui/core/Tab';
import Tabs from '@material-ui/core/Tabs';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { designReviewApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { DocumentView } from './DocumentView';
import { ItemsView } from './ItemsView';
import { SessionEditor } from './SessionEditor';
import { SessionsView } from './SessionsView';
import { SessionView } from './SessionView';
import { SettingsView } from './SettingsView';

const Navigation = () => {
  const root = useRouteRef(rootRouteRef)();
  const { pathname } = useLocation();
  const sessions = `${root}/sessions`;
  const settings = `${root}/settings`;
  const api = useApi(designReviewApiRef);
  // An error leaves the tab out; the page itself shows it.
  const { value } = useAsync(async () => api.getSettings(), [api]);
  const showSettings = value?.canManage || pathname.startsWith(settings);
  const current = [sessions, settings].find(p => pathname.startsWith(p));
  return (
    <Tabs
      component="nav"
      aria-label="Design review"
      value={current ?? root}
      indicatorColor="primary"
      style={{ marginBottom: 24 }}
    >
      <Tab component={Link} label="Documents" to={root} value={root} />
      <Tab
        component={Link}
        label="Review sessions"
        to={sessions}
        value={sessions}
      />
      {showSettings && (
        <Tab component={Link} label="Settings" to={settings} value={settings} />
      )}
    </Tabs>
  );
};

export const DesignReviewPage = () => (
  <Page themeId="documentation">
    <Header
      title="Design review"
      subtitle="Every ADR and design, with its status"
    />
    <Content>
      <Navigation />
      <Routes>
        <Route path="/" element={<ItemsView />} />
        <Route path="/document" element={<DocumentView />} />
        <Route path="/settings" element={<SettingsView />} />
        <Route path="/sessions" element={<SessionsView />} />
        <Route path="/sessions/new" element={<SessionEditor />} />
        <Route path="/sessions/:id" element={<SessionView />} />
        <Route path="/sessions/:id/edit" element={<SessionEditor />} />
      </Routes>
    </Content>
  </Page>
);
