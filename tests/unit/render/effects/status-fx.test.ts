/**
 * Status looks (`R-30.7`): a look for every status of `R-8.3`, a tint that follows
 * `StatusApplied` and `StatusExpired`, a Freeze that overrides the rest, a slot that starts empty
 * for a new entity, a timeout for a missed expiry, and sprites capped and culled so 250 burning
 * enemies stay inside the budget.
 */
import { describe, expect, it } from "vitest";
import type { StatusKind } from "@/core/content-enums";
import { allocHandle } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import {
  STATUS_FX_LIVE_MAX,
  STATUS_FX_PER_ENTITY_MAX,
  STATUS_FX_RANGE_M,
  STATUS_KINDS,
  STATUS_BURST_S,
  STATUS_LOOKS,
  STATUS_SET,
  VFX_INSTANCES_PER_SET_MAX,
  VFX_SPRITES,
  createEffectPool,
  createStatusFx,
  playStatusBurst,
  type StatusFrame,
  type StatusGlow,
} from "@/render/effects";
import { minAllocatedBytesPerCall } from "../alloc-guard";

/** The six statuses of R-8.3. */
const ROSTER: readonly StatusKind[] = [
  "Burn",
  "Slow",
  "Shock",
  "Poison",
  "Freeze",
  "Vulnerability",
];

interface Call {
  op: "set" | "clear";
  handle: number;
  rgb?: number[];
  pulse?: number;
}

function recorder() {
  const calls: Call[] = [];
  const held = new Map<number, boolean>();
  return {
    calls,
    held,
    target: {
      setPoseHold(handle: number, on: boolean): void {
        held.set(handle, on);
      },
      setStatusTint(handle: number, r: number, g: number, b: number, pulse: number): void {
        calls.push({ op: "set", handle, rgb: [r, g, b], pulse });
      },
      clearStatusTint(handle: number): void {
        calls.push({ op: "clear", handle });
      },
    },
    last: () => calls[calls.length - 1]!,
  };
}

const handleOf = (i: number, gen = 0): number => allocHandle(i, gen);
const mk = () => {
  const r = recorder();
  return { ...r, fx: createStatusFx(r.target, () => 1.2) };
};

/** A frame of `n` enemies in a row `distance` metres from a player at the origin. */
function crowd(n: number, distance: number, playerIndex = 9999): StatusFrame {
  const entities = new Float32Array(n * 7);
  const handles = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    entities.set([i + 1, distance + (i % 7) * 0.1, 0, (i % 11) * 0.1, 0, 1, 0], i * 7);
    handles[i] = handleOf(i + 1);
  }
  return {
    entities,
    entityHandles: handles,
    player: {
      handle: handleOf(playerIndex) as unknown as EntityHandle,
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      grounded: true,
      stunned: false,
    },
  };
}

describe("the roster has a look for every status (R-30.7, R-8.3)", () => {
  it("covers exactly the six statuses and the player's Stun (R-30.8), each with a real sprite cell, a distinct priority and a tint that changes the colour", () => {
    expect([...STATUS_KINDS].sort()).toEqual([...ROSTER].sort());
    expect(Object.keys(STATUS_LOOKS).sort()).toEqual([...ROSTER, "Stun"].sort());
    const priorities = new Set<number>();
    for (const kind of [...ROSTER, "Stun"] as const) {
      const look = STATUS_LOOKS[kind];
      expect(VFX_SPRITES).toContain(look.sprite);
      expect(
        look.tint.some((v) => Math.abs(v - 1) > 0.15),
        kind,
      ).toBe(true);
      expect(look.baseDurationS).toBeGreaterThan(0);
      priorities.add(look.priority);
    }
    expect(priorities.size).toBe(ROSTER.length + 1);
  });

  it("Freeze reads as the strongest look", () => {
    const max = Math.max(...ROSTER.map((k) => STATUS_LOOKS[k].priority));
    expect(STATUS_LOOKS.Freeze.priority).toBe(max);
  });
});

describe("tint lifecycle follows StatusApplied and StatusExpired (R-30.7)", () => {
  it("applied sets the status's tint, expired clears it, and a status never applied is ignored", () => {
    const { fx, calls, last } = mk();
    const h = handleOf(5);
    fx.applied(h, "Burn");
    expect(last()).toEqual({
      op: "set",
      handle: h,
      rgb: [...STATUS_LOOKS.Burn.tint].map((v) => Math.fround(v)),
      pulse: STATUS_LOOKS.Burn.pulse,
    });
    expect(fx.maskOf(h)).toBe(1 << STATUS_KINDS.indexOf("Burn"));
    fx.expired(h, "Burn");
    expect(last()).toEqual({ op: "clear", handle: h });
    expect(fx.maskOf(h)).toBe(0);
    const n = calls.length;
    fx.expired(handleOf(77), "Burn");
    expect(calls).toHaveLength(n);
    fx.dispose();
  });

  it("several statuses blend to the mean of their tints, and Freeze overrides the others", () => {
    const { fx, last } = mk();
    const h = handleOf(5);
    fx.applied(h, "Burn");
    fx.applied(h, "Poison");
    const mean = [0, 1, 2].map(
      (c) => (STATUS_LOOKS.Burn.tint[c]! + STATUS_LOOKS.Poison.tint[c]!) / 2,
    );
    last().rgb!.forEach((v, c) => expect(v).toBeCloseTo(mean[c]!, 5));
    fx.applied(h, "Freeze");
    last().rgb!.forEach((v, c) => expect(v).toBeCloseTo(STATUS_LOOKS.Freeze.tint[c]!, 5));
    fx.expired(h, "Freeze");
    last().rgb!.forEach((v, c) => expect(v).toBeCloseTo(mean[c]!, 5));
    fx.dispose();
  });

  it("a frozen enemy reads differently from every other status on its own", () => {
    const { fx, last } = mk();
    const seen = new Set<string>();
    for (const [i, kind] of ROSTER.entries()) {
      const h = handleOf(10 + i);
      fx.applied(h, kind);
      seen.add(
        last()
          .rgb!.map((v) => v.toFixed(2))
          .join(","),
      );
    }
    expect(seen.size).toBe(ROSTER.length);
    fx.dispose();
  });

  it("an entity that takes a slot starts with no status, and a new run forgets them all", () => {
    const { fx } = mk();
    const a = handleOf(5, 0);
    const b = handleOf(5, 1);
    fx.applied(a, "Shock");
    fx.applied(b, "Slow");
    expect(fx.maskOf(a)).toBe(0);
    expect(fx.maskOf(b)).toBe(1 << STATUS_KINDS.indexOf("Slow"));
    fx.reset();
    expect(fx.maskOf(b)).toBe(0);
    fx.dispose();
  });

  it("a missed expiry is dropped after twice the status's duration", () => {
    const { fx, last } = mk();
    const frame = crowd(1, 3);
    const h = frame.entityHandles[0]!;
    fx.update(frame, 0);
    fx.applied(h, "Freeze");
    fx.update(frame, STATUS_LOOKS.Freeze.baseDurationS * 2 - 0.1);
    expect(fx.maskOf(h)).not.toBe(0);
    fx.update(frame, STATUS_LOOKS.Freeze.baseDurationS * 2 + 0.1);
    expect(fx.maskOf(h)).toBe(0);
    expect(last()).toEqual({ op: "clear", handle: h });
    fx.dispose();
  });

  it("glowOf gives the player's model the status colour, and false with none", () => {
    const { fx } = mk();
    const h = handleOf(9999);
    const out: StatusGlow = { r: 0, g: 0, b: 0, amount: 0 };
    expect(fx.glowOf(h, out)).toBe(false);
    fx.applied(h, "Poison");
    expect(fx.glowOf(h, out)).toBe(true);
    expect(out.g).toBeGreaterThan(out.r);
    expect(out.amount).toBeGreaterThan(0);
    fx.expired(h, "Poison");
    expect(fx.glowOf(h, out)).toBe(false);
    fx.dispose();
  });
});

describe("status moments (R-30.7, R-30.9)", () => {
  it("R-30.9: applied is true only for a status the target did not carry", () => {
    const { fx } = mk();
    const h = handleOf(5);
    expect(fx.applied(h, "Burn")).toBe(true);
    expect(fx.applied(h, "Burn")).toBe(false);
    expect(fx.applied(h, "Poison")).toBe(true);
    fx.expired(h, "Burn");
    expect(fx.applied(h, "Burn")).toBe(true);
    fx.dispose();
  });

  it("R-30.7: Freeze holds the pose until it ends; no other status does", () => {
    const { fx, held } = mk();
    const h = handleOf(5);
    for (const kind of ROSTER.filter((k) => k !== "Freeze")) {
      fx.applied(h, kind);
      expect(held.get(h), kind).toBe(false);
    }
    fx.applied(h, "Freeze");
    expect(held.get(h)).toBe(true);
    fx.expired(h, "Freeze");
    expect(held.get(h)).toBe(false);
    fx.dispose();
  });

  it("R-30.7: only the Slow sprite is laid flat on the ground", () => {
    const { fx } = mk();
    const frame = crowd(1, 3);
    const mesh = fx.root.children[0] as unknown as {
      geometry: { getAttribute(n: string): { array: Float32Array } };
    };
    for (const kind of ROSTER) {
      fx.reset();
      fx.applied(frame.entityHandles[0]!, kind);
      fx.update(frame, 0.1);
      expect(mesh.geometry.getAttribute("aFx").array[1], kind).toBe(kind === "Slow" ? 1 : 0);
    }
    fx.dispose();
  });

  it("R-30.9: five statuses burst, Vulnerability does not, and the bursts share one capped set", () => {
    const pool = createEffectPool();
    const bursts = ROSTER.filter((kind, i) => playStatusBurst(pool, kind, handleOf(i), 0, 0, 0));
    expect([...bursts].sort()).toEqual(["Burn", "Freeze", "Poison", "Shock", "Slow"]);
    expect(pool.liveOfSet(STATUS_SET)).toBe(5);
    expect(Math.max(...pool.life.slice(0, pool.live))).toBeCloseTo(STATUS_BURST_S, 5);
    for (let i = 0; i < 100; i += 1) playStatusBurst(pool, "Burn", handleOf(100 + i), 0, 0, 0);
    expect(pool.liveOfSet(STATUS_SET)).toBe(VFX_INSTANCES_PER_SET_MAX);
  });
});

describe("sprites are capped and culled (R-30.7)", () => {
  it("250 enemies with three statuses each draw at most STATUS_FX_LIVE_MAX sprites", () => {
    const { fx } = mk();
    const frame = crowd(250, 6);
    for (const h of frame.entityHandles) {
      fx.applied(h, "Burn");
      fx.applied(h, "Poison");
      fx.applied(h, "Slow");
    }
    fx.update(frame, 1);
    expect(fx.live).toBe(STATUS_FX_LIVE_MAX);
    fx.dispose();
  });

  it("one entity draws only its STATUS_FX_PER_ENTITY_MAX highest-priority statuses", () => {
    const { fx } = mk();
    const frame = crowd(1, 3);
    for (const kind of ROSTER) fx.applied(frame.entityHandles[0]!, kind);
    fx.update(frame, 1);
    expect(fx.live).toBe(STATUS_FX_PER_ENTITY_MAX);
    const mesh = fx.root.children[0] as unknown as {
      geometry: { getAttribute(n: string): { array: Float32Array } };
    };
    const cells = [0, 1].map((i) => mesh.geometry.getAttribute("aFx").array[i * 4 + 3]);
    expect(cells.sort()).toEqual(
      [STATUS_LOOKS.Freeze.sprite, STATUS_LOOKS.Burn.sprite]
        .map((s) => VFX_SPRITES.indexOf(s))
        .sort(),
    );
    fx.dispose();
  });

  it("an entity beyond STATUS_FX_RANGE_M draws no sprite, one inside does, and the player's come first at the cap", () => {
    const { fx } = mk();
    const far = crowd(10, STATUS_FX_RANGE_M + 5);
    for (const h of far.entityHandles) fx.applied(h, "Burn");
    fx.update(far, 1);
    expect(fx.live).toBe(0);
    const near = crowd(10, STATUS_FX_RANGE_M - 5);
    for (const h of near.entityHandles) fx.applied(h, "Burn");
    fx.update(near, 1);
    expect(fx.live).toBe(10);

    // At the cap the player's sprite still draws: it is first in the mesh.
    const crowded = crowd(200, 4);
    const withPlayer: StatusFrame = {
      entities: new Float32Array([...crowded.entities, 99, 0.5, 0, 0.25, 0, 4, 0]),
      entityHandles: new Float64Array([...crowded.entityHandles, crowded.player.handle]),
      player: crowded.player,
    };
    for (const h of crowded.entityHandles) fx.applied(h, "Burn");
    fx.applied(crowded.player.handle, "Shock");
    fx.update(withPlayer, 1);
    expect(fx.live).toBe(STATUS_FX_LIVE_MAX);
    const mesh = fx.root.children[0] as unknown as {
      instanceMatrix: { array: Float32Array };
    };
    expect([mesh.instanceMatrix.array[12], mesh.instanceMatrix.array[14]]).toEqual([0.5, 0.25]);
    fx.dispose();
  });

  it("update allocates nothing per frame with 250 enemies burning", () => {
    const { fx } = mk();
    const frame = crowd(250, 6);
    for (const h of frame.entityHandles) {
      fx.applied(h, "Burn");
      fx.applied(h, "Shock");
    }
    let t = 0;
    const bytes = minAllocatedBytesPerCall(() => {
      t += 0.016;
      fx.update(frame, t);
    }, 400);
    // One 32-byte literal per sprite would add some 3000 bytes a frame; what remains is boxed doubles.
    expect(bytes).toBeLessThan(900);
    fx.dispose();
  });
});
