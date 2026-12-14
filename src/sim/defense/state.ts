/**
 * `sim/defense/state` — the run state of Vigil of Solenne (D-682).
 *
 * It lives on `Sim.defense`, not on `World`: a defense run is the only run that has it, and a
 * `World` member would enter every other mode's state hash. {@link defenseHash} folds it for the
 * tests and the replay check instead.
 */

import { BRANCHES, DEFENSE, GODDESS, TREE, type BranchId } from "@/content/defense";

/** Ground marks the field can show at once: four braziers, four anchors, the offerings. */
export const MAX_MARKS = 16;

export type DefensePhase = "PREP" | "ASSAULT" | "KINDLE" | "OVER";

/** What the altar panel and the HUD read; never written outside `sim/defense`. */
export interface DefenseState {
  phase: DefensePhase;
  /** The round being prepared or fought, from 1. Above `DEFENSE.rounds` is the endless vigil. */
  round: number;
  /** Ticks since the phase began. */
  phaseTicks: number;
  goddessHp: number;
  goddessMaxHp: number;
  ward: number;
  wardMax: number;
  devotion: number;
  devotionSpent: number;
  /** Tier reached in each of `BRANCHES`, 0-5. */
  tiers: [number, number, number, number];
  /** Kindling Draughts drunk. */
  kindlingUses: number;
  /** Total kills seen and the carry toward the next Devotion. */
  killsSeen: number;
  killCarry: number;
  bigKillsSeen: number;
  /** Monsters of the round in progress released so far, and planned. */
  released: number;
  planned: number;
  /** Ticks to the next release. */
  releaseTicks: number;
  /** Bolt, pulse and starfall countdowns, in ticks. */
  boltTicks: number;
  pulseTicks: number;
  starfallTicks: number;
  /** Players fallen right now, and every fall of the run (D-706). */
  down: number;
  heroDeaths: number;
  /** Revives bought and not yet applied, and revives bought in the run (the next one's price). */
  revivePending: number;
  revivesBought: number;
  /** Vow offer for the coming prep (ids' indices into `VOWS`, or empty) and the vow in force, or -1. */
  vowOffer: number[];
  vowActive: number;
  /** Omen for the coming elite round, or -1. */
  omen: number;
  /** Dome: round it last fired, or 0. Second Dawn used. */
  domeRound: number;
  domeUntil: number;
  secondDawnUsed: boolean;
  /** Rounds cleared, goddess health fraction at the last clear, and the Dawn Bonus latch. */
  roundsCleared: number;
  lastClearHpFraction: number;
  dawnBonusPaid: number;
  /** Total hits she has taken, total damage, total Devotion earned (for results). */
  damageTaken: number;
  devotionEarned: number;
  /** Set when the run should end: the system ends it at the termination step. */
  pendingEnd: "won" | "lost" | null;
  /** The player count the run scales for. */
  players: number;
  /** What render draws: counters that step on each bolt, pulse, starfall and hit on her, and the last bolt's target. */
  boltSeq: number;
  boltX: number;
  boltZ: number;
  pulseSeq: number;
  starfallSeq: number;
  hurtSeq: number;
  /** The goddess's place and the gate distance; set on the first tick from the region. */
  placed: boolean;
  gx: number;
  gz: number;
  gateR: number;
  /** Ticks between two hits on her, per monster handle index, is tracked in this table. */
  nextHitTick: Map<number, number>;
  /** Ember Offerings on the ground (parallel arrays) and the Devotion the hero carries. */
  offerX: number[];
  offerZ: number[];
  offerValue: number[];
  carried: number;
  /** Per lane: the tick a brazier burns out (0 unlit) and the ticks the hero has held it. */
  brazierLitUntil: [number, number, number, number];
  brazierHold: [number, number, number, number];
  /** Per lane: ticks of holding an Eclipse anchor needs, or -1 when the lane has none. */
  anchorHold: [number, number, number, number];
  anchorsLeft: number;
  /** Offerings taken to the dais, for the results. */
  offeringsDelivered: number;
}

export const NO_TICK = -1;

export function createDefenseState(players = 1): DefenseState {
  const maxHp = GODDESS.baseMaxHp;
  return {
    phase: "PREP",
    round: 1,
    phaseTicks: 0,
    goddessHp: maxHp,
    goddessMaxHp: maxHp,
    ward: 0,
    wardMax: 0,
    devotion: 0,
    devotionSpent: 0,
    tiers: [0, 0, 0, 0],
    kindlingUses: 0,
    killsSeen: 0,
    killCarry: 0,
    bigKillsSeen: 0,
    released: 0,
    planned: 0,
    releaseTicks: 0,
    boltTicks: 0,
    pulseTicks: Math.round(GODDESS.pulseIntervalS * 60),
    starfallTicks: Math.round(TREE.radiance.starfallIntervalS * 60),
    down: 0,
    heroDeaths: 0,
    revivePending: 0,
    revivesBought: 0,
    vowOffer: [],
    vowActive: -1,
    omen: -1,
    domeRound: 0,
    domeUntil: NO_TICK,
    secondDawnUsed: false,
    roundsCleared: 0,
    lastClearHpFraction: 1,
    dawnBonusPaid: 0,
    damageTaken: 0,
    devotionEarned: 0,
    pendingEnd: null,
    players,
    boltSeq: 0,
    boltX: 0,
    boltZ: 0,
    pulseSeq: 0,
    starfallSeq: 0,
    hurtSeq: 0,
    placed: false,
    gx: 0,
    gz: 0,
    gateR: 50,
    nextHitTick: new Map(),
    offerX: [],
    offerZ: [],
    offerValue: [],
    carried: 0,
    brazierLitUntil: [0, 0, 0, 0],
    brazierHold: [0, 0, 0, 0],
    anchorHold: [-1, -1, -1, -1],
    anchorsLeft: 0,
    offeringsDelivered: 0,
  };
}

/** Seconds left in the prep phase (0 outside it). */
export function prepSecondsLeft(s: DefenseState): number {
  if (s.phase !== "PREP") return 0;
  const left = DEFENSE.prepS * 60 - s.phaseTicks;
  return left > 0 ? Math.ceil(left / 60) : 0;
}

export function tierOf(s: DefenseState, branch: BranchId): number {
  return s.tiers[BRANCHES.indexOf(branch)] ?? 0;
}

/** FNV-1a over the gameplay fields: the determinism check for a defense run. */
export function defenseHash(s: DefenseState): number {
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    const n = Math.round(v * 1000) | 0;
    for (let i = 0; i < 4; i += 1) {
      h ^= (n >>> (i * 8)) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  mix(s.phase === "PREP" ? 1 : s.phase === "ASSAULT" ? 2 : s.phase === "KINDLE" ? 3 : 4);
  mix(s.round);
  mix(s.phaseTicks);
  mix(s.goddessHp);
  mix(s.goddessMaxHp);
  mix(s.ward);
  mix(s.devotion);
  mix(s.devotionSpent);
  for (const t of s.tiers) mix(t);
  mix(s.kindlingUses);
  mix(s.killsSeen);
  mix(s.released);
  mix(s.planned);
  mix(s.down);
  mix(s.heroDeaths);
  mix(s.revivePending);
  mix(s.revivesBought);
  mix(s.vowActive);
  mix(s.omen);
  mix(s.roundsCleared);
  mix(s.damageTaken);
  mix(s.carried);
  mix(s.anchorsLeft);
  mix(s.offeringsDelivered);
  for (const v of s.offerValue) mix(v);
  for (const v of s.brazierLitUntil) mix(v);
  for (const v of s.anchorHold) mix(v);
  return h >>> 0;
}
