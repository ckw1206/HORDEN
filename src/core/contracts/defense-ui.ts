/**
 * `core/contracts/defense-ui` — the goddess defense run's view for the HUD and the altar, and the
 * commands the altar sends down (D-682). Plain data: `ui` may not import `sim` or `content`, so the
 * ids here are strings and indices the UI maps to words.
 */

/** The branch order every array of this view follows: radiance, aegis, bounty, grace. */
export const DEFENSE_BRANCH_IDS = ["radiance", "aegis", "bounty", "grace"] as const;

export interface DefenseUiView {
  /** "PREP" | "ASSAULT" | "KINDLE" | "OVER". */
  readonly phase: string;
  readonly round: number;
  readonly rounds: number;
  /** Seconds left in the prep, 0 outside it. */
  readonly prepSeconds: number;
  /** Monsters of the current wave not yet dead: planned less the ones already down. */
  readonly remaining: number;
  readonly hp: number;
  readonly hpMax: number;
  readonly ward: number;
  readonly devotion: number;
  readonly tiers: readonly number[];
  /** Cost of each branch's next tier; -1 when maxed. */
  readonly costs: readonly number[];
  /** Whether each branch's next tier can be bought now. */
  readonly canBuy: readonly boolean[];
  readonly kindlingCost: number;
  readonly canKindle: boolean;
  /** Indices into the vow table offered now, empty when none. */
  readonly vowOffer: readonly number[];
  /** Index of the vow in force, -1 for none. */
  readonly vow: number;
  /** Index of the current Omen, -1 for none. */
  readonly omen: number;
  readonly elite: boolean;
  readonly boss: boolean;
  /** D-706: while the local hero is down, the player number (from 1) it watches; 0 when up. */
  readonly watching: number;
  /** Heroes down and not yet bought back, the next revive's price and whether it can be bought now. */
  readonly fallen: number;
  readonly reviveCost: number;
  readonly canRevive: boolean;
  readonly lanesMask: number;
  /** True after round 20: the vigil can be banked or staked. */
  readonly kindle: boolean;
  /** Rounds cleared and the Devotion earned so far, for the end screen. */
  readonly roundsCleared: number;
  readonly devotionEarned: number;
  /** Devotion the hero carries from an Ember Offering, Eclipse anchors still standing, braziers burning. */
  readonly carried: number;
  readonly anchorsLeft: number;
  readonly braziersLit: number;
  /** Whether the session is in live play: the altar's keys act only then. */
  readonly live: boolean;
}

export type DefenseUiCommand =
  | { readonly kind: "buy"; readonly branch: number }
  | { readonly kind: "kindling" }
  | { readonly kind: "skipPrep" }
  | { readonly kind: "vow"; readonly index: number }
  | { readonly kind: "kindle"; readonly endless: boolean }
  | { readonly kind: "revive" };
