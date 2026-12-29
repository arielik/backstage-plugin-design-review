import { Content, Header, Page } from '@backstage/core-components';
import { Route, Routes } from 'react-router-dom';
import { DocumentView } from './DocumentView';
import { ItemsView } from './ItemsView';

export const DesignReviewPage = () => (
  <Page themeId="documentation">
    <Header
      title="Design review"
      subtitle="Every ADR and design, with its status"
    />
    <Content>
      <Routes>
        <Route path="/" element={<ItemsView />} />
        <Route path="/document" element={<DocumentView />} />
      </Routes>
    </Content>
  </Page>
);
