import { Content, Header, Page } from '@backstage/core-components';
import { useRouteRef } from '@backstage/core-plugin-api';
import Tab from '@material-ui/core/Tab';
import Tabs from '@material-ui/core/Tabs';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { rootRouteRef } from '../routes';
import { DocumentView } from './DocumentView';
import { ItemsView } from './ItemsView';
import { SessionEditor } from './SessionEditor';
import { SessionsView } from './SessionsView';
import { SessionView } from './SessionView';

const Navigation = () => {
  const root = useRouteRef(rootRouteRef)();
  const { pathname } = useLocation();
  const sessions = `${root}/sessions`;
  return (
    <Tabs
      component="nav"
      aria-label="Design review"
      value={pathname.startsWith(sessions) ? sessions : root}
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
        <Route path="/sessions" element={<SessionsView />} />
        <Route path="/sessions/new" element={<SessionEditor />} />
        <Route path="/sessions/:id" element={<SessionView />} />
        <Route path="/sessions/:id/edit" element={<SessionEditor />} />
      </Routes>
    </Content>
  </Page>
);
