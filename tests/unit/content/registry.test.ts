import { describe, expect, it } from "vitest";
import {
  buildContentRegistry,
  ContentMissError,
  isContentMiss,
  type ContentRegistry,
  type ContentStore,
} from "@/content/registry";

/**
 * These are **fixture keys and fixture records**, not content records. The task
 * (15-roadmap.md §5 M0) ships the `ContentRegistry` interface and its lookup,
 * never any ability/enemy/upgrade/region/creature data. A fixture record here is
 * a test-local shape used to exercise the generic lookup; it is deliberately not
 * one of `content/*`'s def types.
 */
type FixtureRecord = { readonly id: string; readonly label: string };

function fixtureStore(records: readonly FixtureRecord[]): ContentStore<FixtureRecord> {
  return {
    kind: "fixture",
    get(id: string): FixtureRecord | undefined {
      return records.find((record) => record.id === id);
    },
  };
}

const FIXTURE_RECORD: FixtureRecord = { id: "fx_one", label: "fixture one" };

/**
 * Requirement 3 of the brief, as a compile-checked proof rather than a claim:
 * a stub annotated `ContentRegistry` (no cast, no `any`) satisfies the seam the
 * design injects as `createSim(deps).content` (`02` §2.3, charter §2.6). If the
 * interface widens incompatibly, `tsc --noEmit` fails here. The stub fabricates
 * no content — it is built by the real `buildContentRegistry`.
 */
const compileCheckedStub: ContentRegistry = buildContentRegistry({
  contentVersion: "fixture-1",
  stores: {},
});

describe("content/registry", () => {
  it("resolves a valid key to its typed record", () => {
    const registry = buildContentRegistry({
      contentVersion: "fixture-1",
      stores: { fixture: fixtureStore([FIXTURE_RECORD]) },
    });

    const result = registry.lookup<FixtureRecord>("fixture", "fx_one");

    expect(isContentMiss(result)).toBe(false);
    if (!isContentMiss(result)) {
      expect(result.record).toBe(FIXTURE_RECORD);
    }
  });

  it("reports a miss as a typed error, not a throw and not undefined", () => {
    const registry = buildContentRegistry({
      contentVersion: "fixture-1",
      stores: { fixture: fixtureStore([FIXTURE_RECORD]) },
    });

    const result = registry.lookup<FixtureRecord>("fixture", "fx_missing");

    expect(isContentMiss(result)).toBe(true);
    if (isContentMiss(result)) {
      expect(result.error).toBeInstanceOf(ContentMissError);
      expect(result.error.kind).toBe("fixture");
      expect(result.error.key).toBe("fx_missing");
    }
  });

  it("reports a miss for an unknown kind", () => {
    const registry = buildContentRegistry({ contentVersion: "fixture-1", stores: {} });

    const result = registry.lookup<FixtureRecord>("no_such_kind", "fx_one");

    expect(isContentMiss(result)).toBe(true);
    if (isContentMiss(result)) {
      expect(result.error.kind).toBe("no_such_kind");
      expect(result.error.key).toBe("fx_one");
    }
  });

  it("exposes the content version for the replay hash seed (R-16.8)", () => {
    const registry = buildContentRegistry({
      contentVersion: "fixture-1",
      stores: { fixture: fixtureStore([FIXTURE_RECORD]) },
    });

    expect(registry.contentVersion).toBe("fixture-1");
  });

  it("accepts a compile-checked stub as the injected content seam (requirement 3)", () => {
    expect(compileCheckedStub.contentVersion).toBe("fixture-1");
    expect(isContentMiss(compileCheckedStub.lookup<FixtureRecord>("fixture", "fx_one"))).toBe(true);
  });
});
