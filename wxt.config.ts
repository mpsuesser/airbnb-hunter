import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  manifest: {
    name: 'Airbnb Hunter',
    description: 'Personal Airbnb hunting sidekick.',
    permissions: ['storage'],
    host_permissions: ['*://*.airbnb.com/*'],
    action: {
      default_title: 'Airbnb Hunter',
    },
  },
});
