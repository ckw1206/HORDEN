/**
 * `ui/settings/error-codes` — the codes a player sees when an online feature cannot reach its server
 * (`backend/README.md`, "Error codes"). The window shows only "Could not reach the server" and the
 * code; the reason behind it goes to the dev console. A code is `AREA-NN`: the area is the feature
 * (LBY lobby, RLY relay, FRD friends, CHT chat) and `01` is always "the server did not answer".
 * Codes are permanent: a retired one is never reused.
 */

export const SERVER_ERROR_CODES = {
  lobbyNetwork: "LBY-01",
  relayNetwork: "RLY-01",
  relayAuth: "RLY-02",
  relayNotMember: "RLY-03",
  relayMissing: "RLY-04",
  relayNotConfigured: "RLY-05",
  relayConnect: "RLY-06",
  friendsNetwork: "FRD-01",
  chatNetwork: "CHT-01",
} as const;

export type ServerErrorCode = (typeof SERVER_ERROR_CODES)[keyof typeof SERVER_ERROR_CODES];

/** The English line for a code. */
export function offlineEn(code: ServerErrorCode): string {
  return `Could not reach the server (${code}).`;
}

/** The zh-Hant-TW line for a code. */
export function offlineZh(code: ServerErrorCode): string {
  return `無法連上伺服器（${code}）`;
}
