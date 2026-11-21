/**
 * `R-5.8`–`R-5.11` projectile motion, lifetime, spread and pierce tests.
 * Every test name carries the `R-*` it asserts. The motion,
 * lifetime and spread tests exercise pure functions over a projectile record —
 * no browser, no world — so the arithmetic is exact and the discriminating
 * cases are visible.
 *
 * The `R-11.14` cap test drives the real `ProjectileStore`; the `R-18.1`/
 * `R-5.11` once-per-unit test uses a scripted step context that plays a fixed
 * geometry across ticks, so the damage-event count per unit is read out.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROJECTILE_MAX_LIFETIME_S,
  GRAVITY_MPSS,
  HARD_MAX_LIFETIME_TICKS,
  HOMING_TURN_RATE_RAD_PER_S,
  MAX_PROJECTILES_ALIVE,
  ProjectileStore,
  SPREAD_JITTER_DEG,
  SPREAD_PER_EXTRA_PROJECTILE_DEG,
  createProjectile,
  emitSpread,
  stepProjectile,
  type Projectile,
  type ProjectileStepContext,
} from "@/sim/combat";
import type { CapsuleXZ } from "@/sim/combat";
import type { EntityHandle } from "@/core/ids";
import type { Rng } from "@/core/rng";
import { createRngStreams } from "@/core/rng";
import { TICKS_PER_SECOND } from "@/core/time";

const DT = 1 / TICKS_PER_SECOND;

/** A test RNG whose `nextFloat` draws a fixed script, cycling. */
function scriptedRng(values: number[]): Rng {
  let i = 0;
  return {
    nextU32: () => 0,
    nextFloat: () => {
      const v = values[i % values.length]!;
      i += 1;
      return v;
    },
  };
}

/** A no-op context: no homing centre, no units, no world hit. */
function emptyContext(overrides: Partial<ProjectileStepContext> = {}): ProjectileStepContext {
  return {
    capsuleCentreOf: () => null,
    unitsInProbe: [],
    worldHit: false,
    applyDamage: () => undefined,
    ...overrides,
  };
}

/** A capsule at `(x, z)` of the given radius. */
function capsule(x: number, z: number, radius: number): CapsuleXZ {
  return { x, z, radius };
}

describe("R-5.8 projectile motion model", () => {
  it("R-5.8: steering happens BEFORE integration — the adopted order differs from the rejected one", () => {
    // Discriminating case: velocity is +x at 10 m/s; the homing target is at
    // ~90° to the velocity, one metre along +z and none along +x, so the
    // desired heading is nearly +z. Turn rate 3 rad/s × dt = 0.05 rad.
    //
    // Adopted (steer-than-integrate): rotate velocity first, then add it.
    // Rejected (integrate-than-steer): add velocity first, then rotate. The
    // two final positions MUST differ, or the test proves nothing.
    const start = { x: 0, y: 0, z: 0 };
    const velocity = { x: 10, y: 0, z: 0 };
    const target = { x: 0, y: 0, z: 1 };

    // Adopted order: run the real stepProjectile (steer, then integrate).
    const adopted = createProjectile();
    adopted.position.x = start.x;
    adopted.position.y = start.y;
    adopted.position.z = start.z;
    adopted.velocity.x = velocity.x;
    adopted.velocity.y = velocity.y;
    adopted.velocity.z = velocity.z;
    adopted.homingTarget = 1 as EntityHandle;
    adopted.lifetimeTicks = 10;
    stepProjectile(adopted, emptyContext({ capsuleCentreOf: () => target }));

    // Rejected order, computed straight from the same numbers: integrate with
    // the UN-steered velocity, then steer. This is the order R-5.8 forbids.
    const rejectedX = (start.x + velocity.x * DT) as number;
    const rejectedZ = start.z + velocity.z * DT;

    const dx = adopted.position.x - rejectedX;
    const dz = adopted.position.z - rejectedZ;
    expect(Math.hypot(dx, dz), "the two orders must produce different positions").toBeGreaterThan(
      1e-3,
    );

    // Paste both values as the brief requires.
    // Adopted (steer→integrate): the velocity was rotated toward +z before the
    // integrate, so x advance is a shade under 10·dt and z advance is positive.
    // Rejected (integrate→steer): x advance is exactly 10·dt and z is 0.
    // eslint-disable-next-line no-console
    console.log("R-5.8 adopted position:", adopted.position, "rejected position:", {
      x: rejectedX,
      y: 0,
      z: rejectedZ,
    });
    expect(adopted.position.z).toBeGreaterThan(0);
    expect(rejectedZ).toBe(0);
  });

  it("R-5.8: a projectile with no homing target integrates straight (velocity × dt)", () => {
    const p = createProjectile();
    p.velocity.x = 6;
    p.velocity.z = 8;
    p.lifetimeTicks = 10;
    const reason = stepProjectile(p, emptyContext());
    expect(reason).toBeNull();
    expect(p.position.x).toBeCloseTo(6 * DT, 12);
    expect(p.position.z).toBeCloseTo(8 * DT, 12);
    // Ignore gravity unless ballistic: y stays put.
    expect(p.position.y).toBe(0);
  });

  it("R-5.8: a ballistic projectile applies GRAVITY_MPSS to velocity; straight/homing do not", () => {
    const ballistic = createProjectile();
    ballistic.ballistic = true;
    ballistic.velocity.x = 1;
    ballistic.lifetimeTicks = 10;
    stepProjectile(ballistic, emptyContext());
    expect(ballistic.velocity.y).toBeCloseTo(GRAVITY_MPSS * DT, 12);

    const straight = createProjectile();
    straight.velocity.x = 1;
    straight.lifetimeTicks = 10;
    stepProjectile(straight, emptyContext());
    expect(straight.velocity.y).toBe(0);
  });

  it("R-5.8: a lost homing target clears homing and continues straight (no NaN)", () => {
    const p = createProjectile();
    p.velocity.x = 10;
    p.homingTarget = 7 as EntityHandle;
    p.lifetimeTicks = 10;
    stepProjectile(p, emptyContext({ capsuleCentreOf: () => null }));
    expect(p.homingTarget).toBeNull();
    expect(p.position.x).toBeCloseTo(10 * DT, 12);
    expect(Number.isNaN(p.position.x)).toBe(false);
  });

  it("R-5.8: the steer per tick is clamped to HOMING_TURN_RATE_RAD_PER_S × dt", () => {
    // Velocity +x; target directly behind is not useful (180°), so use +z:
    // desired heading is +z (90° away). One tick may turn at most 3.0·dt rad.
    const p = createProjectile();
    p.velocity.x = 10;
    p.homingTarget = 1 as EntityHandle;
    p.lifetimeTicks = 10;
    stepProjectile(p, emptyContext({ capsuleCentreOf: () => ({ x: 0, y: 0, z: 5 }) }));
    const heading = Math.atan2(p.velocity.z, p.velocity.x);
    const maxTurn = HOMING_TURN_RATE_RAD_PER_S * DT;
    expect(heading).toBeLessThanOrEqual(maxTurn + 1e-9);
    expect(heading).toBeGreaterThan(0);
  });

  it("R-18.18 / R-5.8: a target exactly behind turns the heading by the cap, never NaN", () => {
    // Velocity +x, target at -x: the slerp's sine is 0, so the steer must take the
    // fixed perpendicular (cz, 0, -cx) = (0, 0, -1) and turn by exactly the cap.
    const p = createProjectile();
    p.velocity.x = 10;
    p.homingTarget = 1 as EntityHandle;
    p.lifetimeTicks = 10;
    stepProjectile(p, emptyContext({ capsuleCentreOf: () => ({ x: -5, y: 0, z: 0 }) }));
    const maxTurn = HOMING_TURN_RATE_RAD_PER_S * DT;
    for (const v of [p.velocity.x, p.velocity.y, p.velocity.z, p.position.x, p.position.z]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z)).toBeCloseTo(10, 9);
    expect(Math.atan2(p.velocity.z, p.velocity.x)).toBeCloseTo(-maxTurn, 9);
  });

  it("R-18.18: a vertical heading with the target exactly behind turns toward +X, never NaN", () => {
    const p = createProjectile();
    p.velocity.y = 10;
    p.homingTarget = 1 as EntityHandle;
    p.lifetimeTicks = 10;
    stepProjectile(p, emptyContext({ capsuleCentreOf: () => ({ x: 0, y: -5, z: 0 }) }));
    const maxTurn = HOMING_TURN_RATE_RAD_PER_S * DT;
    expect(Number.isFinite(p.velocity.x) && Number.isFinite(p.velocity.y)).toBe(true);
    expect(Math.atan2(p.velocity.x, p.velocity.y)).toBeCloseTo(maxTurn, 9);
    expect(p.velocity.z).toBe(0);
  });

  it("R-18.18: 200 homing projectiles flying past a stationary target stay finite for 120 steps", () => {
    // Each starts on the target's line at a different offset and flies through it,
    // so every one reaches the antiparallel case once it has passed.
    const target = { x: 0, y: 0, z: 0 };
    const ctx = emptyContext({ capsuleCentreOf: () => target });
    let nonFinite = 0;
    for (let i = 0; i < 200; i++) {
      const p = createProjectile();
      p.position.x = -3 - i * 0.05;
      p.velocity.x = 12;
      p.homingTarget = 1 as EntityHandle;
      p.lifetimeTicks = 1000;
      for (let step = 0; step < 120; step++) {
        stepProjectile(p, ctx);
        const v = p.velocity;
        const q = p.position;
        const finite = [v.x, v.y, v.z, q.x, q.y, q.z].every((n) => Number.isFinite(n));
        if (!finite) {
          nonFinite += 1;
          break;
        }
      }
    }
    expect(nonFinite).toBe(0);
  });

  it("R-5.8: motion resolves collision and decrements lifetime in the written order", () => {
    // A world hit stops the projectile at step 3, before the step-4 lifetime
    // decrement: the projectile is gone with its lifetime untouched by this
    // tick's step 4.
    const p = createProjectile();
    p.velocity.x = 1;
    p.lifetimeTicks = 5;
    const reason = stepProjectile(p, emptyContext({ worldHit: true }));
    expect(reason).toBe("world");
    expect(p.lifetimeTicks).toBe(5);
  });
});

describe("R-5.9 projectile speed and lifetime", () => {
  it("R-5.9: a projectile at its authored lifetime despawns exactly when lifetimeTicks hits zero", () => {
    const p = createProjectile();
    p.lifetimeTicks = 2;
    expect(stepProjectile(p, emptyContext())).toBeNull(); // 1 left
    expect(stepProjectile(p, emptyContext())).toBe("lifetime"); // 0 → despawn
  });

  it("R-5.9: the hard cap despawns at 8.0 s from BOTH sides — just under is alive, at/over is gone", () => {
    expect(DEFAULT_PROJECTILE_MAX_LIFETIME_S).toBe(8.0);
    // The 8.0 s boundary in ticks.
    const boundary = HARD_MAX_LIFETIME_TICKS;
    expect(boundary).toBe(8.0 * TICKS_PER_SECOND);

    // Just under 8.0 s: a projectile whose ageTicks is boundary-1 after the
    // step is still alive, provided its soft lifetime has not expired.
    const under = createProjectile();
    under.ageTicks = boundary - 2;
    under.lifetimeTicks = 100_000; // soft lifetime cannot be the cause
    expect(stepProjectile(under, emptyContext())).toBeNull(); // age boundary-1

    // At 8.0 s: the very next step reaches boundary and hard-despawns.
    const at = createProjectile();
    at.ageTicks = boundary - 1;
    at.lifetimeTicks = 100_000;
    expect(stepProjectile(at, emptyContext())).toBe("hard-cap");
  });

  it("R-5.9: a lifetimeS = 10.0 projectile is still hard-despawned at 8.0 s", () => {
    // The interesting branch: authoured longer than the cap, the cap wins.
    const p = createProjectile();
    p.ageTicks = HARD_MAX_LIFETIME_TICKS - 1;
    p.lifetimeTicks = Math.round(10.0 * TICKS_PER_SECOND); // 600 ticks
    const reason = stepProjectile(p, emptyContext());
    expect(reason).toBe("hard-cap");
    expect(p.lifetimeTicks).toBeGreaterThan(0); // soft lifetime never ran out
  });
});

describe("R-5.11 collision and pierce", () => {
  it("R-5.11: a world hit despawns the projectile", () => {
    const p = createProjectile();
    p.lifetimeTicks = 5;
    expect(stepProjectile(p, emptyContext({ worldHit: true }))).toBe("world");
  });

  it("R-5.11: pierce decrements per unit hit and going negative despawns", () => {
    const p = createProjectile();
    p.pierceRemaining = 0; // init = ability's piercing = 0
    p.position.x = 0;
    p.lifetimeTicks = 5;
    const hits: number[] = [];
    const reason = stepProjectile(
      p,
      emptyContext({
        unitsInProbe: [{ handle: 1 as EntityHandle, capsule: capsule(0, 0, 0.5) }],
        applyDamage: (_p, target) => hits.push(target),
      }),
    );
    expect(reason).toBe("pierce"); // 0 - 1 = -1 < 0
    expect(hits).toEqual([1]);
    expect(p.pierceRemaining).toBe(-1);
  });

  it("R-11.14/R-18.4: at the cap a new spawn is DROPPED, not recycled, and the counter increments", () => {
    const store = new ProjectileStore(MAX_PROJECTILES_ALIVE);
    expect(MAX_PROJECTILES_ALIVE).toBe(900);

    const spawn = (i: number) =>
      store.spawn({
        ownerHandle: i as EntityHandle,
        ownerFaction: "player",
        behaviorKind: "straight",
        position: { x: i, y: 0, z: 0 },
        velocity: { x: 1, y: 0, z: 0 },
        lifetimeTicks: 100,
        pierceRemaining: 0,
        homingTarget: null,
        ballistic: false,
        damage: { baseDamage: 1, element: "Fire", critEligible: true, bypassShield: false },
      });

    // Fill to the cap, remembering the oldest.
    let oldest: Projectile | null = null;
    for (let i = 0; i < MAX_PROJECTILES_ALIVE; i += 1) {
      const p = spawn(i);
      if (i === 0) oldest = p;
    }
    expect(store.liveCount).toBe(900);
    expect(store.droppedSpawnCount).toBe(0);

    // One past the cap: dropped.
    const dropped = spawn(9999);
    expect(dropped).toBeNull();
    expect(store.liveCount).toBe(900);
    expect(store.droppedSpawnCount).toBe(1);

    // The oldest projectile is STILL ALIVE and unchanged — the drop did not
    // recycle it. A count-only assertion could not distinguish dropped from
    // recycled; this does.
    expect(oldest).not.toBeNull();
    expect(store.liveCount).toBe(900);
    expect((oldest as Projectile).position.x).toBe(0);
  });

  it("R-18.1/R-5.11: one projectile with high pierce damages each entered unit EXACTLY once", () => {
    // Fire one projectile with pierceRemaining = 5. Tick 1 it overlaps unit 1;
    // tick 2 it overlaps unit 2; tick 3 it is back over unit 1 (re-entered).
    // The hit set keyed by handle must give unit 1 damage exactly once.
    const p = createProjectile();
    p.pierceRemaining = 5;
    p.lifetimeTicks = 100;
    const damageCounts = new Map<number, number>();
    const ctxFor = (units: { handle: EntityHandle; capsule: CapsuleXZ }[]): ProjectileStepContext =>
      emptyContext({
        unitsInProbe: units,
        applyDamage: (_p, target) => {
          damageCounts.set(target, (damageCounts.get(target) ?? 0) + 1);
        },
      });

    const u1 = { handle: 1 as EntityHandle, capsule: capsule(0, 0, 0.5) };
    const u2 = { handle: 2 as EntityHandle, capsule: capsule(0, 0, 0.5) };

    stepProjectile(p, ctxFor([u1])); // unit 1 hit
    stepProjectile(p, ctxFor([u2])); // unit 2 hit
    stepProjectile(p, ctxFor([u1])); // back over unit 1 — must be skipped

    // eslint-disable-next-line no-console
    console.log("R-5.11 damage events per unit:", [...damageCounts.entries()]);
    expect(damageCounts.get(1)).toBe(1);
    expect(damageCounts.get(2)).toBe(1);
    // The hit set is ascending by packed handle, deterministic.
    expect(p.hitHandles).toEqual([1, 2]);
  });
});

describe("R-5.10 spread and projectile count", () => {
  it("R-5.10: a 5-projectile fan spans 4 × 8° = 32° and jitter stays within ±2°, ascending index", () => {
    // Zero jitter script (nextFloat = 0.5 → jitter exactly 0) to read the fan
    // angles cleanly first.
    const out: number[] = [];
    const zeroJitter = scriptedRng([0.5]);
    emitSpread(0, 5, zeroJitter, out);
    expect(out).toHaveLength(5);

    const deg = (rad: number) => (rad * 180) / Math.PI;
    // Ascending index: index 0 is the most-negative fan angle.
    expect(deg(out[0]!)).toBeCloseTo(-16, 9);
    expect(deg(out[4]!)).toBeCloseTo(16, 9);
    // Total span = 32°.
    expect(deg(out[4]! - out[0]!)).toBeCloseTo(32, 9);
    // Strictly ascending.
    for (let i = 1; i < out.length; i += 1) expect(out[i]!).toBeGreaterThan(out[i - 1]!);

    // Now with jitter scripted to its extremes: nextFloat ∈ [0,1).
    const jitterOut: number[] = [];
    const extremes = scriptedRng([0, 0.9999999, 0, 0.9999999, 0]);
    emitSpread(0, 5, extremes, jitterOut);
    const jitterBound = SPREAD_JITTER_DEG;
    for (let i = 0; i < jitterOut.length; i += 1) {
      const expectedFan = -16 + i * SPREAD_PER_EXTRA_PROJECTILE_DEG;
      const jitter = deg(jitterOut[i]!) - expectedFan;
      expect(Math.abs(jitter)).toBeLessThanOrEqual(jitterBound + 1e-6);
    }
  });

  it("R-5.10: a count of 1 emits a single projectile at aim with one jitter draw", () => {
    const out: number[] = [];
    let draws = 0;
    const rng: Rng = {
      nextU32: () => 0,
      nextFloat: () => {
        draws += 1;
        return 0.5;
      },
    };
    emitSpread(1.25, 1, rng, out);
    expect(out).toHaveLength(1);
    expect(out[0]!).toBeCloseTo(1.25, 12);
    expect(draws).toBe(1);
  });

  it("R-5.10: emission is deterministic — the same seed yields the same fan angles", () => {
    const a: number[] = [];
    const b: number[] = [];
    emitSpread(0.3, 4, createRngStreams(42).STREAM_COMBAT, a);
    emitSpread(0.3, 4, createRngStreams(42).STREAM_COMBAT, b);
    expect(a).toEqual(b);
  });
});
