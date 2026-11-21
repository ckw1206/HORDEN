/**
 * `sim/combat/health` — the health model, regen, shields, healing, invulnerability
 * and the death clock (`03-combat.md` §10, `10-modules.md` §3.1's
 * `sim/combat`; `R-7.1`–`R-7.7`, `R-7.10`).
 *
 * **What this module owns.** One component's worth of damageable state —
 * `{ health, maxHealth, shield, shieldMax }` (`R-7.1`) plus the per-entity
 * scalars the rules attach to it (`healthRegenPerSecond` `R-7.2`,
 * `invulnerableUntilTick` `R-7.5`, `dyingUntilTick` `R-7.6`) — and the small
 * closed set of mutation entry points `03` §10 names. **No system writes `health`
 * or `shield` directly** (`03` §10): every mutation goes through a function here,
 * which is what keeps `R-7.1`'s `≥ 0` invariant and `R-7.2`/`R-7.10`'s clamps in
 * one place.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.6`).** Every operation is arithmetic over
 * floats — no `Math.hypot`/`pow`/`exp`/`log`/`tan`/`asin`/`acos` (all banned in
 * sim; the lint guard enforces it), no `Map`/`Set`/object-key iteration, and no
 * allocation. The death clock is tick arithmetic (`world.tick`), never wall time.
 *
 * **Shield overflow never carries between instances (`R-7.3`).** Each call
 * absorbs `min(shield, finalDamage)` and discards the surplus; there is no
 * carry variable anywhere, so the property is structural, not a check.
 */

import { secondsToTicks } from "@/core/time";
import { Pool } from "../ecs/pools/pool";

/**
 * `R-5.14`'s "death rewards granted once" latch, `R-7.6`'s `DYING` window and
 * `R-7.5`'s i-frame clock all key off sentinel tick values on the record, so the
 * record carries no `Map` of per-entity flags.
 */

// `R-7.6`'s death window is declared once, in `sim/lifecycle`, because
// `sim/boss`'s FSM needs the same value and importing it from this file closed
// an IR-8 cycle (`sim/boss` is reached from `component-stores`, which this
// subtree owns). Re-exported here so every existing import path still works and
// the number is never restated.
export { DEATH_DURATION_S, DEATH_DURATION_TICKS } from "@/sim/lifecycle";
// Locally imported too, for this file's own use below: a re-export does not bind
// the name in module scope.
import { DEATH_DURATION_TICKS } from "@/sim/lifecycle";

/** `R-7.5`: `SPAWN_IFRAME_S = 0.25` s, as whole ticks (15 at 60 Hz). */
export const SPAWN_IFRAME_S = 0.25;
/** `R-7.5`: the spawn i-frame window in ticks. */
export const SPAWN_IFRAME_TICKS = secondsToTicks(SPAWN_IFRAME_S);

/** `R-3.8`: `DASH_IFRAME_WINDOW_S = 0.20` s (the full dash), in ticks. */
export const DASH_IFRAME_WINDOW_S = 0.2;
/** `R-7.5` / `R-3.8`: the dash i-frame window in ticks. */
export const DASH_IFRAME_WINDOW_TICKS = secondsToTicks(DASH_IFRAME_WINDOW_S);

/** `R-7.2`: the player's base regen, `PLAYER_BASE_REGEN_PER_S = 0.0` HP/s. */
export const PLAYER_BASE_REGEN_PER_S = 0.0;

/**
 * `R-7.11`: the player's base health, `PLAYER_BASE_HEALTH = 100.0` HP.
 *
 * **The literal is declared in `content/player/base-stats` (`AGENTS.md` §3's
 * legal `sim` L2 → `content` L1 direction, the same pattern `R-2.4`'s
 * `ARENA_WALL_HEIGHT_M` uses) and re-exported here** because this module is where
 * `R-7.x`'s health constants are read from (`PLAYER_BASE_REGEN_PER_S` above,
 * `SPAWN_IFRAME_S`). Re-exporting rather than re-typing keeps one literal, so the
 * rulebook value and the code value cannot drift.
 *
 * It is the `baseMaxHealth` term of R-7.1's model
 * (`maxHealth = baseMaxHealth × (1 + ΣmaxHealthPct) + ΣmaxHealthFlat`).
 *
 * **Why 100.0, and what it is not.** It is sized from the rulebook's own
 * numbers, not from playtest (M6 has no playtest evidence). Against `R-11.2`'s
 * `basic_crawler` (6 damage) it is ~16 hits and against `tank_bulwark`
 * (12 damage) ~5; under `R-11.5`'s ramp with `R-11.6`'s scaling it survives the
 * first elite wave (t = 60 s) and the first periodic boss (t = 180 s) while
 * death stays reachable. It is a reasoned default with a named assumption,
 * revisitable once playtest data exists.
 *
 * **What it does not do.** It is only the *base*: `maxHealth` is still derived
 * through {@link computeMaxHealth}, so an upgrade's `maxHealthPct` scales a real
 * number. It gives `content/upgrades`' `maxHealthPct`
 * records a declared base to multiply.
 */
export { PLAYER_BASE_HEALTH } from "@/content/player";

/** The tick sentinel meaning "no timer set" for the death and i-frame clocks. */
export const NO_TICK = -1;

/**
 * One damageable entity's health state (`R-7.1` plus the rules attached to it).
 * All floats; `health`, `shield`, `maxHealth`, `shieldMax` are always `≥ 0`.
 */
export interface HealthRecord {
  /** Current HP (`R-7.1`), `≥ 0`. */
  health: number;
  /** The stat-derived maximum (`R-7.1`). */
  maxHealth: number;
  /** Current shield points (`R-7.3`), `≥ 0`. */
  shield: number;
  /** The shield ceiling; `grantShield` clamps to it (`R-7.3`). */
  shieldMax: number;
  /** `R-7.2`: HP/s regenerated; `0` for enemies and the player's base. */
  healthRegenPerSecond: number;
  /** `R-7.5`: invulnerable strictly before this tick; `NO_TICK` when none. */
  invulnerableUntilTick: number;
  /**
   * `R-7.6`: the tick the `DYING` window ends (despawn); `NO_TICK` while alive.
   * Set on the tick `health ≤ 0` is first observed.
   */
  dyingUntilTick: number;
}

/**
 * `R-7.1`: `maxHealth = (baseMaxHealth × (1 + ΣmaxHealthPct) + ΣmaxHealthFlat) × (1 + lastTerm)`,
 * where `lastTerm` is the Challenge max-health term (`R-1.18`, `0` for an enemy and a run with no
 * challenge).
 * Pure; the caller resolves the stat sums (`stats.ts`) and passes them in,
 * so this module owns the formula and not the stat-block computation.
 */
export function computeMaxHealth(
  baseMaxHealth: number,
  maxHealthPctSum: number,
  maxHealthFlatSum: number,
  maxHealthLastTerm = 0,
): number {
  return (baseMaxHealth * (1 + maxHealthPctSum) + maxHealthFlatSum) * (1 + maxHealthLastTerm);
}

/**
 * A fresh, fully-defaulted health record. `resetHealth` assigns **every** field
 * (`R-7.7`: "all components reset through the component's declared `reset()`"),
 * so a pooled slot reused by `acquire` cannot leak its previous life's health.
 */
export function resetHealth(record: HealthRecord): void {
  record.health = 0;
  record.maxHealth = 0;
  record.shield = 0;
  record.shieldMax = 0;
  record.healthRegenPerSecond = 0;
  record.invulnerableUntilTick = NO_TICK;
  record.dyingUntilTick = NO_TICK;
}

/** A freshly-created, fully-reset health record. */
export function createHealth(): HealthRecord {
  const record = {} as HealthRecord;
  resetHealth(record);
  return record;
}

/**
 * The health-record pool (`R-7.7`: "the `DYING` entity ... is pooled. Pooled
 * entities have all components reset through the component's declared `reset()`").
 * It reuses `sim/ecs/pools`' `Pool<T>` mechanism with `resetHealth` as the
 * declared reset, so a slot handed back on despawn carries no stale health into
 * its next user. Capacity is a `13` §5.5 tunable; a caller reads its size from
 * there and passes it in.
 */
export class HealthPool {
  private readonly pool: Pool<HealthRecord>;

  constructor(capacity: number) {
    this.pool = new Pool<HealthRecord>({
      capacity,
      create: createHealth,
      reset: resetHealth,
    });
  }

  /** Fixed capacity (`13` §5.5). */
  get capacity(): number {
    return this.pool.capacity;
  }

  /** Slots currently held (`13` §11.1). */
  get liveCount(): number {
    return this.pool.liveCount;
  }

  /** Take a reset record, or `null` at capacity (`13` §5.3). */
  acquire(): HealthRecord | null {
    return this.pool.acquire();
  }

  /** Return a despawned entity's record for reuse (`R-7.7`). */
  release(record: HealthRecord): void {
    this.pool.release(record);
  }
}

/**
 * `R-7.5`: set the entity invulnerable until `untilTick` (exclusive). Used by the
 * dash, post-hit i-frames, spawn i-frames and boss phase i-frames; the caller
 * resolves `untilTick = nowTick + windowTicks`.
 */
export function setInvulnerable(record: HealthRecord, untilTick: number): void {
  record.invulnerableUntilTick = untilTick;
}

/**
 * `R-7.5`: whether the entity is invulnerable at `nowTick`. Strictly-before, so
 * an i-frame window of `N` ticks covers exactly ticks `[set, set+N)`.
 */
export function isInvulnerable(record: HealthRecord, nowTick: number): boolean {
  return nowTick < record.invulnerableUntilTick;
}

/**
 * `R-7.6`: whether the entity is in its `DYING` window at `nowTick` — i.e. it has
 * entered the death clock and not yet reached the despawn tick.
 */
export function isDying(record: HealthRecord, nowTick: number): boolean {
  return record.dyingUntilTick !== NO_TICK && nowTick < record.dyingUntilTick;
}

/**
 * `R-7.6`: whether the `DYING` window has elapsed at `nowTick`, so `CleanupSystem`
 * should despawn this entity. False for a live entity (`dyingUntilTick` unset) —
 * this is the *death clock* reaching its boundary, not "not currently dying".
 */
export function deathWindowElapsed(record: HealthRecord, nowTick: number): boolean {
  return record.dyingUntilTick !== NO_TICK && nowTick >= record.dyingUntilTick;
}

/**
 * `R-7.5`/`R-7.6`: whether an entity may act, be targeted or be collided with.
 * A `DYING` or invulnerable entity is excluded from all three (`R-7.6` names the
 * three; `R-8.2` adds status eligibility). This is the single predicate the
 * targeting/collision/status paths consult, so "excluded" is encoded once.
 */
export function isActive(record: HealthRecord, nowTick: number): boolean {
  return !isDying(record, nowTick) && !isInvulnerable(record, nowTick);
}

/**
 * `R-7.6`: enter the `DYING` state on the tick death is first observed, arming
 * the death clock. Idempotent: a second call in the same window does not re-arm
 * it, so the window cannot be extended by a later lethal hit (the `R-5.14`
 * "rewards granted once" latch is the caller's `EntityDied` emission).
 */
export function enterDying(record: HealthRecord, nowTick: number): void {
  if (record.dyingUntilTick !== NO_TICK) return;
  record.dyingUntilTick = nowTick + DEATH_DURATION_TICKS;
}

/**
 * `R-7.3`: absorb `finalDamage` against the shield, returning the absorbed amount
 * and reducing the shield. The remaining damage is `finalDamage − absorbed`, and
 * any shield surplus is discarded — overflow never carries to another instance.
 *
 * DoT (`bypassShield`) bypasses shields (`R-7.3`); the caller passes the flag so
 * a DoT instance absorbs nothing here and hits health directly.
 */
export function absorbShield(
  record: HealthRecord,
  finalDamage: number,
  bypassShield: boolean,
): number {
  if (bypassShield) return 0;
  const absorbed = Math.min(record.shield, finalDamage);
  record.shield -= absorbed;
  return absorbed;
}

/**
 * `R-7.3`: grant shield points, capped to `shieldMax` and floored at `0`.
 */
export function grantShield(record: HealthRecord, amount: number): void {
  const next = record.shield + amount;
  if (next > record.shieldMax) record.shield = record.shieldMax;
  else if (next < 0) record.shield = 0;
  else record.shield = next;
}

/**
 * `R-7.10`: an instant heal applies immediately and is clamped to `maxHealth`;
 * it never overflows to shields. A heal on a dead entity is discarded — the
 * `R-18.5` rule that "a pending heal on an entity that dies the same tick is
 * discarded" is the caller's, but a heal reaching an entity already at `≤ 0`
 * must not revive it (`R-7.2`: regen "never revives a dead entity").
 * `effectiveness` is the receiver's `healingEffectiveness` multiplier (`R-7.10`).
 */
export function applyHeal(record: HealthRecord, amount: number, effectiveness = 1): void {
  if (amount <= 0) return;
  if (record.health <= 0) return;
  // R-7.10: the amount is scaled by the receiver's `healingEffectiveness` stat
  // (default 1.0) before the clamp.
  const next = record.health + amount * effectiveness;
  record.health = next > record.maxHealth ? record.maxHealth : next;
}

/**
 * `R-7.2`: one tick of regen — `health = min(maxHealth, health + regenPerSecond × dt)`.
 * Applied once per tick by `HealthSystem`. Never revives a dead entity: an entity
 * at `≤ 0` (including one in `DYING`) is skipped, so regen cannot resurrect it.
 * A `maxHealth` of `0` is a record that was never initialised, and clamping to it
 * would look like a death; regen is a no-op there rather than a silent kill.
 */
export function applyRegen(record: HealthRecord, dt: number): void {
  if (record.healthRegenPerSecond <= 0) return;
  if (record.health <= 0) return;
  if (record.maxHealth <= 0) return;
  const next = record.health + record.healthRegenPerSecond * dt;
  record.health = next > record.maxHealth ? record.maxHealth : next;
}

/**
 * `R-7.6`: whether `health` has reached `≤ 0` and the entity is not already in a
 * `DYING` window — the exact predicate for "first observed this tick", which is
 * the tick `EntityDied` fires and rewards resolve.
 */
export function shouldEnterDying(record: HealthRecord, nowTick: number): boolean {
  return record.health <= 0 && record.dyingUntilTick === NO_TICK && !isDying(record, nowTick);
}
