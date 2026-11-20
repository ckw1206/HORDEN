import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright reads tests/browser/**. Two projects, each with its own server:
 *
 * - `chromium` runs every spec except the P1, P1.5, P2 and P3 gates against the Vite dev server
 *   (`pnpm run dev`).
 * - `production` runs the P1 gate (`p1-*.spec.ts`), the P1.5 gate (`p15-*.spec.ts`), the P2 gate
 *   (`p2-*.spec.ts`) and the P3 gates (`p3-*.spec.ts`, among them the render-counter capture)
 *   against the **production build**: `vite build`, then `vite preview` serving `dist/`. The dev server is never involved, so the
 *   gate observes the bundle a player would load (`DESIGN-CHARTER.md` §6.5).
 *
 * Each webServer block waits for the URL its server prints itself -- the port is captured from
 * the server's own stdout (`wait.stdout`), never hard-coded, so a port change in either server
 * cannot silently desynchronise this config.
 */
/**
 * The gate specs, matched on the file's basename: Playwright tests the pattern against the
 * absolute path, so an unanchored `p3-` would also match a checkout directory named `…p3-…`.
 */
const GATE_SPEC = /(?:^|[\\/])p(?:1|15|2|3)-[^\\/]*\.spec\.ts$/;

/**
 * Hardware WebGL is opt-in: `BROWSER_GPU_ARGS` holds the Chromium switches that select a GPU
 * backend on the host (space-separated), and `BROWSER_GPU_CHANNEL` the browser channel to launch
 * them on. Unset, the launch is Playwright's default, which renders WebGL in software.
 */
const GPU_ARGS = (process.env.BROWSER_GPU_ARGS ?? "").split(/\s+/).filter(Boolean);
const GPU_USE =
  GPU_ARGS.length > 0
    ? {
        ...(process.env.BROWSER_GPU_CHANNEL ? { channel: process.env.BROWSER_GPU_CHANNEL } : {}),
        launchOptions: { args: GPU_ARGS },
      }
    : {};

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  use: {
    // Port captured by the webServer `wait.stdout` group below. Measured with the
    // dev server genuinely on a non-default port (the config is loaded twice -- once
    // in the main process, `MY_SERVER_PORT` undefined, then again in the worker after
    // the capture):
    //   command: "pnpm exec vite --port 5199 --strictPort"
    //   CI=1 pnpm exec playwright test   ->
    //     CONFIG_LOAD_ENV= undefined
    //     CONFIG_LOAD_ENV= 5199
    //     FIXTURE= http://localhost:5199 PROJECT= http://localhost:5199 ENV= 5199
    // So the worker's evaluation sees the captured port and baseURL tracks it; the
    // fallback is Vite's own default, used only when no capture occurred.
    baseURL: `http://localhost:${process.env.MY_SERVER_PORT ?? "5173"}`,
    // `retries: 0`, so `on-first-retry` would never record. A failed test keeps its trace in
    // `test-results/`, which the CI job uploads on failure.
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: GATE_SPEC,
      use: { ...devices["Desktop Chrome"], ...GPU_USE },
    },
    {
      name: "production",
      testMatch: GATE_SPEC,
      use: {
        ...devices["Desktop Chrome"],
        ...GPU_USE,
        // Captured from `vite preview`'s stdout below, in the same way as the dev port.
        baseURL: `http://localhost:${process.env.PROD_SERVER_PORT ?? "4173"}`,
      },
    },
  ],
  webServer: [
    {
      command: "pnpm run dev",
      // Vite prints `➜  Local:   http://localhost:<port>/` (or `http://127.0.0.1:<port>/`
      // with `--host`). Capture only the port, from either host form.
      wait: { stdout: /Local:\s+http:\/\/(?:localhost|127\.0\.0\.1):(?<my_server_port>\d+)/ },
      timeout: 120 * 1000,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Always a fresh build: a stale `dist/` would make the gate describe a bundle that is
      // not the current source. `vite preview` prints the same `Local:` line as the dev server.
      command: "pnpm run build && pnpm exec vite preview",
      wait: {
        stdout: /Local:\s+http:\/\/(?:localhost|127\.0\.0\.1):(?<prod_server_port>\d+)/,
      },
      timeout: 240 * 1000,
      reuseExistingServer: false,
    },
  ],
});
