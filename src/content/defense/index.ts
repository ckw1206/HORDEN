/**
 * `content/defense` — the numbers of Vigil of Solenne, the goddess defense mode (D-682).
 *
 * Solenne, the Hearthwarden (索蘭, 爐火守護者) stands at the map's heart; monsters come in rounds
 * from four lane gates; Devotion (信仰) buys her upgrades at the altar. Everything here is data:
 * `sim/defense` reads it and owns no number of its own. Original names and art only.
 */

/** The five lanes' compass order; a lane id indexes this. */
export const LANE_COUNT = 4;

/** The enemy archetypes a round can draw (ids of `content/enemies`). */
export const DEFENSE_ARCHETYPES = [
  "basic_crawler",
  "fast_skitter",
  "ranged_spitter",
  "tank_bulwark",
  "explosive_bloom",
] as const;
export type DefenseArchetype = (typeof DEFENSE_ARCHETYPES)[number];

export const DEFENSE = {
  /** Rounds in a Standard vigil; the clear of the last one is the win. */
  rounds: 20,
  /** Prep length before each round, seconds. Skippable. */
  prepS: 25,
  /** Seconds over which one round's monsters are released from the gates. */
  spawnWindowS: 40,
  /** After this many seconds of assault the round closes whether or not monsters remain. */
  assaultCapS: 100,
  /** Rounds that are elite rounds (guaranteed promoted pack, an Omen affix). */
  eliteRounds: [3, 8, 13, 18] as readonly number[],
  /** Rounds that are boss rounds (a promoted bulwark host). */
  bossRounds: [5, 10, 15, 20] as readonly number[],
  /** After these rounds' clear a Vow is offered at the next prep. */
  vowRounds: [5, 10, 15] as readonly number[],
  /** Seconds a monster must clear a round in for the Dawn Bonus is `parS(round)`. */
  dawnBonusDevotion: 0.15,
  /** Hard cap on live enemies the mode keeps (R-11.14). */
  maxAlive: 250,
  /** Lane gate distance from the goddess is the arena half-extent minus this, metres. */
  gateInsetM: 14,
  /** Lanes open at most this far from her, so a 240 m arena does not stretch a round into a hike. */
  gateMaxM: 70,
  /** Scatter of a spawn around its gate, metres. */
  gateScatterM: 4,
  /** D-713: no prop or obstacle stands within this of her, so her shrine reads clean. */
  shrineClearM: 16,
  /** D-713: nor within this of a gate, where its portal stands. */
  gateClearM: 7,
} as const;

/** Unit vectors of the four gates, in lane order: north first, clockwise. */
export const GATE_DX = [0, 1, 0, -1] as const;
export const GATE_DZ = [1, 0, -1, 0] as const;

/** Where the vigil stands in an arena: Solenne at its centre, the gates `gateR` from her. */
export function vigilLayout(b: {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}): { x: number; z: number; gateR: number } {
  const half = Math.min(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
  return {
    x: (b.minX + b.maxX) / 2,
    z: (b.minZ + b.maxZ) / 2,
    gateR: Math.min(DEFENSE.gateMaxM, Math.max(20, half - DEFENSE.gateInsetM)),
  };
}

export const GODDESS = {
  baseMaxHp: 1500,
  /** Her body radius for reach tests, metres. */
  /** Her body, metres: the dais and robe (the model is drawn about 3.4 m across to its edge). */
  radiusM: 3.4,
  /** Monsters stop this far outside her body, so they never overlap the robe. */
  standoffM: 0.4,
  /** Pull radius: every monster inside it walks to her instead of the hero. */
  pullRadiusM: 400,
  /** The sanctuary ring: heroes inside it regenerate. */
  sanctuaryRadiusM: 6,
  /** Hero regeneration in the ring, fraction of max health per second. */
  sanctuaryRegenPerS: 0.02,
  /** Prep: she restores this fraction of her max health and her ward refills. */
  prepHealFraction: 0.35,
  /** Dawnbolt: nearest monster in range. */
  boltRangeM: 11,
  boltDamage: 18,
  boltIntervalS: 1,
  /** Radiant Pulse: area damage around her, cooldown and radius. */
  pulseIntervalS: 14,
  pulseRadiusM: 6,
  pulseDamage: 30,
  /** A monster hits her no faster than this, seconds. */
  hitIntervalS: 1.2,
  /** Scales a monster's per-hit damage into goddess damage (hero scale is far lower). */
  hitDamageMult: 0.5,
  /** Scales the damage of a boss's or an elite's skill that covers her (D-686). */
  skillDamageMult: 0.6,
  /** Archetype multipliers on her damage taken: siege bulwarks hit hard, detonators burst. */
  damageMultByArchetype: {
    basic_crawler: 1,
    fast_skitter: 0.7,
    ranged_spitter: 0.8,
    tank_bulwark: 2,
    explosive_bloom: 2.5,
  } as Readonly<Record<DefenseArchetype, number>>,
  /** A hero downed in the run is back at the shrine after base + perDeath, capped. */
  reviveBaseS: 8,
  revivePerDeathS: 2,
  reviveCapS: 20,
} as const;

/** The objectives and enemy variants that give the vigil its variety (D-683). */
export const FIELD = {
  /** Breaker: a bulwark that hits her hard and is slow to fall; replaces some bulwarks from round 6. */
  breakerFromRound: 6,
  breakerChance: 0.5,
  breakerHpMult: 1.6,
  breakerGoddessMult: 3,
  /** Wisp: a skitter that arrives off the lanes and dodges her bolt unless close. */
  wispFromRound: 8,
  wispChance: 0.4,
  wispHpMult: 0.6,
  wispRingM: 40,
  wispBoltBlindM: 5,
  /** Ember Offerings: dropped by elites and bosses, carried to the dais before they gutter. */
  offeringBase: 25,
  offeringPerRound: 5,
  offeringDecayPerS: 0.05,
  offeringMax: 6,
  offeringNearM: 9,
  offeringFarM: 18,
  pickupM: 2.2,
  carryDecayPerS: 0.02,
  /** Lane Braziers: hold one to light it; a lit brazier burns monsters walking past. */
  brazierInwardFrac: 0.55,
  brazierHoldTicks: 120,
  brazierHoldRadiusM: 3,
  brazierLitS: 25,
  brazierBurnRadiusM: 4.5,
  brazierBurnDamage: 12,
  brazierBurnEveryTicks: 30,
  /** Eclipse: on these rounds anchors darken three lanes; she is exposed until all are sealed. */
  eclipseRounds: [10, 20] as readonly number[],
  eclipseAnchors: 3,
  eclipseHoldTicks: 180,
  eclipseBoltScale: 0.5,
  eclipseAnchorFrac: 0.45,
  eclipseHoldRadiusM: 3.2,
  eclipseGoddessDamageMult: 1.3,
  eclipseDevotion: 60,
} as const;

export type BranchId = "radiance" | "aegis" | "bounty" | "grace";
export const BRANCHES: readonly BranchId[] = ["radiance", "aegis", "bounty", "grace"];
/** Devotion cost of tier 1..5 of any branch. */
export const TIER_COSTS: readonly number[] = [40, 80, 140, 220, 350];
export const TIERS = 5;
/** One branch may not run more than this many tiers ahead of the lowest (stops all-in). */
export const BRANCH_LEAD_CAP = 3;

/** Per-tier effect numbers (index 0 = tier 1). Read by `sim/defense/effects`. */
export const TREE = {
  radiance: {
    damagePct: [0.25, 0, 0, 0.4, 0],
    rangeM: [0, 2, 0, 0, 0],
    pierce: [0, 0, 2, 0, 0],
    ratePct: [0, 0, 0, 0.2, 0],
    /** Tier 5: Starfall, an arena-wide strike every `starfallIntervalS`. */
    starfallIntervalS: 60,
    starfallDamage: 120,
  },
  aegis: {
    maxHp: [400, 0, 0, 600, 0],
    ward: [0, 300, 0, 0, 0],
    thornsPct: [0, 0, 0.25, 0, 0],
    /** Tier 5: Sanctuary Dome, 2 s invulnerable under 25% health, once per 3 rounds. */
    domeBelowFraction: 0.25,
    domeS: 2,
    domeRoundCooldown: 3,
  },
  bounty: {
    killPct: [0.2, 0, 0, 0.4, 0],
    /** Fraction of her max health restored by each round clear. */
    clearHealPct: [0, 0.08, 0, 0.08, 0],
    clearPct: [0, 0.3, 0, 0, 0],
    /** Tier 3: interest on unspent Devotion per round clear, fraction, capped. */
    interestPct: [0, 0, 0.05, 0, 0],
    interestCap: 30,
    /** Tier 5: boss and elite rewards double. */
    bossDouble: [false, false, false, false, true],
  },
  grace: {
    /** Heroes within 12 m of her regenerate this extra fraction of max health per second. */
    /** Her own regeneration while a round runs, fraction of max health per second. */
    selfRegenPerS: [0.004, 0, 0.004, 0, 0],
    auraRegenPerS: [0.01, 0, 0, 0, 0],
    reviveFasterPct: [0, 0.3, 0, 0, 0],
    sanctuaryMult: [0, 0, 0, 2, 0],
    /** Tier 3: monsters in the sanctuary slow by this fraction. */
    sanctuarySlow: [0, 0, 0.0, 0, 0],
    /** Tier 5: Second Dawn, once per run she returns to this fraction of max health at death. */
    secondDawnFraction: [0, 0, 0, 0, 0.5],
    auraRadiusM: 12,
  },
} as const;

/** Kindling Draught: spend Devotion to heal her; each use costs more, up to four. */
export const KINDLING = { costs: [30, 60, 120, 240] as readonly number[], healFraction: 0.25 };

/** Devotion sources. */
export const DEVOTION = {
  perKills: 5,
  roundBase: 20,
  roundPerRound: 4,
  bossBase: 40,
  bossPerTier: 10,
  eliteBonus: 20,
} as const;

/** Risk-for-reward Vows, offered at the prep after rounds 5, 10 and 15. */
export interface VowDef {
  readonly id: string;
  /** Multipliers laid on the following rounds. */
  readonly enemyHpMult: number;
  readonly enemyCountMult: number;
  readonly goddessDamageMult: number;
  readonly devotionMult: number;
  readonly goddessMaxHpMult: number;
  readonly kindlingLocked: boolean;
  readonly noPrepHeal: boolean;
  /** Devotion paid when the vow is sworn. */
  readonly upfront: number;
}
const NEUTRAL: Omit<VowDef, "id"> = {
  enemyHpMult: 1,
  enemyCountMult: 1,
  goddessDamageMult: 1,
  devotionMult: 1,
  goddessMaxHpMult: 1,
  kindlingLocked: false,
  noPrepHeal: false,
  upfront: 0,
};
export const VOWS: readonly VowDef[] = [
  { ...NEUTRAL, id: "embers", enemyHpMult: 1.2, devotionMult: 1.3 },
  { ...NEUTRAL, id: "hunger", enemyCountMult: 1.25, devotionMult: 1.3 },
  { ...NEUTRAL, id: "frailty", goddessMaxHpMult: 0.85, upfront: 80 },
  { ...NEUTRAL, id: "silence", kindlingLocked: true, upfront: 120 },
  { ...NEUTRAL, id: "wrath", goddessDamageMult: 1.25, devotionMult: 1.4 },
  { ...NEUTRAL, id: "drought", noPrepHeal: true, devotionMult: 1.25 },
];

/** Omen affixes: one is drawn (seeded) for each elite round and shown at prep. */
export interface OmenDef {
  readonly id: string;
  readonly enemyHpMult: number;
  readonly enemyCountMult: number;
  readonly goddessDamageMult: number;
  readonly devotionMult: number;
}
export const OMENS: readonly OmenDef[] = [
  { id: "ironhide", enemyHpMult: 1.3, enemyCountMult: 1, goddessDamageMult: 1, devotionMult: 1.15 },
  { id: "swarm", enemyHpMult: 0.9, enemyCountMult: 1.4, goddessDamageMult: 1, devotionMult: 1.15 },
  { id: "ruin", enemyHpMult: 1, enemyCountMult: 1, goddessDamageMult: 1.3, devotionMult: 1.2 },
  { id: "gilded", enemyHpMult: 1.1, enemyCountMult: 0.8, goddessDamageMult: 1, devotionMult: 1.4 },
];

/** Co-op scaling (D9 of Duet's research): applied by `playerCount` once the co-op sim lands. */
export function coopScale(players: number): { hp: number; count: number; goddessHp: number } {
  const n = players < 1 ? 0 : players - 1;
  return { hp: 1 + 0.6 * n, count: 1 + 0.35 * n, goddessHp: 1 + 0.25 * n };
}

/** One round's plan. Pure in the round index and the player count. */
export interface RoundPlan {
  readonly round: number;
  /** Total monsters released. */
  readonly count: number;
  /** The difficulty scalar D (R-11.5), clamped to the rulebook's 0.8 - 6.0. */
  readonly d: number;
  /** Active lanes, ascending lane ids. */
  readonly lanes: readonly number[];
  /** Integer weights per `DEFENSE_ARCHETYPES` entry. */
  readonly weights: readonly number[];
  readonly elite: boolean;
  readonly boss: boolean;
  /** Dawn Bonus par time, seconds from assault start. */
  readonly parS: number;
}

const WEIGHT_ROWS: readonly (readonly [number, readonly number[]])[] = [
  // from round, weights [crawler, skitter, spitter, bulwark, bloom]
  [1, [10, 0, 0, 0, 0]],
  [2, [8, 4, 0, 0, 0]],
  [4, [7, 4, 3, 0, 0]],
  [6, [6, 4, 3, 2, 0]],
  [8, [5, 4, 3, 2, 2]],
  [12, [4, 4, 3, 3, 2]],
  [16, [3, 4, 4, 4, 3]],
];

function lanesFor(round: number): readonly number[] {
  if (round <= 4) return round <= 2 ? [0] : [0, 2];
  if (round <= 9) return [0, 1, 2];
  return [0, 1, 2, 3];
}

/** `D(round)`: 0.8 at round 1, +0.2 per round, clamped; endless rounds keep climbing to 6. */
export function roundDifficulty(round: number): number {
  const d = 0.8 + 0.2 * (round - 1);
  return d < 0.8 ? 0.8 : d > 6 ? 6 : d;
}

export function roundPlan(round: number, players = 1): RoundPlan {
  let weights = WEIGHT_ROWS[0]![1];
  for (const [from, row] of WEIGHT_ROWS) if (round >= from) weights = row;
  const scale = coopScale(players);
  const elite = DEFENSE.eliteRounds.includes(round) || (round > DEFENSE.rounds && round % 5 === 3);
  const boss = DEFENSE.bossRounds.includes(round) || (round > DEFENSE.rounds && round % 5 === 0);
  const raw = 10 + 4 * round + (boss ? 6 : 0);
  const count = Math.min(DEFENSE.maxAlive - 20, Math.round(raw * scale.count));
  return {
    round,
    count,
    d: roundDifficulty(round) * (1 + 0.1 * (scale.hp - 1)),
    lanes: lanesFor(round),
    weights,
    elite,
    boss,
    parS: Math.round(40 + 1.5 * count),
  };
}

/**
 * The real bosses of a round (D-683): none except every tenth round, which brings one boss per ten
 * rounds reached, alternating the Rootbeast and the Rootheart, so later boss rounds hold more of
 * them. The mini-boss of every fifth round is the promoted Stormshell the round plan already names.
 */
export function defenseBosses(round: number): readonly string[] {
  if (round < 10 || round % 10 !== 0) return [];
  const out: string[] = [];
  for (let k = 1; k <= round / 10; k += 1) {
    out.push(k % 2 === 0 ? "finalboss_rootheart" : "guardian_rootbeast");
  }
  return out;
}
