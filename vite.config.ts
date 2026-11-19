import { defineConfig } from "vite";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// HORDEN_ALLOWED_HOSTS: comma-separated extra hostnames the dev and preview
// servers answer to, e.g. the public domain a reverse proxy forwards as the Host
// header. A leading `.` also allows every subdomain. Unset or empty keeps Vite's
// default host check (localhost, `*.localhost` and IP addresses only); it never
// becomes `true`, which would answer any host.
const allowedHosts = (process.env.HORDEN_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((host) => host.trim().toLowerCase())
  .filter((host) => host.length > 0);
const hostCheck = allowedHosts.length > 0 ? { allowedHosts } : {};

// The game commit, stamped into the dev admin overlay's preset files (`DECISIONS.md` D-541).
// Only the dev-only graph reads it, so a production bundle does not contain it.
let commit = "unknown";
try {
  commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
    .toString()
    .trim();
} catch {
  // Not a git checkout: the preset file says "unknown".
}

export default defineConfig({
  define: {
    __HORDEN_COMMIT__: JSON.stringify(commit),
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    // The dev server's own printed origin is the URL (playwright.config.ts reads
    // it). Do not pin a port here that the Playwright webServer block would then
    // have to assume.
    open: false,
    ...hostCheck,
  },
  preview: {
    ...hostCheck,
  },
});
