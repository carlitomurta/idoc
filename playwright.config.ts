import { defineConfig, devices } from "@playwright/test";
const running = !!process.env.IDOC_TEST_URL;
const baseURL = process.env.IDOC_TEST_URL ?? "http://localhost:3000";
const api = process.env.IDOC_TEST_API ?? "http://127.0.0.1:3001";
const redis = process.env.IDOC_TEST_REDIS_URL ?? "";
if (
  ![baseURL, api, redis]
    .filter(Boolean)
    .every((u) => ["localhost", "127.0.0.1"].includes(new URL(u).hostname))
)
  throw Error("Tests require isolated local servers");
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  use: { baseURL, channel: process.env.IDOC_CHROME ? "chrome" : undefined },
  projects: [
    {
      name: "desktop",
      testMatch: /browser.spec.ts/,
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      testMatch: /browser.spec.ts/,
      use: { ...devices["Pixel 7"] },
    },
    { name: "api", testMatch: /api.spec.ts/, use: { baseURL: api } },
    { name: "stories", testMatch: /stories.spec.ts/ },
  ],
  webServer: running
    ? undefined
    : [
        {
          command:
            "node -e \"require('node:http').createServer(require('./apps/api/server.cjs')).listen(3001,'127.0.0.1')\"",
          port: 3001,
          env: {
            WEB_ORIGIN: baseURL,
            VERCEL: "1",
            VERCEL_ENV: "test",
            IDOC_KV_REST_API_URL: "",
            IDOC_KV_REST_API_TOKEN: "",
            KV_REST_API_URL: "",
            KV_REST_API_TOKEN: "",
            UPSTASH_REDIS_REST_URL: redis,
            UPSTASH_REDIS_REST_TOKEN: redis ? "test" : "",
          },
        },
        { command: "pnpm --filter @idoc/web start", url: baseURL },
        {
          command:
            "pnpm --filter @idoc/ui exec vite preview --outDir storybook-static --port 16116 --strictPort --host 127.0.0.1",
          port: 16116,
        },
      ],
});
