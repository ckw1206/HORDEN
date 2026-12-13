/**
 * Mint short-lived TURN credentials with the "TURN REST API" scheme that coturn's `use-auth-secret`
 * understands: `username = "<expiry unix seconds>:<user id>"`, `credential = base64(HMAC-SHA1(secret,
 * username))`. The shared secret lives only in the Edge Function's secrets and in coturn's config; it
 * never reaches a browser. Uses WebCrypto, so it runs in Deno (Supabase) and Node (tests).
 */

export interface TurnServerCredentials {
  readonly urls: readonly string[];
  readonly username: string;
  readonly credential: string;
}

export interface MintedTurn {
  readonly iceServers: readonly TurnServerCredentials[];
  /** Unix ms after which coturn refuses the credentials. */
  readonly expiresAt: number;
}

export interface MintArgs {
  readonly secret: string;
  readonly urls: readonly string[];
  readonly userId: string;
  /** Unix ms now. */
  readonly now: number;
  /** How long the credentials stay valid, in seconds. */
  readonly ttlS: number;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export async function mintTurnCredentials(a: MintArgs): Promise<MintedTurn> {
  const expiryS = Math.floor(a.now / 1000) + a.ttlS;
  const username = `${expiryS}:${a.userId}`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(a.secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(username));
  return {
    iceServers: [{ urls: a.urls, username, credential: toBase64(new Uint8Array(mac)) }],
    expiresAt: expiryS * 1000,
  };
}
