import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: ({ mode }) => {
    const testing = mode === 'testing';
    return {
      name: 'Video Compass',
      description:
        'See what is in a YouTube video before you watch it: a short guide, answers, a quiz and a searchable transcript.',
      minimum_chrome_version: '114',
      permissions: ['sidePanel', 'storage', 'scripting'],
      host_permissions: [
        'https://www.youtube.com/*',
        ...(testing ? ['https://api.openai.com/*'] : []),
      ],
      optional_host_permissions: testing
        ? ['https://generativelanguage.googleapis.com/*']
        : ['https://api.openai.com/*', 'https://generativelanguage.googleapis.com/*'],
      action: {
        default_title: 'Open Video Compass',
      },
      icons: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
        48: 'icons/icon-48.png',
        128: 'icons/icon-128.png',
      },
    };
  },
});
