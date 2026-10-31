import { describe, expect, it } from "vitest";
import { HARNESS_LAB_PARAM, buildAllowsHarness, urlRequestsHarness } from "@/render/harness";

/**
 * `15` §11.3.1/§3.2 (`D-11`): the harness is dev-gated and not reachable from the
 * shipping entry. The gate has two halves — a build-time flag and a URL
 * parameter — and both are exercised in **both** directions (`AGENTS.md` §6: a
 * one-directional test cannot find a gate that rejects legal input).
 */
describe("render/harness gate — 15 §11.3.1, D-11", () => {
  it("admits the harness only when the build-time flag is on", () => {
    expect(buildAllowsHarness(true)).toBe(true);
    expect(buildAllowsHarness(false)).toBe(false);
    // A non-Vite caller (a unit test) passes `undefined`; the default is off.
    expect(buildAllowsHarness(undefined)).toBe(false);
  });

  it("admits the harness only for the exact `?feel=1` parameter", () => {
    expect(urlRequestsHarness(new URLSearchParams("?feel=1"))).toBe(true);
    // A bare `?feel` and any other value are refused.
    expect(urlRequestsHarness(new URLSearchParams("?feel"))).toBe(false);
    expect(urlRequestsHarness(new URLSearchParams("?feel=0"))).toBe(false);
    expect(urlRequestsHarness(new URLSearchParams("?debug=1"))).toBe(false);
    expect(urlRequestsHarness(new URLSearchParams(""))).toBe(false);
  });

  it("names the `feel` parameter the `pnpm feel` script uses", () => {
    expect(HARNESS_LAB_PARAM).toBe("feel");
  });
});
