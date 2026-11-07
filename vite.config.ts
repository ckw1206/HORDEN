import { defineConfig } from "vite";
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

export default defineConfig({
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
