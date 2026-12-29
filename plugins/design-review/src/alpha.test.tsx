import plugin from './alpha';

describe('the plugin for the new frontend system', () => {
  it('provides the page and its API', () => {
    expect(plugin.getExtension('page:design-review')).toBeDefined();
    expect(plugin.getExtension('api:design-review')).toBeDefined();
  });
});
