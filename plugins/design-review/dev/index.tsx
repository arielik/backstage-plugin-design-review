import { createDevApp } from '@backstage/dev-utils';
import { designReviewPlugin, DesignReviewPage } from '../src';

createDevApp()
  .registerPlugin(designReviewPlugin)
  .addPage({
    element: <DesignReviewPage />,
    title: 'Design review',
    path: '/design-review',
  })
  .render();
