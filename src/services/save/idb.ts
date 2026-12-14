/**
 * `services/save/idb.ts` — the IndexedDB schema module: the ONLY file in the
 * repository that names the `idb` package (IR-10, `10-modules.md` —
 * `services/save` is the one sanctioned home; `12-save.md` — "It uses
 * `idb` (charter §2.5)"; `12-save.md` — "The `idb`-backed adapter is the
 * only file that imports `idb`"). The dependency-cruiser rule
 * `idb-only-in-save` (`dependency-cruiser.config.cjs`, `idb-only-in-save`)
 * enforces the edge; this file is that edge.
 *
 * The schema is exactly the nine stores of `12-save.md` §3.2
 * (`12-save.md`): `profile` / `profile_backup` (key `"local"`,
 * `12-save.md`), `settings` / `settings_backup` (key `"local"`),
 * `quarantine` (auto-increment, `12-save.md`), `characters` /
 * `characters_backup` (keyed by the character content id, S3.3,
 * `12-save.md`, §3.3.3 `12-save.md`), `history` / `history_backup`
 * (key `"local"`, `12-save.md` §17). S3.2 (`12-save.md`) rejects
 * one-record-per-domain: the record stores are one per record kind, not one
 * store per domain.
 *
 * Record VALUES are opaque strings at this layer (`storage.ts` header carries
 * the representation). This module owns names, version and key
 * configuration only; it parses nothing.
 *
 * DB name. `12` requires that a name exists and
 * is stable — `12-save.md`: "The database name and the object-store names
 * are stable and independent of `contentVersion`; a content change never
 * renames a store" — but never names the database. `"horden-save"` is picked
 * here (smallest reversible, content-version-independent). The version is
 * `12-save.md` §3.2's: version 1 created the seven original stores, version 2
 * adds the two history stores (§17).
 */

import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb";

/* ------------------------------------------------------------------ *
 * schema identity                                                      *
 * ------------------------------------------------------------------ */

/**
 * The database name — see the header: `12`
 * demands name-stability (`12-save.md`) but names no string. Stable and
 * independent of `contentVersion`, per the same line.
 */
export const SAVE_DB_NAME = "horden-save";

/** `12-save.md` §3.2: version 2 adds `history` and `history_backup` (§17). */
export const SAVE_DB_VERSION = 2;

/**
 * The single fixed record key for `profile`, `profile_backup`, `settings`
 * and `settings_backup` (`12-save.md`: "One fixed string key `\"local\"`
 * per store"). MVP is a single local profile; an account-scoped key is the
 * future-sync seam and is NOT built (`12-save.md`, brief §20).
 */
export const SAVE_LOCAL_KEY = "local";

/**
 * `SAVE_QUARANTINE_MAX = 3` — at most three quarantined entries are retained,
 * oldest evicted (`12-save.md`). A debug aid, not a feature; not raised
 * for D8 (§9.6, `12-save.md`).
 */
export const SAVE_QUARANTINE_MAX = 3;

/**
 * The nine stores, exactly as `12-save.md` lists them — order is the
 * table's order. `quarantine` is the one auto-incremented store
 * (`12-save.md`); the eight record stores take out-of-line keys supplied at
 * `put` time (`"local"` for the six fixed stores, `12-save.md`; the
 * character content id for the two `characters*` stores, S3.3.3,
 * `12-save.md`), so they declare no key path.
 */
export const SAVE_STORE_NAMES = [
  "profile",
  "profile_backup",
  "settings",
  "settings_backup",
  "quarantine",
  "characters",
  "characters_backup",
  "history",
  "history_backup",
] as const;

/** The store-name union the whole save layer validates against. */
export type SaveStoreName = (typeof SAVE_STORE_NAMES)[number];

/** Per-store key configuration, one entry per row of the §3.2 table. */
const SAVE_STORE_KEYING: Readonly<Record<SaveStoreName, { readonly autoIncrement: boolean }>> = {
  profile: { autoIncrement: false }, // key "local" (`12-save.md`)
  profile_backup: { autoIncrement: false }, // key "local" (`12-save.md`)
  settings: { autoIncrement: false }, // key "local" (`12-save.md`)
  settings_backup: { autoIncrement: false }, // key "local" (`12-save.md`)
  quarantine: { autoIncrement: true }, // auto-increment (`12-save.md`)
  characters: { autoIncrement: false }, // key = character content id (`12-save.md`)
  characters_backup: { autoIncrement: false }, // key = character content id (`12-save.md`)
  history: { autoIncrement: false }, // key "local" (`12-save.md` §17)
  history_backup: { autoIncrement: false }, // key "local" (`12-save.md` §17)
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
 * The upgrade step creates every store the database does not hold yet, so
 * `0 → 2` creates all nine and `1 → 2` adds the two history stores; it never
 * touches an existing store or record. A database above `SAVE_DB_VERSION`
 * (a newer build wrote it) fails the open loudly with a `VersionError` from
 * IndexedDB itself — which is the correct refusal (`12` §6.4's "newer than
 * the build is refused" argument, `12-save.md`, applied to the storage layer).
 *
 * Laziness note: `12-save.md` says the database is "created lazily on
 * first write" — deferring the first `openSaveDb()` call to the first write
 * (and requesting `navigator.storage.persist()` there, §8.5) is
 * `save-service`'s job (T4). This module is the mechanism; the trigger
 * policy lives above it.
 */
export function openSaveDb(name: string = SAVE_DB_NAME): Promise<IDBPDatabase> {
  return openDB(name, SAVE_DB_VERSION, {
    upgrade(db) {
      for (const name of SAVE_STORE_NAMES) {
        if (db.objectStoreNames.contains(name)) continue;
        db.createObjectStore(name, {
          autoIncrement: SAVE_STORE_KEYING[name].autoIncrement,
        });
      }
    },
  }).then((db) => {
    /* Step-down handler. An `open` at a higher version fires `versionchange`
     * at every still-open connection of the database, and the upgrade
     * transaction starts only once they are closed; a same-version `open`
     * fires nothing and disturbs no connection (IndexedDB 3.0, "Opening a
     * database connection"). Closing here is this build's one response, so
     * our own handle never holds up a legitimate upgrade.
     * The `blocked` side needs no handler: it fires on the open REQUEST of
     * the newer connection, and that request succeeds on its own once the
     * older connections step down.
     * Multi-connection semantics after an upgrade stay under `12` §9.5's
     * last-write-wins (a known limit, not cured here); a foreign writer above
     * this build's version is still refused by the `VersionError` rule in the
     * JSDoc above.
     */
    db.onversionchange = () => db.close();
    return db;
  });
}

/**
 * The wrapped-handle types, re-exported so `storage.ts` (and only it) can
 * name a transaction without importing `idb` itself — keeping
 * `12-save.md`'s "only file that imports `idb`" claim true of the
 * package name in source.
 */
export type { IDBPDatabase, IDBPTransaction };
