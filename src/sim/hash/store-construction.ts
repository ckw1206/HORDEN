/**
 * `sim/hash/store-construction` — **which `HASH_STORE_ORDER` stores a world is
 * required to build, and which are a named, checked gap.**
 *
 * **The defect this closes (M5-T8, inherited finding F1 — the structural half).**
 * `state-hash`'s store loop once read
 *
 * ```ts
 * if (store === undefined) continue;
 * ```
 *
 * and that single line was the defect. `02` §7.4.1 declares **21 of 21** stores
 * with an explicit decision and marks 19 of them `=hashed`; `HASH_STORE_ORDER`
 * names all 21. But `createM2ComponentStores` built only the stores the M1–M4
 * systems happened to need — `Health`, `Projectile`, `StatusEffects`, `Summon` —
 * so the fold **silently covered 4 of its 21 declared entries**, and nothing
 * failed. A whole-run `R-16.5` hash still computed, still compared equal across
 * two runs, and covered a quarter of its declared domain. `Boss` was the
 * instance that M5's gate happened to expose; the defect was the silent
 * `continue`, and it was covering seventeen stores, not one.
 *
 * **Why a register rather than "build them all".** Most of the missing stores
 * (`Transform`, `Enemy`, `Player`, `Movement`, …) belong to entity systems that
 * **do not exist yet** — building them here would be implementing later
 * milestones' ECS early (`AGENTS.md` §5) and would create stores with no writer.
 * `02` §7.4.1 already anticipates exactly this situation and prescribes the
 * shape: its closing note calls the `=hashed` set *"the rule for every
 * milestone"*, records which stores the fold actually reads, and requires that a
 * store's absence be *"a named, checked gap … asserted by
 * `tests/determinism/combat-state-hash.test.ts`, so it cannot widen unnoticed"*.
 *
 * **So this file is that named, checked gap, made exhaustive.** Every entry of
 * `HASH_STORE_ORDER` is either:
 *
 * - **`built`** — the world must construct it. `stateHash` **throws** if it is
 *   absent or malformed. This is the loud half: F1's defect class — a store
 *   declared hashed, *expected to exist*, and silently missing — cannot recur.
 * - **`owed`** — declared `=hashed` by `02` §7.4.1 and **not yet built**, because
 *   the system that would populate it lands in a later milestone. The store is
 *   **skipped deliberately and visibly**, and `OWED_STORES` names the milestone
 *   that owes it. This is the honest partial state (`AGENTS.md` §5): not a
 *   silent skip, a declared one.
 *
 * **The register cannot drift.** `satisfies Record<StoreName, StoreStatus>` makes
 * a newly declared `StoreName` a **compile error** until it is classified here,
 * so the set can never widen unnoticed — the same mechanism `HASHED_FIELDS`'
 * `satisfies` and `WORLD_FIELD_PLACEMENT` already use. And
 * `tests/determinism/store-construction.test.ts` asserts both directions: a
 * `built` store that is missing throws, and an `owed` store that is missing is
 * skipped without throwing — so neither half can be satisfied by accident.
 *
 * **Moving a store from `owed` to `built` is the whole migration.** Build the
 * store, add it to `createM2ComponentStores`, flip its entry here, delete its
 * row from `OWED_STORES`' expectation in the test. No other file changes, and the
 * fold begins covering it the moment it exists (`02` line 745: "no component
 * store is invisible to the hash").
 */

import type { StoreName } from "@/sim/ecs";

/**
 * What a world must do about one `HASH_STORE_ORDER` entry.
 *
 * - `"built"` — the world constructs it; `stateHash` throws if it cannot fold it.
 * - `"owed"` — declared `=hashed` by `02` §7.4.1 but not yet built; skipped
 *   deliberately, with the owing milestone named in {@link OWED_STORES}.
 */
export type StoreStatus = "built" | "owed";

/**
 * The classification, exhaustive over `StoreName`.
 *
 * **Every `"built"` entry is a claim that `createM2ComponentStores` constructs
 * it** — asserted by `tests/determinism/store-construction.test.ts`, which builds
 * a real world and checks the claim, so this table cannot assert a store the
 * world does not actually have.
 */
export const STORE_STATUS = {
  // --- built: the world constructs these AND the fold can read them ---------
  // `Health` and `Summon` expose the `{ slots(), get() }` pair the fold reads
  // (`02` §7.4, `sim/hash/state-hash`). These are the stores whose absence must
  // be a loud failure.
  Health: "built",
  Summon: "built",
  // M5-T8 (F1), half 1: the `Boss` store. `02` §7.4.1 marks it `=hashed` — "the
  // FSM selects the next move and damage window (R-12.9)" — and M4 kept the
  // encounters in a module-level `WeakMap` the `World` hash could not reach, so
  // the fold covered none of the boss FSM while M5's gate requires a whole-run
  // hash over a run that ends at the final boss.
  Boss: "built",
  // M6 B2: the `Enemy` store. `02` §4.4 declares it SoA and §7.4.1 marks it
  // `=hashed` ("All four are read by AI, targeting and cull on future ticks").
  // The spawn drain (`sim/spawn/spawn-drain`) is its writer, so the row moves
  // from owed to built by the register's own rule: build the store, add it to
  // `createM2ComponentStores`, flip this entry, delete the `OWED_STORES` row.
  Enemy: "built",
  // M6-CAPABILITY: the `Player` store. `02` §4.4 declares it SoA and §7.4.1
  // marks it `=hashed` ("Player controller/dash state"), and `HASHED_FIELDS.Player`
  // already named its four fields — but no store existed and no writer existed
  // either, so the row read `owed` with "entity system — no writer yet". The
  // player-entity bootstrap (`sim/player/player-entity`) is that writer, so the
  // row moves by the register's own rule: build the store, add it to
  // `createM2ComponentStores`, flip this entry, delete the `OWED_STORES` row.
  Player: "built",
  // task-15 Seam 1: the `Transform` store. `02` §4.4 declares it SoA and §7.4.1
  // marks it `=hashed` ("`pos`, `rotY`" — *"Drives movement, collision and
  // targeting; `prevPos`/`prevRotY` are interpolation-only (R-2.12)"*), and
  // `HASHED_FIELDS.Transform` already named `["pos","rotY"]`. No store existed, so
  // this row read `owed` with "entity system — no writer yet" — and
  // `enemy-movement-system.ts:239` returns early without it. The spawn drain and
  // the player bootstrap are the writers, so the row moves by the register's own
  // rule: build the store, add it to `createM2ComponentStores`, flip this entry,
  // delete the `OWED_STORES` row.
  //
  // **Seam 1 of three, and not sufficient alone.** Building this store does not by
  // itself create an AI record: `attachEnemy` still has no production caller, so a
  // live world yields 0 AI records with 10 live enemies even with this store
  // present. That counterfactual is recorded in `M6-CLOSURE-DECISION.md` §3.1, and
  // it is why the seams are ordered.
  Transform: "built",

  // --- owed: declared =hashed by `02` §7.4.1, not foldable today -------------
  // Each is a real, named gap. `OWED_STORES` below records why and who owes it.

  // `02` §7.4.1's M2.5 closing note names these two explicitly: the stores are
  // BUILT and published in `world.stores.byName`, but they expose no
  // `{ slots(), get() }` pair, so `asHashableStore` returns `undefined` and the
  // fold cannot read them. The note's words: *"`Projectile` and `StatusEffects`
  // are still declared `=hashed` above and **remain owed**, not cancelled: their
  // absence from the fold is a named, checked gap"*, and the reason is
  // mechanical — `Projectile`'s `pos`/`vel` are `Vec3` objects read from a `Pool`
  // with no index read, and `StatusEffects` rows are inline instance arrays.
  Projectile: "owed",
  StatusEffects: "owed",

  Velocity: "owed",
  Target: "built",
  Movement: "owed",
  AbilityInstance: "owed",
  Lifetime: "owed",
  ExperiencePickup: "owed",
  Invulnerability: "owed",
  KnockbackState: "owed",
  HazardVolume: "owed",
  Portal: "owed",
  RewardTag: "owed",

  // `02` §7.4.1's explicit **No** decisions: hashed? No. Skipped by the
  // manifest's empty field list; no store object is required.
  RenderReference: "owed",
  SpawnAnchorRef: "owed",
} as const satisfies Record<StoreName, StoreStatus>;

/** The `StoreName` union this register classifies. Exhaustive, by `satisfies`. */
export type ClassifiedStoreName = keyof typeof STORE_STATUS;

/**
 * Why each `owed` store is owed, and which milestone builds it — the "named"
 * half of `02` §7.4.1's *"named, checked gap"*.
 *
 * The milestone attribution follows `15-roadmap.md`'s phase order and is a
 * **report**, not an authority: if a store's owning system has already landed by
 * the time this is read, the entry is stale and the store should move to
 * `"built"`. `tests/determinism/store-construction.test.ts` asserts that every
 * `"owed"` entry appears here and vice versa, so the two tables cannot disagree.
 */
export const OWED_STORES: Readonly<Record<string, string>> = {
  // `02` §7.4.1's M2.5 closing note names these two as owed on purpose: built,
  // published, but not foldable without a slot-indexed accessor.
  Projectile:
    "`02` §7.4.1 M2.5 note: built but exposes no {slots(),get()} — pos/vel are Vec3 from a Pool",
  StatusEffects:
    "`02` §7.4.1 M2.5 note: built but exposes no {slots(),get()} — rows are inline instance arrays",

  // M5 builds `sim/world`, `sim/stage`, `sim/session` — the arena and the run's
  // progression. These two are written by M5's own modules; they are owed here
  // because the store objects are not yet constructed, and M5 flips them when
  // those land.
  Portal: "M5 (`sim/stage/portal` writes `chargeTicks`; R-13.4)",
  HazardVolume: "M5 (`sim/world/hazards` writes `tickTimer`; R-2.6)",

  // Entity/movement stores — the system that would populate them does not exist.
  // `R-11.14`'s concurrency counter is still the documented `0` for this reason
  // (M5-KICKOFF §6A F2).
  //
  // `Transform` is no longer here: task-15 Seam 1 built it (see the `built` entry
  // above), so its row moved out of this table by the register's own rule.
  Velocity: "entity system — no writer yet",
  Movement: "entity system — no writer yet",
  Target: "targeting pass writes it (order 600); sim/abilities fills sim.targetRequests — M7",
  AbilityInstance: "ability instance store — not yet built",
  Lifetime: "entity system — no writer yet",
  ExperiencePickup: "pickup store — not yet built",
  Invulnerability: "entity system — no writer yet",
  KnockbackState: "entity system — no writer yet",
  RewardTag: "reward store — not yet built",

  // `02` §7.4.1's explicit No decisions — no store object is required.
  RenderReference: "`02` §7.4.1: hashed? No — render-only bridge (charter §2.3)",
  SpawnAnchorRef: "`02` §7.4.1: hashed? No — derived, recomputed on use",
};

/**
 * The `HASH_STORE_ORDER` entries a world **must** build, in fold order.
 * `stateHash` throws for any of these it cannot fold.
 */
export function requiredStores(order: readonly StoreName[]): StoreName[] {
  return order.filter((name) => STORE_STATUS[name] === "built");
}

/**
 * The `HASH_STORE_ORDER` entries that are declared `=hashed` but not yet built,
 * in fold order. The fold skips these **deliberately**; `OWED_STORES` says why.
 */
export function owedStores(order: readonly StoreName[]): StoreName[] {
  return order.filter((name) => STORE_STATUS[name] === "owed");
}
