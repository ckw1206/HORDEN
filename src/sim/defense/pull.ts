/**
 * `sim/defense/pull` — the goddess as the monsters' destination (D-682).
 *
 * `sim/ai/taunt` already draws every monster within a taunter's reach toward it; the goddess is one
 * more taunter with a reach that covers the arena. The pull is per world, registered once by the
 * defense system and read by `collectTaunters`.
 */

export interface GoddessPull {
  x: number;
  z: number;
  radius: number;
}

const PULLS = new WeakMap<object, GoddessPull>();

export function setGoddessPull(world: object, x: number, z: number, radius: number): void {
  PULLS.set(world, { x, z, radius });
}

export function goddessPullOf(world: object): GoddessPull | undefined {
  return PULLS.get(world);
}
