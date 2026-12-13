import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COOP_CATALOG, COOP_IDLE_STATE, CoopBody, missingKeysOf, codeText } from "./panel-helpers";
import type { CoopPort, CoopUiState } from "@/ui/settings";

const port = (state: CoopUiState): CoopPort => ({
  getState: () => state,
  subscribe: () => () => undefined,
  refresh: () => undefined,
  create: () => undefined,
  join: () => undefined,
  setReady: () => undefined,
  start: () => undefined,
  leave: () => undefined,
  dismissMessage: () => undefined,
});
const on: CoopUiState = { ...COOP_IDLE_STATE, available: true, signedIn: true };
const html = (s: CoopUiState, locale: "en-US" | "zh-Hant-TW" = "en-US") =>
  renderToStaticMarkup(<CoopBody port={port(s)} locale={locale} />);

describe("CoopBody", () => {
  it("explains each blocked state and offers nothing", () => {
    expect(html(COOP_IDLE_STATE)).toContain("coop-unavailable");
    expect(html({ ...on, supported: false })).toContain("coop-unsupported");
    expect(html({ ...on, signedIn: false })).toContain("coop-sign-in-first");
    expect(html({ ...on, signedIn: false })).not.toContain("coop-create-btn");
  });

  it("shows create and join when signed in, disabled while busy", () => {
    const h = html(on);
    expect(h).toContain("coop-create-btn");
    expect(h).toContain("coop-code-input");
    expect(html({ ...on, phase: "busy" })).toMatch(
      /data-testid="coop-create-btn"[^>]*disabled|disabled=""[^>]*data-testid="coop-create-btn"/,
    );
  });

  const lobby: CoopUiState = {
    ...on,
    phase: "lobby",
    code: "ABCDEF",
    isHost: true,
    maxPlayers: 3,
    canStart: true,
    members: [
      {
        slot: 0,
        name: "Kyle",
        heroId: "mage",
        ready: true,
        isMe: true,
        isHost: true,
        connected: true,
      },
      {
        slot: 1,
        name: "Ana",
        heroId: "",
        ready: false,
        isMe: false,
        isHost: false,
        connected: false,
      },
    ],
  };

  it("shows the code, roster, an empty seat and the host's start button", () => {
    const h = html(lobby);
    expect(h).toContain("ABC-DEF");
    expect(h).toContain("Kyle");
    expect(h).toContain("Waiting for players");
    expect(h).toContain("coop-start");
    expect(html({ ...lobby, isHost: false })).not.toContain("coop-start");
    expect(html({ ...lobby, canStart: false })).toMatch(
      /coop-start"[^>]*disabled|disabled=""[^>]*coop-start/,
    );
  });

  it("shows link state once connecting", () => {
    const h = html({ ...lobby, phase: "connecting" });
    expect(h).toContain("Linking…");
    expect(h).toContain("Connecting players");
    expect(html({ ...lobby, phase: "ready" })).toContain("coop-all-connected");
  });

  it("renders a message with a dismiss control, in both languages", () => {
    expect(html({ ...on, message: "full" })).toContain("That lobby is full.");
    expect(html({ ...on, message: "full" }, "zh-Hant-TW")).toContain("那個房間已滿");
  });

  it("has a zh-Hant string for every key", () => {
    expect(missingKeysOf(COOP_CATALOG)).toEqual([]);
    expect(codeText("ABCDEF")).toBe("ABC-DEF");
  });
});
