/**
 * Supabase Edge Function `turn-credentials` (D-690). Deploy:
 *
 *   supabase functions deploy turn-credentials --project-ref <ref> --no-verify-jwt
 *   supabase secrets set --project-ref <ref> TURN_SECRET=<same as coturn static-auth-secret> \
 *     TURN_URLS='turn:turn.example.com:3478?transport=udp,turns:turn.example.com:443?transport=tcp'
 *
 * The platform's own JWT check stays off (`--no-verify-jwt`): it only understands legacy
 * HS256 tokens, so a project on the newer signing keys or API keys has every call refused before
 * this code runs. The function checks the token itself against Supabase Auth, then the caller's
 * lobby membership. `SUPABASE_URL` is provided by Supabase; the API key sent on to Auth and the
 * database is the caller's own `apikey` header (the game's public key), so either key format works,
 * with `SUPABASE_ANON_KEY` as the fallback.
 */

import { handleTurnRequest, parseTurnUrls } from "./handler.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

const url = Deno.env.get("SUPABASE_URL") ?? "";
const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

async function userIdFor(token: string, apikey: string): Promise<string | null> {
  const r = await fetch(`${url}/auth/v1/user`, {
    headers: { authorization: `Bearer ${token}`, apikey },
  });
  if (!r.ok) return null;
  const id = ((await r.json()) as { id?: unknown }).id;
  return typeof id === "string" ? id : null;
}

/** `lobby_get` returns the snapshot only to a member (security definer + `lobby_is_member`). */
async function inStartedLobby(token: string, lobbyId: string, apikey: string): Promise<boolean> {
  const r = await fetch(`${url}/rest/v1/rpc/lobby_get`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      apikey,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_lobby: lobbyId }),
  });
  if (!r.ok) return false;
  const snap = (await r.json()) as { lobby?: { status?: string } } | null;
  return snap?.lobby?.status === "started";
}

Deno.serve((req) => {
  const apikey = req.headers.get("apikey") || anon;
  return handleTurnRequest(req, {
    config: {
      secret: Deno.env.get("TURN_SECRET") ?? null,
      urls: parseTurnUrls(Deno.env.get("TURN_URLS")),
      ttlS: Number(Deno.env.get("TURN_TTL_S") ?? "") || 6 * 3600,
    },
    now: () => Date.now(),
    userIdFor: (token) => userIdFor(token, apikey),
    inStartedLobby: (token, lobbyId) => inStartedLobby(token, lobbyId, apikey),
  });
});
