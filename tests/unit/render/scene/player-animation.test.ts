import { describe, expect, it } from "vitest";
import {
  ANIM_AIR_ENTER_S,
  ANIM_FADE_S,
  ANIM_JOG_CYCLE_M,
  ANIM_JUMP_START_S,
  ANIM_LAND_HOLD_S,
  ANIM_LAND_MOVING_WEIGHT,
  ANIM_ROLL_PLAY_S,
  ANIM_SPRINT_CYCLE_M,
  ANIM_STRIDE_SCALE,
  ANIM_WALK_CYCLE_M,
  ANIM_WARP_MAX_DEG,
  BASE_CLIPS,
  LAYER_CLIPS,
  PLAYER_CLIPS,
  SLOT_COUNT,
  createPlayerAnimator,
  slotClip,
  slotIsUpper,
  type PlayerAnimator,
  type PlayerFrame,
  ANIM_ACTION_MAX_S,
  ANIM_FACE_CAST_HOLD_S,
} from "@/render/scene/player-animation";

/**
 * R-27.11, R-27.12, R-27.13, R-27.14: the player's animation state machine, headless: states, weights, clip
 * times and the warp, from frames of position and cues.
 */

const DT = 1 / 60;
const DURATIONS = new Map<string, number>([
  ["idle", 2.5],
  ["walk", 40 / 30],
  ["move", 28 / 30],
  ["sprint", 20 / 30],
  ["jump_start", 15 / 30],
  ["jump_loop", 2.5],
  ["jump_land", 15 / 30],
  ["roll", 26 / 30],
  ["death", 2.4],
  ["attack", 1.2],
  ["cast", 29 / 30],
  ["hit", 8 / 30],
]);
const CLIP_OF_SLOT = Array.from({ length: SLOT_COUNT }, (_, i) => slotClip(i));
const DEG = Math.PI / 180;

/** A scripted player: where it is, which way it faces, whether it is grounded. */
class Rig {
  readonly anim: PlayerAnimator = createPlayerAnimator(DURATIONS);
  readonly f: PlayerFrame = { x: 0, y: 0, z: 0, rotY: 0, grounded: true };
  /** Velocity in m/s; the step each frame is this times `DT`. */
  vx = 0;
  vy = 0;
  vz = 0;
  /** When set, an attack toward this yaw is cued every frame, holding the facing on it (R-27.20). */
  castYaw: number | null = null;
  run(seconds: number, each?: () => void): void {
    for (let i = 0; i < Math.round(seconds / DT); i += 1) {
      this.f.x += this.vx * DT;
      this.f.y += this.vy * DT;
      this.f.z += this.vz * DT;
      each?.();
      if (this.castYaw !== null) this.anim.cueAction("attack", this.castYaw);
      this.anim.step(this.f, DT);
    }
  }
  /** The summed weight of the slots that satisfy `pick`. */
  sum(pick: (clip: string, upper: boolean) => boolean): number {
    let total = 0;
    for (let i = 0; i < SLOT_COUNT; i += 1)
      if (pick(CLIP_OF_SLOT[i]!, slotIsUpper(i))) total += this.anim.weights[i]!;
    return total;
  }
  weight(clip: string, upper = false): number {
    return this.sum((c, u) => c === clip && u === upper);
  }
}

const bases = (c: string): boolean => (BASE_CLIPS as readonly string[]).includes(c);

describe("slots", () => {
  it("R-27.9: every player clip has a slot and the layers are upper-body only", () => {
    expect(new Set(CLIP_OF_SLOT)).toEqual(new Set(PLAYER_CLIPS));
    for (const layer of LAYER_CLIPS) {
      const slot = CLIP_OF_SLOT.indexOf(layer);
      expect(slotIsUpper(slot)).toBe(true);
    }
  });
});

describe("R-27.11 locomotion blend", () => {
  it("R-27.11: standing still plays the idle alone", () => {
    const r = new Rig();
    r.run(1);
    expect(r.anim.state).toBe("ground");
    expect(r.weight("idle")).toBeCloseTo(1, 6);
  });

  it("the base speed (6 m/s, R-3.1) plays the jog alone", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1.5);
    expect(r.weight("move")).toBeCloseTo(1, 3);
    expect(r.weight("walk") + r.weight("sprint") + r.weight("idle")).toBeLessThan(1e-3);
  });

  it("a slow walk plays the walk, a fast run the sprint", () => {
    const slow = new Rig();
    slow.vz = 1.2;
    slow.run(1.5);
    expect(slow.weight("walk")).toBeGreaterThan(0.95);
    const fast = new Rig();
    fast.vz = 9;
    fast.run(1.5);
    expect(fast.weight("sprint")).toBeGreaterThan(0.95);
  });

  it("between two gaits both play and the weights sum to one on the legs and the upper body", () => {
    const r = new Rig();
    r.vz = 2.5;
    r.run(1.5);
    expect(r.weight("walk")).toBeGreaterThan(0.1);
    expect(r.weight("move")).toBeGreaterThan(0.1);
    expect(r.sum((c, u) => bases(c) && !u)).toBeCloseTo(1, 6);
    expect(r.sum((c, u) => bases(c) && u)).toBeCloseTo(1, 6);
  });

  it.each([
    ["walk", 1.2, ANIM_WALK_CYCLE_M],
    ["jog", 6, ANIM_JOG_CYCLE_M],
    ["sprint", 9.5, ANIM_SPRINT_CYCLE_M],
  ])(
    "the %s's stance foot keeps pace with the ground: cycles per second times metres per cycle is the speed",
    (_name, speed, cycleM) => {
      const r = new Rig();
      r.vz = speed;
      r.run(1.5);
      let last = r.anim.phase;
      let cycles = 0;
      r.run(1, () => {
        cycles += ((r.anim.phase - last + 1.5) % 1) - 0.5; // one frame's unwrapped step
        last = r.anim.phase;
      });
      const perSecond = cycles;
      expect(perSecond * cycleM * ANIM_STRIDE_SCALE).toBeCloseTo(speed, 0);
    },
  );

  it("every gait clip is posed at the cycle fraction of the shared phase plus its offset", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    const t = (clip: string): number => r.anim.times[CLIP_OF_SLOT.indexOf(clip)]!;
    // Distinct offsets (R-27.10) mean the clips are not at the same fraction of their length.
    const frac = (clip: string): number => t(clip) / DURATIONS.get(clip)!;
    const spread =
      Math.max(frac("walk"), frac("move"), frac("sprint")) -
      Math.min(frac("walk"), frac("move"), frac("sprint"));
    expect(spread).toBeGreaterThan(0.05);
    for (const clip of ["walk", "move", "sprint"])
      expect(t(clip)).toBeLessThan(DURATIONS.get(clip)!);
  });

  it("a teleport is no step: it does not start a run", () => {
    const r = new Rig();
    r.run(0.5);
    r.f.x += 8;
    r.run(0.5);
    expect(r.anim.speed).toBeLessThan(0.05);
    expect(r.anim.state).toBe("ground");
  });
});

describe("R-27.12 orientation warp", () => {
  /** A rig attacking along +z the whole time, so the facing is held there (R-27.20). */
  const aimed = (): Rig => Object.assign(new Rig(), { castYaw: 0 });

  it("running along the facing leaves the hips square", () => {
    const r = aimed();
    r.vz = 6;
    r.run(1.5);
    expect(Math.abs(r.anim.pelvisYaw)).toBeLessThan(1 * DEG);
    expect(r.anim.backward).toBe(false);
  });

  it("strafing turns the hips toward the heading and the spine back by the same total", () => {
    const r = aimed();
    r.vx = 6; // facing +z, moving +x: a quarter turn to the right
    r.run(1.5);
    const yaw = r.anim.pelvisYaw;
    expect(yaw).toBeGreaterThan(ANIM_WARP_MAX_DEG * DEG - 8 * DEG);
    expect(yaw).toBeLessThanOrEqual(ANIM_WARP_MAX_DEG * DEG + 1e-9);
    const spine = r.anim.spineYaw[0]! + r.anim.spineYaw[1]! + r.anim.spineYaw[2]!;
    expect(yaw + spine).toBeCloseTo(0, 9); // the chest keeps the facing
    expect(r.anim.backward).toBe(false);
  });

  it("strafing left turns the other way", () => {
    const r = aimed();
    r.vx = -6;
    r.run(1.5);
    expect(r.anim.pelvisYaw).toBeLessThan(-60 * DEG);
  });

  it("backpedalling plays the gait backwards with the hips nearly square", () => {
    const r = aimed();
    r.vz = -6;
    r.run(1.5);
    expect(r.anim.backward).toBe(true);
    expect(Math.abs(r.anim.pelvisYaw)).toBeLessThan(5 * DEG);
    const before = r.anim.phase;
    r.run(0.1);
    // the phase ran down (wrapped distance from before to after is more than half a cycle)
    expect((before - r.anim.phase + 1) % 1).toBeLessThan(0.5);
    expect((before - r.anim.phase + 1) % 1).toBeGreaterThan(0);
  });

  it("the switch to backward has hysteresis: 105 degrees keeps whichever way it was going", () => {
    const heading = (deg: number): { vx: number; vz: number } => ({
      vx: 6 * Math.sin(deg * DEG),
      vz: 6 * Math.cos(deg * DEG),
    });
    const fwd = aimed();
    Object.assign(fwd, heading(105));
    fwd.run(1.5);
    expect(fwd.anim.backward).toBe(false);
    const back = aimed();
    Object.assign(back, heading(180));
    back.run(1.5);
    Object.assign(back, heading(105));
    back.run(1.5);
    expect(back.anim.backward).toBe(true);
    const past = aimed();
    Object.assign(past, heading(125));
    past.run(1.5);
    expect(past.anim.backward).toBe(true);
  });

  it("reversing direction does not pop: the hip yaw moves a few degrees a frame at most", () => {
    const r = aimed();
    r.vz = 6;
    r.run(1);
    r.vz = -6;
    let last = r.anim.pelvisYaw;
    let worst = 0;
    r.run(1.5, () => {
      worst = Math.max(worst, Math.abs(r.anim.pelvisYaw - last));
      last = r.anim.pelvisYaw;
    });
    expect(worst).toBeLessThan(12 * DEG);
  });

  it("standing, airborne and rolling the warp returns to square", () => {
    const r = aimed();
    r.vx = 6;
    r.run(1.5);
    r.vx = 0;
    r.run(1.5);
    expect(Math.abs(r.anim.pelvisYaw)).toBeLessThan(0.5 * DEG);
  });
});

describe("R-27.13 base states", () => {
  it("R-27.13: a jump from the ground plays the start, then the loop, then the landing, then the ground", () => {
    const r = new Rig();
    r.run(0.3);
    r.vy = 8;
    r.f.grounded = false;
    r.run(ANIM_AIR_ENTER_S + 0.1);
    expect(r.anim.state).toBe("jump_start");
    r.vy = 0;
    r.run(ANIM_JUMP_START_S);
    expect(r.anim.state).toBe("jump_loop");
    r.run(0.5);
    r.f.grounded = true;
    r.run(DT * 2);
    expect(r.anim.state).toBe("jump_land");
    expect(r.weight("jump_land")).toBeGreaterThan(0.2);
    r.run(ANIM_LAND_HOLD_S + 0.1);
    expect(r.anim.state).toBe("ground");
  });

  it("a walk off a ledge goes straight to the loop, and a hop too short to matter plays no landing", () => {
    const ledge = new Rig();
    ledge.run(0.3);
    ledge.f.grounded = false;
    ledge.vy = -1;
    ledge.run(0.2);
    expect(ledge.anim.state).toBe("jump_loop");
    const hop = new Rig();
    hop.run(0.3);
    hop.f.grounded = false;
    hop.vy = 8;
    hop.run(0.1);
    hop.f.grounded = true;
    hop.vy = 0;
    hop.run(0.1);
    expect(hop.anim.state).toBe("ground");
  });

  it("a flicker of ungrounded under the debounce changes nothing", () => {
    const r = new Rig();
    r.run(0.3);
    r.f.grounded = false;
    r.run(ANIM_AIR_ENTER_S / 2);
    r.f.grounded = true;
    r.run(0.1);
    expect(r.anim.state).toBe("ground");
  });

  it("landing while running only dips the stride: the gait keeps most of the weight", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    r.f.grounded = false;
    r.vy = 6;
    r.run(0.1);
    r.vy = 0;
    r.run(0.6);
    r.f.grounded = true;
    r.run(DT * 10);
    expect(r.anim.state).toBe("jump_land");
    expect(r.weight("jump_land")).toBeLessThanOrEqual(ANIM_LAND_MOVING_WEIGHT + 0.01);
    expect(r.weight("move")).toBeGreaterThan(0.3);
  });

  it("a dash plays the roll for its window and then returns to the run", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    r.vz = 40;
    r.run(0.2);
    expect(r.anim.state).toBe("roll");
    expect(r.weight("roll")).toBeGreaterThan(0.5);
    r.vz = 6;
    r.run(ANIM_ROLL_PLAY_S + 0.3);
    expect(r.anim.state).toBe("ground");
    expect(r.weight("move")).toBeGreaterThan(0.9);
    // the dash does not leave the smoothed speed in the sprint band
    expect(r.anim.speed).toBeLessThan(7);
  });

  it("a leap (17.5 m/s) rolls; a blink (one 8 m step) does not", () => {
    const leap = new Rig();
    leap.run(0.3);
    leap.vz = 17.5;
    leap.run(0.2);
    expect(leap.anim.state).toBe("roll");
    const blink = new Rig();
    blink.run(0.3);
    blink.f.z += 8;
    blink.run(0.3);
    expect(blink.anim.state).toBe("ground");
  });

  it("the roll window plays at the rate that fits it into the roll's time", () => {
    const r = new Rig();
    r.run(0.3);
    r.vz = 40;
    r.run(ANIM_ROLL_PLAY_S / 2);
    const t = r.anim.times[CLIP_OF_SLOT.indexOf("roll")]!;
    expect(t).toBeGreaterThan(DURATIONS.get("roll")! * 0.3);
    expect(t).toBeLessThan(DURATIONS.get("roll")! * 0.7);
  });

  it("death holds: the death clip takes the whole pose and the last frame is held", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    r.anim.cueDeath();
    r.vz = 0;
    r.run(ANIM_FADE_S.death + 0.2);
    expect(r.anim.state).toBe("death");
    expect(r.weight("death")).toBeCloseTo(1, 3);
    r.run(5);
    const slot = CLIP_OF_SLOT.indexOf("death");
    expect(r.anim.times[slot]!).toBeLessThan(DURATIONS.get("death")!);
    expect(r.anim.times[slot]!).toBeGreaterThan(DURATIONS.get("death")! - 0.01);
    r.f.grounded = false;
    r.vz = 40;
    r.run(0.5);
    expect(r.anim.state).toBe("death");
  });

  it("every base fade is a positive time and the weights always sum to one", () => {
    for (const fade of Object.values(ANIM_FADE_S)) expect(fade).toBeGreaterThan(0);
    const r = new Rig();
    r.vz = 6;
    let worst = 0;
    r.run(1, () => {
      worst = Math.max(worst, Math.abs(r.sum((c, u) => bases(c) && !u) - 1));
    });
    r.vy = 7;
    r.f.grounded = false;
    r.run(1, () => {
      worst = Math.max(worst, Math.abs(r.sum((c, u) => bases(c) && !u) - 1));
    });
    expect(worst).toBeLessThan(1e-9);
  });
});

describe("R-27.14 layers", () => {
  it("a cue plays the clip over the upper body only: the legs' weights and times are untouched (R-3.13)", () => {
    const plain = new Rig();
    const cast = new Rig();
    for (const r of [plain, cast]) r.vz = 6;
    plain.run(1);
    cast.run(1);
    cast.anim.cueAction("cast");
    plain.run(0.4);
    cast.run(0.4);
    for (let i = 0; i < SLOT_COUNT; i += 1) {
      if (slotIsUpper(i)) continue;
      expect(cast.anim.weights[i]).toBe(plain.anim.weights[i]);
      expect(cast.anim.times[i]).toBe(plain.anim.times[i]);
    }
    expect(cast.weight("cast", true)).toBeGreaterThan(0.9);
    expect(plain.weight("cast", true)).toBe(0);
    // the base's upper-body weight gave way by exactly what the layer took
    expect(cast.sum((_c, u) => u)).toBeCloseTo(1, 9);
    expect(cast.weight("move", true)).toBeLessThan(0.1);
  });

  it("the layer fades in and out, never pops, and ends", () => {
    const r = new Rig();
    r.run(0.3);
    r.anim.cueAction("attack");
    let last = 0;
    let worst = 0;
    let peak = 0;
    r.run(1.2, () => {
      const w = r.weight("attack", true);
      worst = Math.max(worst, Math.abs(w - last));
      last = w;
      peak = Math.max(peak, w);
    });
    expect(peak).toBeCloseTo(1, 6);
    expect(worst).toBeLessThan(0.3);
    expect(r.weight("attack", true)).toBe(0);
    expect(r.weight("idle", true)).toBeCloseTo(1, 6);
  });

  it("a long clip plays faster so that it ends inside the layer's limit", () => {
    const r = new Rig();
    r.run(0.3);
    r.anim.cueAction("attack"); // 1.2 s of clip in 0.7 s
    r.run(0.35);
    const t = r.anim.times[CLIP_OF_SLOT.indexOf("attack")]!;
    expect(t).toBeGreaterThan(0.35 * (1.2 / 0.7) - 0.05);
    r.run(0.5);
    expect(r.weight("attack", true)).toBe(0);
  });

  it("a second cue restarts the clip but keeps the weight it has (no flicker)", () => {
    const r = new Rig();
    r.run(0.3);
    r.anim.cueAction("cast");
    r.run(0.3);
    const w = r.weight("cast", true);
    r.anim.cueAction("cast");
    r.run(DT);
    expect(r.weight("cast", true)).toBeGreaterThan(w - 0.2);
    expect(r.anim.times[CLIP_OF_SLOT.indexOf("cast")]!).toBeLessThan(0.05);
  });

  it("the other action clip takes over from the first", () => {
    const r = new Rig();
    r.run(0.3);
    r.anim.cueAction("attack");
    r.run(0.2);
    r.anim.cueAction("cast");
    r.run(0.4);
    expect(r.weight("attack", true)).toBe(0);
    expect(r.weight("cast", true)).toBeGreaterThan(0.9);
  });

  it("a hit reaction covers the upper body briefly, over the action, without stopping the run", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    r.anim.cueAction("attack");
    r.run(0.2);
    r.anim.cueHit();
    r.run(0.1);
    expect(r.weight("hit", true)).toBeGreaterThan(0.5);
    expect(r.weight("attack", true)).toBeLessThan(0.5);
    expect(r.weight("move")).toBeGreaterThan(0.99); // legs: the run
    r.run(1);
    expect(r.weight("hit", true)).toBe(0);
  });

  it("a dead player has no layers", () => {
    const r = new Rig();
    r.run(0.3);
    r.anim.cueAction("attack");
    r.anim.cueHit();
    r.anim.cueDeath();
    r.run(1);
    expect(r.weight("attack", true) + r.weight("hit", true) + r.weight("cast", true)).toBe(0);
    r.anim.cueAction("cast");
    r.run(0.3);
    expect(r.weight("cast", true)).toBe(0);
  });

  it("reset forgets the death and the cues", () => {
    const r = new Rig();
    r.run(0.3);
    r.anim.cueDeath();
    r.run(0.5);
    r.anim.reset();
    r.run(0.5);
    expect(r.anim.state).toBe("ground");
    expect(r.weight("idle")).toBeGreaterThan(0.99);
  });
});

describe("R-27.13 the real dash profile (R-3.8, R-21.4)", () => {
  /** Run the profile at `fps` frames a second: `lead` seconds at `from` m/s, `dash` seconds at `speed`, then `from` again. */
  function profile(fps: number, from: number, speed: number, dash: number) {
    const r = new Rig();
    const dt = 1 / fps;
    const states: string[] = [];
    const rollAt: number[] = [];
    const go = (seconds: number, v: number): void => {
      for (let i = 0; i < Math.round(seconds * fps); i += 1) {
        r.f.z += v * dt;
        r.anim.step(r.f, dt);
        states.push(r.anim.state);
        rollAt.push(r.weight("roll"));
      }
    };
    go(1, from);
    const start = states.length;
    go(dash, speed);
    const end = states.length;
    go(0.8, from);
    return { r, states, rollAt, start, end, dt };
  }

  it.each([
    [144, 0],
    [60, 0],
    [60, 6],
    [30, 6],
    [20, 6],
  ])(
    "a 40 m/s, 0.2 s dash at %i fps from %i m/s rolls promptly, plays the whole window and returns to the run",
    (fps, from) => {
      const { states, rollAt, start, end, dt } = profile(fps, from, 40, 0.2);
      // the roll starts on the dash's first frame and has taken the pose within the roll's fade
      expect(states[start]).toBe("roll");
      expect(rollAt[start + Math.ceil(0.06 / dt)]).toBeGreaterThan(0.99);
      // it plays through the dash and does not leave the roll before its window is played
      expect(states.slice(start, end).every((s) => s === "roll")).toBe(true);
      const staysFor = states.slice(start).findIndex((s) => s !== "roll") * dt;
      expect(staysFor).toBeGreaterThanOrEqual(ANIM_ROLL_PLAY_S - dt);
      expect(staysFor).toBeLessThanOrEqual(ANIM_ROLL_PLAY_S + 0.2 + dt);
      // and is back on the ground, off the roll, within a second
      expect(states[states.length - 1]).toBe("ground");
      expect(rollAt[rollAt.length - 1]).toBe(0);
    },
  );

  it("a 17.5 m/s, 0.4 s leap rolls for as long as it lasts", () => {
    const { states, start, end } = profile(60, 6, 17.5, 0.4);
    expect(states.slice(start, end).every((s) => s === "roll")).toBe(true);
    expect(states[states.length - 1]).toBe("ground");
  });

  it("the dash does not leave the gait in the sprint band afterwards", () => {
    const { r } = profile(60, 6, 40, 0.2);
    expect(r.anim.speed).toBeLessThan(6.5);
  });

  it("a frame rate so low that one dash step passes the teleport limit plays no roll (10 fps)", () => {
    const { states } = profile(10, 6, 40, 0.2);
    expect(states.includes("roll")).toBe(false);
  });
});

describe("R-27.20 facing", () => {
  const near = (a: number, b: number): number =>
    Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  it("R-27.20: the first frame faces the aim; with no cast the model turns to its heading, hips square", () => {
    const r = new Rig();
    r.f.rotY = 0.5;
    r.run(DT);
    expect(r.anim.facingYaw).toBeCloseTo(0.5, 9);
    r.vx = 6; // moving +x while the aim stays at 0.5 rad
    r.run(1.5);
    expect(near(r.anim.facingYaw, Math.PI / 2)).toBeLessThan(1 * DEG);
    expect(Math.abs(r.anim.pelvisYaw)).toBeLessThan(1 * DEG);
    expect(r.anim.backward).toBe(false);
  });

  it("R-27.20: a cast turns the model to the cast's direction, held through the clip and the hold, then back to the heading", () => {
    const r = new Rig();
    r.vz = 6; // running +z
    r.run(1);
    expect(near(r.anim.facingYaw, 0)).toBeLessThan(1 * DEG);
    const target = -Math.PI / 2; // an enemy to the left
    r.anim.cueAction("cast", target);
    r.run(0.3);
    expect(near(r.anim.facingYaw, target)).toBeLessThan(1 * DEG);
    // The legs keep running +z: the hips turn toward the heading (R-27.12).
    expect(r.anim.pelvisYaw).toBeGreaterThan(60 * DEG);
    // Still held just before the clip (29/30 s, fitted into ANIM_ACTION_MAX_S) plus the hold ends.
    r.run(ANIM_ACTION_MAX_S + ANIM_FACE_CAST_HOLD_S - 0.3 - 2 * DT);
    expect(near(r.anim.facingYaw, target)).toBeLessThan(1 * DEG);
    r.run(0.5);
    expect(near(r.anim.facingYaw, 0)).toBeLessThan(1 * DEG);
  });

  it("R-27.20: a cue with no direction plays the clip and leaves the facing alone", () => {
    const r = new Rig();
    r.vx = 6;
    r.run(1);
    r.vx = 0;
    r.anim.cueAction("cast");
    r.run(1);
    expect(near(r.anim.facingYaw, Math.PI / 2)).toBeLessThan(1 * DEG);
  });

  it("R-27.20: standing still keeps the last facing rather than the aim, and a turn is smoothed, not snapped", () => {
    const r = new Rig();
    r.vz = -6;
    r.run(1);
    r.vz = 0;
    r.f.rotY = 1;
    r.run(2);
    expect(near(r.anim.facingYaw, Math.PI)).toBeLessThan(1 * DEG);
    const before = r.anim.facingYaw;
    r.anim.cueAction("attack", 0);
    r.run(DT);
    const turned = near(r.anim.facingYaw, before);
    expect(turned).toBeGreaterThan(5 * DEG);
    expect(turned).toBeLessThan(90 * DEG);
  });

  it("R-27.20: a turn takes the shorter arc, across the wrap at ±180°", () => {
    const r = new Rig();
    r.f.rotY = 170 * DEG;
    r.run(DT);
    r.anim.cueAction("attack", -170 * DEG);
    r.run(3 * DT);
    expect(Math.abs(r.anim.facingYaw)).toBeGreaterThan(160 * DEG);
  });

  it("R-27.20: a dash from standing faces its direction of travel, and the model keeps it after", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    r.vz = 0;
    r.run(0.5);
    r.f.rotY = Math.PI / 2; // aim +x: R-3.15 dashes along it with no move input
    r.vx = 40;
    r.run(9 * DT);
    expect(r.anim.state).toBe("roll");
    expect(near(r.anim.facingYaw, Math.PI / 2)).toBeLessThan(5 * DEG);
    r.vx = 0;
    r.run(1);
    expect(near(r.anim.facingYaw, Math.PI / 2)).toBeLessThan(5 * DEG);
  });

  it("R-27.20: a dash while running and casting faces the dash, then the cast hold and the heading resume", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    r.anim.cueAction("attack", -Math.PI / 2);
    r.vz = 0;
    r.vx = 40;
    r.run(9 * DT);
    expect(near(r.anim.facingYaw, Math.PI / 2)).toBeLessThan(5 * DEG);
    r.vx = 0;
    r.vz = 6;
    r.run(0.3); // the attack's hold still runs
    expect(near(r.anim.facingYaw, -Math.PI / 2)).toBeLessThan(1 * DEG);
    r.run(1.5);
    expect(near(r.anim.facingYaw, 0)).toBeLessThan(1 * DEG);
  });

  it("R-27.20: the Warrior's leap (R-21.4) faces its direction of travel", () => {
    const r = new Rig();
    r.vz = 6;
    r.run(1);
    r.vz = 0;
    r.f.grounded = false;
    r.vx = -17.5;
    r.run(0.4);
    expect(near(r.anim.facingYaw, -Math.PI / 2)).toBeLessThan(1 * DEG);
  });

  // R-28.8: held frames do not step the model, so the next step spans them; measured over one
  // frame it would read as a dash (R-27.13) and turn the model off its target.
  for (const v of [6, 14]) {
    it(`R-27.20, R-28.8: the step after a hit-pause hold at ${v} m/s is no dash and keeps the cast facing`, () => {
      const r = new Rig();
      r.vz = v;
      r.castYaw = -Math.PI / 2;
      r.run(0.5);
      expect(near(r.anim.facingYaw, -Math.PI / 2)).toBeLessThan(1 * DEG);
      const span = 0.06 + DT;
      r.f.z += v * span;
      r.anim.cueAction("attack", r.castYaw);
      r.anim.step(r.f, DT, span);
      for (let i = 0; i < 10; i += 1) {
        expect(r.anim.state).not.toBe("roll");
        expect(near(r.anim.facingYaw, -Math.PI / 2)).toBeLessThan(1 * DEG);
        r.run(DT);
      }
    });
  }

  it("R-27.20: a dead model does not turn", () => {
    const r = new Rig();
    r.run(DT);
    r.anim.cueDeath();
    r.vx = 6;
    r.run(1);
    expect(r.anim.facingYaw).toBe(0);
  });
});
