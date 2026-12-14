/**
 * `services/net/ice` — relay-only ICE for co-op (D-690). Players must never learn each other's IP
 * address, so every link goes through our TURN relay: the browser is told to gather and use relay
 * candidates only (`iceTransportPolicy: "relay"`), and this module is the second guard — it drops any
 * host, server-reflexive or peer-reflexive candidate in either direction, and strips such candidates
 * out of incoming SDP, in case a modified client sends one. Pure: no DOM, no clock.
 */

/** One TURN server with short-lived credentials (coturn's TURN REST API scheme). */
export interface IceServer {
  readonly urls: readonly string[];
  readonly username: string;
  readonly credential: string;
}

/** What the credential service returns for a signed-in lobby member. */
export interface IceConfig {
  readonly iceServers: readonly IceServer[];
  /** Unix ms after which the credentials stop working. */
  readonly expiresAt: number;
}

/**
 * Why the relay could not be used. The game never falls back to a direct link. `missing`: the
 * credential function is not deployed (HTTP 404).
 */
export type RelayFailure =
  "not-configured" | "unauthenticated" | "not-member" | "missing" | "network";

export type IceResult =
  | { readonly ok: true; readonly config: IceConfig }
  | { readonly ok: false; readonly reason: RelayFailure };

const TURN_URL = /^turns?:[^\s]+$/i;

/** Validate untrusted JSON into an {@link IceConfig}. Rejects `stun:` and any non-TURN URL. */
export function parseIceConfig(json: unknown): IceConfig | null {
  const j = json as { iceServers?: unknown; expiresAt?: unknown } | null;
  if (j === null || typeof j !== "object" || !Array.isArray(j.iceServers)) return null;
  if (typeof j.expiresAt !== "number" || !Number.isFinite(j.expiresAt)) return null;
  const servers: IceServer[] = [];
  for (const s of j.iceServers as unknown[]) {
    const v = s as { urls?: unknown; username?: unknown; credential?: unknown } | null;
    if (v === null || typeof v !== "object") return null;
    const urls = typeof v.urls === "string" ? [v.urls] : v.urls;
    if (!Array.isArray(urls) || urls.length === 0 || urls.length > 8) return null;
    if (!urls.every((u) => typeof u === "string" && TURN_URL.test(u))) return null;
    if (typeof v.username !== "string" || typeof v.credential !== "string") return null;
    if (v.username === "" || v.credential === "") return null;
    servers.push({ urls: urls as string[], username: v.username, credential: v.credential });
  }
  if (servers.length === 0 || servers.length > 4) return null;
  return { iceServers: servers, expiresAt: j.expiresAt };
}

const TYPE = /\styp\s+(\w+)/;

/** The candidate type (`host`, `srflx`, `prflx`, `relay`) of a candidate line, or `null`. */
function candidateType(line: string): string | null {
  return TYPE.exec(line)?.[1] ?? null;
}

/**
 * Whether an ICE candidate (an `RTCIceCandidate`, its JSON, or a bare candidate string) is a relay
 * candidate. The empty end-of-candidates marker and anything unparseable is not.
 */
export function isRelayCandidate(candidate: unknown): boolean {
  const line =
    typeof candidate === "string"
      ? candidate
      : typeof (candidate as { candidate?: unknown } | null)?.candidate === "string"
        ? (candidate as { candidate: string }).candidate
        : "";
  return candidateType(line) === "relay";
}

/** Remove every non-relay `a=candidate` line from an SDP; relay candidates and all else stay. */
export function stripNonRelayCandidates(sdp: string): string {
  return sdp
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("a=candidate:") || candidateType(line) === "relay")
    .join("\r\n");
}

/** The `RTCConfiguration` for a relay-only connection. Throws if there is no TURN server. */
export function relayRtcConfiguration(config: IceConfig): {
  iceServers: { urls: string[]; username: string; credential: string }[];
  iceTransportPolicy: "relay";
} {
  if (config.iceServers.length === 0) throw new Error("relay-only needs a TURN server");
  return {
    iceServers: config.iceServers.map((s) => ({
      urls: [...s.urls],
      username: s.username,
      credential: s.credential,
    })),
    iceTransportPolicy: "relay",
  };
}
