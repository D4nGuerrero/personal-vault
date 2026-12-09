import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/personal-vault/',
  test: {
    environment: 'jsdom',
    environmentOptions: {
      jsdom: { url: 'http://localhost:5173/personal-vault/', pretendToBeVisual: true },
    },
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    env: { VITE_DROPBOX_APP_KEY: 'test-app-key' },
  },
});
