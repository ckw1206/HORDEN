/**
 * `render/effects/arrow-glow` — the coloured glow of an arrow carrying an arrow attribute
 * (`R-21.14`, `22` §4). L4, headless. One sRGB colour per attribute id, a lookup and never a
 * branch on the id; the body that glows is the projectile body of the attribute's class basic
 * attack. The colour replaces the body's own colour on its glow and trail layers; the shaft
 * keeps its steel.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import { ARROW_ATTRIBUTE_DEFS } from "@/content/arrow-attributes";
import { classById } from "@/content/classes";
import { baseSetIndex, vfxSetIndex } from "./sets";

/** `R-21.14`: each attribute's glow, sRGB hex: red fire, blue ice, yellow lightning, green poison. */
export const ARROW_ATTRIBUTE_GLOW: Readonly<Record<string, number>> = {
  fire: 0xff3b24,
  ice: 0x3f9cff,
  lightning: 0xffe23a,
  poison: 0x4fdc3a,
};

/** Each attribute's glow as an sRGB hex, indexed like `ARROW_ATTRIBUTE_DEFS` (`0`: no colour). */
export const ARROW_GLOW_HEX: readonly number[] = ARROW_ATTRIBUTE_DEFS.map(
  (def) => ARROW_ATTRIBUTE_GLOW[def.id] ?? 0,
);

/** Each attribute's glow as sRGB floats, indexed like `ARROW_ATTRIBUTE_DEFS`. */
export const ARROW_GLOW_RGB: readonly (readonly [number, number, number])[] =
  ARROW_ATTRIBUTE_DEFS.map((def) => {
    const hex = ARROW_ATTRIBUTE_GLOW[def.id] ?? 0;
    return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255] as const;
  });

/** The effect set whose body glows for each attribute (its class basic attack's), indexed like the registry. */
const GLOW_SET: readonly number[] = ARROW_ATTRIBUTE_DEFS.map((def) => {
  const basicId = classById(def.classId)?.basicAttackId;
  return ABILITY_DEFS.some((a) => a.id === basicId) ? vfxSetIndex(basicId as string) : -1;
});

const INDEX_BY_ID = new Map<string, number>(ARROW_ATTRIBUTE_DEFS.map((d, i) => [d.id, i]));

/** The registry index of attribute `id` (`-1` for none or an unknown id). */
export function arrowGlowIndex(id: string | undefined): number {
  return id === undefined ? -1 : (INDEX_BY_ID.get(id) ?? -1);
}

/** The glow index a body of effect set `set` takes while attribute `glow` is active, or `-1`. */
export function arrowGlowFor(glow: number, set: number): number {
  return glow >= 0 && GLOW_SET[glow] === baseSetIndex(set) ? glow : -1;
}
