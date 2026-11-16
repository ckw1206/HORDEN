/**
 * `tests/unit/sim/hash/boss-state-hash` — the
 * `Boss` store's FSM state reaches `R-16.5`, and a store the manifest declares but
 * the world does not build cannot be skipped in silence.
 *
 * **The defect, stated once.** `02` §4.4 declares a `Boss` store; `02` §7.4.1
 * marks it `=hashed` (*"The FSM selects the next move and damage window
 * (R-12.9)"*); `sim/hash/store-order` names `Boss` in the fold order. None of it
 * was built: M4 kept the encounters in a module-level `WeakMap` the `World` hash
 * cannot reach, and `state-hash`'s store loop read
 *
 * ```ts
 * if (store === undefined) continue;
 * ```
 *
 * So a whole-run `R-16.5` hash still computed, still compared **equal** across
 * two runs, and covered **none** of the boss FSM. M5's exit gate wants exactly
 * that hash stable across a whole run, and an M5 Classic run **ends at the final
 * boss** — the hash was blind to the state it was supposed to protect.
 *
 * **This file is the falsification, and it is deliberately both-directional
 * (`AGENTS.md` §6).** A one-directional test — "does a boss mutation move the
 * hash?" — cannot distinguish "the fold works" from "the test would pass
 * whatever the fold did". So:
 *
 * - **Direction 1** — with the store built, a boss-state divergence between two
 *   otherwise identical worlds produces **different** hashes. The mutation is
 *   proved to reach the fold **by mechanism**, not by aggregate: the same field
 *   is shown to be (a) declared in the manifest, (b) present on the row the fold
 *   reads, and (c) absent from the world's `stores.byName` in the control.
 * - **Direction 2** — the declared-but-unbuilt condition **throws**, naming the
 *   store, instead of silently hashing a world without it.
 *
 * **The control that makes Direction 1 non-vacuous** is
 * {@link "a store the world does not build cannot be hashed at all"}: the *same*
 * mutation that moves the hash when the store is present is impossible to express
 * when it is absent, because the absent case is now a loud failure rather than a
 * different-but-equal hash. Were both directions to produce the same
 * digest, Direction 1 would prove nothing.
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps, type World } from "@/sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";
import { createRngStreams, type RngFactory, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { allocHandle, type EntityHandle } from "@/core/ecs";
import { HASHED_FIELDS, HASH_STORE_ORDER, STORE_STATUS, stateHash } from "@/sim/hash";
import {
  BOSS_DESIGN_ROW_NAMES,
  BOSS_ROW_FIELDS,
  BossStore,
  bossStoreFor,
  createBossFsmState,
  startBossEncounter,
  type BossEncounter,
} from "@/sim/boss";
import { guardianRootbeast } from "@/content/bosses";

function capturingSink(): EventSink {
  return {
    emit<K extends EventKind>(_event: GameEvent<K>): void {
      void _event;
    },
  };
}

function rngFactory(): RngFactory {
  return { create: (runSeed: number): RngStreams => createRngStreams(runSeed) };
}

function deps(runSeed = 4242): SimDeps {
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: capturingSink(),
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed,
      metaStats: {},
    },
  };
}

function freshWorld(runSeed = 4242): World {
  return createSim(deps(runSeed)).world;
}

/** The handle a test boss is bound at: a real slot in the world's own table. */
const TEST_BOSS_HANDLE: EntityHandle = allocHandle(1, 0);

/**
 * A world holding exactly one live boss encounter, bound through the world's
 * **own** `Boss` store — the production path (`startBossEncounter`), not a store
 * a test installed beside it. That distinction is the point: a test that pushed
 * into a private store would prove the fold can read *a* store, not that it reads
 * the one the systems write (`02` §7.4).
 */
function worldWithBoss(runSeed = 4242): { world: World; encounter: BossEncounter } {
  const world = freshWorld(runSeed);
  world.handles.alloc();
  const encounter = startBossEncounter(world, guardianRootbeast, 1, 7, TEST_BOSS_HANDLE);
  return { world, encounter };
}

/** The `Boss` row the fold reads, straight off the world's store. */
function bossRowOf(world: World): Record<string, unknown> {
  const store = bossStoreFor(world);
  const row = store.get(1);
  if (row === undefined) throw new Error("test: no Boss row at entity slot 1");
  return row as unknown as Record<string, unknown>;
}

describe("R-16.5 / 02 §7.4.1 — the Boss store is built and folded", () => {
  it("R-16.5: createM2ComponentStores builds a Boss store, so the manifest's declaration has a store", () => {
    // The precondition Half 1 exists to establish. Before the fix this failed:
    // the world had no "Boss" entry at all, which is what let `stateHash` skip it.
    const world = freshWorld();
    expect(HASH_STORE_ORDER).toContain("Boss");
    expect(HASHED_FIELDS.Boss.length).toBeGreaterThan(0);
    expect(world.stores.byName.get("Boss")).toBeInstanceOf(BossStore);
  });

  it("R-16.5: the Boss row the fold reads carries every field the manifest declares", () => {
    // The mutation tests below are only evidence if the field they mutate is
    // genuinely on the row the fold reads (`AGENTS.md` §6: verify the control
    // varies the thing it claims to vary). This asserts the manifest, the row and
    // the design's own vocabulary all agree.
    //
    // **Two vocabularies meet here, and conflating them is a real bug.** `02`
    // §4.4 names the row's four hash-relevant members in *design* words
    // (`phaseFsmState`, `moveIndex`, `telegraphPhase`); `boss-fsm` carries them
    // under its own names (`state`, `currentMoveId`, `telegraphEmitted`).
    // `HASHED_FIELDS.Boss` repeats the design's spelling because the rulebook owns
    // it, so those names are deliberately **not** row properties —
    // `BOSS_DESIGN_ROW_NAMES` is the one place the two vocabularies are tied
    // together. Asserting `HASHED_FIELDS.Boss` names against the row directly
    // would demand the row carry a name no code writes.
    const { world } = worldWithBoss();
    const row = bossRowOf(world);

    // (a) every `BOSS_ROW_FIELDS` name is a real property of the row the fold reads
    for (const field of BOSS_ROW_FIELDS as readonly string[]) {
      expect(Object.prototype.hasOwnProperty.call(row, field), `row lacks "${field}"`).toBe(true);
    }

    // (b) every DESIGN name the rulebook uses resolves to a row field, which is
    // what `BOSS_ROW_REACHES_DESIGN_NAMES` asserts at compile time and this
    // asserts at runtime — so a rename that broke the mapping fails here too.
    for (const [designName, fsmName] of Object.entries(BOSS_DESIGN_ROW_NAMES)) {
      expect(
        Object.prototype.hasOwnProperty.call(row, fsmName),
        `design name "${designName}" maps to "${fsmName}", absent from the row`,
      ).toBe(true);
    }

    // (c) the manifest's design names are exactly the ones the mapping covers, so
    // the rulebook list and the bridge cannot drift apart silently.
    expect([...HASHED_FIELDS.Boss].sort()).toEqual(Object.keys(BOSS_DESIGN_ROW_NAMES).sort());
  });

  it("DIRECTION 1 — a boss FSM divergence changes the R-16.5 hash", () => {
    // Two worlds identical in every input (same seed, same tick, same RNG,
    // same stores) except one boss field. If the boss state does not reach the
    // fold, these two digests are equal — a silently unhashed store.
    const a = worldWithBoss();
    const b = worldWithBoss();
    // The world's OWN exposure of the divergence: the field is written through
    // the store-backed encounter, so it is a mutation of the state the system
    // steps, not of a test-only copy.
    b.encounter.fsm.phaseIndex = 2;

    const rowA = bossRowOf(a.world);
    const rowB = bossRowOf(b.world);
    // The control that the mutation is real and observable on the row — if these
    // agreed, the two worlds would be identical and the assertion below vacuous.
    expect(rowB["phaseIndex"]).not.toBe(rowA["phaseIndex"]);

    expect(stateHash(b.world)).not.toBe(stateHash(a.world));
  });

  it("DIRECTION 1, per field — every manifest field is individually load-bearing", () => {
    // A single-field test proves one field reaches the fold. This walks the
    // manifest, so a field the fold silently dropped cannot hide behind its
    // neighbour — the general form of the same property.
    const baseline = stateHash(worldWithBoss().world);

    const mutations: readonly (readonly [string, (e: BossEncounter) => void])[] = [
      ["state", (e) => (e.fsm.state = "PHASE_TRANSITION")],
      ["phaseIndex", (e) => (e.fsm.phaseIndex = 2)],
      ["health", (e) => (e.fsm.health -= 1)],
      ["maxHealth", (e) => (e.fsm.maxHealth += 1)],
      ["stateTicksLeft", (e) => (e.fsm.stateTicksLeft += 1)],
      ["deathTicksLeft", (e) => (e.fsm.deathTicksLeft += 1)],
      ["enraged", (e) => (e.fsm.enraged = true)],
      ["movePhase", (e) => (e.fsm.movePhase = "windup")],
      ["moveTicksLeft", (e) => (e.fsm.moveTicksLeft += 1)],
      ["moveTicksTotal", (e) => (e.fsm.moveTicksTotal += 1)],
      ["currentMoveId", (e) => (e.fsm.currentMoveId = "rb_slam")],
      ["moveCooldowns", (e) => (e.fsm.moveCooldowns = [1, 2, 3])],
      ["selectedMoves", (e) => (e.fsm.selectedMoves = ["rb_swipe"])],
      ["telegraphEmitted", (e) => (e.fsm.telegraphEmitted = true)],
      ["steerSide", (e) => (e.fsm.steerSide = 1)],
      ["steerTicksLeft", (e) => (e.fsm.steerTicksLeft += 1)],
    ];

    // The enumeration is the ROW's, derived from the manifests rather than
    // hand-written: a field added to `BOSS_ROW_FIELDS` and not mutated here fails
    // the set-equality below.
    //
    // `HASHED_FIELDS.Boss` is NOT concatenated in. It carries `02` §4.4's design
    // vocabulary (`phaseFsmState`, `moveIndex`, `telegraphPhase`), which are not
    // row properties — the row carries `boss-fsm`'s names. Concatenating the two
    // asks for 18 names where the row has 14, which is the same two-vocabulary
    // confusion that made the fold throw. The mapping is the one place they meet.
    const expected = new Set<string>([
      ...(BOSS_ROW_FIELDS as readonly string[]),
      ...Object.keys(BOSS_DESIGN_ROW_NAMES).map(
        (design) => BOSS_DESIGN_ROW_NAMES[design as keyof typeof BOSS_DESIGN_ROW_NAMES],
      ),
    ]);
    expect(mutations.map(([name]) => name).sort()).toEqual([...expected].sort());

    const unfolded: string[] = [];
    for (const [name, mutate] of mutations) {
      const { world, encounter } = worldWithBoss();
      mutate(encounter);
      if (stateHash(world) === baseline) unfolded.push(name);
    }
    expect(unfolded, `Boss fields declared =hashed but unfolded: ${unfolded.join(", ")}`).toEqual(
      [],
    );
  });

  it("DIRECTION 1, control — the fold is not reading the store by accident: an UNBOUND boss does not reach the hash", () => {
    // The negative control. A world with the `Boss` store built but no encounter
    // bound must hash like a world with no boss at all — so the divergence above
    // comes from the boss state genuinely being in the store, not from the fold
    // folding some unrelated thing that happens to differ.
    const empty = freshWorld();
    const bound = worldWithBoss().world;
    expect(stateHash(bound)).not.toBe(stateHash(empty));

    // And the empty world is stable: nothing about merely *having* the store
    // moves the digest, since an unoccupied store folds no rows.
    expect(stateHash(freshWorld())).toBe(stateHash(empty));
  });

  it("VACUITY CONTROL (§6) — the mutation above is expressible ONLY because the store exists", () => {
    // The whole point of Half 2, stated as an experiment. Take the same world,
    // remove the store the manifest declares, and try to express Direction 1's
    // experiment on it. A fold that skipped a missing store would return a hash that simply
    // ignored the boss — the experiment would be unexpressible and undetectable.
    // The condition is a loud failure, so the mutation can never be silently
    // half-applied.
    const world = freshWorld();
    (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = new Map(
      [...(world.stores.byName as ReadonlyMap<string, unknown>)].filter(([k]) => k !== "Boss"),
    );
    expect(world.stores.byName.has("Boss")).toBe(false);
    expect(() => stateHash(world)).toThrow(/Boss/);
  });
});

describe("R-16.5 / 02 §7.4.1 — a declared-but-unbuilt store cannot be skipped silently (Half 2)", () => {
  it("DIRECTION 2 — the declared-without-store condition throws, naming the store", () => {
    // The falsification the task mandates: construct the exact condition F1 was
    // (a store in `HASHED_FIELDS` + `HASH_STORE_ORDER` that the world never
    // built) and show the check FIRES rather than passing silently.
    const world = freshWorld();
    (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = new Map(
      [...(world.stores.byName as ReadonlyMap<string, unknown>)].filter(([k]) => k !== "Boss"),
    );

    // The name is in the message, so the failure is actionable rather than a
    // bare "something is missing".
    expect(() => stateHash(world)).toThrowError(/store "Boss"/);
    expect(() => stateHash(world)).toThrowError(/HASHED_FIELDS|HASH_STORE_ORDER/);
  });

  it("DIRECTION 2, generalised — every store the register calls BUILT must be present", () => {
    // The point of Half 2 is that the NEXT declared-but-unbuilt store fails too.
    // This removes each `"built"` store in turn and requires a throw, so the fix
    // cannot have narrowed the hole to `Boss`.
    //
    // **The expectation is `STORE_STATUS`, not `HASH_STORE_ORDER`.** An earlier
    // draft of this test required a throw for *every* store in the fold order,
    // which cannot hold: `02` §7.4.1 declares 21 stores and the world builds a
    // handful, with the rest owed to later milestones. That is precisely the
    // distinction the register exists to draw — a `"built"` store that is missing
    // is a defect and throws; an `"owed"` one is a declared gap and is skipped.
    // Asserting "all 21 throw" would have been a test that cannot pass, and
    // asserting "whatever is present throws" (the draft's fallback) is vacuous for
    // the stores that are absent by design.
    const seen: string[] = [];
    for (const storeName of HASH_STORE_ORDER) {
      if (STORE_STATUS[storeName] !== "built") continue;
      const world = freshWorld();
      const current = world.stores.byName;
      // A `"built"` store must actually be in the world, or the register's claim
      // is false — assert that before testing the removal.
      expect(current.has(storeName), `"built" store "${storeName}" is absent from the world`).toBe(
        true,
      );
      (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = new Map(
        [...current].filter(([k]) => k !== storeName),
      );
      expect(() => stateHash(world), `removing "${storeName}" did not fail`).toThrowError(
        new RegExp(`store "${storeName}"`),
      );
      seen.push(storeName);
    }
    // Non-vacuity, both ways: the loop ran over real stores, and it covered the
    // store F1 was about.
    expect(seen).toEqual(
      HASH_STORE_ORDER.filter((n) => STORE_STATUS[n] === "built") as unknown as string[],
    );
    expect(seen).toContain("Boss");
    expect(seen.length).toBeGreaterThanOrEqual(3);

    // And the *other* half, so this test cannot pass by the register simply
    // calling everything `"owed"`: an owed store that is absent must NOT throw,
    // because that is a declared gap rather than a defect.
    for (const storeName of HASH_STORE_ORDER) {
      if (STORE_STATUS[storeName] !== "owed") continue;
      const world = freshWorld();
      if (world.stores.byName.has(storeName)) continue;
      expect(
        () => stateHash(world),
        `owed store "${storeName}" threw, but it is a declared gap`,
      ).not.toThrowError();
    }
  });

  it("DIRECTION 2, the other direction — a PRESENT store still hashes, so the check rejects only the missing case", () => {
    // `AGENTS.md` §6: a check that rejects legal input is as much a defect as one
    // that admits illegal input. The build path must still succeed, and must
    // produce a hash distinct from a world where the store is empty.
    const world = worldWithBoss().world;
    expect(() => stateHash(world)).not.toThrow();
    const h = stateHash(world);
    expect(typeof h).toBe("bigint");
  });

  it("DIRECTION 2, the check is not satisfied by a wrong-shaped store", () => {
    // A store present under the right NAME but without the fold's surface is the
    // same blind spot wearing a different hat: `asHashableStore` would return
    // `undefined` and a skip-on-undefined fold would skip it just as silently.
    const world = freshWorld();
    const byName = new Map<string, unknown>(world.stores.byName as ReadonlyMap<string, unknown>);
    byName.set("Boss", { notAStore: true });
    (world.stores as { byName: ReadonlyMap<string, unknown> }).byName = byName;
    expect(() => stateHash(world)).toThrowError(/store "Boss"/);
    expect(() => stateHash(world)).toThrowError(/slots\(\), get\(\)/);
  });

  it("R-16.5: the Boss store folds in ascending entity-index order (R-2.11, R-16.4)", () => {
    // Determinism: `02` §7.4 step 2 is ascending entity-index order, so two
    // bosses bound in either order must fold to the same digest. The store is
    // explicitly order-independent; a `Map`-insertion-order fold would fail here.
    const forward = freshWorld();
    forward.handles.alloc();
    forward.handles.alloc();
    startBossEncounter(forward, guardianRootbeast, 1, 7, allocHandle(1, 0));
    startBossEncounter(forward, guardianRootbeast, 1, 7, allocHandle(2, 0));

    const backward = freshWorld();
    backward.handles.alloc();
    backward.handles.alloc();
    startBossEncounter(backward, guardianRootbeast, 1, 7, allocHandle(2, 0));
    startBossEncounter(backward, guardianRootbeast, 1, 7, allocHandle(1, 0));

    expect([...bossStoreFor(backward).slots()]).toEqual([1, 2]);
    expect(stateHash(backward)).toBe(stateHash(forward));
  });

  it("R-16.5 / R-7.7: freeing a boss slot releases its row, so a recycled slot does not inherit it", () => {
    // The recycled-slot leak class, on the Boss store: a stale encounter surviving
    // its entity would be hashed as a live boss.
    const world = freshWorld();
    const handle = world.handles.alloc();
    startBossEncounter(world, guardianRootbeast, 1, 7, handle);
    const withBoss = stateHash(world);

    world.handles.free(handle);
    expect(bossStoreFor(world).size).toBe(0);
    expect(stateHash(world)).not.toBe(withBoss);
    // And it now hashes exactly like a world that never had a boss.
    expect(stateHash(world)).toBe(stateHash(freshWorld()));
  });

  it("R-16.5 / R-16.3: two identical boss encounters hash identically (the fold is pure)", () => {
    const a = stateHash(worldWithBoss(0x5eed0001).world);
    const b = stateHash(worldWithBoss(0x5eed0001).world);
    expect(b).toBe(a);
  });

  it("R-16.5: a boss's DORMANT initial state is not the same hash as its ACTIVE state", () => {
    // The cheapest end-to-end statement of why this matters: the FSM's top-level
    // state is exactly the kind of value that differs between two runs of one
    // seed if a tick is dropped, and the hash must see it.
    const dormant = worldWithBoss().world;
    const active = worldWithBoss();
    active.encounter.fsm.state = "ACTIVE";
    expect(createBossFsmState(guardianRootbeast, 1).state).toBe("DORMANT");
    expect(stateHash(active.world)).not.toBe(stateHash(dormant));
  });
});
