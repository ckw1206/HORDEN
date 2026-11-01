/**
 * `content/hazards/constants` — the **L1 declaration site** for the rulebook's
 * hazard and hazard-adjacent world numbers (`AGENTS.md` §1: one declaration site
 * per value). L1.
 *
 * **Why this file exists, and why it is not `content/balance`.**
 * `01-core-rules.md` owns every number below and names each with a stable ID;
 * it names no module path. `07` §6's `HazardDef` **cites** those IDs
 * (`07:330` — *"cites `HAZARD_*_TICK_DAMAGE` (R-2.6)"*) rather than restating
 * them, so a record that carries a `tickDamage` has to read the value from a
 * declaration site somewhere. Three candidate homes existed:
 *
 * 1. **`content/balance`** — the house owner of balance constants. **Not chosen**:
 *    the task that created this module is scoped to `content/hazards/**` and
 *    `content/maps/verdant_wilds/**`, and `content/balance/**` is under a
 *    concurrent writer's lock. Writing there would be an unowned edit to another
 *    worker's file, and would additionally have to extend that module's barrel.
 *    Reported to the coordinator as a **relocation candidate**, not silently
 *    decided: if the owner prefers `content/balance/hazard-constants.ts`, moving
 *    these six exports there is a one-file move plus a barrel line, and no record
 *    changes because every consumer imports them through `@/content/hazards`.
 * 2. **`content/keys`** — the vocabulary module. **Not chosen**: `content/keys`
 *    owns *unions*, never values (`content/keys/index.ts`: *"Keys live here
 *    because this module owns vocabulary; values do not"*), and these are values.
 * 3. **here** — the hazard content module, which is the one module `10` §3.2
 *    assigns `HazardDef` and which every consumer of a hazard number already
 *    imports. This is the same resolution `content/bosses/constants.ts` reached
 *    at M4 for the identical structural problem, and `content/enemies/constants.ts`
 *    before it.
 *
 * **One declaration site per value, and this file is it.** Each constant is named
 * exactly as `01-core-rules.md`'s §"the numbers" table names it, so
 * `grep -rn HAZARD_LAVA_TICK_DAMAGE src/` finds the site and nowhere else, and
 * each carries its `R-*` ID in its doc comment so a reader can diff the value
 * against the rulebook in one step.
 *
 * **Values are the rulebook's and must not be changed** (`AGENTS.md` §4). A
 * number that needs to change changes in `01-core-rules.md`, not here.
 *
 * **Not here.** A constant no record and no consumer reads would be the
 * placeholder scaffolding `AGENTS.md` §5 forbids, so only values with a named
 * consumer are declared: the six `R-2.6` hazard numbers (read by the two MVP
 * `HazardDef` records in `./lava-patch` and `./spike-cluster`), the two
 * `R-13.4`/`R-13.6` region-anchor numbers (read by `content/maps/verdant_wilds`),
 * and the `R-2.3`/`R-2.4`/`R-2.5` arena-geometry numbers (read by the same).
 */

// ---------------------------------------------------------------------------
// `R-2.6` — the MVP hazard model's per-kind numbers.
//
// `07` §6.2's table cites these by name in the *Tick damage* and *Tick interval*
// columns and deliberately does not print the values, so this file is where the
// values live for the content layer. Both MVP hazards tick at the same interval;
// that is a rulebook fact (`R-2.6`), not a coincidence to be factored out — they
// are two independently-owned numbers with equal values, and a future rulebook
// revision that moves one must not move the other.
// ---------------------------------------------------------------------------

/**
 * `R-2.6` — `lava`'s damage per tick. Entered at `07` §6.1's `tickDamage` field
 * on the region-2 lava patches and read by `sim/world/hazards` at tick time.
 */
export const HAZARD_LAVA_TICK_DAMAGE = 8;

/**
 * `R-2.6` — `lava`'s tick cadence in seconds. Converted to ticks at load by
 * `secondsToTicks` (`R-1.1`); content never stores ticks (`11` §4.3).
 */
export const HAZARD_LAVA_TICK_INTERVAL_S = 0.5;

/**
 * `R-2.6` — `spikes`'s damage per tick. Entered at `07` §6.1's `tickDamage` on
 * the region-3 spike clusters.
 */
export const HAZARD_SPIKE_TICK_DAMAGE = 12;

/**
 * `R-2.6` — `spikes`'s tick cadence in seconds. Same value as `lava`'s interval
 * by rule, and deliberately a separate constant: they are separate rulebook
 * numbers and a change to one is not a change to the other.
 */
export const HAZARD_SPIKE_TICK_INTERVAL_S = 0.5;

// ---------------------------------------------------------------------------
// `R-2.3` — the two arena extents.
//
// Before this module the only copy of `ARENA_EXTENT_MAIN`'s *numbers* in `src/`
// was a literal object inside `sim/systems/spawn-system.ts` (`sim/` is L2, so an
// L1 record may not read it — `AGENTS.md` §3's imports are downward-only) plus a
// comment in `sim/spatial/spatial-hash.ts`. Those files record the same seam:
// spawn-system's comment says outright that *"No `ArenaDef` content exists in
// the tree"* and that it wrote the bounds once *"so they are not scattered"*.
//
// This is that missing L1 owner. `sim/systems/spawn-system.ts` becomes a
// **consumer** and should import `ARENA_EXTENT_MAIN_BOUNDS` from here rather than
// keep its literal — that edit is `sim/**`, outside this task's write scope, and
// is reported to the coordinator as the required follow-up rather than made
// here. Until it lands, the value has two sites and `AGENTS.md` §1 is satisfied
// only for the content layer; the report says so plainly rather than claiming
// the duplication is gone.
// ---------------------------------------------------------------------------

/**
 * `R-2.3` — `ARENA_EXTENT_MAIN` is 140 × 140 m centred on origin. Exposed as the
 * rulebook's own metre pair rather than as pre-computed bounds, so a consumer
 * derives `minX = -EXTENT / 2` itself and there is exactly one place the 140 is
 * written.
 */
export const ARENA_EXTENT_MAIN_M = 140;

/**
 * `R-2.3` — `ARENA_EXTENT_BOSS` is 90 × 90 m centred on origin. The final-boss
 * region's footprint; ringed by rim platforms only (`07` §7.3).
 */
export const ARENA_EXTENT_BOSS_M = 90;

/**
 * `R-2.3` — an arena is centred on the origin, so its bounds are symmetric. One
 * constant rather than a `{min,max}` literal per region, because the *centring*
 * is the rule and a region that authored an off-centre arena would be a design
 * change, not a content change.
 */
export const ARENA_CENTER_M = 0;

/**
 * `R-2.4` — `ARENA_WALL_HEIGHT_M`, the hard boundary wall's height in metres.
 *
 * **This is the single declaration site (`AGENTS.md` §1).** The value is declared
 * here because a `content` record's `wallHeightM` field names it and `content`
 * (L1) cannot import upward from `sim` (L2).
 *
 * `sim/combat/collision.ts` and `sim/world/bounds.ts` both previously declared
 * their own copies of this constant — three sites for one rulebook value, which
 * is exactly what §1 forbids. Both are L2 and import downward, so both now
 * **re-export this declaration** rather than restating it. Measured after the
 * fix: `grep -rn 'export const ARENA_WALL_HEIGHT_M = ' src/` returns exactly one
 * line, this one.
 *
 * The earlier note here reported the duplication as an outstanding follow-up. It
 * is resolved; kept as a correction so a reader who saw the old text knows which
 * is current.
 */
export const ARENA_WALL_HEIGHT_M = 6.0;

/**
 * `R-2.5` — `MAX_ELEVATION_M`, the ceiling on any walkable platform top. The
 * region validator holds every authored platform to it (`07` §3.2's second CI
 * check); no record may author a surface above it.
 */
export const MAX_ELEVATION_M = 8.0;

/**
 * `R-2.5` — `MAX_STEP_HEIGHT_M`, the height at or below which the player
 * auto-steps an obstacle without jumping.
 *
 * The obstacle validator uses it as the `blocking`-vs-`step` classifier `07` §5.1
 * fixes: a `step` obstacle is one whose height is `≤ MAX_STEP_HEIGHT_M`, and a
 * `blocking` obstacle is one taller than it (below that height it would
 * auto-step and therefore not block).
 */
export const MAX_STEP_HEIGHT_M = 0.4;

/**
 * `R-3.6` — `JUMP_APEX_HEIGHT_M`. Carried here for one reason: `07` §4.2 makes
 * `JUMP_APEX_HEIGHT_M + MAX_STEP_HEIGHT_M` the height above which a `blocking`
 * obstacle *cannot be crossed at all*, which is what gates a boss arena. The
 * region validator asserts that every blocking obstacle in region 3 is above that
 * sum, because `07` §7.3 requires the sanctum's rim to seal the arena.
 */
export const JUMP_APEX_HEIGHT_M = 1.2;

// ---------------------------------------------------------------------------
// `R-13.4`/`R-13.6` — the two anchor numbers.
//
// These are read by `content/maps/verdant_wilds`' region and map definitions and
// by that module's load-time validator. `07` §9.2 makes the first of them a
// **load-time** obligation (*"Portal spawn is validated at content load"*), which
// is why it has to be readable at L1 at all.
// ---------------------------------------------------------------------------

/**
 * `R-13.4` — `PORTAL_MIN_ENEMY_CLEAR_M`: a portal anchor must be at least this
 * far from **every** spawn anchor. `07` §9.2 makes this a load-time check, and
 * `R-13.4` is the rule the failure names.
 */
export const PORTAL_MIN_ENEMY_CLEAR_M = 10.0;

/**
 * `R-13.6` — `BOSS_TRIGGER_RADIUS_M`: the final boss awakens when the player has
 * passed this distance from region 3's `playerStart`. Authored onto
 * `BossArenaDef.triggerRadiusM` (`07` §2.4).
 */
export const BOSS_TRIGGER_RADIUS_M = 25.0;

/**
 * `R-1.9` — `PORTAL_ACTIVATION_RADIUS_M`: the radius within which the player must
 * stand to charge a portal. Read at L1 because region authoring must know whether
 * a portal anchor sits somewhere a player can physically reach and hold position;
 * `07` §9.2's reachability preconditions are authored against it.
 */
export const PORTAL_ACTIVATION_RADIUS_M = 3.0;

/**
 * `R-7.8` — `PLAYER_DEATH_LOCKOUT_S`: the death-animation window between the
 * player's health reaching 0 and the run entering `RUN_RESULTS`.
 *
 * **Declared here because the tree had no site for it, and reported as such.**
 * `01-core-rules.md:366` owns the value (*"after a `PLAYER_DEATH_LOCKOUT_S = 1.2` s
 * death animation"*) and `01-core-rules.md:963`'s table repeats it against
 * `R-7.8`; before this change `grep -rn 'PLAYER_DEATH_LOCKOUT_S' src/` matched
 * nothing, so the number had **no declaration site in code**. Its first consumer
 * is `sim/session/run-termination`'s `R-7.8` lockout.
 *
 * It sits in this file alongside `R-1.9`'s `PORTAL_ACTIVATION_RADIUS_M` and
 * `R-13.6`'s `BOSS_TRIGGER_RADIUS_M` for the same reason those are here: they are
 * sim-facing durations and distances that content authoring and the region
 * validator also read, and this is their single home. Raised as a concern in this
 * change's report — the eventual home of `R-7.x`'s combat timing constants may be
 * a `content/combat` module, which does not exist.
 *
 * Note the deliberate contrast with `DEATH_DURATION_S = 0.4` (`R-7.6`), which is
 * **not** this value and already lives in `sim/lifecycle`: the lockout is longer
 * than the death clock, and `run-termination` reads both by name so the two
 * cannot be confused for one another.
 */
export const PLAYER_DEATH_LOCKOUT_S = 1.2;
