export default defineContentScript({
  matches: ['*://*.airbnb.com/*'],
  main() {
    console.log('[airbnb-hunter] content script loaded on', location.href);
  },
});
