/**
 * `tests/harness/driving-tape` — a **deterministic, gameplay-shaped input
 * tape** for the headless campaign-driving fixtures (`task-8`, M7.5 Job 1).
 *
 * ## Why this file exists, and why it is a tape and not an AI
 *
 * `M7.5-handoff.md` §1 Job 1 established that no run in this tree reached a
 * terminal `RunResult`, and that the cause was a missing caller, not a bad
 * fixture. The boss-side half of that has since landed in `src/sim/spawn/
 * boss-materialisation.ts` and `src/sim/boss/boss-target-damage.ts`. **What was
 * left was the input side**: the shipped fixtures drive an *identically zero*
 * tape (`classic-run.test.ts:93-95`, deliberately kept as the H1-vs-H2 control
 * at `:306-311`), so the player never moves, never enters a portal radius, and
 * nothing about the combat loop is exercised by input at all.
 *
 * `AGENTS.md` §4 makes a test-owned steering AI the wrong tool here, and
 * `15` §11.3.2 point 2 states the legal shape exactly: *"The keyboard capture it
 * needs is **synthesised into `InputFrame`s** by the same adapter M7 will
 * replace — the harness does not get its own input rules."* So this is an
 * **input tape**, not a bot: it returns an `InputFrame` per `seq`, is driven
 * through the ordinary `stepSimulation(sim, dtTicks, input)` seam, and **never
 * writes sim state** (§11.3.2 point 2: *"It never mutates sim state, and it never
 * adds a shortcut that skips a rule."*).
 *
 * ## The two jobs a campaign input has to do, and why one rule cannot do both
 *
 * A region advances only when the player stands inside
 * `PORTAL_ACTIVATION_RADIUS_M` of a `portalAnchors` entry for 90 contiguous
 * ticks (`sim/stage/portal.ts`), and it only clears if enemies die. Measured in
 * this change, the two naive single-rule tapes each fail for opposite reasons:
 *
 * - **travel-only** parks the player on the anchor and never closes on anything:
 *   the gate boss binds 15–45 m away (`SPAWN_MIN_PLAYER_DIST_M`/`SPAWN_ANCHOR_MAX_M`)
 *   and the player is frozen **21.7 m** from it — outside `cinder_bolt`'s 16 m —
 *   forever;
 * - **fight-only** chases the nearest hostile and so never walks onto a portal,
 *   because with 250 alive something is always within the seek ring; the run
 *   advances no regions at all (measured: pinned at region 1 for 110,000 ticks).
 *
 * So the tape alternates by **tick index**, not by any gameplay decision:
 *
 * ```
 *  seq % CYCLE <  FIGHT_TICKS  ->  close on the nearest hostile
 *  seq % CYCLE >= FIGHT_TICKS  ->  walk onto this region's portal anchor and hold
 * ```
 *
 * Branching on `seq` is what keeps this a tape: the decision is a property of
 * the recording, not of the simulation's state, so the tape cannot read the
 * thing the test asserts (`AGENTS.md` §6 — *"verify your control variable
 * actually varies the thing it claims to vary"* cuts both ways; an oracle that
 * reads the answer is not an input).
 *
 * ## What the tape is permitted to read, and what it is forbidden to read
 *
 * Allowed, and all of it is geometry:
 * - the player's own position (`positionOf`, supplied by the fixture);
 * - the current region's `portalAnchors[0]`, via the production map accessor
 *   (`requireRegion(world.stage.regionId)`) — the same way the fixture already
 *   reads `bossEncountersFor(world)` rather than reaching into stores;
 * - hostile positions, from the broad-phase grid filtered through the `Enemy`
 *   store's `faction`, which is exactly what production's `matchesFilter` does
 *   (`sim/systems/targeting-system.ts:134-139`). **Filtering is not optional**:
 *   the grid holds every entity with a `Transform` row, the player among them,
 *   and an unfiltered nearest-entity rule selects **the player** at distance 0
 *   and parks the tape forever. Measured, and the reason an earlier draft of
 *   this file reported a frozen player position (`px=4.3, pz=-2.7` from tick
 *   6000) while still reporting "no errors".
 *
 * Forbidden, and absent from this file:
 * - `run.outcome`, `run.phase`, `fsm.health`, damage, awards — anything the test
 *   is asserting. **The tape cannot see its own success.**
 * - `world.stage.state` as a *decision input*, for the same reason: `stage.state`
 *   tells the run whether the gate is open, which is part of what is under test.
 *
 * ## Determinism (`AGENTS.md` §4, `R-14.6`, `R-14.8`)
 *
 * Pure function of `seq` plus the sim's own current position. No RNG, no clock,
 * no `Math.random`, no accumulated float state of its own — it holds no `let`
 * that a second run would see differently. The arithmetic is `+ - * /`, `**2`
 * and `Math.abs`; there is **no executed `Math.*` transcendental**, and the
 * radius comparisons are made on squared distances where possible, so nothing
 * here can perturb a gameplay-affecting result. `seq` is the sim's own tick, so
 * two replays of one seed produce byte-identical input.
 */

import type { InputFrame } from "@/core/input";
import type { Sim } from "@/sim";
import { requireRegion } from "@/content/maps/verdant_wilds";

/**
 * Ticks spent closing on the nearest hostile in each cycle.
 *
 * **M7.5 tape re-clock (`docs/evidence/M7.5/TAPE-RECLOCK.md`).** This was
 * 11,800, so in *cycle 1* the first ANCHOR leg began at tick 11,800 — after
 * region 1's wave clock expires (9,901) and after the player's measured death
 * in the unrepaired fixture (6,467). It is now 7,000: the FIGHT/ANCHOR split is
 * anchor-heavy because the measured killer is the *approach pattern* (the
 * player walks the swarm for 11.8k ticks and dies of melee at 6,467 even while
 * its automatic fire kills ~58 enemies). Holding an anchor instead lets the
 * automatic fire kill what comes to it (proven survivable by the SEEKING
 * control tape, 12k ticks alive at 2.29 m). The first ANCHOR leg (7,001–12,000)
 * still straddles the 9,901 spawn inside cycle 1. The branch stays pure
 * `seq % CYCLE` geometry — no sim state is read. The 7,000 also keeps the whole
 * measured death window (ticks ≤ 9,000 in `classic-death-driving`'s fixture)
 * inside FIGHT/hold behaviour that reproduces that file's 6,467 death, whose
 * FIGHT portion (ticks 1–7,000) is bit-identical to the original tape.
 */
export const DRIVE_FIGHT_TICKS = 7000;

/**
 * Ticks spent on the portal anchor each cycle. `PORTAL_CHARGE_TICKS_REQUIRED`
 * is 90, so this is ~55× the charge: the leg must be long enough to (a) walk
 * the ~35 m to the anchor after mid-map FIGHT-leg displacement and (b) hold in
 * the radius while the automatic fire defends the position.
 */
export const DRIVE_ANCHOR_TICKS = 5000;

/** One fight/anchor period. A region's wave clock is 9900 ticks (`R-11.1`). */
export const DRIVE_CYCLE_TICKS = DRIVE_FIGHT_TICKS + DRIVE_ANCHOR_TICKS;

/**
 * How far from the player a hostile is pursued during the fight leg. Set well
 * past `cinder_bolt`'s 16 m so the player actually travels toward contact
 * instead of orbiting a target that is already in range.
 */
export const DRIVE_SEEK_RADIUS_M = 90;

/** Arrival radius on the anchor: inside `PORTAL_ACTIVATION_RADIUS_M = 3.0`. */
export const DRIVE_ANCHOR_ARRIVAL_M = 2.5;

/** Arrival radius when closing on a hostile; small enough to stay in range. */
export const DRIVE_CLOSE_ARRIVAL_M = 3;

/** Broad-phase query half-extent used to gather candidate positions. */
const DRIVE_QUERY_M = 96;

/**
 * The grid is written every tick by `TargetingSystem`/`CollisionSystem` via
 * `rebuildSpatialHash`, but the harness never imports `sim`'s internals, so the
 * one structural cast this file needs is the grid handle itself. It is read-only
 * through `queryRadius`, which is the production broad-phase API.
 */
type GridReader = {
  queryRadius(
    x: number,
    z: number,
    r: number,
    out: { entries: readonly { handle: number; x: number; z: number }[]; length: number },
  ): { entries: readonly { handle: number; x: number; z: number }[]; length: number };
};

/** A `Transform` reader that does not allocate a row object per read. */
type TransformReader = {
  positionOf(index: number): { x: number; z: number } | undefined;
};

/** The `Enemy` store, read for `faction` exactly as `matchesFilter` does. */
type EnemyReader = {
  get(index: number): Record<string, number> | undefined;
};

/**
 * Build the campaign tape.
 *
 * @param positionOf reads the player's current XZ. The fixture supplies this from
 *   `world.progression`, so the tape holds no position of its own.
 * @param sim the live `Sim`, read for the grid, the `Enemy` store and the region.
 */
export function campaignTape(
  positionOf: () => { readonly x: number; readonly z: number },
  sim: Sim,
): { at(seq: number): InputFrame } {
  const world = sim.world;
  const grid = (world as unknown as { spatialHash: GridReader }).spatialHash;
  const enemyStore = world.stores.byName.get("Enemy") as EnemyReader | undefined;
  const transformStore = world.stores.byName.get("Transform") as TransformReader | undefined;

  /**
   * The boss position, read as geometry. The gate's stationary boss is the only
   * entity in a gate arena that never approaches the player, so a tape that only
   * ever chases the nearest moving hostile never enters its range. Reading the
   * boss's `Transform` is a position read; reading `fsm.health` would not be.
   */
  const bossPosition = (): { x: number; z: number } | undefined => {
    const bossStore = world.stores.byName.get("Boss") as { slots(): Iterable<number> } | undefined;
    for (const handle of bossStore?.slots() ?? []) {
      const p = transformStore?.positionOf(handle);
      if (p !== undefined) return { x: p.x, z: p.z };
    }
    return undefined;
  };

  return {
    at(seq: number): InputFrame {
      const here = positionOf();
      const phase = seq % DRIVE_CYCLE_TICKS;

      let tx: number;
      let tz: number;
      let arrive: number;

      if (phase >= DRIVE_FIGHT_TICKS) {
        // Anchor leg: stand in the portal radius and hold. `arrive` is what makes
        // the hold real — without it a diagonal approach would keep nudging and
        // `tickPortal` would zero `portalChargeTicks` on any out-of-radius tick.
        const anchor = requireRegion(world.stage.regionId).portalAnchors[0];
        tx = anchor?.x ?? here.x;
        tz = anchor?.z ?? here.z;
        arrive = DRIVE_ANCHOR_ARRIVAL_M;
      } else {
        // Fight leg: close on the nearest hostile.
        const res = grid.queryRadius(here.x, here.z, DRIVE_QUERY_M, {
          entries: [],
          length: 0,
        } as never);
        let bestSq = Infinity;
        let bx = here.x;
        let bz = here.z;
        for (let i = 0; i < res.length; i += 1) {
          const e = res.entries[i]!;
          // Production's filter: a hostile is a live handle with an `Enemy` row of
          // faction 0. Without this the nearest grid entry is the PLAYER at
          // distance 0, and the tape parks in place forever.
          const row = enemyStore?.get(e.handle);
          if (row === undefined || (row.faction ?? 0) !== 0) continue;
          if (!world.handles.isAlive(e.handle as never)) continue;
          const d = (e.x - here.x) ** 2 + (e.z - here.z) ** 2;
          if (d < bestSq) {
            bestSq = d;
            bx = e.x;
            bz = e.z;
          }
        }

        const seekRadiusSq = DRIVE_SEEK_RADIUS_M ** 2;
        if (bestSq <= seekRadiusSq && bestSq > 0) {
          tx = bx;
          tz = bz;
          arrive = DRIVE_CLOSE_ARRIVAL_M;
        } else {
          // Nothing in the seek ring. A stationary gate boss is the one thing
          // that will not come to the player, so go to it when it exists.
          const boss = bossPosition();
          if (boss !== undefined) {
            tx = boss.x;
            tz = boss.z;
            arrive = DRIVE_CLOSE_ARRIVAL_M;
          } else {
            tx = here.x;
            tz = here.z;
            arrive = 0;
          }
        }
      }

      const dx = tx - here.x;
      const dz = tz - here.z;
      const inside = Math.abs(dx) < arrive && Math.abs(dz) < arrive;
      // Sign per axis, not a world vector: the sim normalises `move`
      // (`movement-system`'s `R-3.3` step), so a sign per axis is the whole
      // instruction. Explicit comparisons keep the output exactly -1/0/1 with
      // no `-0` and no `NaN` case, and no `Math.sign` call.
      return {
        move: { x: inside ? 0 : dx > 0 ? 1 : -1, y: inside ? 0 : dz > 0 ? 1 : -1 },
        aimYaw: 0,
        aimPitch: 0,
        buttons: 0,
        pressed: 0,
        seq,
      };
    },
  };
}
