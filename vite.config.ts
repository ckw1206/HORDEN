import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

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
  },
});
