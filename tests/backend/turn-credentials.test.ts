import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  handleTurnRequest,
  parseTurnUrls,
  type HandlerDeps,
} from "../../backend/functions/turn-credentials/handler";
import { mintTurnCredentials } from "../../backend/functions/turn-credentials/mint";

const LOBBY = "0b5fe7a9-0c57-4d2a-8f30-5d6a2f6b8c11";
const SECRET = "s".repeat(32);
const NOW = 1_800_000_000_000;

function deps(over: Partial<HandlerDeps> = {}): HandlerDeps {
  return {
    config: { secret: SECRET, urls: ["turn:t.example:3478"], ttlS: 3600 },
    now: () => NOW,
    userIdFor: async (t) => (t === "good" ? "user-1" : null),
    inStartedLobby: async (_t, id) => id === LOBBY,
    ...over,
  };
}
function post(token: string | null, body: unknown): Request {
  return new Request("https://f.test/turn-credentials", {
    method: "POST",
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

describe("mintTurnCredentials", () => {
  it("matches coturn's REST scheme: HMAC-SHA1 of '<expiry>:<user>' in base64", async () => {
    const m = await mintTurnCredentials({
      secret: SECRET,
      urls: ["turn:t:1"],
      userId: "u",
      now: NOW,
      ttlS: 60,
    });
    const username = `${NOW / 1000 + 60}:u`;
    expect(m.iceServers[0]!.username).toBe(username);
    expect(m.iceServers[0]!.credential).toBe(
      createHmac("sha1", SECRET).update(username).digest("base64"),
    );
    expect(m.expiresAt).toBe(NOW + 60_000);
  });
});

describe("turn-credentials handler", () => {
  it("returns credentials to a signed-in member of a started lobby, uncached", async () => {
    const r = await handleTurnRequest(post("good", { lobbyId: LOBBY }), deps());
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const body = (await r.json()) as { iceServers: { username: string; urls: string[] }[] };
    expect(body.iceServers[0]!.username.endsWith(":user-1")).toBe(true);
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });
  it("refuses an unknown token, a missing token, a non-member and bad input", async () => {
    const status = async (req: Request, d = deps()) => (await handleTurnRequest(req, d)).status;
    expect(await status(post("bad", { lobbyId: LOBBY }))).toBe(401);
    expect(await status(post(null, { lobbyId: LOBBY }))).toBe(401);
    expect(await status(post("good", { lobbyId: "7d8f1c3e-0c57-4d2a-8f30-5d6a2f6b8c99" }))).toBe(
      403,
    );
    expect(await status(post("good", { lobbyId: "not-a-uuid" }))).toBe(400);
    expect(await status(post("good", null))).toBe(400);
    expect(await status(new Request("https://f.test/", { method: "GET" }))).toBe(405);
  });
  it("reports 503 when the secret or URLs are not set, and answers CORS preflight", async () => {
    const unset = deps({ config: { secret: null, urls: [], ttlS: 1 } });
    const r = await handleTurnRequest(post("good", { lobbyId: LOBBY }), unset);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ reason: "not-configured" });
    const short = deps({ config: { secret: "short", urls: ["turn:t:1"], ttlS: 1 } });
    expect((await handleTurnRequest(post("good", { lobbyId: LOBBY }), short)).status).toBe(503);
    expect(
      (await handleTurnRequest(new Request("https://f.test/", { method: "OPTIONS" }), deps()))
        .status,
    ).toBe(204);
  });
  it("keeps only turn: and turns: URLs from the secret", () => {
    expect(parseTurnUrls(" turn:a:1 , stun:b:2,turns:c:443?transport=tcp,,junk ")).toEqual([
      "turn:a:1",
      "turns:c:443?transport=tcp",
    ]);
    expect(parseTurnUrls(undefined)).toEqual([]);
  });
});
