import { browser } from 'wxt/browser';

export default defineBackground(() => {
  browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Chrome may reject while the extension is reloading in development.
  });
});
