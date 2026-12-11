import base from "/home/user/HORDEN/playwright.config";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  ...base,
  testDir: "/home/user/HORDEN/tests/browser",
  projects: [
    {
      name: "chromium",
      use: {
        viewport: { width: 1280, height: 720 },
        launchOptions: { executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
      },
    },
  ],
});
