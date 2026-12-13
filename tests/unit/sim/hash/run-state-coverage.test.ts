/**
 * `tests/unit/sim/hash/run-state-coverage` — the **widened check** for the
 * side-channel defect class (progression, slots and summon state held where the
 * hash cannot see them, or fields added to `RunProgression` and left unfolded).
 *
 * **What the store-level check does not cover.** `hashed-reachability` and the `World`-member
 * enumeration in `state-hash.test.ts` police *stores* and *`World` members*. They
 * said nothing about the **fields of a `World`-resident row**: `RunProgression`
 * (`world.progression`) and `AbilitySlots` (`world.slots`). A field added to either
 * would be a silent hash blind spot. This file closes that gap.
 *
 * **The check, in its strongest available form — a compile error, with a runtime
 * mirror.** `RUN_PROGRESSION_PLACEMENT` and `ABILITY_SLOTS_PLACEMENT`
 * (`sim/hash/hashed-fields`) are each typed
 * `satisfies Record<keyof RunProgression, …>` / `Record<keyof AbilitySlots, …>`, so
 * **omitting a field is a build failure** (the preferred form, `AGENTS.md` §3:
 * construction, not verification). A field declared `hashed: true` cannot then be
 * left unfolded, because `stateHash` walks the same map — classification and
 * folding are one object. This file adds the runtime half: it constructs a real
 * row and asserts every runtime key is classified, and it derives the required
 * mutation set from the manifest so a newly-`hashed` field cannot ship without a
 * mutation proving the digest sees it (a missing entry is a **loud failure**).
 *
 * **Why a test as well as the compile error.** A `satisfies` clause is only as
 * good as the object it is applied to; a runtime enumeration over a real
 * `createRunProgression()` / `createStartingLoadout()` object catches a field that
 * reaches the row through a build path the type check cannot see, and it makes the
 * omission a *named* failure rather than a build error buried in a dependency.
 *
 * Determinism (`14` §3): every world is built from explicit seeded deps; nothing
 * reads a wall clock or an unseeded RNG.
 */

import { resolveChallenge } from "@/content/challenges";
import { describe, expect, it } from "vitest";
import { createSim, type SimDeps, type World } from "@/sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";
import { createRngStreams, type RngFactory, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { createRunProgression, type RunProgression } from "@/sim/progression";
import {
  createAbilityInstance,
  createStartingLoadout,
  PASSIVE_SLOT,
  type AbilitySlots,
} from "@/sim/abilities";
import { cinderBolt } from "@/content/abilities";
import type { StatModifier } from "@/sim/combat";
import {
  ABILITY_SLOTS_PLACEMENT,
  RUN_PROGRESSION_PLACEMENT,
  stateHash,
  type RunProgressionFieldPlacement,
} from "@/sim/hash";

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
    },
  };
}

function freshWorld(runSeed = 4242): World {
  return createSim(deps(runSeed)).world;
}

/** A real slot layout: cinder bolt in active slot 0 and the ultimate slot. */
function realSlots(): AbilitySlots {
  return createStartingLoadout(cinderBolt, cinderBolt);
}

/**
 * The mutations for the hash-relevant `RunProgression` fields, keyed by the
 * manifest key (the field name). Every field `RUN_PROGRESSION_PLACEMENT` marks
 * `hashed` must appear here — the coverage assertion below fails loudly on a gap,
 * so a newly-`hashed` field cannot ship without proof the digest sees it.
 */
const RUN_PROGRESSION_MUTATIONS: Readonly<Record<string, (run: RunProgression) => void>> = {
  level: (run) => {
    run.level += 1;
  },
  xpTotal: (run) => {
    run.xpTotal += 1;
  },
  pendingLevelCount: (run) => {
    run.pendingLevelCount += 1;
  },
  levelUpState: (run) => {
    run.levelUpState = "LU_GRACE";
  },
  graceTicksElapsed: (run) => {
    run.graceTicksElapsed += 1;
  },
  pendingLevelUpSelection: (run) => {
    run.pendingLevelUpSelection = { kind: "skip" };
  },
  appliedCounts: (run) => {
    run.appliedCounts.push({ id: "fix_upgrade", count: 1 });
  },
  appliedSelections: (run) => {
    run.appliedSelections.push(1);
  },
  modifiers: (run) => {
    const modifier: StatModifier = {
      id: 1,
      sourceKind: "runUpgrade",
      sourceId: "fix_upgrade",
      stat: "moveSpeedPct",
      op: "flat",
      value: 1,
    };
    run.modifiers.push(modifier);
  },
  nextModifierId: (run) => {
    run.nextModifierId += 1;
  },
  banished: (run) => {
    run.banished.push("fix_upgrade");
  },
  rerollsRemaining: (run) => {
    run.rerollsRemaining += 1;
  },
  banishesRemaining: (run) => {
    run.banishesRemaining += 1;
  },
  essenceEarned: (run) => {
    run.essenceEarned += 1;
  },
  essenceLedger: (run) => {
    run.essenceLedger[0] = (run.essenceLedger[0] ?? 0) + 1;
  },
  essenceSettled: (run) => {
    run.essenceSettled = !run.essenceSettled;
  },
  // R-1.17: the run's frozen Challenge effects; the field is readonly in the type.
  challenge: (run) => {
    (run as { challenge: RunProgression["challenge"] }).challenge = resolveChallenge("iron_diet");
  },
  // R-22.8: the run's frozen permanent build; folded only when non-empty.
  buildEntries: (run) => {
    run.buildEntries = [{ stat: "damagePct", mode: "pct", value: 0.1 }];
  },
  // R-22.8: the run's frozen heartwood ids; folded only when non-empty.
  heartwoods: (run) => {
    run.heartwoods = ["hair_trigger"];
  },
  // R-22.19: the run's frozen tree tunings; folded only when non-empty.
  tunings: (run) => {
    run.tunings = [{ abilityId: "swiftshot", field: "projectileCountAdd", value: 1 }];
  },
  // R-22.17: the guaranteed signature upgrades; folded only when non-empty.
  guaranteedOffers: (run) => {
    run.guaranteedOffers = ["up_new_umbral_darts"];
  },
  // R-22.17: the spent flag; folded only with a guarantee, so the guarantee is set too.
  guaranteeSpent: (run) => {
    run.guaranteedOffers = ["up_new_umbral_darts"];
    run.guaranteeSpent = true;
  },
  // R-1.21: the gold carry; folded only while the reward multiplier is not 1, so the challenge is
  // set too. The test below isolates the carry on a world that already has the challenge.
  goldRewardRemainder: (run) => {
    (run as { challenge: RunProgression["challenge"] }).challenge = resolveChallenge("brutal");
    run.goldRewardRemainder = 0.5;
  },
  orbs: (run) => {
    run.orbs.push({ value: 1, magnetState: "idle", x: 1, y: 0, z: 0 });
  },
  playerX: (run) => {
    run.playerX += 1;
  },
  playerY: (run) => {
    run.playerY += 1;
  },
  playerZ: (run) => {
    run.playerZ += 1;
  },
  coDown: (run) => {
    run.coDown = [-1, 5];
  },
  coPlayers: (run) => {
    run.coPlayers = [
      {
        playerX: 1,
        playerY: 0,
        playerZ: 0,
        playerVelX: 0,
        playerVelY: 0,
        playerVelZ: 0,
        playerGrounded: true,
        handle: 0,
      },
    ];
  },
  playerVelX: (run) => {
    run.playerVelX += 1;
  },
  playerVelZ: (run) => {
    run.playerVelZ += 1;
  },
  playerVelY: (run) => {
    run.playerVelY += 1;
  },
  playerGrounded: (run) => {
    run.playerGrounded = !run.playerGrounded;
  },
};

/**
 * The mutations for the hash-relevant `AbilitySlots` fields, keyed by the manifest
 * key. Each takes a world whose `slots` is already a real layout (the test installs
 * one before hashing), so the "before" and "after" digests differ only by the
 * mutated field — never by the `null`-layout marker.
 */
const ABILITY_SLOTS_MUTATIONS: Readonly<Record<string, (slots: AbilitySlots) => void>> = {
  active: (slots) => {
    (slots.active as (unknown | null)[])[0] = null;
  },
  passive: (slots) => {
    (slots.passive as (unknown | null)[])[0] = createAbilityInstance(cinderBolt, PASSIVE_SLOT, 1);
  },
  ultimate: (slots) => {
    (slots as { ultimate: unknown | null }).ultimate = null;
  },
};

/** Every `RunProgression` field the manifest classifies `hashed`. */
const REQUIRED_RUN_PROGRESSION_KEYS: readonly string[] = (
  Object.keys(RUN_PROGRESSION_PLACEMENT) as Array<keyof typeof RUN_PROGRESSION_PLACEMENT>
).filter((field) => RUN_PROGRESSION_PLACEMENT[field].hashed);

/** Every `AbilitySlots` field the manifest classifies `hashed`. */
const REQUIRED_ABILITY_SLOTS_KEYS: readonly string[] = (
  Object.keys(ABILITY_SLOTS_PLACEMENT) as Array<keyof typeof ABILITY_SLOTS_PLACEMENT>
).filter((field) => ABILITY_SLOTS_PLACEMENT[field].hashed);

describe("sim/hash: world-resident rows are exhaustively classified", () => {
  it("classifies every RunProgression field, none unclassified — an unclassified field is a blind spot", () => {
    // The `satisfies Record<keyof RunProgression, …>` makes a *new* field a
    // compile error; this runtime check makes the same omission a loud failure, so
    // a field reaching the row through a path the type check cannot see still
    // cannot slip through unreviewed.
    const run = createRunProgression();
    const classified = Object.keys(RUN_PROGRESSION_PLACEMENT);
    for (const field of Object.keys(run)) {
      expect(classified, `${field} has no placement in RUN_PROGRESSION_PLACEMENT`).toContain(field);
    }
    for (const field of classified) {
      expect(Object.keys(run), `${field} is classified but not a RunProgression field`).toContain(
        field,
      );
    }
  });

  it("classifies every AbilitySlots field, none unclassified", () => {
    const slots = realSlots();
    const classified = Object.keys(ABILITY_SLOTS_PLACEMENT);
    for (const field of Object.keys(slots)) {
      expect(classified, `${field} has no placement in ABILITY_SLOTS_PLACEMENT`).toContain(field);
    }
    for (const field of classified) {
      expect(Object.keys(slots), `${field} is classified but not an AbilitySlots field`).toContain(
        field,
      );
    }
  });

  it("every RunProgression field is a decision (hashed or excluded-with-reason)", () => {
    // Non-vacuous: the union's exclusion arm must carry a reason, never an empty
    // string, so a future genuinely-derived field is declared, not hidden.
    for (const field of Object.keys(RUN_PROGRESSION_PLACEMENT)) {
      const placement = RUN_PROGRESSION_PLACEMENT[
        field as keyof typeof RUN_PROGRESSION_PLACEMENT
      ] as RunProgressionFieldPlacement;
      if (!placement.hashed) {
        expect(typeof placement.excluded, `${field}'s exclusion reason`).toBe("string");
        expect(placement.excluded.length).toBeGreaterThan(0);
      }
    }
  });

  it("modifiers/appliedSelections/nextModifierId are classified hashed", () => {
    // The hash must see these. If any were re-classified excluded, this names it.
    expect(RUN_PROGRESSION_PLACEMENT.modifiers.hashed).toBe(true);
    expect(RUN_PROGRESSION_PLACEMENT.appliedSelections.hashed).toBe(true);
    expect(RUN_PROGRESSION_PLACEMENT.nextModifierId.hashed).toBe(true);
  });
});

describe("sim/hash: every field classified =hashed in a world-resident row is folded", () => {
  it("every hashed RunProgression field has a mutation proving the hash sees it", () => {
    const missing = REQUIRED_RUN_PROGRESSION_KEYS.filter(
      (key) => RUN_PROGRESSION_MUTATIONS[key] === undefined,
    );
    expect(
      missing,
      `=hashed RunProgression fields with no mutation: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("every hashed AbilitySlots field has a mutation proving the hash sees it", () => {
    const missing = REQUIRED_ABILITY_SLOTS_KEYS.filter(
      (key) => ABILITY_SLOTS_MUTATIONS[key] === undefined,
    );
    expect(missing, `=hashed AbilitySlots fields with no mutation: ${missing.join(", ")}`).toEqual(
      [],
    );
  });

  it.each(REQUIRED_RUN_PROGRESSION_KEYS)(
    "mutating RunProgression.%s changes the R-16.5 hash",
    (key) => {
      // Two worlds identical in every way except this one field. If the field is
      // unfolded, the two digests are equal and this fails — the hash is blind to
      // a field the manifest claims it sees.
      const base = freshWorld();
      const h0 = stateHash(base);
      RUN_PROGRESSION_MUTATIONS[key]!(base.progression);
      const h1 = stateHash(base);
      expect(
        h1,
        `RunProgression.${key} is classified =hashed but does not change the hash`,
      ).not.toBe(h0);
    },
  );

  it.each(REQUIRED_ABILITY_SLOTS_KEYS)(
    "mutating AbilitySlots.%s changes the R-16.5 hash",
    (key) => {
      const base = freshWorld();
      base.slots = realSlots();
      const h0 = stateHash(base);
      ABILITY_SLOTS_MUTATIONS[key]!(base.slots);
      const h1 = stateHash(base);
      expect(h1, `AbilitySlots.${key} is classified =hashed but does not change the hash`).not.toBe(
        h0,
      );
    },
  );

  it("R-1.21: goldRewardRemainder alone changes the hash of a run whose reward multiplier is not 1", () => {
    const base = freshWorld();
    (base.progression as { challenge: RunProgression["challenge"] }).challenge =
      resolveChallenge("brutal");
    const h0 = stateHash(base);
    base.progression.goldRewardRemainder = 0.5;
    expect(stateHash(base)).not.toBe(h0);
  });

  it("the mutation set covers exactly the hashed classifications, no extras", () => {
    // The other direction (`AGENTS.md` §6): a mutator for a field the manifest
    // does not classify hashed would be a stale artifact.
    expect(Object.keys(RUN_PROGRESSION_MUTATIONS).sort()).toEqual(
      [...REQUIRED_RUN_PROGRESSION_KEYS].sort(),
    );
    expect(Object.keys(ABILITY_SLOTS_MUTATIONS).sort()).toEqual(
      [...REQUIRED_ABILITY_SLOTS_KEYS].sort(),
    );
  });
});
