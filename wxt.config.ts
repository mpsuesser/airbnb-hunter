import { defineConfig } from 'wxt';

/**
 * The add-on ID addons.mozilla.org knows this extension by. It can never
 * change: a different ID is a different add-on.
 */
export const FIREFOX_ADD_ON_ID = 'hunter-for-airbnb@mpsuesser';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  manifest: {
    name: 'Hunter for Airbnb',
    description: 'Hides the Airbnb listings that don’t fit what you want and puts the best matches at the top.',
    permissions: ['storage'],
    host_permissions: ['*://*.airbnb.com/*'],
    action: {
      default_title: 'Hunter for Airbnb',
    },
    browser_specific_settings: {
      gecko: {
        id: FIREFOX_ADD_ON_ID,
        // 140 is the first Firefox to read data_collection_permissions.
        strict_min_version: '140.0',
        // The popup sends the places you add to OpenStreetMap's Nominatim to
        // look up their boundaries. See PRIVACY.md.
        data_collection_permissions: {
          required: ['locationInfo'],
        },
      },
    },
  },
  zip: {
    // Mozilla's reviewers rebuild the add-on from the sources archive by
    // following SOURCES.md.
    excludeSources: ['.env*', 'branding/**', 'docs/**', 'scripts/**', '**/*.test.ts'],
  },
});
