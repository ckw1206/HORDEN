import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { missingKeys } from "@/ui/root/kit";
import {
  CHAT_CATALOG,
  CHAT_IDLE_STATE,
  LobbyChat,
  OVERLAY_LINES,
  OVERLAY_LINE_MS,
  RunChat,
  overlayLines,
  type ChatLineView,
  type ChatPort,
  type ChatUiState,
} from "@/ui/settings";

const port = (state: ChatUiState): ChatPort => ({
  getState: () => state,
  subscribe: () => () => undefined,
  send: () => undefined,
  mute: () => undefined,
  unmute: () => undefined,
  block: () => undefined,
  report: () => undefined,
  setEnabled: () => undefined,
  dismissError: () => undefined,
});
const line = (id: number, at: number, extra: Partial<ChatLineView> = {}): ChatLineView => ({
  id,
  userId: `u${id}`,
  name: `P${id}`,
  body: `msg ${id}`,
  mine: false,
  at,
  ...extra,
});
const on: ChatUiState = {
  ...CHAT_IDLE_STATE,
  available: true,
  lobbyId: "L",
  lines: [line(1, 0), line(2, 0, { mine: true, body: "<b>mine</b>" })],
};
const lobby = (s: ChatUiState, locale: "en-US" | "zh-Hant-TW" = "en-US") =>
  renderToStaticMarkup(<LobbyChat port={port(s)} locale={locale} />);

describe("LobbyChat", () => {
  it("renders nothing outside a lobby or without a backend", () => {
    expect(lobby(CHAT_IDLE_STATE)).toBe("");
    expect(lobby({ ...on, lobbyId: null })).toBe("");
  });

  it("shows lines as escaped plain text, actions on other players' lines only, and the composer", () => {
    const h = lobby(on);
    expect(h).toContain("chat-line-1");
    expect(h).toContain("&lt;b&gt;mine&lt;/b&gt;");
    expect(h).not.toContain("<b>mine</b>");
    expect(h.match(/Report abuse/g)).toHaveLength(1);
    expect(h).toContain("chat-input");
    expect(h).toContain('maxLength="200"');
  });

  it("explains an empty log and hides everything when chat is off", () => {
    expect(lobby({ ...on, lines: [] })).toContain("chat-empty");
    const off = lobby({ ...on, enabled: false });
    expect(off).toContain("chat-off");
    expect(off).not.toContain("chat-input");
  });

  it("shows an error message and is translated", () => {
    expect(lobby({ ...on, error: "rateLimited" })).toContain("chat-error");
    expect(lobby(on, "zh-Hant-TW")).toContain("聊天");
    expect(missingKeys(CHAT_CATALOG, "zh-Hant-TW")).toEqual([]);
  });
});

describe("overlayLines", () => {
  it("fades lines after eight seconds and shows at most six, unless the input is open", () => {
    const lines = Array.from({ length: 9 }, (_, i) => line(i, 1000 * i));
    expect(overlayLines(lines, 9_000, false).map((l) => l.id)).toEqual(
      [3, 4, 5, 6, 7, 8].slice(-OVERLAY_LINES),
    );
    expect(overlayLines(lines, 100_000, false)).toEqual([]);
    expect(overlayLines(lines, 100_000, true)).toHaveLength(OVERLAY_LINES);
    expect(OVERLAY_LINE_MS).toBe(8000);
  });
});

describe("RunChat", () => {
  it("renders nothing outside a lobby or when chat is off, and a hint when quiet", () => {
    const html = (s: ChatUiState) =>
      renderToStaticMarkup(<RunChat port={port(s)} locale="en-US" />);
    expect(html(CHAT_IDLE_STATE)).toBe("");
    expect(html({ ...on, enabled: false })).toBe("");
    expect(html({ ...on, lines: [] })).toContain("Press Enter to chat");
  });
});
