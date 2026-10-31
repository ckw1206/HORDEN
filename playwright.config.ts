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
    // The port is captured by the webServer `wait.stdout` group below. Playwright
    // evaluates this config again in the worker after the dev server has started
    // (measured: with the server forced to :5199 the test's `baseURL` resolves to
    // :5199, not the fallback), so the captured value IS seen here. The fallback is
    // Vite's own default, used only when a server was reused without a capture.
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
