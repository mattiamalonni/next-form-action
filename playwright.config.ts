import { defineConfig, devices } from "@playwright/test";

const PORT = 3457;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  timeout: 15_000,
  reporter: isCI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", actionTimeout: 5_000 },
  // The tests use a production build of the example, with the package as it would be published.
  webServer: {
    command: `npm run build && npm run build -w example && npm run start -w example -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
  },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
});
