/**
 * `turn-credentials` — the request logic of the Edge Function that hands a signed-in member of a
 * started co-op lobby short-lived TURN credentials (D-690). Pure over injected dependencies so the
 * tests need no Supabase; `index.ts` wires the real ones.
 *
 * Status codes: 200 credentials, 400 bad request, 401 not signed in, 403 not a member of a started
 * lobby, 503 relay not configured. Every non-200 body is `{ reason }`, never a secret.
 */

import { mintTurnCredentials } from "./mint.ts";

export interface TurnConfig {
  readonly secret: string | null;
  readonly urls: readonly string[];
  readonly ttlS: number;
}

export interface HandlerDeps {
  readonly config: TurnConfig;
  readonly now: () => number;
  /** The user id the bearer token belongs to, or `null`. */
  readonly userIdFor: (token: string) => Promise<string | null>;
  /** Whether the user (by their own token, so row-level security applies) is in this started lobby. */
  readonly inStartedLobby: (token: string, lobbyId: string) => Promise<boolean>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CORS: Readonly<Record<string, string>> = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" },
  });
}

/** Parse the `TURN_URLS` secret: a comma-separated list of `turn:` / `turns:` URLs. */
export function parseTurnUrls(raw: string | undefined): readonly string[] {
  return (raw ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^turns?:[^\s]+$/i.test(u));
}

export async function handleTurnRequest(req: Request, deps: HandlerDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json(405, { reason: "bad-request" });

  const { secret, urls, ttlS } = deps.config;
  if (secret === null || secret.length < 16 || urls.length === 0) {
    return json(503, { reason: "not-configured" });
  }
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (token === undefined) return json(401, { reason: "unauthenticated" });
  const userId = await deps.userIdFor(token);
  if (userId === null) return json(401, { reason: "unauthenticated" });

  const body = (await req.json().catch(() => null)) as { lobbyId?: unknown } | null;
  const lobbyId = body?.lobbyId;
  if (typeof lobbyId !== "string" || !UUID.test(lobbyId))
    return json(400, { reason: "bad-request" });
  if (!(await deps.inStartedLobby(token, lobbyId))) return json(403, { reason: "not-member" });

  return json(200, await mintTurnCredentials({ secret, urls, userId, now: deps.now(), ttlS }));
}
