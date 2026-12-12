/**
 * `render/effects/hit-lag` — when a hit's feedback plays relative to the tick that dealt the
 * damage (`22` §2, R-25.3). L4, headless: no three.js, so the timing is unit-testable.
 *
 * A melee arc, a ground line and a ground zone deal their damage on the tick they fire, while
 * their set draws a cast and a flight for `castS + travelS` seconds before the strike. Played on
 * the damage tick, the impact, the damage number and the enemy's flash would land before the
 * visible attack does. {@link hitLagOf} is how long the hit's feedback waits so all of it lands
 * when the effect reaches its impact. A projectile's hit is its own contact (lag 0); a layered
 * skill (`skill-fx-data`) and a staged ultimate time their own impact, so they are lag 0 too.
 *
 * The queue is a fixed ring: a push at capacity drops the oldest entry's wait (it plays at once,
 * never lost), so nothing allocates after construction (`AGENTS.md` §4).
 */

import { ABILITY_DEFS } from "@/content/abilities";
import { VFX_SETS, vfxSetIndex } from "./sets";
import { skillFxIndex } from "./skill-fx-data";

/** The longest a hit's feedback may wait for its effect, seconds. */
export const HIT_LAG_MAX_S = 0.25;

/** The delivery kinds whose damage lands on the firing tick, ahead of a cast-and-flight look. */
const INSTANT_KINDS: ReadonlySet<string> = new Set(["melee_arc", "ground_line", "ground_zone"]);

const LAG_S: Float32Array = (() => {
  const out = new Float32Array(VFX_SETS.length);
  for (const def of ABILITY_DEFS) {
    const i = vfxSetIndex(def.id);
    if (i < 0 || !INSTANT_KINDS.has(def.deliveryKind)) continue;
    const set = VFX_SETS[i]!;
    if (set.staged === true || skillFxIndex(def.id) >= 0) continue;
    out[i] = Math.min((set.castS ?? 0) + (set.travelS ?? 0), HIT_LAG_MAX_S);
  }
  return out;
})();

/** Seconds the feedback of a hit by `skillId` waits for its effect to connect; `0` plays at once. */
export function hitLagOf(skillId: string | null | undefined): number {
  if (skillId === null || skillId === undefined) return 0;
  const i = vfxSetIndex(skillId);
  return i < 0 ? 0 : LAG_S[i]!;
}

/** One waiting hit, read back by {@link HitLagQueue.drain}. */
export interface HeldHit {
  handle: number;
  amount: number;
  wasCrit: boolean;
  element: string;
  abilityId: string;
  sourceHandle: number;
}

export interface HitLagQueue {
  readonly capacity: number;
  readonly live: number;
  /** Hits that played at once because the ring was full, since construction. */
  readonly overflowed: number;
  /** Hold a hit until `dueS`. Returns the entry evicted to make room, or `null`. */
  push(
    dueS: number,
    handle: number,
    amount: number,
    wasCrit: boolean,
    element: string,
    abilityId: string,
    sourceHandle: number,
  ): HeldHit | null;
  /** Pass every hit due at `nowS` to `play`, oldest first, and release it. */
  drain(nowS: number, play: (hit: HeldHit) => void): void;
  clear(): void;
}

export function createHitLagQueue(capacity: number): HitLagQueue {
  const due = new Float64Array(capacity);
  const slots: HeldHit[] = Array.from({ length: capacity }, () => ({
    handle: 0,
    amount: 0,
    wasCrit: false,
    element: "",
    abilityId: "",
    sourceHandle: -1,
  }));
  const evicted: HeldHit = {
    handle: 0,
    amount: 0,
    wasCrit: false,
    element: "",
    abilityId: "",
    sourceHandle: -1,
  };
  let head = 0;
  let live = 0;
  let overflowed = 0;
  const fill = (
    s: HeldHit,
    handle: number,
    amount: number,
    wasCrit: boolean,
    element: string,
    abilityId: string,
    sourceHandle: number,
  ): void => {
    s.handle = handle;
    s.amount = amount;
    s.wasCrit = wasCrit;
    s.element = element;
    s.abilityId = abilityId;
    s.sourceHandle = sourceHandle;
  };
  return {
    capacity,
    get live(): number {
      return live;
    },
    get overflowed(): number {
      return overflowed;
    },
    push(dueS, handle, amount, wasCrit, element, abilityId, sourceHandle): HeldHit | null {
      let out: HeldHit | null = null;
      if (live === capacity) {
        const o = slots[head]!;
        fill(evicted, o.handle, o.amount, o.wasCrit, o.element, o.abilityId, o.sourceHandle);
        out = evicted;
        head = (head + 1) % capacity;
        live -= 1;
        overflowed += 1;
      }
      const at = (head + live) % capacity;
      due[at] = dueS;
      fill(slots[at]!, handle, amount, wasCrit, element, abilityId, sourceHandle);
      live += 1;
      return out;
    },
    drain(nowS, play): void {
      // Due times are not monotonic across skills (lags differ), so scan the ring; it is small.
      let kept = 0;
      const n = live;
      for (let k = 0; k < n; k += 1) {
        const from = (head + k) % capacity;
        if (due[from]! <= nowS) {
          play(slots[from]!);
          continue;
        }
        const to = (head + kept) % capacity;
        if (to !== from) {
          due[to] = due[from]!;
          const a = slots[to]!;
          const b = slots[from]!;
          fill(a, b.handle, b.amount, b.wasCrit, b.element, b.abilityId, b.sourceHandle);
        }
        kept += 1;
      }
      live = kept;
    },
    clear(): void {
      head = 0;
      live = 0;
    },
  };
}
