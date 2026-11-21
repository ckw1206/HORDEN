/**
 * The event bindings and the locomotion tracker: R-31.12 (which hit and cast cue), R-31.15
 * (what each event plays and where), R-31.11 (dash, jump, landing, steps), R-31.16 (menu cues).
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import type { GameEvent } from "@/core/events";
import { attackCuesFor } from "@/services/audio/bindings";
import {
  castCueOf,
  createLocomotion,
  EVENT_BINDINGS,
  hitCueOf,
  type BindContext,
  type Mixer,
} from "@/services/audio";
import {
  AUDIO_DASH_SPEED_MPS,
  AUDIO_HEAVY_HIT_AMOUNT,
  AUDIO_STEP_STRIDE_M,
} from "@/services/audio/constants";
import { uiClickCue } from "@/app/shell/audio-host";

interface Played {
  cue: string;
  x?: number;
  z?: number;
}

/** A context whose mixer records plays; `admit` says what `admits` answers. */
function context(opts: { admit?: boolean; at?: Record<number, [number, number]> } = {}) {
  const played: Played[] = [];
  const mixer = {
    admits: () => opts.admit ?? true,
    play: (cue: string, o?: { x?: number; z?: number }) => {
      played.push({ cue, ...(o?.x === undefined ? {} : { x: o.x, z: o.z! }) });
      return true;
    },
  } as unknown as Mixer;
  const ctx: BindContext = {
    mixer,
    playerHandle: 7,
    positionOf: (handle, out) => {
      const p = opts.at?.[handle];
      if (p === undefined) return false;
      out.x = p[0];
      out.z = p[1];
      return true;
    },
  };
  return { ctx, played };
}

const fire = (event: Record<string, unknown>, ctx: BindContext): void => {
  const binding = EVENT_BINDINGS[event["kind"] as keyof typeof EVENT_BINDINGS];
  binding?.play(event as unknown as GameEvent, ctx);
};

const damage = (over: Record<string, unknown>) => ({
  kind: "DamageDealt",
  tick: 1,
  sourceHandle: 7,
  targetHandle: 100,
  amount: 5,
  overkill: 0,
  element: "Physical",
  wasCrit: false,
  abilityId: null,
  ...over,
});

describe("R-31.12 which cue a hit and a cast play", () => {
  it("R-31.12: maps every ability's delivery kind to a registered hit and cast cue", () => {
    const delivered = new Set(ABILITY_DEFS.map((d) => d.deliveryKind));
    expect(delivered.size).toBeGreaterThan(4);
    for (const def of ABILITY_DEFS) {
      expect(castCueOf(def.id), def.id).toMatch(/^cast_/);
      expect(hitCueOf(def.id), def.id).toMatch(/^hit_/);
    }
  });

  // The D-580 attack table, written out per skill: [cast, hit].
  const EXPECTED: Record<string, readonly [string, string]> = {
    bramble_sweep: ["cast_slash", "hit_slash"],
    cleave: ["cast_slash", "hit_slash"],
    thornstorm_flurry: ["cast_slash", "hit_slash"],
    cleaving_wave: ["cast_slash", "hit_slash"],
    wheeling_blade: ["cast_slash", "hit_slash"],
    stone_eruption: ["cast_heavy", "hit_slam"],
    thornline_eruption: ["cast_heavy", "hit_slam"],
    sundering_arc: ["cast_ultimate", "hit_slam"],
    swiftshot: ["cast_bow", "hit_arrow"],
    skyfall_volley: ["cast_bow", "hit_arrow"],
    ember_arrow: ["cast_bow", "hit_fire"],
    rime_arrow: ["cast_bow", "hit_frost"],
    storm_arrow: ["cast_bow", "hit_shock"],
    venom_arrow: ["cast_bow", "hit_poison"],
    cinder_bolt: ["cast_fire", "hit_fire"],
    ember_mote: ["cast_fire", "hit_fire"],
    inferno_maelstrom: ["cast_fire", "hit_fire"],
    flame_nova: ["cast_fire", "hit_explosion"],
    pyre_cataclysm: ["cast_ultimate", "hit_explosion"],
    frost_shard: ["cast_frost", "hit_frost"],
    tide_lance: ["cast_frost", "hit_frost"],
    glacial_bloom: ["cast_frost", "hit_frost"],
    deep_current: ["cast_frost", "hit_frost"],
    voltaic_arc: ["cast_shock", "hit_shock"],
    root_network: ["cast_earth", "hit_earth"],
    creeping_blight: ["cast_poison", "hit_poison"],
    umbral_darts: ["cast_shadow", "hit_shadow"],
    umbral_tempest: ["cast_shadow", "hit_shadow"],
    quickening_gale: ["cast_ultimate", "hit_ultimate"],
    verdant_maw: ["cast_ultimate", "hit_ultimate"],
  };

  it("R-31.18: gives every skill the cast and hit cue of its attack kind, element and override", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(ABILITY_DEFS.map((d) => d.id).sort());
    for (const def of ABILITY_DEFS) {
      expect([castCueOf(def.id), hitCueOf(def.id)], def.id).toEqual(EXPECTED[def.id]);
    }
  });

  it("R-31.18: falls back to the delivery kind's cues for a physical skill with no row of its own", () => {
    const of = (deliveryKind: string, element = "Physical", isUltimate = false) =>
      attackCuesFor({ id: "no_such_skill", deliveryKind, element, isUltimate } as never);
    expect(of("projectile")).toEqual({ cast: "cast_projectile", hit: "hit_projectile" });
    expect(of("chain")).toEqual({ cast: "cast_projectile", hit: "hit_projectile" });
    expect(of("ground_zone")).toEqual({ cast: "cast_area", hit: "hit_area" });
    expect(of("aura")).toEqual({ cast: "cast_support", hit: "hit_area" });
    expect(of("summon")).toEqual({ cast: "cast_support", hit: "hit_light" });
    expect(of("melee_arc", "Fire")).toEqual({ cast: "cast_fire", hit: "hit_fire" });
    expect(of("aoe_burst", "Fire")).toEqual({ cast: "cast_fire", hit: "hit_explosion" });
    expect(of("aoe_burst", "Water", true)).toEqual({ cast: "cast_ultimate", hit: "hit_ultimate" });
  });

  it("R-31.12: falls back to the light hit for an unknown skill or none", () => {
    expect(hitCueOf(null)).toBe("hit_light");
    expect(hitCueOf("no_such_skill")).toBe("hit_light");
  });
});

describe("R-31.15 events to cues", () => {
  const melee = ABILITY_DEFS.find((d) => d.deliveryKind === "melee_arc" && !d.isUltimate)!.id;

  it("R-31.15: plays player_hurt, centred, for a hit on the player", () => {
    const { ctx, played } = context({ at: { 7: [1, 1] } });
    fire(damage({ targetHandle: 7, amount: 1, wasCrit: true }), ctx);
    expect(played).toEqual([{ cue: "player_hurt" }]);
  });

  it("R-31.12: plays heavy over the attack's cue and layers the crit ping over either, placed at the target", () => {
    const { ctx, played } = context({ at: { 100: [4, -3] } });
    fire(damage({ wasCrit: true, amount: 1, abilityId: "frost_shard" }), ctx);
    fire(damage({ wasCrit: true, amount: 1000, abilityId: melee }), ctx);
    fire(damage({ amount: AUDIO_HEAVY_HIT_AMOUNT, abilityId: melee }), ctx);
    fire(damage({ amount: AUDIO_HEAVY_HIT_AMOUNT - 1, abilityId: melee }), ctx);
    fire(damage({ amount: 1, abilityId: null }), ctx);
    expect(played).toEqual([
      { cue: "hit_frost", x: 4, z: -3 },
      { cue: "hit_crit_ping", x: 4, z: -3 },
      { cue: "hit_slam", x: 4, z: -3 },
      { cue: "hit_crit_ping", x: 4, z: -3 },
      { cue: "hit_slam", x: 4, z: -3 },
      { cue: "hit_slash", x: 4, z: -3 },
      { cue: "hit_light", x: 4, z: -3 },
    ]);
  });

  it("R-31.12: plays the slam for a heavy Physical hit only; a heavy elemental hit keeps its own cue, crit or not", () => {
    const { ctx, played } = context({ at: { 100: [4, -3] } });
    const fireSkill = ABILITY_DEFS.find(
      (d) => d.element === "Fire" && hitCueOf(d.id) === "hit_fire",
    )!.id;
    fire(damage({ amount: 60, element: "Fire", abilityId: fireSkill }), ctx);
    fire(damage({ amount: 60, element: "Physical", abilityId: melee }), ctx);
    fire(damage({ amount: 60, element: "Fire", abilityId: fireSkill, wasCrit: true }), ctx);
    fire(damage({ amount: 60, element: "Fire", abilityId: "pyre_cataclysm" }), ctx);
    expect(played.map((p) => p.cue)).toEqual([
      "hit_fire",
      "hit_slam",
      "hit_fire",
      "hit_crit_ping",
      "hit_explosion",
    ]);
  });

  it("R-31.12: plays an ultimate's cast once, from its AbilityFired, not again for UltimateUsed", () => {
    const { ctx, played } = context();
    const ultimate = ABILITY_DEFS.find((d) => d.isUltimate)!.id;
    const origin = { x: 1, y: 0, z: 2 };
    fire({ kind: "AbilityFired", tick: 1, ownerHandle: 7, abilityId: ultimate, slotIndex: 255, targetHandle: 0, origin }, ctx); // prettier-ignore
    fire({ kind: "UltimateUsed", tick: 1, ownerHandle: 7, abilityId: ultimate }, ctx);
    expect(played).toEqual([{ cue: "cast_ultimate", x: 1, z: 2 }]);
  });

  it("R-31.15: plays a hit centred when the target is not drawn, and looks nothing up when the mixer would drop it", () => {
    const { ctx, played } = context();
    fire(damage({}), ctx);
    expect(played).toEqual([{ cue: "hit_light" }]);
    let looked = 0;
    const refused = context({ admit: false });
    const counting: BindContext = { ...refused.ctx, positionOf: () => (looked += 1) > 0 };
    fire(damage({}), counting);
    expect(refused.played).toEqual([]);
    expect(looked).toBe(0);
  });

  it("R-31.15: plays enemy_death for an enemy's death only, a boss telegraph at the boss, and the boss stinger", () => {
    const { ctx, played } = context({ at: { 100: [2, 2], 200: [9, 9] } });
    fire({ kind: "EntityDied", tick: 1, handle: 7, sourceHandle: 100 }, ctx);
    fire({ kind: "EntityDied", tick: 1, handle: 100, sourceHandle: 7 }, ctx);
    fire(
      { kind: "TelegraphStarted", tick: 1, handle: 200, telegraphKind: "slam", windupTicks: 30 },
      ctx,
    );
    fire({ kind: "BossDefeated", tick: 1, handle: 200, tier: "boss" }, ctx);
    expect(played).toEqual([
      { cue: "enemy_death", x: 2, z: 2 },
      { cue: "boss_telegraph", x: 9, z: 9 },
      { cue: "stinger_boss_defeated" },
    ]);
  });

  it("R-31.15: plays boss_impact for a knockback on the player but not on an enemy", () => {
    const { ctx, played } = context();
    fire(
      { kind: "KnockbackApplied", tick: 1, targetHandle: 100, sourceHandle: 7, impulse: 3 },
      ctx,
    );
    fire(
      { kind: "KnockbackApplied", tick: 1, targetHandle: 7, sourceHandle: 200, impulse: 3 },
      ctx,
    );
    expect(played).toEqual([{ cue: "boss_impact" }]);
  });

  it("R-31.15: places a cast at its origin, and the ultimate, pickups and loot as the rules say", () => {
    const { ctx, played } = context();
    fire(
      {
        kind: "AbilityFired",
        tick: 1,
        ownerHandle: 7,
        abilityId: melee,
        slotIndex: 0,
        targetHandle: 100,
        origin: { x: 3, y: 0, z: 4 },
      },
      ctx,
    );
    fire({ kind: "XpCollected", tick: 1, orbValue: 1, totalXp: 1, level: 1 }, ctx);
    fire({ kind: "EssenceBanked", tick: 1, amount: 1, reason: "kill", total: 1, x: 6, z: 7 }, ctx);
    fire(
      {
        kind: "LootDropped",
        tick: 1,
        lootIndex: 0,
        lootKind: "gold",
        rarity: null,
        amount: 1,
        x: 1,
        z: 2,
      },
      ctx,
    );
    fire({ kind: "LootCollected", tick: 1, lootIndex: 0 }, ctx);
    fire({ kind: "GoldMerged", tick: 1, lootIndex: 0, amount: 1 }, ctx);
    expect(played).toEqual([
      { cue: "cast_slash", x: 3, z: 4 },
      { cue: "xp_pickup" },
      { cue: "essence_pickup", x: 6, z: 7 },
      { cue: "loot_drop", x: 1, z: 2 },
      { cue: "loot_pickup" },
      { cue: "loot_pickup" },
    ]);
  });

  it("R-31.15: plays the level-up, upgrade and run-end cues, and nothing for an abandoned run", () => {
    const { ctx, played } = context();
    fire({ kind: "LevelUpOffered", tick: 1, level: 2, candidates: [] }, ctx);
    fire(
      { kind: "UpgradeApplied", tick: 1, upgradeDefId: "u", newLevel: 1, category: "ability" },
      ctx,
    );
    fire({ kind: "RunEnded", tick: 1, outcome: "victory", runTimeS: 1 }, ctx);
    fire({ kind: "RunEnded", tick: 1, outcome: "failure", runTimeS: 1 }, ctx);
    fire({ kind: "RunEnded", tick: 1, outcome: "abandoned", runTimeS: 1 }, ctx);
    expect(played.map((p) => p.cue)).toEqual([
      "stinger_level_up",
      "upgrade_chosen",
      "stinger_victory",
      "stinger_defeat",
    ]);
  });

  it("R-31.15: has no binding for an event that stays silent", () => {
    for (const kind of [
      "RunStarted",
      "EntitySpawned",
      "WaveStarted",
      "DamageEvaded",
      "UltimateUsed",
    ] as const) {
      expect(EVENT_BINDINGS[kind], kind).toBeUndefined();
    }
  });
});

describe("R-31.11 locomotion cues", () => {
  const FRAME = 1 / 60;

  function walk(speedMps: number, frames: number, grounded = true) {
    const loco = createLocomotion();
    const out: string[] = [];
    const cue = (id: string) => out.push(id);
    let x = 0;
    for (let i = 0; i < frames; i += 1) {
      loco.update(x, 0, 0, grounded, FRAME, cue);
      x += speedMps * FRAME;
    }
    return out;
  }

  it("R-31.11: steps once per stride on foot", () => {
    const seconds = 4;
    const speed = 6;
    const out = walk(speed, seconds * 60);
    expect(out.every((c) => c === "step")).toBe(true);
    expect(out.length).toBe(Math.floor((speed * seconds) / AUDIO_STEP_STRIDE_M));
  });

  it("R-31.11: is silent standing still and in the air", () => {
    expect(walk(0, 120)).toEqual([]);
    expect(walk(6, 120, false)).toEqual([]);
  });

  it("R-31.11: plays one dash at the start of a dash and no steps while dashing", () => {
    const loco = createLocomotion();
    const out: string[] = [];
    let x = 0;
    loco.update(x, 0, 0, true, FRAME, (c) => out.push(c));
    for (let i = 0; i < 12; i += 1) {
      x += (AUDIO_DASH_SPEED_MPS + 15) * FRAME;
      loco.update(x, 0, 0, true, FRAME, (c) => out.push(c));
    }
    expect(out).toEqual(["dash"]);
    // A second dash after standing still is a new dash.
    loco.update(x, 0, 0, true, FRAME, (c) => out.push(c));
    x += (AUDIO_DASH_SPEED_MPS + 15) * FRAME;
    loco.update(x, 0, 0, true, FRAME, (c) => out.push(c));
    expect(out).toEqual(["dash", "dash"]);
  });

  it("R-31.11: plays a jump on leaving the ground climbing, and a landing on touching down, but not a step off a ledge", () => {
    const loco = createLocomotion();
    const out: string[] = [];
    const cue = (c: string) => out.push(c);
    loco.update(0, 0, 0, true, FRAME, cue);
    loco.update(0, 0.2, 0, false, FRAME, cue);
    loco.update(0, 0.5, 0, false, FRAME, cue);
    loco.update(0, 0, 0, true, FRAME, cue);
    expect(out).toEqual(["jump", "land"]);
    const ledge = createLocomotion();
    const off: string[] = [];
    ledge.update(0, 3, 0, true, FRAME, (c) => off.push(c));
    ledge.update(0, 2.99, 0, false, FRAME, (c) => off.push(c));
    expect(off).toEqual([]);
  });

  it("R-31.11: only re-baselines after a long gap or a reset (no sound for a teleport)", () => {
    const loco = createLocomotion();
    const out: string[] = [];
    const cue = (c: string) => out.push(c);
    loco.update(0, 0, 0, true, FRAME, cue);
    loco.update(500, 0, 0, true, 1, cue);
    loco.reset();
    loco.update(900, 0, 0, true, FRAME, cue);
    loco.update(900.01, 0, 0, true, FRAME, cue);
    expect(out).toEqual([]);
  });
});

describe("R-31.16 menu sounds", () => {
  /** A stand-in for an element: `closest` returns it when its tag matches. */
  const el = (attrs: Record<string, string>, tag = "button") => {
    const node = {
      tag,
      closest: () => (tag === "button" ? node : null),
      getAttribute: (name: string) => attrs[name] ?? null,
    };
    return node as unknown as Element;
  };

  it.each([
    ["begin-run", "ui_confirm"],
    ["start-play", "ui_confirm"],
    ["lab-buy-vitality", "ui_confirm"],
    ["results-restart", "ui_confirm"],
    ["settings-back", "ui_back"],
    ["pause-exit", "ui_back"],
    ["level-up-skip", "ui_back"],
    ["pause-resume", "ui_back"],
    ["tab-lab", "ui_tab"],
    ["settings-section-audio", "ui_tab"],
    ["pause-tab-build", "ui_tab"],
    ["level-up-card-0", "ui_click"],
    ["", "ui_click"],
  ])("R-31.16: a click on %s plays %s", (testid, cue) => {
    expect(uiClickCue(el(testid === "" ? {} : { "data-testid": testid }))).toBe(cue);
  });

  it("R-31.16: plays the error cue on an aria-disabled button and nothing off a control", () => {
    expect(uiClickCue(el({ "aria-disabled": "true", "data-testid": "begin-run" }))).toBe(
      "ui_error",
    );
    expect(uiClickCue(el({}, "div"))).toBeNull();
    expect(uiClickCue(null)).toBeNull();
  });
});
