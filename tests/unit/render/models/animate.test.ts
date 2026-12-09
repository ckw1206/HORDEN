import { describe, expect, it } from "vitest";
import { minAllocatedBytesPerCall } from "../alloc-guard";
import {
  ANIM_SLOTS,
  PRES_BOB_AMP_FRAC,
  PRES_HIT_FLASH_S,
  PRES_HIT_PUNCH_FRAC,
  PRES_LEAN_MAX_DEG,
  PRES_SPAWN_POP_S,
  PRES_WADDLE_MAX_DEG,
  PRES_WALK_SQUASH_FRAC,
  RECOIL_S,
  createAnimator,
  hash01,
  type AnimProfile,
} from "@/render/models";

/** 09 §10.10 (procedural animation, render only), 09 §4.4 (nothing allocated per frame). */

const WALKER: AnimProfile = {
  bobHz: 1.5,
  squash: 1,
  cyclesPerM: 0.5,
  lean: 1,
  heightM: 2,
  liftM: 0,
};
const STILL: AnimProfile = { ...WALKER, squash: 0, lean: 0, cyclesPerM: 0 };

const FRAME = 1 / 60;

/** The most bytes one 50-row frame may allocate. */
const MAX_ANIMATOR_FRAME_BYTES = 1200;

interface Rig {
  m: Float32Array;
  c: Float32Array;
}
const rig = (): Rig => ({ m: new Float32Array(16), c: new Float32Array([1, 1, 1]) });

/** Draw one row; `colors` is reset to white first, as the bridge writes the tint before applying. */
function draw(
  a: ReturnType<typeof createAnimator>,
  r: Rig,
  lane: number,
  handle: number,
  x: number,
  z: number,
  rotY = 0,
): void {
  r.c[0] = 1;
  r.c[1] = 1;
  r.c[2] = 1;
  a.apply(r.m, 0, r.c, 0, lane, handle, x, 0, z, rotY);
}

/** Run `frames` frames of a row walking along +X at `speed` m/s; returns the final rig. */
function walk(
  a: ReturnType<typeof createAnimator>,
  r: Rig,
  lane: number,
  handle: number,
  speed: number,
  frames: number,
): void {
  let x = 0;
  for (let i = 0; i < frames; i += 1) {
    a.begin(FRAME);
    x += speed * FRAME;
    draw(a, r, lane, handle, x, 0);
  }
}

describe("idle bob — 09 §10.10", () => {
  it("moves a standing model's y by at most PRES_BOB_AMP_FRAC × height, and does move it", () => {
    const a = createAnimator([WALKER]);
    const r = rig();
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 240; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 5, 3, 3);
      lo = Math.min(lo, r.m[13]!);
      hi = Math.max(hi, r.m[13]!);
    }
    const amp = PRES_BOB_AMP_FRAC * WALKER.heightM;
    expect(hi).toBeLessThanOrEqual(amp + 1e-6);
    expect(lo).toBeGreaterThanOrEqual(-amp - 1e-6);
    expect(hi - lo).toBeGreaterThan(amp); // a full cycle spans well over one amplitude
  });

  it("does not bob in step across a crowd: the phase is a hash of the entity slot", () => {
    const a = createAnimator([WALKER]);
    const ys = new Set<number>();
    for (let handle = 1; handle <= 8; handle += 1) {
      const r = rig();
      a.begin(FRAME);
      draw(a, r, 0, handle, handle, 0);
      ys.add(Math.round(r.m[13]! * 1e6));
    }
    expect(ys.size).toBeGreaterThan(4);
    expect(hash01(1)).not.toBe(hash01(2));
  });

  it("adds the lane's lift to y and keeps a bobHz of 0 still", () => {
    const a = createAnimator([{ ...STILL, bobHz: 0, liftM: 0.25 }]);
    const r = rig();
    a.begin(FRAME);
    draw(a, r, 0, 1, 0, 0);
    // Past the spawn pop the model is at full size and exactly lifted.
    for (let i = 0; i < 30; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 1, 0, 0);
    }
    expect(r.m[13]).toBeCloseTo(0.25, 6);
  });
});

describe("walk squash and stretch — 09 §10.10", () => {
  it("scales Y by 1 + k·s and XZ by 1 − k·s/2 with k = PRES_WALK_SQUASH_FRAC × squash, once moving", () => {
    const a = createAnimator([WALKER]);
    const r = rig();
    let maxY = 0;
    let minY = 9;
    for (let i = 0; i < 120; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 1, (i + 1) * 4 * FRAME, 0); // 4 m/s, well above the fade speed
      if (i > 60) {
        const sy = Math.hypot(r.m[4]!, r.m[5]!, r.m[6]!);
        const sxz = Math.hypot(r.m[0]!, r.m[1]!, r.m[2]!);
        maxY = Math.max(maxY, sy);
        minY = Math.min(minY, sy);
        // Volume-ish coupling: stretch in Y is squash of half the amount in XZ.
        expect(sxz - 1).toBeCloseTo(-(sy - 1) / 2, 4);
      }
    }
    expect(maxY).toBeGreaterThan(1 + PRES_WALK_SQUASH_FRAC * 0.8);
    expect(maxY).toBeLessThanOrEqual(1 + PRES_WALK_SQUASH_FRAC + 1e-4);
    expect(minY).toBeLessThan(1 - PRES_WALK_SQUASH_FRAC * 0.8);
  });

  it("fades the motion out when the model stands still, and uses the recipe's squash multiplier", () => {
    const a = createAnimator([WALKER, STILL]);
    const r = rig();
    walk(a, r, 1, 2, 4, 120); // the lane with squash 0 never deforms while walking
    expect(r.m[5]).toBeCloseTo(1, 6);
    expect(r.m[0]).toBeCloseTo(1, 6);

    const b = createAnimator([WALKER]);
    walk(b, r, 0, 1, 4, 120);
    for (let i = 0; i < 120; i += 1) {
      b.begin(FRAME);
      draw(b, r, 0, 1, 4 * 120 * FRAME, 0);
    }
    expect(Math.abs(r.m[5]! - 1)).toBeLessThan(1e-3);
  });

  it("advances the walk phase by distance, so a faster walker is not on the same phase", () => {
    const slow = rig();
    const fast = rig();
    const a = createAnimator([WALKER]);
    const b = createAnimator([WALKER]);
    walk(a, slow, 0, 1, 2, 100);
    walk(b, fast, 0, 1, 5, 100);
    expect(slow.m[5]).not.toBeCloseTo(fast.m[5]!, 3);
  });

  it("does not walk a teleport: a jump longer than a few metres adds no phase", () => {
    const a = createAnimator([WALKER]);
    const r = rig();
    for (let i = 0; i < 90; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 1, 0, 0);
    }
    a.begin(FRAME);
    draw(a, r, 0, 1, 500, 0);
    expect(r.m[5]).toBeCloseTo(1, 4); // standing: no squash from the jump
  });
});

describe("lean — 09 §10.10", () => {
  it("tilts forward up to PRES_LEAN_MAX_DEG at speed and not at all when still", () => {
    const a = createAnimator([WALKER]);
    const r = rig();
    walk(a, r, 0, 1, 4, 120);
    // Column 1 of Ry·Rx·S has y component cos(tilt)·sy and z component sin(tilt)·cos(rotY)·sy at rotY 0.
    const sy = r.m[5]!;
    const tilt = Math.atan2(r.m[6]!, r.m[5]!);
    expect(tilt).toBeGreaterThan(0);
    expect(tilt).toBeLessThanOrEqual((PRES_LEAN_MAX_DEG * Math.PI) / 180 + 1e-4);
    expect(sy).toBeGreaterThan(0);

    const still = createAnimator([WALKER]);
    for (let i = 0; i < 60; i += 1) {
      still.begin(FRAME);
      draw(still, r, 0, 2, 1, 1);
    }
    expect(r.m[6]).toBeCloseTo(0, 6);
  });
});

describe("hit flash — 09 §10.10", () => {
  it("multiplies the colour above 1 for PRES_HIT_FLASH_S, then returns to the tint", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    a.begin(FRAME);
    draw(a, r, 0, 9, 0, 0);
    expect(r.c[0]).toBe(1);
    a.flash(9);
    draw(a, r, 0, 9, 0, 0);
    expect(r.c[0]).toBeGreaterThan(1.5);
    expect(r.c[1]).toBe(r.c[0]);
    let flashedFrames = 0;
    for (let t = 0; t < 0.4; t += FRAME) {
      a.begin(FRAME);
      draw(a, r, 0, 9, 0, 0);
      if (r.c[0]! > 1) flashedFrames += 1;
    }
    expect(flashedFrames * FRAME).toBeLessThanOrEqual(PRES_HIT_FLASH_S + 2 * FRAME);
    expect(flashedFrames).toBeGreaterThan(0);
    expect(r.c[0]).toBe(1);
  });

  it("takes the flash tier from the hit, and every tier reads at the same gain today (09 §7.1)", () => {
    // The tier says which hit a flash is cued for. No rulebook magnitude separates the
    // tiers yet, so a crit and a hit on the player are as bright as a plain hit, and a
    // flash cued with no tier at all still flashes: the look is unchanged.
    const peak = (tier?: "crit" | "self"): number => {
      const a = createAnimator([STILL]);
      const r = rig();
      a.begin(FRAME);
      draw(a, r, 0, 5, 0, 0);
      expect(r.c[0]).toBe(1);
      if (tier === undefined) a.flash(5);
      else a.flash(5, tier);
      // No `begin` between the flash and the draw, so each reading is the flash's peak.
      draw(a, r, 0, 5, 0, 0);
      return r.c[0]!;
    };
    const plain = peak();
    expect(plain).toBeGreaterThan(1.5);
    expect(peak("crit")).toBeCloseTo(plain, 6);
    expect(peak("self")).toBeCloseTo(plain, 6);
  });

  it("flashes only the handle it was told, and a recycled slot is a new entity with no flash", () => {
    const a = createAnimator([STILL]);
    const hit = rig();
    const other = rig();
    a.begin(FRAME);
    draw(a, hit, 0, 1, 0, 0);
    draw(a, other, 0, 2, 0, 0);
    a.flash(1);
    draw(a, hit, 0, 1, 0, 0);
    draw(a, other, 0, 2, 0, 0);
    expect(hit.c[0]).toBeGreaterThan(1);
    expect(other.c[0]).toBe(1);
    // Handle 1 + 2^32 is the same slot, next generation.
    draw(a, hit, 0, 1 + 4294967296, 0, 0);
    expect(hit.c[0]).toBe(1);
  });

  it("keeps a flash that arrives before the entity's first drawn frame", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    a.begin(FRAME);
    a.flash(33);
    draw(a, r, 0, 33, 4, 4);
    expect(r.c[0]).toBeGreaterThan(1);
  });
});

describe("spawn pop — 09 §10.10", () => {
  it("grows a newly seen handle from nothing to full size over PRES_SPAWN_POP_S", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    a.begin(FRAME);
    draw(a, r, 0, 4, 0, 0);
    expect(r.m[0]).toBeLessThan(0.2);
    let previous = r.m[0]!;
    for (let t = FRAME; t < PRES_SPAWN_POP_S - FRAME; t += FRAME) {
      a.begin(FRAME);
      draw(a, r, 0, 4, 0, 0);
      expect(r.m[0]).toBeGreaterThanOrEqual(previous);
      previous = r.m[0]!;
    }
    for (let i = 0; i < 20; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 4, 0, 0);
    }
    expect(r.m[0]).toBeCloseTo(1, 6);
    expect(r.m[5]).toBeCloseTo(1, 6);
  });

  it("eases out: most of the growth lands early and the last of it settles", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    // One extra frame: the window ends at full size, so the sample that lands on 1 is
    // the one after the last whole window fraction.
    const frames = Math.ceil(PRES_SPAWN_POP_S / FRAME) + 1;
    const scale: number[] = [];
    for (let i = 0; i < frames; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 4, 0, 0);
      scale.push(r.m[0]!);
    }
    // Full size at the end of the window, and never shrinking on the way.
    expect(scale[frames - 1]!).toBeCloseTo(1, 3);
    for (let i = 1; i < frames; i += 1) {
      expect(scale[i]!).toBeGreaterThanOrEqual(scale[i - 1]! - 1e-9);
    }
    // A ramp covers equal ground in equal parts of its window. An eased pop spends the
    // first third of the window on most of the distance and the last third on the tail
    // of it, which is what reads as "arrives and settles" (09 §10.10).
    const third = Math.floor(frames / 3);
    const early = scale[third - 1]! - scale[0]!;
    const late = scale[frames - 1]! - scale[frames - 1 - third]!;
    expect(early).toBeGreaterThan(late + 0.1);
    // Still a pop that takes its whole window, not a single-frame snap.
    expect(scale[0]!).toBeLessThan(0.9);
  });
});

describe("matrix — 09 §11.3 (+Z forward), R-14.7", () => {
  it("places the translation in the last column and turns +Z toward +X at positive yaw", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    for (let i = 0; i < 30; i += 1) {
      a.begin(FRAME);
      a.apply(r.m, 0, r.c, 0, 0, 1, 3, 1, -2, Math.PI / 2);
    }
    expect(r.m[12]).toBe(3);
    expect(r.m[14]).toBe(-2);
    // Local +Z (column 2) maps to world +X at a quarter turn.
    expect(r.m[8]).toBeCloseTo(1, 5);
    expect(r.m[10]).toBeCloseTo(0, 5);
  });
});

describe("allocation — 09 §4.4, AGENTS.md §4", () => {
  it("allocates its state once: the buffers are the same objects after many frames", () => {
    const a = createAnimator([WALKER, STILL]);
    const before = a.buffers.slice();
    const r = rig();
    for (let i = 0; i < 500; i += 1) {
      a.begin(FRAME);
      for (let handle = 1; handle <= 64; handle += 1)
        draw(a, r, handle % 2, handle, i * 0.1, handle);
      a.flash(7);
    }
    expect(a.buffers).toHaveLength(before.length);
    a.buffers.forEach((buffer, i) => {
      expect(buffer).toBe(before[i]);
      expect(buffer.length).toBe(i === 0 || i >= 5 ? ANIM_SLOTS : ANIM_SLOTS);
    });
  });

  it("allocates no bytes per call: begin, flash and apply on a crowd (revert: add an array literal to apply)", () => {
    const a = createAnimator([WALKER]);
    const r = rig();
    // Whole-number arguments are passed unboxed; the call itself must not be what allocates.
    const frame = (): void => {
      a.begin(FRAME);
      a.flash(3);
      for (let handle = 1; handle <= 50; handle += 1) draw(a, r, 0, handle, handle, handle);
    };
    // A frame is 50 rows. V8 boxes some doubles it passes between functions (tens of bytes a row
    // at most); one small array per row is over twice this.
    expect(minAllocatedBytesPerCall(frame, 400)).toBeLessThan(MAX_ANIMATOR_FRAME_BYTES);
  });

  it("reset forgets every entity, so a handle seen before pops in again", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    for (let i = 0; i < 30; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 1, 0, 0);
    }
    expect(r.m[0]).toBeCloseTo(1, 6);
    a.reset();
    a.begin(FRAME);
    draw(a, r, 0, 1, 0, 0);
    expect(r.m[0]).toBeLessThan(0.5);
    expect(a.clock).toBeCloseTo(FRAME, 9);
  });
});

/** The length of column `col` of a 4×4 matrix: that axis's scale once rotation is factored out. */
const axisScale = (m: Float32Array, col: number): number =>
  Math.hypot(m[col * 4]!, m[col * 4 + 1]!, m[col * 4 + 2]!);

describe("hit recoil — R-28.5", () => {
  /** A rig past its spawn pop, drawn twice so the scale is settled. */
  const settled = (): { a: ReturnType<typeof createAnimator>; r: Rig } => {
    const a = createAnimator([STILL]);
    const r = rig();
    a.begin(PRES_SPAWN_POP_S * 2); // past the spawn pop
    draw(a, r, 0, 9, 0, 0);
    a.begin(PRES_SPAWN_POP_S * 2);
    draw(a, r, 0, 9, 0, 0);
    return { a, r };
  };

  it("R-28.5: a hit squashes by PRES_HIT_PUNCH_FRAC, eased back over RECOIL_S", () => {
    const { a, r } = settled();
    expect(axisScale(r.m, 1)).toBeCloseTo(1, 6);
    a.flash(9);
    draw(a, r, 0, 9, 0, 0);
    expect(axisScale(r.m, 1)).toBeCloseTo(1 - PRES_HIT_PUNCH_FRAC, 6);
    expect(axisScale(r.m, 0)).toBeCloseTo(1 + PRES_HIT_PUNCH_FRAC / 2, 6);
    // Halfway through the window the smoothstep is at one half.
    a.begin(RECOIL_S / 2);
    draw(a, r, 0, 9, 0, 0);
    expect(axisScale(r.m, 1)).toBeCloseTo(1 - PRES_HIT_PUNCH_FRAC / 2, 6);
    a.begin(RECOIL_S / 2);
    draw(a, r, 0, 9, 0, 0);
    expect(axisScale(r.m, 1)).toBeCloseTo(1, 6);
  });

  it("R-28.5: the recoil runs on its own timer, outlasting the colour flash", () => {
    const { a, r } = settled();
    a.flash(9);
    r.c.set([1, 1, 1]);
    draw(a, r, 0, 9, 0, 0);
    expect(r.c[0]!).toBeGreaterThan(1);
    // Past the flash window, well inside the recoil window.
    a.begin(PRES_HIT_FLASH_S * 1.5);
    r.c.set([1, 1, 1]);
    draw(a, r, 0, 9, 0, 0);
    expect(r.c[0]!).toBe(1);
    expect(axisScale(r.m, 1)).toBeLessThan(1 - 0.25 * PRES_HIT_PUNCH_FRAC);
    expect(RECOIL_S).toBeGreaterThan(PRES_HIT_FLASH_S);
  });
});

describe("walk phase seed — R-28.7", () => {
  it("R-28.7: entities first drawn together start their walk at different phases", () => {
    const WALK: AnimProfile = { ...WALKER, squash: 1, lean: 0, bobHz: 0 };
    const a = createAnimator([WALK]);
    const phases = new Set<number>();
    for (let handle = 1; handle <= 8; handle += 1) {
      const r = rig();
      const poses = new Float32Array(4);
      a.begin(FRAME);
      // Standing still: the phase stays at its seed.
      a.apply(r.m, 0, r.c, 0, 0, handle, 0, 0, 0, 0, poses, 0);
      phases.add(poses[0]!);
    }
    expect(phases.size).toBe(8);
    for (const p of phases) expect(p).toBeGreaterThanOrEqual(0);
  });
});

describe("walk waddle — 09 §10.10", () => {
  const WADDLER: AnimProfile = { ...STILL, cyclesPerM: 0.5, waddle: 1 };
  /** A heading off every axis, so a yaw error in the roll would show in the forward column. */
  const YAW = 0.7;

  it("rolls a walking model both ways about its forward axis, within PRES_WADDLE_MAX_DEG", () => {
    const a = createAnimator([WADDLER]);
    const r = rig();
    let lo = Infinity;
    let hi = -Infinity;
    let x = 0;
    for (let i = 0; i < 240; i += 1) {
      a.begin(FRAME);
      x += 3 * FRAME;
      draw(a, r, 0, 4, x, 0, YAW);
      // With no lean, the X axis's Y component is sin(roll) × scale at any heading.
      const roll = Math.asin(r.m[1]! / axisScale(r.m, 0));
      lo = Math.min(lo, roll);
      hi = Math.max(hi, roll);
    }
    const max = (PRES_WADDLE_MAX_DEG * Math.PI) / 180;
    expect(hi).toBeGreaterThan(max / 2);
    expect(lo).toBeLessThan(-max / 2);
    expect(hi).toBeLessThanOrEqual(max + 1e-6);
    expect(lo).toBeGreaterThanOrEqual(-max - 1e-6);
    // The Z axis stays the model's forward at its heading: a roll never yaws or tilts it.
    expect(r.m[8]!).toBeCloseTo(Math.sin(YAW), 6);
    expect(r.m[9]!).toBeCloseTo(0, 6);
    expect(r.m[10]!).toBeCloseTo(Math.cos(YAW), 6);
  });

  it("does not roll a standing model or a lane with no waddle", () => {
    const standing = createAnimator([WADDLER]);
    const r = rig();
    for (let i = 0; i < 60; i += 1) {
      standing.begin(FRAME);
      draw(standing, r, 0, 4, 1, 1);
      expect(Math.abs(r.m[1]!)).toBe(0);
    }
    const none = createAnimator([{ ...WADDLER, waddle: 0 }]);
    const w = rig();
    walk(none, w, 0, 4, 3, 120);
    expect(Math.abs(w.m[1]!)).toBe(0);
  });
});

describe("attacker tell and status tint — R-30.6, R-30.7", () => {
  const MULT: [number, number, number] = [2.4, 0.5, 0.4];

  it("a tell multiplies the colour by 1 + fraction² × (mult − 1) for the frame it is cued, and not the next", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    a.begin(FRAME);
    a.setTellTint(...MULT);
    a.tell(101, 0.5);
    draw(a, r, 0, 101, 0, 0);
    expect(r.c[0]).toBeCloseTo(1 + 0.25 * 1.4, 5);
    expect(r.c[1]).toBeCloseTo(1 + 0.25 * -0.5, 5);
    expect(r.c[2]).toBeCloseTo(1 + 0.25 * -0.6, 5);
    a.begin(FRAME);
    draw(a, r, 0, 101, 0, 0);
    expect([r.c[0], r.c[1], r.c[2]]).toEqual([1, 1, 1]);
  });

  it("the tell grows with the fraction and only touches the row it names", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    let last = 1;
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      a.begin(FRAME);
      a.setTellTint(...MULT);
      a.tell(101, f);
      draw(a, r, 0, 101, 0, 0);
      expect(r.c[0]).toBeGreaterThanOrEqual(last);
      last = r.c[0]!;
    }
    expect(last).toBeCloseTo(MULT[0], 5);
    draw(a, r, 0, 202, 1, 1);
    expect(r.c[0]).toBe(1);
  });

  it("a standing status tint holds across frames until cleared, and a new entity in the slot has none", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    a.setStatusTint(101, 2, 0.5, 0.25, 0);
    for (let i = 0; i < 3; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 101, 0, 0);
      expect([r.c[0], r.c[1], r.c[2]]).toEqual([2, 0.5, 0.25]);
    }
    a.clearStatusTint(101);
    a.begin(FRAME);
    draw(a, r, 0, 101, 0, 0);
    expect([r.c[0], r.c[1], r.c[2]]).toEqual([1, 1, 1]);
    a.setStatusTint(101, 2, 0.5, 0.25, 0);
    a.begin(FRAME);
    draw(a, r, 0, 101 + ANIM_SLOTS, 0, 0);
    expect([r.c[0], r.c[1], r.c[2]]).toEqual([1, 1, 1]);
  });

  it("a flickering tint swings around its value and stays within the flicker depth", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    a.setStatusTint(101, 2, 2, 2, 1);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 200; i += 1) {
      a.begin(FRAME);
      draw(a, r, 0, 101, 0, 0);
      lo = Math.min(lo, r.c[0]!);
      hi = Math.max(hi, r.c[0]!);
    }
    expect(hi - lo).toBeGreaterThan(0.3);
    expect(lo).toBeGreaterThan(2 * 0.77);
    expect(hi).toBeLessThan(2 * 1.23);
  });

  it("R-30.7: a held pose stops the walk and idle phases and resumes on release", () => {
    const a = createAnimator([WALKER]);
    const r = rig();
    const pose = new Float32Array(4);
    let x = 0;
    const step = (frames: number, speed: number): number[] => {
      for (let i = 0; i < frames; i += 1) {
        a.begin(FRAME);
        x += speed * FRAME;
        a.apply(r.m, 0, r.c, 0, 0, 101, x, 0, 0, 0, pose, 0);
      }
      return [pose[0]!, pose[1]!, pose[3]!, r.m[5]!];
    };
    step(40, 3);
    a.setPoseHold(101, true);
    const held = step(1, 0);
    expect(step(30, 0)).toEqual(held);
    a.setPoseHold(101, false);
    expect(step(30, 3)).not.toEqual(held);
  });

  it("R-30.7: a new entity in a held slot is not held", () => {
    const a = createAnimator([WALKER]);
    const r = rig();
    const pose = new Float32Array(4);
    a.setPoseHold(101, true);
    const phases = [0, 1].map(() => {
      for (let i = 0; i < 10; i += 1) a.begin(FRAME);
      a.apply(r.m, 0, r.c, 0, 0, 101 + ANIM_SLOTS, 0, 0, 0, 0, pose, 0);
      return pose[3];
    });
    expect(phases[0]).not.toBe(phases[1]);
  });

  it("a tell call allocates nothing (revert: add an array literal to tell)", () => {
    const a = createAnimator([STILL]);
    const r = rig();
    let i = 0;
    const bytes = minAllocatedBytesPerCall(() => {
      a.begin(FRAME);
      a.tell(100 + (i & 63), 0.5);
      draw(a, r, 0, 100 + (i & 63), 0, 0);
      i += 1;
    }, 2000);
    expect(bytes).toBeLessThan(100);
  });
});
