/**
 * `render/world/telegraph-tell` — the attacker's tell (`R-30.6`, `09` §8.2): how far each
 * attacker in a wind-up is toward landing its hit, for the renderer to brighten its body by. L4,
 * headless. Progress reads the snapshot's tick like the decals do (`R-30.2`).
 */

import { ATTACK_ROW, ATTACK_ROW_FLOATS, type RenderSnapshot } from "@/core/contracts";
import { telegraphIndex } from "./telegraph-registry";

/** What the tell reads of a snapshot. */
export type TellFrame = Pick<RenderSnapshot, "tick" | "entityHandles"> &
  Partial<Pick<RenderSnapshot, "alpha" | "attackRows" | "attackKeys" | "attackCount">>;

/**
 * Call `visit(handle, fraction)` for each attacker in a wind-up, `fraction` in `[0, 1]` (the fill
 * fraction of `R-30.2`). A row whose key has no registry entry is skipped. Allocates nothing: the
 * caller passes one callback for the life of the renderer.
 */
export function forEachAttackTell(
  frame: Readonly<TellFrame>,
  visit: (handle: number, fraction: number) => void,
): void {
  const rows = frame.attackRows;
  const keys = frame.attackKeys;
  if (rows === undefined || keys === undefined) return;
  const count = Math.min(frame.attackCount ?? 0, Math.floor(rows.length / ATTACK_ROW_FLOATS));
  const now = frame.tick + (frame.alpha ?? 0);
  for (let r = 0; r < count; r += 1) {
    if (telegraphIndex(keys[r]!) < 0) continue;
    const at = r * ATTACK_ROW_FLOATS;
    const handle = frame.entityHandles[rows[at + ATTACK_ROW.ENTITY_ROW]!];
    if (handle === undefined) continue;
    const start = rows[at + ATTACK_ROW.START_TICK]!;
    const span = rows[at + ATTACK_ROW.END_TICK]! - start;
    visit(handle, span > 0 ? Math.min(1, Math.max(0, (now - start) / span)) : 1);
  }
}

/**
 * The largest fill fraction (`R-30.2`) among the attack rows of `handle`, or `0` when it is not in
 * a wind-up: the tell of one attacker, for a rigged model that has no instance colour to tint.
 */
export function attackTellOf(frame: Readonly<TellFrame>, handle: number): number {
  const rows = frame.attackRows;
  const keys = frame.attackKeys;
  if (rows === undefined || keys === undefined) return 0;
  const count = Math.min(frame.attackCount ?? 0, Math.floor(rows.length / ATTACK_ROW_FLOATS));
  const now = frame.tick + (frame.alpha ?? 0);
  let best = 0;
  for (let r = 0; r < count; r += 1) {
    const at = r * ATTACK_ROW_FLOATS;
    if (frame.entityHandles[rows[at + ATTACK_ROW.ENTITY_ROW]!] !== handle) continue;
    if (telegraphIndex(keys[r]!) < 0) continue;
    const start = rows[at + ATTACK_ROW.START_TICK]!;
    const span = rows[at + ATTACK_ROW.END_TICK]! - start;
    const fraction = span > 0 ? Math.min(1, Math.max(0, (now - start) / span)) : 1;
    if (fraction > best) best = fraction;
  }
  return best;
}
