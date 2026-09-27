import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Video Compass',
    description: 'Turn YouTube captions into grounded summaries and a clickable learning timeline.',
    minimum_chrome_version: '114',
    permissions: ['sidePanel', 'storage', 'scripting'],
    host_permissions: ['https://www.youtube.com/*'],
    optional_host_permissions: [
      'https://api.openai.com/*',
      'https://generativelanguage.googleapis.com/*',
    ],
    action: {
      default_title: 'Open Video Compass',
    },
  },
});
