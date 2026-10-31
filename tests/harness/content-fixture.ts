/**
 * `tests/harness/content-fixture` — the `FixtureSpec` stub-registry builder and
 * the real-registry loader (14-testing.md §3, "Content fixture vs real loader";
 * `02` §10.2; R-10.14, R-16.8).
 *
 * Stub mode: a test declares **exactly** the records it needs — one creature,
 * one ability, one enemy, one upgrade (`02` §10.2) — and gets a real
 * `ContentRegistry` over them with a fixed version string. Unit tests use this
 * so they never depend on balance values.
 *
 * Real mode: `loadRealRegistry()` returns the shipped `content/` registry with
 * its real version string folded into the hash seed (R-16.8). At M0 the
 * `content/*` substores declare no records (`15-roadmap.md` §5 M0), so this
 * function **throws** rather than returning an empty registry that would look
 * real but resolve nothing. Fabricating that would be fake functionality
 * (AGENTS.md §5); the honest shell is a clear, typed refusal that M1 replaces.
 */

import { buildContentRegistry, type ContentRegistry, type ContentStore } from "@/content/registry";

/**
 * The fixed version string for every stub registry. A test asserts a replay
 * hash against this value, so it must be a constant, never a generated
 * fingerprint (a generated one would make the hash depend on wall-clock or
 * random state, violating binding rule 1 and 2, 14 §3).
 */
export const FIX_VERSION = "fixture-v0";

/** Build a keyed `ContentStore` over a fixed record map. */
function storeOf<TRecord>(
  kind: string,
  records: Readonly<Record<string, TRecord>>,
): ContentStore<unknown> {
  return {
    kind,
    get: (id: string) => records[id] as unknown,
  };
}

/**
 * A `FixtureSpec` collects the records a test needs, by content kind, then
 * builds the frozen registry with {@link FixtureSpec.build}.
 */
export interface FixtureSpec {
  /** Declare a creature record (`content/creature`). */
  creature(id: string, record: unknown): FixtureSpec;
  /** Declare an ability record (`content/ability`). */
  ability(id: string, record: unknown): FixtureSpec;
  /** Declare an enemy-archetype record (`content/enemy`). */
  enemy(id: string, record: unknown): FixtureSpec;
  /** Declare an upgrade record (`content/upgrade`). */
  upgrade(id: string, record: unknown): FixtureSpec;
  /** Build the read-only registry over everything declared. */
  build(): ContentRegistry;
}

/** Create an empty {@link FixtureSpec}. */
export function createFixtureSpec(): FixtureSpec {
  const byKind = new Map<string, Record<string, unknown>>();

  const declare =
    (kind: string) =>
    (id: string, record: unknown): FixtureSpec => {
      const existing = byKind.get(kind) ?? {};
      byKind.set(kind, { ...existing, [id]: record });
      return spec;
    };

  const spec: FixtureSpec = {
    creature: declare("creature"),
    ability: declare("ability"),
    enemy: declare("enemy"),
    upgrade: declare("upgrade"),
    build(): ContentRegistry {
      const stores: Record<string, ContentStore<unknown>> = {};
      for (const [kind, records] of byKind) {
        stores[kind] = storeOf(kind, records);
      }
      return buildContentRegistry({ contentVersion: FIX_VERSION, stores });
    },
  };

  return spec;
}

/**
 * Load the shipped `content/` registry. **Not available at M0**: the content
 * substores hold no records yet, so this throws instead of returning a registry
 * that appears real. M1 replaces the body with the load of the real registry
 * (`02` §10.2, `11` §6.1).
 */
export function loadRealRegistry(): ContentRegistry {
  throw new Error(
    "loadRealRegistry: no shipped content exists yet (15-roadmap.md §5 M0). " +
      "The real content/ substores land with the milestone that first needs them; " +
      "use createFixtureSpec() for a stub registry until then.",
  );
}
