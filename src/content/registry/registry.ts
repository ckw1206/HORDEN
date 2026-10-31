/**
 * `content/registry` — the minimal `ContentRegistry` interface and its lookup
 * (10-modules.md §3.1/§3.2, 15-roadmap.md §5 M0). Re-exported by the module
 * barrel `./index.ts` (10-modules.md §4.1: a barrel carries only re-exports).
 *
 * Scope note. M0 ships **the interface and its lookup, not the content**
 * (15-roadmap.md §5 M0, "the single declared exception" to the no-scaffolding
 * rule). No ability/enemy/upgrade/region/creature record is declared here —
 * those are the `content/*` substores, created by the milestone that first needs
 * them. The `content/keys` string-key unions (10-modules.md §3.2, `14` §10's
 * "no switch outside the registry" row) also arrive later; the lookup is keyed
 * by a plain `string` until they do.
 *
 * Design derivation.
 * - `10` §3.1/§3.2 name this module and its exports: `ContentRegistry`,
 *   `buildContentRegistry`, `CONTENT_VERSION` (spec: `02` §2.3, `11`).
 * - `charter` §2.6 and `02` §2.3 inject it as `createSim(deps).content` — a
 *   *versioned, stubbable* seam, so the interface must carry a version and be
 *   satisfiable by a minimal stub without the shipped catalogue.
 * - `11` §6.1 shapes the eventual registry as string-keyed maps of records and
 *   `11` §6.6 makes it read-only after load. Those two properties — keyed and
 *   read-only — are what M0 can honour today without the records.
 * - `10` §11's `ContentReader` is the method-per-record-type view of the same
 *   seam; each of its methods takes a content record type that M0 must not
 *   declare, so it is left to the milestone that first has those types and this
 *   module instead exposes the generic keyed lookup it will specialise.
 *
 * `ContentRegistry` is generic over the record type so the seam compiles today
 * and each substore specialises it later **without changing the interface**.
 */

/**
 * One keyed content collection. `get` returns the typed record or `undefined`;
 * the registry's `lookup` turns that into the typed result below.
 */
export interface ContentStore<TRecord> {
  /** The collection's stable kind key (e.g. `"ability"`); becomes a `content/keys` union member. */
  readonly kind: string;
  /** The record for `id`, or `undefined` when absent. */
  get(id: string): TRecord | undefined;
}

/** A resolved lookup: the record was found. */
export interface ContentFound<TRecord> {
  readonly found: true;
  readonly record: TRecord;
}

/** A lookup miss, carrying a typed error rather than a thrown string or `any`. */
export interface ContentMiss {
  readonly found: false;
  readonly error: ContentMissError;
}

/** The lookup result: a typed record or a typed miss (`14` §10, `11` §6.1). */
export type ContentLookupResult<TRecord> = ContentFound<TRecord> | ContentMiss;

/**
 * A lookup that found no record. This is the "typed miss" of M0's acceptance
 * check — the registry never returns `any` and never throws a bare string.
 */
export class ContentMissError extends Error {
  /** The kind that was looked up. */
  readonly kind: string;
  /** The key that was not found. */
  readonly key: string;

  constructor(kind: string, key: string) {
    super(`content miss: no "${kind}" record with id "${key}"`);
    this.name = "ContentMissError";
    this.kind = kind;
    this.key = key;
  }
}

/** Narrow a lookup result to its miss arm. */
export function isContentMiss<TRecord>(
  result: ContentLookupResult<TRecord>,
): result is ContentMiss {
  return !result.found;
}

/** The frozen, read-only content view injected into `createSim(deps)` (`02` §2.3). */
export interface ContentRegistry {
  /** The validated content fingerprint, folded into the replay hash seed (R-16.8). */
  readonly contentVersion: string;
  /** Look up a record by its collection kind and id, with a typed miss. */
  lookup<TRecord>(kind: string, id: string): ContentLookupResult<TRecord>;
}

/** The input to {@link buildContentRegistry}: the version string and the keyed stores. */
export interface ContentRegistrySource {
  /** The `contentVersion` fingerprint (`11` §7.1, R-16.8). */
  readonly contentVersion: string;
  /** The keyed stores, one per content kind. */
  readonly stores: Readonly<Record<string, ContentStore<unknown>>>;
}

/**
 * Build a `ContentRegistry` from a source. The registry is a pure read view: it
 * holds the stores and resolves lookups, and never mutates them (`11` §6.6).
 * M0 ships no production source — the real `content/*` substores and the
 * fixture sources (`11` §6.5, `02` §10.2) arrive with the milestones that need
 * them.
 */
export function buildContentRegistry(source: ContentRegistrySource): ContentRegistry {
  const { contentVersion, stores } = source;

  return {
    contentVersion,
    lookup<TRecord>(kind: string, id: string): ContentLookupResult<TRecord> {
      const store = stores[kind];
      const record = store?.get(id) as TRecord | undefined;
      if (record === undefined) {
        return { found: false, error: new ContentMissError(kind, id) };
      }
      return { found: true, record };
    },
  };
}
