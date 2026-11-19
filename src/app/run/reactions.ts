/**
 * `app/run/reactions` — builds the HUD reaction view-model (`08` §6.9, `R-28.13`) from what the run
 * already publishes: the hits the player took, the levels reached, the snapshot's boss and elite
 * rows, and the camera's yaw. L6. Nothing is drawn here and nothing reaches the sim; the result is
 * a plain {@link HudReactions} the run owner hands to the store, and only when it changed, so the
 * UI is never driven per frame (`08` §6.3).
 */

import { MESH_KIND } from "@/core/contracts";
import type { RenderSnapshot } from "@/core/contracts";
import {
  EMPTY_REACTIONS,
  THREAT_ARROW_MAX,
  THREAT_ARROW_PUBLISH_S,
  hurtStrength,
  quantizeBearingDeg,
  threatBearingDeg,
  threatIsOffScreen,
  type HudReactions,
  type ThreatArrow,
} from "@/ui";

/** The row stride of `RenderSnapshot.entities` (`[index, x, y, z, rotY, meshKind, tint]`). */
const LANES = 7;

/** The builder of the reaction view-model. */
export interface ReactionProjector {
  /** The current view-model; replaced (never mutated) when it changes. */
  readonly state: HudReactions;
  /** The player took `amount` damage against a maximum of `hpMax`. */
  playerHurt(amount: number, hpMax: number): void;
  /** The player reached a level. */
  levelReached(): void;
  /**
   * Advance by `dtSeconds` of real frame time and refresh the threat arrows from `snapshot` for a
   * camera looking along yaw `yaw`. Returns whether {@link ReactionProjector.state} changed.
   */
  update(snapshot: Readonly<RenderSnapshot>, yaw: number, dtSeconds: number): boolean;
  /** Back to nothing (a new run). */
  reset(): void;
}

interface Candidate {
  id: number;
  kind: "boss" | "elite";
  dist: number;
  bearing: number;
}

/** Build a projector. Its work area is allocated once; a change allocates only the new state. */
export function createReactionProjector(): ReactionProjector {
  let state: HudReactions = EMPTY_REACTIONS;
  let sincePublish = THREAT_ARROW_PUBLISH_S;
  const best: Candidate[] = [];
  for (let i = 0; i < THREAT_ARROW_MAX; i += 1) {
    best.push({ id: 0, kind: "elite", dist: 0, bearing: 0 });
  }
  let bestCount = 0;

  /** Keep the `THREAT_ARROW_MAX` nearest candidates, sorted nearest first. */
  function offer(id: number, kind: "boss" | "elite", dist: number, bearing: number): void {
    let at = bestCount < THREAT_ARROW_MAX ? bestCount : THREAT_ARROW_MAX;
    while (at > 0 && best[at - 1]!.dist > dist) at -= 1;
    if (at >= THREAT_ARROW_MAX) return;
    const last = bestCount < THREAT_ARROW_MAX ? bestCount : THREAT_ARROW_MAX - 1;
    for (let k = last; k > at; k -= 1) {
      const to = best[k]!;
      const from = best[k - 1]!;
      to.id = from.id;
      to.kind = from.kind;
      to.dist = from.dist;
      to.bearing = from.bearing;
    }
    const slot = best[at]!;
    slot.id = id;
    slot.kind = kind;
    slot.dist = dist;
    slot.bearing = bearing;
    if (bestCount < THREAT_ARROW_MAX) bestCount += 1;
  }

  function sameArrows(a: readonly ThreatArrow[], count: number): boolean {
    if (a.length !== count) return false;
    for (let i = 0; i < count; i += 1) {
      const x = a[i]!;
      const y = best[i]!;
      if (x.id !== y.id || x.kind !== y.kind || x.angleDeg !== quantizeBearingDeg(y.bearing)) {
        return false;
      }
    }
    return true;
  }

  return {
    get state(): HudReactions {
      return state;
    },
    playerHurt(amount, hpMax): void {
      const strength = hurtStrength(amount, hpMax);
      if (strength <= 0) return;
      state = { ...state, hurtSeq: state.hurtSeq + 1, hurtStrength: strength };
    },
    levelReached(): void {
      state = { ...state, levelSeq: state.levelSeq + 1 };
    },
    update(snapshot, yaw, dtSeconds): boolean {
      if (dtSeconds > 0) sincePublish += dtSeconds;
      const before = state;
      if (sincePublish < THREAT_ARROW_PUBLISH_S) return false;
      sincePublish = 0;

      const px = snapshot.player.x;
      const pz = snapshot.player.z;
      bestCount = 0;
      const rows = Math.min(
        snapshot.entityHandles.length,
        Math.floor(snapshot.entities.length / LANES),
      );
      for (let i = 0; i < rows; i += 1) {
        const base = i * LANES;
        const meshKind = snapshot.entities[base + 5]!;
        const isBoss = meshKind === MESH_KIND.BOSS || meshKind === MESH_KIND.BOSS_FINAL;
        const isElite =
          meshKind === MESH_KIND.ENEMY_ELITE || meshKind === MESH_KIND.ELITE_STORMSHELL;
        if (!isBoss && !isElite) continue;
        const dx = snapshot.entities[base + 1]! - px;
        const dz = snapshot.entities[base + 3]! - pz;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const bearing = threatBearingDeg(dx, dz, yaw);
        if (!threatIsOffScreen(dist, bearing)) continue;
        offer(snapshot.entityHandles[i]!, isBoss ? "boss" : "elite", dist, bearing);
      }
      if (sameArrows(state.threats, bestCount)) return false;
      const threats: ThreatArrow[] = [];
      for (let i = 0; i < bestCount; i += 1) {
        const c = best[i]!;
        threats.push({ id: c.id, kind: c.kind, angleDeg: quantizeBearingDeg(c.bearing) });
      }
      state = { ...state, threats };
      return state !== before;
    },
    reset(): void {
      state = EMPTY_REACTIONS;
      sincePublish = THREAT_ARROW_PUBLISH_S;
      bestCount = 0;
    },
  };
}
