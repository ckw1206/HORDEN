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
  /** Her body, metres: the skills of bosses and elites test the point of it nearest the attacker. */
  bodyM: number;
  /** The defense system's door for a skill's hit on her; unset until it registers one. */
  hurt: ((amount: number) => void) | undefined;
}

const PULLS = new WeakMap<object, GoddessPull>();

export function setGoddessPull(world: object, x: number, z: number, radius: number): void {
  PULLS.set(world, { x, z, radius, bodyM: 0, hurt: undefined });
}

export function goddessPullOf(world: object): GoddessPull | undefined {
  return PULLS.get(world);
}

/** Register how a skill's hit on the goddess is applied, and how big her body is (D-686). */
export function setGoddessSkillHit(
  world: object,
  bodyM: number,
  hurt: (amount: number) => void,
): void {
  const pull = PULLS.get(world);
  if (pull === undefined) return;
  pull.bodyM = bodyM;
  pull.hurt = hurt;
}

/**
 * The point of her body nearest `(fromX, fromZ)`, written to `out`; `false` outside a defense run.
 * A skill aims at it and tests its shape against it, as it does a player's position.
 */
export function goddessAimPoint(
  world: object,
  fromX: number,
  fromZ: number,
  out: { x: number; z: number },
): boolean {
  const pull = PULLS.get(world);
  if (pull === undefined || pull.hurt === undefined) return false;
  const dx = fromX - pull.x;
  const dz = fromZ - pull.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d <= pull.bodyM || d === 0) {
    out.x = fromX;
    out.z = fromZ;
    return true;
  }
  const k = pull.bodyM / d;
  out.x = pull.x + dx * k;
  out.z = pull.z + dz * k;
  return true;
}

/** A skill hit the goddess for `amount` before her scaling. Does nothing outside a defense run. */
export function hurtGoddessBySkill(world: object, amount: number): void {
  PULLS.get(world)?.hurt?.(amount);
}
