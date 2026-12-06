import { defineConfig } from '@playwright/test';
const apiPort = process.env.WETRACK_TEST_API_PORT || '3002';
const webPort = process.env.WETRACK_TEST_WEB_PORT || '5174';
const origin = `http://127.0.0.1:${webPort}`;
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: origin,
    headless: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'npm run dev',
    url: origin + '/api/health',
    reuseExistingServer: false,
    timeout: 30000,
    env: {
      PORT: apiPort,
      WEB_PORT: webPort,
      API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
      PUBLIC_URL: origin,
      DATABASE_PATH: `./data/e2e-${Date.now()}.sqlite`,
      ADMIN_PASSWORD: '',
    },
  },
  reporter: 'list',
});
