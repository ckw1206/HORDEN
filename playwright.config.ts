import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright reads tests/browser/**. The webServer block starts the Vite dev
 * server and waits for the URL it prints itself -- the port is captured from
 * the server's own stdout (`wait.stdout`), never hard-coded, so a port change
 * in the dev server cannot silently desynchronise this config.
 */
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  use: {
    // MY_SERVER_PORT is set by Playwright from the named capture group below.
    baseURL: `http://localhost:${process.env.MY_SERVER_PORT ?? "5173"}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm run dev",
    // Vite prints `➜  Local:   http://localhost:<port>/` (or `http://127.0.0.1:<port>/`
    // with `--host`). Capture only the port, from either host form.
    wait: { stdout: /Local:\s+http:\/\/(?:localhost|127\.0\.0\.1):(?<my_server_port>\d+)/ },
    timeout: 120 * 1000,
    reuseExistingServer: !process.env.CI,
  },
});
