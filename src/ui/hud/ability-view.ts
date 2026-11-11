/**
 * `ui/hud/ability-view` — the ability bar's view-model (`08` §6.2 H6): one slot per active
 * ability with its name, level and cooldown sweep, and empty sockets up to the slot cap
 * (`R-5.1`). The bar formats projection values and computes no game state (`08` §6.1); the
 * sweep is the display ratio `cooldownLeft / cooldownMax`.
 */

import type { UiProjection } from "@/core/contracts";
import { ABILITY_DEFS } from "@/content/abilities";
import { monogram, pickLocalized, type Locale } from "../root/kit";

/** The projection's active-ability rows (`02` §9.2). */
export type ActiveAbilityRows = UiProjection["activeAbilities"];

/** One drawn slot. */
export interface AbilitySlotView {
  /** The slot's position on the bar, `0`-based. */
  readonly index: number;
  /** `"empty"` is a socket with no ability (`08` §6.2 H6: never a fake ability). */
  readonly state: "filled" | "empty";
  /** The ability's id, or `""` for an empty socket. */
  readonly abilityId: string;
  /** Display name, or `""` for an empty socket. */
  readonly name: string;
  /** The two-letter stand-in for the icon (UI v2 §3.3), or `""` for an empty socket. */
  readonly monogram: string;
  /** The ability's level, or `0` for an empty socket. */
  readonly level: number;
  /** Percentage of the cooldown still to run, `0..100`; `0` when ready. */
  readonly cooldownPct: number;
}

interface AbilityNameRecord {
  readonly name: string;
  readonly nameZhHant?: string;
}

let namesById: ReadonlyMap<string, AbilityNameRecord> | null = null;

/**
 * The authored display name of an ability in `locale` (`11` §4 (11.4.9)); its id when no
 * record exists, so a content gap shows.
 */
export function abilityName(id: string, locale: Locale = "en-US"): string {
  if (namesById === null) {
    const built = new Map<string, AbilityNameRecord>();
    for (const def of ABILITY_DEFS) {
      built.set(
        def.id,
        def.nameZhHant === undefined
          ? { name: def.name }
          : { name: def.name, nameZhHant: def.nameZhHant },
      );
    }
    namesById = built;
  }
  const record = namesById.get(id);
  return record === undefined ? id : pickLocalized(locale, record.name, record.nameZhHant);
}

/** `left / max` as a percentage clamped to `[0, 100]`; `0` when `max` is not positive. */
function cooldownPercent(left: number, max: number): number {
  if (!(max > 0) || !(left > 0)) return 0;
  const pct = (left / max) * 100;
  return pct > 100 ? 100 : pct;
}

/**
 * Build `slotCount` slots from the projection rows. A row fills the slot its `slotIndex`
 * names; a slot no row names is an empty socket. A row whose index is outside the bar is
 * not drawn.
 */
export function buildAbilityBarView(
  rows: ActiveAbilityRows,
  slotCount: number,
  locale: Locale = "en-US",
): readonly AbilitySlotView[] {
  const slots: AbilitySlotView[] = [];
  for (let index = 0; index < slotCount; index += 1) {
    let row: ActiveAbilityRows[number] | undefined;
    for (let i = 0; i < rows.length; i += 1) {
      if (rows[i]!.slotIndex === index) {
        row = rows[i];
        break;
      }
    }
    slots.push(
      row === undefined
        ? { index, state: "empty", abilityId: "", name: "", monogram: "", level: 0, cooldownPct: 0 }
        : {
            index,
            state: "filled",
            abilityId: row.abilityId,
            name: abilityName(row.abilityId, locale),
            monogram: monogram(abilityName(row.abilityId, locale)),
            level: row.level,
            cooldownPct: cooldownPercent(row.cooldownLeft, row.cooldownMax),
          },
    );
  }
  return slots;
}

/** The ultimate slot's drawn values (`08` §6.2 H7, `R-5.15`). */
export interface UltimateView {
  readonly abilityId: string;
  readonly name: string;
  readonly monogram: string;
  /** Percentage of the cooldown still to run, `0..100`; `0` when ready. */
  readonly cooldownPct: number;
  /** The projection's own `ready` flag; the UI never derives it from the cooldown. */
  readonly ready: boolean;
}

export function buildUltimateView(
  ultimate: UiProjection["ultimate"],
  locale: Locale = "en-US",
): UltimateView {
  const name = abilityName(ultimate.abilityId, locale);
  return {
    abilityId: ultimate.abilityId,
    name,
    monogram: monogram(name),
    cooldownPct: ultimate.ready ? 0 : cooldownPercent(ultimate.cooldownLeft, ultimate.cooldownMax),
    ready: ultimate.ready,
  };
}
