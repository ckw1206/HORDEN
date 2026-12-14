/**
 * `app/cloud/save-owner` — which local save this browser plays (`17-backend-and-services.md`
 * §9.8, D-707). Each signed-in account has its own IndexedDB database and the signed-out player
 * another, so one account's progress is never shown, played or uploaded as another's. The choice
 * is made once per page load, before the save opens; changing it reloads the page.
 */

import type { KeyValueStorage } from "@/services/cloud";

/** The account whose save the page plays; absent for the signed-out save. */
const OWNER_KEY = "horden-save-owner";
/** Owner (a user id, or {@link SIGNED_OUT}) to database name. Absent before D-707's first boot. */
const DBS_KEY = "horden-save-dbs";
const SIGNED_OUT = "";
/** The one database every build before D-707 used. */
export const LEGACY_SAVE_DB = "horden-save";

type DbMap = Record<string, string>;

function readMap(storage: KeyValueStorage): DbMap | null {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(DBS_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const map: DbMap = {};
    for (const [owner, name] of Object.entries(parsed)) {
      if (typeof name === "string" && name !== "") map[owner] = name;
    }
    return map;
  } catch {
    return null;
  }
}

/** The signed-in account whose save this browser plays, or `null` for the signed-out save. */
export function saveOwner(storage: KeyValueStorage): string | null {
  try {
    return storage.getItem(OWNER_KEY) || null;
  } catch {
    return null;
  }
}

/** The database the current owner's save lives in. */
export function saveDbName(storage: KeyValueStorage): string {
  const owner = saveOwner(storage);
  const map = readMap(storage);
  if (owner === null) return map?.[SIGNED_OUT] ?? LEGACY_SAVE_DB;
  return map?.[owner] ?? `${LEGACY_SAVE_DB}-u-${owner}`;
}

/** Whether `userId` has no save on this browser yet, so its first one depends on the cloud. */
export function isNewAccount(storage: KeyValueStorage, userId: string): boolean {
  const map = readMap(storage);
  return map !== null && map[userId] === undefined;
}

/**
 * Fixes the save of a build before D-707 as the signed-out player's: a boot with no session writes
 * the map, so a later sign-in follows {@link claimSave}'s rules for a new account.
 */
export function settleSignedOut(storage: KeyValueStorage): void {
  if (readMap(storage) !== null) return;
  try {
    storage.setItem(DBS_KEY, JSON.stringify({ [SIGNED_OUT]: LEGACY_SAVE_DB }));
  } catch {
    // storage blocked: the next boot tries again
  }
}

/**
 * Makes `userId` the owner. An account already on this browser keeps its save. A new one takes
 * the signed-out save when the cloud holds no profile for it, or the save of a build before D-707
 * that was signed in to it, and the signed-out player then starts a fresh save (`freshName`).
 * Otherwise it starts empty and downloads its cloud copy. Returns whether the switch was stored.
 */
export function claimSave(
  storage: KeyValueStorage,
  userId: string,
  cloudHasProfile: boolean,
  freshName: string,
): boolean {
  const existing = readMap(storage);
  const map: DbMap = existing ?? { [SIGNED_OUT]: LEGACY_SAVE_DB };
  if (map[userId] === undefined) {
    if (existing === null || !cloudHasProfile) {
      map[userId] = map[SIGNED_OUT] ?? LEGACY_SAVE_DB;
      map[SIGNED_OUT] = freshName;
    } else {
      map[userId] = `${LEGACY_SAVE_DB}-u-${userId}`;
    }
  }
  try {
    storage.setItem(DBS_KEY, JSON.stringify(map));
    storage.setItem(OWNER_KEY, userId);
  } catch {
    return false;
  }
  return saveOwner(storage) === userId;
}

/** After a sign-out: the signed-out save is played from the next page load. */
export function releaseSave(storage: KeyValueStorage): void {
  try {
    storage.removeItem(OWNER_KEY);
  } catch {
    // storage blocked: the account's save stays open, signed out, which syncs nothing
  }
}
