export default defineBackground(() => {
  console.log('[airbnb-hunter] background ready', { id: browser.runtime.id });
});
