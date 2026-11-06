/**
 * `services/save/idb.ts` — the IndexedDB schema module: the ONLY file in the
 * repository that names the `idb` package (IR-10, `10-modules.md:594` —
 * `services/save` is the one sanctioned home; `12-save.md:217` — "It uses
 * `idb` (charter §2.5)"; `12-save.md:1184` — "The `idb`-backed adapter is the
 * only file that imports `idb`"). The dependency-cruiser rule
 * `idb-only-in-save` (`dependency-cruiser.config.cjs`, `idb-only-in-save`)
 * enforces the edge; this file is that edge.
 *
 * The schema is exactly the seven stores of `12-save.md` §3.2
 * (`12-save.md:237-243`): `profile` / `profile_backup` (key `"local"`,
 * `12-save.md:245`), `settings` / `settings_backup` (key `"local"`),
 * `quarantine` (auto-increment, `12-save.md:241`), `characters` /
 * `characters_backup` (keyed by the character content id, S3.3,
 * `12-save.md:251`, §3.3.3 `12-save.md:282`). S3.2 (`12-save.md:229`) rejects
 * one-record-per-domain: the six record stores are `profile`,
 * `profile_backup`, `settings`, `settings_backup`, `characters`,
 * `characters_backup` — not one store per domain.
 *
 * Record VALUES are opaque strings at this layer (`storage.ts` header carries
 * the representation ruling). This module owns names, version and key
 * configuration only; it parses nothing.
 *
 * `[NEW — coordinator ruling]` DB name. `12` requires that a name exists and
 * is stable — `12-save.md:246`: "The database name and the object-store names
 * are stable and independent of `contentVersion`; a content change never
 * renames a store" — but never names the database. `"horden-save"` is picked
 * here (smallest reversible, content-version-independent, flagged for the
 * coordinator). The version is NOT a ruling: `12-save.md:233` pins "A single
 * IndexedDB database, one version, created lazily on first write" — one
 * version means `1`.
 */

import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb";

/* ------------------------------------------------------------------ *
 * schema identity                                                      *
 * ------------------------------------------------------------------ */

/**
 * The database name. `[NEW — coordinator ruling]` — see the header: `12`
 * demands name-stability (`12-save.md:246`) but names no string. Stable and
 * independent of `contentVersion`, per the same line.
 */
export const SAVE_DB_NAME = "horden-save";

/** The one version (`12-save.md:233`). Not a ruling — the doc pins "one version". */
export const SAVE_DB_VERSION = 1;

/**
 * The single fixed record key for `profile`, `profile_backup`, `settings`
 * and `settings_backup` (`12-save.md:245`: "One fixed string key `\"local\"`
 * per store"). MVP is a single local profile; an account-scoped key is the
 * future-sync seam and is NOT built (`12-save.md:245`, brief §20).
 */
export const SAVE_LOCAL_KEY = "local";

/**
 * `SAVE_QUARANTINE_MAX = 3` — at most three quarantined entries are retained,
 * oldest evicted (`12-save.md:247`). A debug aid, not a feature; not raised
 * for D8 (§9.6, `12-save.md:1055`).
 */
export const SAVE_QUARANTINE_MAX = 3;

/**
 * The seven stores, exactly as `12-save.md:237-243` lists them — order is the
 * table's order. `quarantine` is the one auto-incremented store
 * (`12-save.md:241`); the six record stores take out-of-line keys supplied at
 * `put` time (`"local"` for the four fixed stores, `12-save.md:245`; the
 * character content id for the two `characters*` stores, S3.3.3,
 * `12-save.md:282`), so they declare no key path.
 */
export const SAVE_STORE_NAMES = [
  "profile",
  "profile_backup",
  "settings",
  "settings_backup",
  "quarantine",
  "characters",
  "characters_backup",
] as const;

/** The store-name union the whole save layer validates against. */
export type SaveStoreName = (typeof SAVE_STORE_NAMES)[number];

/** Per-store key configuration, one entry per row of the §3.2 table. */
const SAVE_STORE_KEYING: Readonly<Record<SaveStoreName, { readonly autoIncrement: boolean }>> = {
  profile: { autoIncrement: false }, // key "local" (`12-save.md:237`, :245)
  profile_backup: { autoIncrement: false }, // key "local" (`12-save.md:238`)
  settings: { autoIncrement: false }, // key "local" (`12-save.md:239`)
  settings_backup: { autoIncrement: false }, // key "local" (`12-save.md:240`)
  quarantine: { autoIncrement: true }, // auto-increment (`12-save.md:241`)
  characters: { autoIncrement: false }, // key = character content id (`12-save.md:242`)
  characters_backup: { autoIncrement: false }, // key = character content id (`12-save.md:243`)
};

/* ------------------------------------------------------------------ *
 * open / migrate                                                       *
 * ------------------------------------------------------------------ */

/**
 * Open (creating/migrating on first use) the single save database at
 * `SAVE_DB_VERSION`, then hand back the handle. Idempotent: reopening an
 * already-created database runs no upgrade step and preserves every byte;
 * two concurrent opens are ordinary IndexedDB opens — the upgrade runs at
 * most once, for the first connection to establish the version.
 *
 * The upgrade step exists for exactly one transition, `0 → 1`
 * (`12-save.md:233`, "one version"). `oldVersion` above `0` means a
 * foreign writer bumped the database past this build; opening below the
 * stored version then fails loudly with a `VersionError` from IndexedDB
 * itself — which is the correct refusal (`12` §6.4's "newer than the build
 * is refused" argument, `12-save.md:657`, applied to the storage layer).
 *
 * Laziness note: `12-save.md:233` says the database is "created lazily on
 * first write" — deferring the first `openSaveDb()` call to the first write
 * (and requesting `navigator.storage.persist()` there, §8.5) is
 * `save-service`'s job (T4). This module is the mechanism; the trigger
 * policy lives above it.
 */
export function openSaveDb(): Promise<IDBPDatabase> {
  return openDB(SAVE_DB_NAME, SAVE_DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion !== 0) {
        // No 1→2 exists: the doc pins one version (`12-save.md` §3.2's opening
        // note). A DB
        // already at ≥ 1 needs no work; a DB above 1 never reaches this
        // callback (the open itself fails, see the JSDoc).
        return;
      }
      for (const name of SAVE_STORE_NAMES) {
        if (db.objectStoreNames.contains(name)) continue;
        db.createObjectStore(name, {
          autoIncrement: SAVE_STORE_KEYING[name].autoIncrement,
        });
      }
    },
  });
}

/**
 * The wrapped-handle types, re-exported so `storage.ts` (and only it) can
 * name a transaction without importing `idb` itself — keeping
 * `12-save.md:1184`'s "only file that imports `idb`" claim true of the
 * package name in source.
 */
export type { IDBPDatabase, IDBPTransaction };
