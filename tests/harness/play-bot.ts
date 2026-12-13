/**
 * `tests/harness/play-bot` — a deterministic player for whole-run headless gates.
 *
 * The bot is an **input producer**: each tick it reads the sim (player and enemy
 * positions, the boss, the stage machine, the open offer) and returns an `InputFrame`
 * for `stepSimulation`, and it answers an open level-up or round-end screen through
 * `deliverLevelUpSelection`, the same entrypoint the overlay uses. It never writes sim
 * state and has no clock, no unseeded randomness and no iteration-order dependence:
 * every decision is a pure function of the sim's current state, so two runs of one seed
 * produce identical frames (`AGENTS.md` §4).
 *
 * Behaviour, in priority order:
 *  1. A ground telegraph about to erupt: step out of its radius, along the heading that
 *     leaves it soonest with no solid, ramp side or bound in the way.
 *  2. A boss move winding up within {@link BOSS_DODGE_M}: step back and aside, out of its
 *     reach and its line (`06` §11).
 *  3. Low health: break contact — flee the whole pack and the boss (circling the
 *     boss, never into a wall corner) until the run's regen (`R-7.2`) restores
 *     the engage threshold, or until the health has not risen for
 *     {@link RETREAT_STALL_TICKS} (the base regen is 0); a retreat that ends unhealed is
 *     not entered again.
 *  4. A live portal (unless {@link PlayBotOptions.holdPortal} is false): walk onto
 *     its anchor and hold (`R-1.9`), sidestepping demons near it.
 *  5. Region 3 before the boss trigger: walk away from the spawn point (`R-13.6`).
 *  6. Otherwise kite: flee demons inside {@link THREAT_RADIUS_M}, orbit a live boss at
 *     {@link BOSS_RING_M}, collect XP orbs, else close on the nearest demon so the
 *     automatic fire reaches it. The walls pull toward the region's centre.
 *  7. Dash (away from the threat) when swarmed or escaping, fire the ultimate when
 *     the swarm is dense or a boss is up, hop when a demon is on top of the player.
 *
 * While a boss is up, a move into a wall or a ramp's side slides along it instead.
 *
 * Close range: a run whose starting ability (active slot 0, `R-20.6`) delivers as a
 * `melee_arc` cannot hit from a kiting distance, so for it (and only for it;
 * {@link PlayBotOptions.closeRange}) the bot fights in reach instead:
 *  - it aims at the nearest demon every tick, since a `directional` swing goes where the
 *    aim points (`R-5.6`), and sends its move camera-relative to that aim (`R-3.3`);
 *  - priority 6 closes on the nearest demon and holds at {@link MELEE_HOLD_M} rather than
 *    fleeing the pack, rings a live boss at {@link MELEE_BOSS_RING_M} rather than at
 *    {@link BOSS_RING_M}, and collects orbs only while no demon is inside
 *    {@link THREAT_RADIUS_M};
 *  - priority 3 starts the retreat at {@link MELEE_RETREAT_HP_FRAC} (the retreat itself is
 *    the same flee);
 *  - priority 7 dashes only to escape (a telegraph or the retreat), since a dash goes along
 *    the move and the move now points into the pack.
 * Every other run's frames are those of the ranged bot above, byte for byte.
 *
 * Card choice: a fixed preference by upgrade category, powers (ability upgrades, new
 * abilities, passives, specials) before attributes, ties broken by the offer's drawn
 * order. A new ability taken with every active slot full replaces the lowest-level active
 * skill, ties by the lowest slot index (`R-10.9`).
 */

import type { InputFrame } from "@/core/input";
import { INPUT_BUTTON } from "@/core/input";
import type { ContentRegistry } from "@/content/registry";
import type { UpgradeDef } from "@/content/upgrades";
import { requireRegion } from "@/content/maps";
import { difficulty, roundWaveOf } from "@/sim/spawn";
import { deliverLevelUpSelection } from "@/sim/progression";
import { CATEGORY_TAKES_ACTIVE_SLOT } from "@/core/content-enums";
import { lowestFreeActiveSlot, type AbilitySlots } from "@/sim/abilities";
import { bossEncountersFor } from "@/sim/boss";
import { bossMoveEffectFor, type BossMoveEffectDef } from "@/content/bosses";
import { probeBlocked, rampBlocks, sampleSupportHeight, solidsFor } from "@/sim/world";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { PLAYER_CAPSULE_HEIGHT_M, PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import type { AbilityDef } from "@/content/abilities";
import { atan2Of, sinCosOf, type SinCos } from "@/core/math";
import type { Sim } from "@/sim";

/** Demons within this distance push the bot, metres. */
export const THREAT_RADIUS_M = 7;
/** Orbs inside this distance are collected when nothing threatens, metres. */
export const ORB_SEEK_M = 9;
/** The distance the bot holds from a live boss, metres. */
export const BOSS_RING_M = 11;
/** Inside this fraction of the region's half extent the walls exert nothing. */
const WALL_FREE_FRACTION = 0.6;
/** Demons this close count as "on top of" the player, metres. */
const CLOSE_M = 2.5;
/** Ticks between two dash presses. */
const DASH_GAP_TICKS = 20;
/** Ticks between two jump presses. */
const JUMP_GAP_TICKS = 120;
/** Margin kept outside a ground telegraph's radius, metres. */
const HAZARD_MARGIN_M = 1.5;
/** A telegraph this close to erupting while the player is inside it triggers a dash. */
const HAZARD_DASH_TICKS = 45;
/** Extra escape cost, metres, of a heading pointed straight at the boss. */
const ESCAPE_BOSS_COST_M = 2;
/** How far ahead the bot checks that its move is not into a wall, metres. */
const STEER_PROBE_M = 0.5;
/** A slide along a face is kept while its alignment with the goal heading stays above this (cosine). */
const SLIDE_TURN_BACK = -0.5;
/** Spacing of the ramp-side samples along a checked path, metres. */
const ESCAPE_SAMPLE_M = 0.5;
const DIAG = Math.SQRT1_2;
/** The telegraph escape headings, in tie-break order. */
const ESCAPE_HEADINGS: readonly Xz[] = Object.freeze([
  { x: 1, z: 0 },
  { x: DIAG, z: DIAG },
  { x: 0, z: 1 },
  { x: -DIAG, z: DIAG },
  { x: -1, z: 0 },
  { x: -DIAG, z: -DIAG },
  { x: 0, z: -1 },
  { x: DIAG, z: -DIAG },
]);
/** Demons inside this radius count toward the ultimate trigger, metres. */
const ULT_RADIUS_M = 8;
/** Demons inside {@link ULT_RADIUS_M} that fire the ultimate. */
const ULT_COUNT = 6;
/** Health fraction below which the bot breaks contact to recover (R-7.2). */
const RETREAT_HP_FRAC = 0.3;
/** Health fraction the regen must restore before the bot re-engages. */
const RETURN_HP_FRAC = 0.75;
/** Weight of the demon push against the anchor pull while holding a portal. */
const PORTAL_FLEE_WEIGHT = 4;
/** Within this distance of a boss whose move is winding up, the bot dodges it, metres. */
const BOSS_DODGE_M = 12;
/** Ticks a retreat may go without healing before the bot re-engages. */
const RETREAT_STALL_TICKS = 600;
/** Demons within this distance pull the fleeing bot, metres — wider than
 * {@link THREAT_RADIUS_M} so the flee vector steers away from the pursuers
 * rather than only the ones already in contact. */
const RETREAT_THREAT_M = 24;
/** Radial pull away from a live boss while retreating — its hits scale above
 * the demons', so it sets the escape direction. */
const RETREAT_BOSS_RADIAL = 2.5;
/** Tangential share of the boss flee: circle the arena instead of running
 * straight away from it into the far wall. */
const RETREAT_BOSS_TANGENT = 1.5;

/** A close-range bot stops closing on a demon this near, metres (inside `cleave`'s reach). */
export const MELEE_HOLD_M = 1.6;
/** The distance a close-range bot holds from a live boss, metres. */
export const MELEE_BOSS_RING_M = 2.4;
/** Health fraction below which a close-range bot breaks contact (R-7.2): higher than
 * {@link RETREAT_HP_FRAC}, since a bot in reach takes contact damage every tick and cannot
 * kite while it waits for the retreat to open a gap. */
const MELEE_RETREAT_HP_FRAC = 0.5;

/** Offer categories, most wanted first. */
export const CATEGORY_RANK: Readonly<Record<string, number>> = Object.freeze({
  AbilityUpgrade: 0,
  NewAbility: 1,
  Passive: 2,
  Special: 3,
  Attribute: 4,
});

type Region = ReturnType<typeof requireRegion>;

/**
 * `R-10.9` — the active slot a new ability replaces: `-1` while a slot is free, else the
 * lowest-level skill in slots `1..`, ties by the lowest index. Slot 0 is never a target.
 */
export function replaceTarget(slots: AbilitySlots): number {
  if (lowestFreeActiveSlot(slots) >= 0) return -1;
  let best = -1;
  for (let i = 1; i < slots.active.length; i += 1) {
    const instance = slots.active[i];
    if (instance == null) continue;
    if (best < 0 || instance.level < slots.active[best]!.level) best = i;
  }
  return best;
}

interface Xz {
  x: number;
  z: number;
}

type StoreView<T> = { slots(): Iterable<number>; get(index: number): T | undefined };
type TransformView = { positionOf(index: number): { x: number; z: number } | undefined };

/** One record per stage transition the bot observed, for the run's trace. */
export interface GateRecord {
  readonly tick: number;
  readonly regionIndex: number;
  readonly state: string;
  readonly d: number;
  readonly level: number;
  readonly health: number;
  readonly maxHealth: number;
  readonly kills: number;
}

/** The totals {@link PlayBot} keeps. */
export interface BotStats {
  dashes: number;
  jumps: number;
  ultimates: number;
  picks: number;
  roundPicks: number;
  emptyOffers: number;
  /** Offers whose every candidate was a fallback record. */
  gates: GateRecord[];
  minHealthFrac: number;
  /**
   * Health the player lost, summed over ticks: each tick's drop in absolute health. Damage that
   * a shield absorbs, or that a heal on the same tick outweighs, does not count; a max-health
   * gain does not count either, unlike a drop in {@link minHealthFrac}.
   */
  healthLost: number;
}

/** Construction-time deviations from the shipped bot. Every default is the
 * shipped behaviour, so an option-less construction is the ordinary bot. */
export interface PlayBotOptions {
  /** When false a live portal never pulls the bot: the portal-hold branch is
   * skipped and the ordinary kiting branches keep the frame, so the bot does
   * not walk onto the anchor. The charge (`R-1.9`) is a pure distance test, so
   * what this removes is the seek — release still needs the radius. */
  readonly holdPortal?: boolean;
  /** Fight in reach (the header's "Close range"). Omitted, it is true exactly when the run's
   * starting ability (active slot 0) delivers as a `melee_arc`, read from the ability data. */
  readonly closeRange?: boolean;
}

/** Fixed per-run bot state. */
export class PlayBot {
  readonly stats: BotStats = {
    dashes: 0,
    jumps: 0,
    ultimates: 0,
    picks: 0,
    roundPicks: 0,
    emptyOffers: 0,
    gates: [],
    minHealthFrac: 1,
    healthLost: 0,
  };

  readonly #sim: Sim;
  readonly #content: ContentRegistry;
  readonly #enemies: StoreView<{ faction?: number }>;
  readonly #transforms: TransformView;
  readonly #bosses: { slots(): Iterable<number> } | undefined;
  readonly #players: StoreView<Record<string, number>>;
  readonly #health: StoreView<{ health: number; maxHealth: number }>;
  readonly #setting: "easy" | "normal" | "hard";
  readonly #holdPortal: boolean;
  readonly #near: Xz[] = [];
  readonly #escape: Xz = { x: 0, z: 0 };
  /** The heading out of a boss dash's line or a boss leap's landing circle (D-685). */
  readonly #moveEscape: Xz = { x: 0, z: 0 };
  /** The {@link ESCAPE_HEADINGS} index the bot is sliding along a face on, or -1. */
  #slide = -1;
  #lastDash = -1e9;
  #lastJump = -1e9;
  #lastGateKey = "";
  #lastHealth = -1;
  #hurtTick = -1e9;
  #retreating = false;
  #retreatHp = 0;
  #retreatRiseTick = 0;
  #retreatBarredUntil = 0;
  /** {@link PlayBotOptions.closeRange}, resolved; null until the run's slots exist. */
  #closeRange: boolean | null;
  /** The close-range bot's aim yaw, kept while no demon is live. */
  #aimYaw = 0;
  readonly #trig: SinCos = { sin: 0, cos: 0 };

  constructor(
    sim: Sim,
    content: ContentRegistry,
    setting: "easy" | "normal" | "hard",
    options: PlayBotOptions = {},
  ) {
    this.#sim = sim;
    this.#content = content;
    this.#setting = setting;
    this.#holdPortal = options.holdPortal ?? true;
    this.#closeRange = options.closeRange ?? null;
    const stores = sim.world.stores.byName;
    this.#enemies = stores.get("Enemy") as StoreView<{ faction?: number }>;
    this.#transforms = stores.get("Transform") as TransformView;
    this.#bosses = stores.get("Boss") as { slots(): Iterable<number> } | undefined;
    this.#players = stores.get("Player") as StoreView<Record<string, number>>;
    this.#health = stores.get("Health") as StoreView<{ health: number; maxHealth: number }>;
  }

  /** The `R-11.5` difficulty scalar the run would spawn at right now, at the run's own setting. */
  currentD(): number {
    const w = this.#sim.world;
    return difficulty({
      runTimeS: w.run.runTimeS,
      regionIndex: w.stage.regionIndex,
      playerLevel: w.progression.level,
      setting: this.#setting,
      roundWave: roundWaveOf(w.budget.mode, w.stage.state, w.stage.waveIndex),
    });
  }

  /** The player's current and maximum HP, or null when no player row exists. */
  playerHealth(): { health: number; maxHealth: number } | null {
    for (const slot of this.#players.slots()) {
      const h = this.#health.get(slot);
      if (h !== undefined) return h;
    }
    return null;
  }

  /**
   * D-685: whether the bot stands in the marked line of a boss dash or the marked landing circle
   * of a boss leap that is winding up; when it does, `out` is the heading that leaves it (across
   * the line, away from the landing).
   */
  #movingMoveEscape(here: Xz, out: Xz): boolean {
    const encounters = bossEncountersFor(this.#sim.world);
    let slotAt = 0;
    const slots = Array.from(this.#bosses?.slots() ?? []);
    for (let e = 0; e < encounters.length; e += 1) {
      const enc = encounters[e]!;
      const slot = slots[slotAt];
      slotAt += 1;
      if (slot === undefined || enc.fsm.movePhase !== "windup" || enc.fsm.currentMoveId === null) {
        continue;
      }
      let effect: BossMoveEffectDef | undefined;
      for (const phase of enc.def.phases) {
        if (phase.index !== enc.fsm.phaseIndex) continue;
        for (const move of phase.moves) {
          if (move.id === enc.fsm.currentMoveId) effect = bossMoveEffectFor(move.abilityRef);
        }
      }
      if (effect === undefined || !((effect.travelM ?? 0) > 0)) continue;
      const margin = PLAYER_CAPSULE_RADIUS_M + 0.8;
      if (effect.landing === true) {
        const land = enc.motion;
        if (land === undefined || !land.hasLand) continue;
        const dx = here.x - land.landX;
        const dz = here.z - land.landZ;
        const d = Math.hypot(dx, dz);
        if (d > effect.reachM + margin) continue;
        if (d > 1e-3) {
          out.x = dx / d;
          out.z = dz / d;
        } else {
          // Standing on the mark: leave away from the boss.
          const bx = here.x - (this.bossPosition()?.x ?? here.x - 1);
          const bz = here.z - (this.bossPosition()?.z ?? here.z);
          const bl = Math.max(Math.hypot(bx, bz), 1e-3);
          out.x = bx / bl;
          out.z = bz / bl;
        }
        return true;
      }
      const pos = this.#transforms.positionOf(slot);
      const row = (
        this.#transforms as unknown as {
          get(i: number): { facingX: number; facingZ: number } | undefined;
        }
      ).get(slot);
      if (pos === undefined || row === undefined) continue;
      const fl = Math.hypot(row.facingX, row.facingZ);
      if (!(fl > 0)) continue;
      const fx = row.facingX / fl;
      const fz = row.facingZ / fl;
      const along = (here.x - pos.x) * fx + (here.z - pos.z) * fz;
      const across = (here.x - pos.x) * -fz + (here.z - pos.z) * fx;
      if (along < -margin || along > (effect.travelM ?? 0) + margin) continue;
      if (Math.abs(across) > effect.widthM / 2 + margin) continue;
      const side = across >= 0 ? 1 : -1;
      out.x = -fz * side;
      out.z = fx * side;
      return true;
    }
    return false;
  }

  /** The first live boss's position, or undefined. */
  bossPosition(): Xz | undefined {
    for (const slot of this.#bosses?.slots() ?? []) {
      const p = this.#transforms.positionOf(slot);
      if (p !== undefined) return { x: p.x, z: p.z };
    }
    return undefined;
  }

  /** The first boss's scaled maximum HP, or 0 when none is live. */
  bossMaxHealth(): number {
    const enc = bossEncountersFor(this.#sim.world);
    return enc.length === 0 ? 0 : enc[0]!.fsm.maxHealth;
  }

  /** How many live bosses exist. */
  bossCount(): number {
    return Array.from(this.#bosses?.slots() ?? []).length;
  }

  /** Pick a card if a screen is open. Returns whether it answered. */
  answerChoice(): boolean {
    const run = this.#sim.world.progression;
    if (run.levelUpState !== "LU_PRESENT") return false;
    const offer = run.openOffer;
    if (offer.length === 0) this.stats.emptyOffers += 1;
    let best = -1;
    let bestRank = 99;
    for (let i = 0; i < offer.length; i += 1) {
      const looked = this.#content.lookup<UpgradeDef>("upgrade", offer[i]!.upgradeDefId);
      const rank = looked.found ? (CATEGORY_RANK[looked.record.category] ?? 50) : 90;
      if (rank < bestRank) {
        bestRank = rank;
        best = i;
      }
    }
    if (run.openOfferSource === "round") this.stats.roundPicks += 1;
    else this.stats.picks += 1;
    const slots = this.#sim.world.slots;
    if (best < 0) {
      deliverLevelUpSelection(run, { kind: "skip" }, slots);
      return true;
    }
    const upgradeDefId = offer[best]!.upgradeDefId;
    const looked = this.#content.lookup<UpgradeDef>("upgrade", upgradeDefId);
    const target =
      slots !== null && looked.found && CATEGORY_TAKES_ACTIVE_SLOT[looked.record.category]
        ? replaceTarget(slots)
        : -1;
    deliverLevelUpSelection(
      run,
      target < 0
        ? { kind: "apply", upgradeDefId }
        : { kind: "apply", upgradeDefId, replaceSlot: target },
      slots,
    );
    return true;
  }

  /** Record a gate row when the (region, stage state) pair changes. */
  observe(): void {
    const w = this.#sim.world;
    const key = `${w.stage.regionIndex}:${w.stage.state}`;
    const hp = this.playerHealth();
    if (hp !== null) {
      const frac = hp.maxHealth > 0 ? hp.health / hp.maxHealth : 1;
      if (frac < this.stats.minHealthFrac) this.stats.minHealthFrac = frac;
      if (this.#lastHealth >= 0 && hp.health < this.#lastHealth) {
        this.#hurtTick = w.tick;
        this.stats.healthLost += this.#lastHealth - hp.health;
      }
      this.#lastHealth = hp.health;
    }
    if (key === this.#lastGateKey) return;
    this.#lastGateKey = key;
    let kills = 0;
    for (const k of Object.values(w.progression.killsByTier)) kills += k;
    this.stats.gates.push({
      tick: w.tick,
      regionIndex: w.stage.regionIndex,
      state: w.stage.state,
      d: this.currentD(),
      level: w.progression.level,
      health: hp?.health ?? 0,
      maxHealth: hp?.maxHealth ?? 0,
      kills,
    });
  }

  /** Whether this run fights in reach ({@link PlayBotOptions.closeRange}). */
  closeRange(): boolean {
    if (this.#closeRange !== null) return this.#closeRange;
    const first = this.#sim.world.slots?.active[0];
    if (first == null) return false;
    const looked = this.#content.lookup<AbilityDef>("ability", first.defId);
    this.#closeRange = looked.found && looked.record.deliveryKind === "melee_arc";
    return this.#closeRange;
  }

  /** The input frame for the sim's current tick. */
  frame(seq: number): InputFrame {
    const sim = this.#sim;
    const w = sim.world;
    const melee = this.closeRange();
    const here: Xz = { x: w.progression.playerX, z: w.progression.playerZ };

    // Gather hostile positions (ascending slot index) into the reused buffer.
    const near = this.#near;
    let n = 0;
    let closeCount = 0;
    let ultCount = 0;
    let nearest: Xz | null = null;
    let nearestD = Infinity;
    for (const slot of this.#enemies.slots()) {
      if ((this.#enemies.get(slot)?.faction ?? 0) !== 0) continue;
      const p = this.#transforms.positionOf(slot);
      if (p === undefined) continue;
      if (n < near.length) {
        near[n]!.x = p.x;
        near[n]!.z = p.z;
      } else near.push({ x: p.x, z: p.z });
      n += 1;
      const d = Math.hypot(p.x - here.x, p.z - here.z);
      if (d < CLOSE_M) closeCount += 1;
      if (d < ULT_RADIUS_M) ultCount += 1;
      if (d < nearestD) {
        nearestD = d;
        nearest = near[n - 1]!;
      }
    }

    // Flee push from every near demon (inverse square), plus wall pull.
    let fx = 0;
    let fz = 0;
    for (let i = 0; i < n; i += 1) {
      const dx = here.x - near[i]!.x;
      const dz = here.z - near[i]!.z;
      const d2 = Math.max(dx * dx + dz * dz, 0.25);
      if (d2 > THREAT_RADIUS_M * THREAT_RADIUS_M) continue;
      fx += dx / d2;
      fz += dz / d2;
    }
    const region = requireRegion(w.stage.regionId);
    // The walls pull toward the region's centre once the bot leaves its free core.
    const rb = region.bounds;
    const cx = (rb.minX + rb.maxX) / 2;
    const cz = (rb.minZ + rb.maxZ) / 2;
    const half = Math.min(rb.maxX - rb.minX, rb.maxZ - rb.minZ) / 2;
    const ox = here.x - cx;
    const oz = here.z - cz;
    const reach = Math.max(Math.abs(ox), Math.abs(oz));
    const free = half * WALL_FREE_FRACTION;
    let wallX = 0;
    let wallZ = 0;
    if (reach > free) {
      const pull = (reach - free) / (half - free);
      const len = Math.hypot(ox, oz);
      wallX = (ox / len) * pull * 2;
      wallZ = (oz / len) * pull * 2;
      fx -= wallX;
      fz -= wallZ;
    }
    const fleeing = Math.hypot(fx, fz) >= 1e-6;

    const boss = this.bossPosition();

    // Health-gated disengage: contact damage against a swarm out-runs the run's
    // regen (`R-7.2`), so the bot leaves the fight entirely — only away from
    // every threat does the regen rebuild the buffer. Hysteresis: enter deep,
    // leave nearly full, so the state never chatters.
    const hp = this.playerHealth();
    const hpFrac = hp !== null && hp.maxHealth > 0 ? hp.health / hp.maxHealth : 1;
    const retreatAt = melee ? MELEE_RETREAT_HP_FRAC : RETREAT_HP_FRAC;
    if (hpFrac < retreatAt && !this.#retreating && w.tick >= this.#retreatBarredUntil) {
      this.#retreating = true;
      this.#retreatHp = hpFrac;
      this.#retreatRiseTick = w.tick;
    } else if (this.#retreating) {
      if (hpFrac > this.#retreatHp) {
        this.#retreatHp = hpFrac;
        this.#retreatRiseTick = w.tick;
      }
      // Without regen the wait never ends (`R-7.2`: the base is 0), so a retreat that has
      // not healed in a while resumes the fight rather than hiding until the run cap.
      if (hpFrac >= RETURN_HP_FRAC || w.tick - this.#retreatRiseTick >= RETREAT_STALL_TICKS) {
        this.#retreating = false;
        if (hpFrac < retreatAt) this.#retreatBarredUntil = Infinity;
      }
    }

    let rx = 0;
    let rz = 0;
    if (this.#retreating) {
      for (let i = 0; i < n; i += 1) {
        const dx = here.x - near[i]!.x;
        const dz = here.z - near[i]!.z;
        const d2 = Math.max(dx * dx + dz * dz, 0.25);
        if (d2 > RETREAT_THREAT_M * RETREAT_THREAT_M) continue;
        rx += dx / d2;
        rz += dz / d2;
      }
      if (boss !== undefined) {
        const bx = here.x - boss.x;
        const bz = here.z - boss.z;
        const bd = Math.max(Math.hypot(bx, bz), 1e-3);
        // Run away from the boss and around the arena, never into a corner.
        rx += (bx / bd) * RETREAT_BOSS_RADIAL + (-bz / bd) * RETREAT_BOSS_TANGENT;
        rz += (bz / bd) * RETREAT_BOSS_RADIAL + (bx / bd) * RETREAT_BOSS_TANGENT;
      }
    }

    // A ground telegraph under or near the player: step clear before it erupts (`06` §11: a
    // player who steps back once the windup starts is clear before the active frame).
    let hazardUrgent = false;
    let threatened = false;
    let windup = false;
    if (boss !== undefined) {
      const encounters = bossEncountersFor(w);
      for (let e = 0; e < encounters.length; e += 1) {
        if (encounters[e]!.fsm.movePhase === "windup") windup = true;
        const hazards = encounters[e]!.arena.hazards;
        for (let h = 0; h < hazards.length; h += 1) {
          const hz = hazards[h]!;
          if (hz.erupted) continue;
          const d = Math.hypot(here.x - hz.x, here.z - hz.z);
          if (d > hz.radiusM + HAZARD_MARGIN_M) continue;
          threatened = true;
          if (d <= hz.radiusM && hz.windupTicksLeft <= HAZARD_DASH_TICKS) hazardUrgent = true;
        }
      }
    }
    let mx = 0;
    let mz = 0;

    if (threatened && boss !== undefined) {
      const heading = this.#hazardEscape(here, region, boss);
      mx = heading.x;
      mz = heading.z;
    } else if (windup && boss !== undefined && this.#movingMoveEscape(here, this.#moveEscape)) {
      // D-685: a dash or a leap winding up: leave its marked line or landing circle, the way a
      // player reading the telegraph would.
      mx = this.#moveEscape.x - wallX;
      mz = this.#moveEscape.z - wallZ;
    } else if (
      windup &&
      boss !== undefined &&
      Math.hypot(boss.x - here.x, boss.z - here.z) < BOSS_DODGE_M
    ) {
      // A boss move winding up: step back and aside, out of its reach and its line (`06` §11).
      const bx = here.x - boss.x;
      const bz = here.z - boss.z;
      const bd = Math.max(Math.hypot(bx, bz), 1e-3);
      mx = bx / bd - bz / bd;
      mz = bz / bd + bx / bd;
    } else if (this.#retreating) {
      // The flee gathers only beyond-contact threats; fx/fz add the contact push
      // and the wall pull so the escape never parks the bot in a corner.
      mx = rx + fx;
      mz = rz + fz;
    } else if (this.#holdPortal && w.stage.portalLive) {
      const a = region.portalAnchors[0];
      if (a !== undefined) {
        const dx = a.x - here.x;
        const dz = a.z - here.z;
        if (Math.hypot(dx, dz) > 1.5) {
          mx = dx;
          mz = dz;
        }
        // Sidestep demons on the anchor rather than stand still for them; the pull,
        // which grows with distance, brings the bot back inside the charge radius.
        if (fleeing) {
          mx += fx * PORTAL_FLEE_WEIGHT;
          mz += fz * PORTAL_FLEE_WEIGHT;
        }
      }
    } else if (w.stage.state === "FINAL_REGION" && !w.stage.finalGateTriggered) {
      const c = region.bossArena?.arenaCenter;
      const tx = c?.x ?? 0;
      const tz = c?.z ?? 0;
      const gx = tx - here.x;
      const gz = tz - here.z;
      const gl = Math.max(Math.hypot(gx, gz), 1e-3);
      mx = gx / gl;
      mz = gz / gl;
      if (fleeing) {
        mx += fx * 4;
        mz += fz * 4;
      }
    } else if (melee) {
      // Close range: no flee from the pack, only the wall pull keeps it off the edge.
      mx = -wallX;
      mz = -wallZ;
      if (boss !== undefined) {
        const bx = boss.x - here.x;
        const bz = boss.z - here.z;
        const bd = Math.max(Math.hypot(bx, bz), 1e-3);
        const radial = (bd - MELEE_BOSS_RING_M) / MELEE_BOSS_RING_M;
        mx += (bx / bd) * radial * 2 + (-bz / bd) * 0.8;
        mz += (bz / bd) * radial * 2 + (bx / bd) * 0.8;
      } else {
        const ob = this.#nearestOrb(here);
        const obD = ob === null ? Infinity : Math.hypot(ob.x - here.x, ob.z - here.z);
        if (ob !== null && nearestD > THREAT_RADIUS_M && obD <= ORB_SEEK_M && obD > 0.3) {
          mx += ob.x - here.x;
          mz += ob.z - here.z;
        } else if (nearest !== null && nearestD > MELEE_HOLD_M) {
          mx += (nearest.x - here.x) / nearestD;
          mz += (nearest.z - here.z) / nearestD;
        }
      }
    } else if (boss !== undefined) {
      const bx = boss.x - here.x;
      const bz = boss.z - here.z;
      const bd = Math.max(Math.hypot(bx, bz), 1e-3);
      // Radial term holds the ring; the tangential term orbits so the boss never lines up.
      const radial = (bd - BOSS_RING_M) / BOSS_RING_M;
      mx = (bx / bd) * radial * 2 + (-bz / bd) * 0.8;
      mz = (bz / bd) * radial * 2 + (bx / bd) * 0.8;
      if (fleeing) {
        mx += fx * 6;
        mz += fz * 6;
      }
    } else if (fleeing) {
      mx = fx;
      mz = fz;
    } else {
      let ob: Xz | null = null;
      let obD = Infinity;
      for (const o of w.progression.orbs) {
        const d = Math.hypot(o.x - here.x, o.z - here.z);
        if (d < obD) {
          obD = d;
          ob = o;
        }
      }
      if (ob !== null && obD <= ORB_SEEK_M && obD > 0.3) {
        mx = ob.x - here.x;
        mz = ob.z - here.z;
      } else if (nearest !== null) {
        mx = nearest.x - here.x;
        mz = nearest.z - here.z;
      }
    }

    // In a boss fight a wall or a ramp's side is a trap the boss walks the bot down in, and on
    // the way to a live portal a straight line to the fixed anchor can press into a solid for
    // good; in both the bot slides along it. Elsewhere it walks as it always has.
    let moveX = 0;
    let moveZ = 0;
    if (boss !== undefined || (this.#holdPortal && w.stage.portalLive)) {
      const steered = this.#steer(here, mx, mz, region);
      moveX = steered.x;
      moveZ = steered.z;
    } else {
      const mlen = Math.hypot(mx, mz);
      moveX = mlen < 1e-6 ? 0 : mx / mlen;
      moveZ = mlen < 1e-6 ? 0 : mz / mlen;
    }

    // Buttons: one-tick presses only, so each is a clean rising edge.
    let pressed = 0;
    const tick = w.tick;
    const slots = w.slots;
    const player = this.#firstPlayerRow();

    const swarmed = closeCount >= 2 || (closeCount >= 1 && tick - this.#hurtTick < 10);
    if (
      (hazardUrgent ||
        (!melee && swarmed && fleeing) ||
        (this.#retreating && nearestD < CLOSE_M + 2)) &&
      player !== undefined &&
      (player.dashCharges ?? 0) > 0 &&
      tick - this.#lastDash >= DASH_GAP_TICKS
    ) {
      pressed |= INPUT_BUTTON.DASH;
      this.#lastDash = tick;
      this.stats.dashes += 1;
    }
    if (
      closeCount >= 1 &&
      tick - this.#lastJump >= JUMP_GAP_TICKS &&
      (pressed & INPUT_BUTTON.DASH) === 0
    ) {
      pressed |= INPUT_BUTTON.JUMP;
      this.#lastJump = tick;
      this.stats.jumps += 1;
    }
    const ult = slots?.ultimate;
    if (
      ult !== null &&
      ult !== undefined &&
      ult.cooldownRemainingTicks === 0 &&
      (ultCount >= ULT_COUNT ||
        (boss !== undefined && Math.hypot(boss.x - here.x, boss.z - here.z) < 16))
    ) {
      pressed |= INPUT_BUTTON.ULTIMATE;
      this.stats.ultimates += 1;
    }

    if (melee) {
      // Aim at the nearest demon (`R-5.6`: the swing goes where the aim points); the move is
      // camera-relative, forward `(sin yaw, cos yaw)` and screen-right `(-cos yaw, sin yaw)` (`R-3.3`).
      if (nearest !== null && nearestD > 1e-3) {
        this.#aimYaw = atan2Of(nearest.x - here.x, nearest.z - here.z);
      }
      const t = sinCosOf(this.#aimYaw, this.#trig);
      return {
        move: { x: -t.cos * moveX + t.sin * moveZ, y: t.sin * moveX + t.cos * moveZ },
        aimYaw: this.#aimYaw,
        aimPitch: 0,
        buttons: pressed,
        pressed,
        seq,
      };
    }
    // At aim yaw 0 the camera's screen-right, and so `move.x`, points along -X (`R-3.3`).
    return {
      move: { x: moveX === 0 ? 0 : -moveX, y: moveZ },
      aimYaw: 0,
      aimPitch: 0,
      buttons: pressed,
      pressed,
      seq,
    };
  }

  /** The nearest XP orb, or null. */
  #nearestOrb(here: Xz): Xz | null {
    let ob: Xz | null = null;
    let obD = Infinity;
    for (const o of this.#sim.world.progression.orbs) {
      const d = Math.hypot(o.x - here.x, o.z - here.z);
      if (d < obD) {
        obD = d;
        ob = o;
      }
    }
    return ob;
  }

  /**
   * The heading out of every live telegraph near the player: of {@link ESCAPE_HEADINGS}, the
   * one whose straight path leaves all of them (radius plus {@link HAZARD_MARGIN_M}) soonest
   * with nothing in the way ({@link PlayBot.#pathBlocked}), a heading toward the boss costing
   * {@link ESCAPE_BOSS_COST_M} per unit of alignment; ties keep the earlier heading. A slam
   * centred on the player has no "away" of its own, and a player cornered against a solid
   * must not push into it. With every heading blocked, the bot stands still.
   */
  #hazardEscape(here: Xz, region: Region, boss: Xz): Xz {
    const out = this.#escape;
    out.x = 0;
    out.z = 0;
    const bx = boss.x - here.x;
    const bz = boss.z - here.z;
    const bl = Math.max(Math.hypot(bx, bz), 1e-3);
    const encounters = bossEncountersFor(this.#sim.world);
    let bestCost = Infinity;
    for (let k = 0; k < ESCAPE_HEADINGS.length; k += 1) {
      const hx = ESCAPE_HEADINGS[k]!.x;
      const hz = ESCAPE_HEADINGS[k]!.z;
      // Exit distance along the heading: the far root of |p + t·h − c| = R, worst hazard.
      let need = 0;
      for (let e = 0; e < encounters.length; e += 1) {
        const hazards = encounters[e]!.arena.hazards;
        for (let i = 0; i < hazards.length; i += 1) {
          const hzd = hazards[i]!;
          if (hzd.erupted) continue;
          const px = here.x - hzd.x;
          const pz = here.z - hzd.z;
          const r = hzd.radiusM + HAZARD_MARGIN_M;
          const c = px * px + pz * pz - r * r;
          if (c > 0) continue;
          const dot = hx * px + hz * pz;
          const t = -dot + Math.sqrt(dot * dot - c);
          if (t > need) need = t;
        }
      }
      if (this.#pathBlocked(here, hx, hz, need, region)) continue;
      const cost = need + ESCAPE_BOSS_COST_M * ((hx * bx + hz * bz) / bl);
      if (cost < bestCost) {
        bestCost = cost;
        out.x = hx;
        out.z = hz;
      }
    }
    return out;
  }

  /**
   * The unit move toward `(mx, mz)` the player can actually take: the direction itself when
   * the next {@link STEER_PROBE_M} along it is free, else the free heading of
   * {@link ESCAPE_HEADINGS} closest to it (ties keep the earlier heading), so a bot pressed
   * against a wall or a ramp's side slides along it instead of pushing into it. With every
   * heading blocked, the direction is kept.
   */
  #steer(here: Xz, mx: number, mz: number, region: Region): Xz {
    const out = this.#escape;
    const len = Math.hypot(mx, mz);
    out.x = len < 1e-6 ? 0 : mx / len;
    out.z = len < 1e-6 ? 0 : mz / len;
    if (len < 1e-6 || !this.#pathBlocked(here, out.x, out.z, STEER_PROBE_M, region)) {
      this.#slide = -1;
      return out;
    }
    const dx = out.x;
    const dz = out.z;
    let best = -Infinity;
    // Keep sliding the way the bot already slides while that heading is free and does not turn
    // back from the goal, so a face square on to the goal (a box centred on the line to the
    // portal) is walked round to its end instead of the bot flipping between the two tangents
    // as the lateral offset changes sign.
    const last = this.#slide;
    if (last >= 0) {
      const lx = ESCAPE_HEADINGS[last]!.x;
      const lz = ESCAPE_HEADINGS[last]!.z;
      if (
        lx * dx + lz * dz > SLIDE_TURN_BACK &&
        !this.#pathBlocked(here, lx, lz, STEER_PROBE_M, region)
      ) {
        out.x = lx;
        out.z = lz;
        return out;
      }
    }
    this.#slide = -1;
    for (let k = 0; k < ESCAPE_HEADINGS.length; k += 1) {
      const hx = ESCAPE_HEADINGS[k]!.x;
      const hz = ESCAPE_HEADINGS[k]!.z;
      const align = hx * dx + hz * dz;
      if (align <= best) continue;
      if (this.#pathBlocked(here, hx, hz, STEER_PROBE_M, region)) continue;
      best = align;
      this.#slide = k;
      out.x = hx;
      out.z = hz;
    }
    if (best === -Infinity) {
      out.x = dx;
      out.z = dz;
    }
    return out;
  }

  /**
   * Whether the player's straight walk of `dist` along the unit heading `(hx, hz)` is cut
   * short, by the rules its controller moves under: the region bounds inset by the capsule
   * radius (`R-2.4`), the solids' X-then-Z sweep (`probeBlocked`), and a ramp's side rising
   * more than a step above the feet (`rampBlocks`, `R-2.5`), which the sweep does not see,
   * sampled every {@link ESCAPE_SAMPLE_M}.
   */
  #pathBlocked(here: Xz, hx: number, hz: number, dist: number, region: Region): boolean {
    if (dist <= 0) return false;
    const b = region.bounds;
    const inset = PLAYER_CAPSULE_RADIUS_M;
    const ex = here.x + hx * dist;
    const ez = here.z + hz * dist;
    if (ex < b.minX + inset || ex > b.maxX - inset || ez < b.minZ + inset || ez > b.maxZ - inset) {
      return true;
    }
    const solids = solidsFor(region);
    if (
      probeBlocked(
        solids,
        here.x,
        here.z,
        hx,
        hz,
        dist,
        PLAYER_CAPSULE_RADIUS_M,
        PLAYER_CAPSULE_HEIGHT_M,
      )
    ) {
      return true;
    }
    const feetY = sampleSupportHeight(
      solids,
      here.x,
      here.z,
      PLAYER_CAPSULE_RADIUS_M,
      this.#sim.world.progression.playerY,
    );
    for (let t = ESCAPE_SAMPLE_M; t <= dist; t += ESCAPE_SAMPLE_M) {
      if (
        rampBlocks(
          solids,
          here.x + hx * t,
          here.z + hz * t,
          feetY,
          PLAYER_CAPSULE_RADIUS_M,
          MAX_STEP_HEIGHT_M,
        )
      ) {
        return true;
      }
    }
    return false;
  }

  #firstPlayerRow(): Record<string, number> | undefined {
    for (const slot of this.#players.slots()) return this.#players.get(slot);
    return undefined;
  }
}

/** What {@link driveRun} returns. */
export interface DriveOutcome {
  readonly ticks: number;
  readonly ended: boolean;
}

/** Options for {@link driveRun}. */
export interface DriveOptions {
  readonly maxTicks: number;
  /** Replace the frame at this tick with a zero-move frame (the vacuity control). */
  readonly emptyInput?: boolean;
  /** Called after each tick, before the run-end check; return true to stop early. */
  readonly onTick?: (sim: Sim, bot: PlayBot) => boolean;
}

/**
 * Step `sim` one tick at a time under `bot` until the run ends, `maxTicks` pass or `onTick`
 * stops it. Open screens are answered after each tick; the run is over once the session
 * phase is `RUN_RESULTS`.
 */
export function driveRun(
  sim: Sim,
  bot: PlayBot,
  stepOne: (frame: InputFrame) => void,
  opts: DriveOptions,
): DriveOutcome {
  const w = sim.world;
  let t = 0;
  for (; t < opts.maxTicks; t += 1) {
    const live = bot.frame(w.tick);
    const frame: InputFrame =
      opts.emptyInput === true
        ? { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: w.tick }
        : live;
    stepOne(frame);
    bot.answerChoice();
    bot.observe();
    if (opts.onTick?.(sim, bot) === true) break;
    if (w.run.phase === "RUN_RESULTS") return { ticks: t + 1, ended: true };
  }
  return { ticks: t, ended: false };
}
