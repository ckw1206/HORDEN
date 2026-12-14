/**
 * `app/cloud/start-cloud-save` — run recording reads the same cloud settings as sign-in, so a
 * released image configured only by its container's `runtime-config.js` records runs for the
 * leaderboards (`17` §8, §15).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cloudConfigured } from "@/app/cloud";

const env = globalThis as { __HORDEN_ENV__?: Record<string, string | undefined> };

afterEach(() => {
  delete env.__HORDEN_ENV__;
  vi.unstubAllEnvs();
});

describe("cloudConfigured", () => {
  it("is true from the container's runtime settings alone, with nothing baked in at build time", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
    expect(cloudConfigured()).toBe(false);
    env.__HORDEN_ENV__ = {
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_ANON_KEY: "anon",
    };
    expect(cloudConfigured()).toBe(true);
  });

  it("still reads the build-time values when the runtime settings are empty", () => {
    env.__HORDEN_ENV__ = {};
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
    expect(cloudConfigured()).toBe(true);
  });
});
