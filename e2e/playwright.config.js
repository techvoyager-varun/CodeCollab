import { defineConfig } from '@playwright/test';

// Use separate ports and opt in to database tests with an isolated test database.
const baseURL = 'http://127.0.0.1:3210';
const apiURL = 'http://127.0.0.1:5210';
const db = process.env.TEST_DATABASE_URL;

export default defineConfig({
  testDir: '.',
  timeout: 60000,
  expect: { timeout: 12000 },
  workers: 2,
  use: {
    baseURL, actionTimeout: 20000, channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
  },
  webServer: [
    ...(db ? [{
      command: 'node ../backend/server.js',
      url: apiURL + '/api/health',
      env: {
        DATABASE_URL: db, JWT_SECRET: 'local-tests-codecollab',
        FRONTEND_URL: baseURL, PORT: '5210', NODE_ENV: 'test',
        REDIS_URL: '', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '',
        GEMINI_API_KEY: '', ENABLE_LOCAL_EXECUTION: 'false',
      },
      timeout: 60000,
    }] : []),
    {
      command: 'npm --prefix ../frontend run dev -- --hostname 127.0.0.1 --port 3210',
      url: baseURL,
      env: { API_PROXY_URL: apiURL, NEXT_PUBLIC_API_URL: '', NEXT_PUBLIC_SOCKET_URL: '' },
      timeout: 120000, reuseExistingServer: !process.env.CI,
    },
  ],
});
