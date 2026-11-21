/**
 * `tests/unit/sim/hash/design-transcription` — the check that makes the
 * **design documents themselves** the machine-read reference for the hash field
 * lists (review, H-1, High; `AGENTS.md` §1, §6).
 *
 * **The defect.** The guard lineage is
 * `design doc → DESIGN_* transcription → HASHED_FIELDS/WORLD_FIELD_PLACEMENT →
 * the fold`, and the first link was unchecked. The `DESIGN_*` literals in
 * `hashed-coverage.test.ts` are hand-typed from the design; three edits — drop
 * `regen` from the manifest, drop it from the transcription too, delete its
 * mutator, regenerate the tape — left every gate green with a design-mandated
 * hash input unfolded (`02` §7.4.1 `Health` → "**Yes** — all fields", and §4.4
 * names `regen`). A transcription edited by the party it transcribes is a second
 * copy, not an independent reference.
 *
 * **The fix.** This file reads `docs/design/02-simulation.md` and
 * `docs/design/01-core-rules.md` **from disk** through
 * `design-hash-transcription.ts`, parses the three checkable lists, and asserts
 * the manifest agrees with what the design actually says. The reference is not
 * authored by the party being checked, so the reproduced attack is now RED.
 *
 * **Non-vacuity is asserted, not assumed** (`AGENTS.md` §6). A parser that
 * extracts nothing and asserts nothing passes trivially, so the tests below
 * assert the **count** of entries the parser actually extracted — 21 §4.4 store
 * rows, 21 §7.4.1 decisions, five streams in each of the two places — and fail if
 * a count collapses to zero.
 */

import { describe, expect, it } from "vitest";
import { HASHED_FIELDS, WORLD_FIELD_PLACEMENT } from "@/sim/hash";
import {
  parseDesignHashedStores,
  parseR165StreamList,
  parseRunSubfields,
  parseStepFiveStreams,
  parseStoreFieldDeclarations,
  parseWorldMembers,
  readDesignDoc,
} from "./design-hash-transcription";

const SIM_DOC = readDesignDoc("02-simulation.md");
const CORE_DOC = readDesignDoc("01-core-rules.md");

const MANIFEST_STORES = Object.keys(HASHED_FIELDS).sort();

/**
 * The five gameplay streams, from `WORLD_FIELD_PLACEMENT.rng.paths` — the fold's
 * actual input. Derived from the manifest so the comparison is
 * design-vs-manifest, never design-vs-hand-typed-literal.
 */
const MANIFEST_RNG_STREAMS = WORLD_FIELD_PLACEMENT.rng.paths.map((path) => path[path.length - 1]!);

describe("design transcription: 02 §4.4 field declarations are parsed (non-vacuous)", () => {
  it("extracts the 21 §4.4 store rows, and Health names regen", () => {
    const declarations = parseStoreFieldDeclarations(SIM_DOC);
    // The count assertion is the anti-vacuity guard: a regex that matched nothing
    // would make every downstream comparison trivially pass.
    expect(declarations.size, "02 §4.4 must declare 21 stores").toBe(21);
    expect(declarations.get("Health"), "02 §4.4 must name regen in Health").toContain("regen");
  });
});

describe("design transcription: 02 §7.4.1 agrees with HASHED_FIELDS (H-1)", () => {
  it("parses every §7.4.1 row without an unresolved cell", () => {
    const { stores, unresolved } = parseDesignHashedStores(SIM_DOC);
    // A cell the reader cannot resolve must fail loudly — silently dropping it
    // would mean the store is not checked at all.
    expect(unresolved, `unresolved §7.4.1 rows: ${JSON.stringify(unresolved)}`).toEqual([]);
    expect(stores.size, "02 §7.4.1 must decide 21 stores").toBe(21);
  });

  it("every store's =hashed field set equals the design's §7.4.1 decision", () => {
    const { stores } = parseDesignHashedStores(SIM_DOC);
    // **The direction that catches the reproduced attack.** `02` §7.4.1 marks
    // `Health` hashed "all fields", and §4.4 declares `regen`; so the design's
    // parsed set still names `regen` after it is dropped from the manifest, and
    // this comparison fails. A set derived from the manifest could not do this.
    for (const store of MANIFEST_STORES) {
      const expected = stores.get(store);
      expect(expected, `${store} has no §7.4.1 row`).toBeDefined();
      expect(
        [...HASHED_FIELDS[store as keyof typeof HASHED_FIELDS]].sort(),
        `${store}'s manifest fields diverge from 02 §7.4.1`,
      ).toEqual([...expected!].sort());
    }
  });

  it("the design's §7.4.1 rows name exactly the manifest's 21 stores, no extras", () => {
    // The other direction (`AGENTS.md` §6): a design row with no manifest store is
    // a stale decision, and a manifest store with no design row is unclassifiable.
    const { stores } = parseDesignHashedStores(SIM_DOC);
    expect([...stores.keys()].sort()).toEqual(MANIFEST_STORES);
  });
});

describe("design transcription: the RNG stream list (H-1, G-H1)", () => {
  it("R-16.5's index range yields the seven gameplay streams, STREAM_COSMETIC excluded", () => {
    const streams = parseR165StreamList(CORE_DOC);
    // Anti-vacuity: a reworded R-16.5 sentence yields null, not an empty list.
    expect(streams, "R-16.5's index range could not be parsed").not.toBeNull();
    expect(streams!.length, "R-16.5 must name seven gameplay streams").toBe(7);
    expect(streams).toEqual([
      "STREAM_SIM",
      "STREAM_COMBAT",
      "STREAM_LOOT",
      "STREAM_CHOICE",
      "STREAM_EVENT",
      "STREAM_GEAR",
      "STREAM_FIND",
    ]);
    expect(streams, "STREAM_COSMETIC must be excluded (R-16.5, R-16.1)").not.toContain(
      "STREAM_COSMETIC",
    );
  });

  it("02 §7.4 step 5 names the same seven streams, in order", () => {
    const streams = parseStepFiveStreams(SIM_DOC);
    expect(streams, "02 §7.4 step 5 could not be parsed").not.toBeNull();
    expect(streams!.length, "step 5 must name seven streams").toBe(7);
    expect(streams).toEqual([
      "STREAM_SIM",
      "STREAM_COMBAT",
      "STREAM_LOOT",
      "STREAM_CHOICE",
      "STREAM_EVENT",
      "STREAM_GEAR",
      "STREAM_FIND",
    ]);
  });

  it("WORLD_FIELD_PLACEMENT.rng folds exactly the design's seven streams, in the design's order", () => {
    // The design on both sides — `R-16.5` (via `R-16.1`) and `02` §7.4 step 5 —
    // must equal the manifest. Drop `["STREAM_CHOICE"]` and this fails, because
    // the design still names it.
    const r165 = parseR165StreamList(CORE_DOC);
    const step5 = parseStepFiveStreams(SIM_DOC);
    expect([...MANIFEST_RNG_STREAMS].sort()).toEqual([...r165!].sort());
    expect([...MANIFEST_RNG_STREAMS].sort()).toEqual([...step5!].sort());
    // The fold order is the design's order, not just its set (02 §7.4 step 5).
    expect(MANIFEST_RNG_STREAMS).toEqual(step5);
  });
});

describe("design transcription: 02 §2.2 World members (F-I1)", () => {
  it("extracts exactly the twenty-two §2.2 rows (non-vacuous)", () => {
    const rows = parseWorldMembers(SIM_DOC);
    // Anti-vacuity: a regex that matched no §2.2 row would make the comparison
    // below trivially pass. This asserts the parser found the declared members, so a zero-match parser fails.
    expect(rows, "02 §2.2 heading could not be parsed").not.toBeNull();
    expect(rows!.length, "02 §2.2 must declare 22 World members").toBe(22);
    expect(rows!.map((row) => row.field)).toContain("tick");
  });

  it("WORLD_FIELD_PLACEMENT classifies exactly the design's §2.2 members", () => {
    const design = (parseWorldMembers(SIM_DOC) ?? []).map((row) => row.field).sort();
    // The check fails when the manifest disagrees with the design — a manifest
    // key not in §2.2 (e.g. `probeTop`) or a dropped §2.2 member —
    // and passes on the correct tree.
    expect([...Object.keys(WORLD_FIELD_PLACEMENT)].sort()).toEqual(design);
  });
});

describe("design transcription: 02 §7.4 step 3 run sub-fields (F-I1)", () => {
  it("extracts the four step-3 run sub-fields (non-vacuous)", () => {
    const fields = parseRunSubfields(SIM_DOC);
    expect(fields, "02 §7.4 step 3 could not be parsed").not.toBeNull();
    expect(fields!.sort()).toEqual(["outcome", "phase", "regionIndex", "runTimeS"]);
  });

  it("WORLD_FIELD_PLACEMENT.run.paths matches the design's step-3 list", () => {
    const design = parseRunSubfields(SIM_DOC)!;
    const paths = WORLD_FIELD_PLACEMENT.run.paths.map((path) => path[path.length - 1]!);
    expect([...paths].sort()).toEqual([...design].sort());
  });
});

describe("design transcription: the parsers see digit/underscore names", () => {
  // The parsers matched only `[A-Za-z]+`, so a design store or `World` member
  // named with a digit or underscore was invisible to a mechanism whose whole job
  // is completeness. Latent today (no such name exists), so this pins the widened
  // shape against synthetic documents rather than waiting for the defect.
  it("R-16.5: a store name with a digit or underscore is parsed", () => {
    const doc = [
      "### 4.4 Store rows",
      "| `Store1` (a, b) | **SoA** | x |",
      "| `snake_case` (c) | **AoS** | y |",
    ].join("\n");
    const declarations = parseStoreFieldDeclarations(doc);
    expect([...declarations.keys()].sort()).toEqual(["Store1", "snake_case"]);
    expect(declarations.get("Store1")).toEqual(["a", "b"]);
  });

  it("R-16.5: a World member name with a digit or underscore is parsed", () => {
    const doc = [
      "### 2.2 World members",
      "| `member2` | `u32` | counter |",
      "| `snake_member` | `u32` | counter |",
    ].join("\n");
    const members = parseWorldMembers(doc);
    expect(members).not.toBeNull();
    expect(members!.map((row) => row.field).sort()).toEqual(["member2", "snake_member"]);
  });
});
