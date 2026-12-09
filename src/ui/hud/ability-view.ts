/**
 * `ui/hud/ability-view` — the ability bar's view-model (`08` §6.2 H6): one slot per active
 * ability with its name, level and cooldown sweep, and empty sockets up to the slot cap
 * (`R-5.1`). The bar formats projection values and computes no game state (`08` §6.1); the
 * sweep is the display ratio `cooldownLeft / cooldownMax`. Icons resolve through each def's `iconId`
 * (UI v3 §4.2); the monogram stays as the fallback for an id with no drawn icon.
 */

import type { Element } from "@/core/content-enums";
import type { UiProjection } from "@/core/contracts";
import { ABILITY_DEFS } from "@/content/abilities";
import { arrowAttributeById } from "@/content/arrow-attributes";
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
  /** The two-letter fallback when the ability has no drawn icon (UI v3 §4.2), or `""` for an empty socket. */
  readonly monogram: string;
  /** The ability's content `iconId`, or `null` for an empty socket or an unknown ability. */
  readonly iconId: string | null;
  /** The slot's element tile (`el-*`), or `null` for a physical, empty or unknown ability. */
  readonly element: SlotElement | null;
  /** The ability's level, or `0` for an empty socket. */
  readonly level: number;
  /** Percentage of the cooldown still to run, `0..100`; `0` when ready. */
  readonly cooldownPct: number;
}

/** The element tiles of the skill bar (design system, SkillSlot); physical has none. */
export type SlotElement = "fire" | "water" | "lightning" | "shadow" | "earth";

const SLOT_ELEMENTS: Readonly<Record<Element, SlotElement | null>> = {
  Physical: null,
  Fire: "fire",
  Water: "water",
  Lightning: "lightning",
  Shadow: "shadow",
  Earth: "earth",
};

/** The ability's element tile, or `null` when it has none or no record exists. */
export function abilityElement(id: string): SlotElement | null {
  const record = abilityRecord(id);
  return record === undefined ? null : SLOT_ELEMENTS[record.element];
}

interface AbilityNameRecord {
  readonly element: Element;
  readonly name: string;
  readonly nameZhHant?: string;
  readonly iconId: string;
}

let namesById: ReadonlyMap<string, AbilityNameRecord> | null = null;

/**
 * The authored display name of an ability in `locale` (`11` §4 (11.4.9)); its id when no
 * record exists, so a content gap shows.
 */
export function abilityName(id: string, locale: Locale = "en-US"): string {
  const record = abilityRecord(id);
  return record === undefined ? id : pickLocalized(locale, record.name, record.nameZhHant);
}

/** The ability's content `iconId` (`AbilityDef.iconId`), or `null` when no record exists. */
export function abilityIconId(id: string): string | null {
  return abilityRecord(id)?.iconId ?? null;
}

function abilityRecord(id: string): AbilityNameRecord | undefined {
  if (namesById === null) {
    const built = new Map<string, AbilityNameRecord>();
    for (const def of ABILITY_DEFS) {
      built.set(
        def.id,
        def.nameZhHant === undefined
          ? { name: def.name, iconId: def.iconId, element: def.element }
          : {
              name: def.name,
              nameZhHant: def.nameZhHant,
              iconId: def.iconId,
              element: def.element,
            },
      );
    }
    namesById = built;
  }
  return namesById.get(id);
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
        ? {
            index,
            state: "empty",
            abilityId: "",
            name: "",
            monogram: "",
            iconId: null,
            element: null,
            level: 0,
            cooldownPct: 0,
          }
        : {
            index,
            state: "filled",
            abilityId: row.abilityId,
            name: abilityName(row.abilityId, locale),
            monogram: monogram(abilityName(row.abilityId, locale)),
            iconId: abilityIconId(row.abilityId),
            element: abilityElement(row.abilityId),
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
  /** The ultimate's content `iconId`, or `null` when the ability has no record. */
  readonly iconId: string | null;
  /** The ultimate's element tile, or `null`. */
  readonly element: SlotElement | null;
  /** Percentage of the cooldown still to run, `0..100`; `0` when ready. */
  readonly cooldownPct: number;
  /**
   * The cooldown left as whole seconds, rounded up so it never reads `0` while cooling, or
   * `null` when ready (UI v3 §5.4: only the ultimate shows a number; slots sweep only).
   */
  readonly secondsText: string | null;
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
    iconId: abilityIconId(ultimate.abilityId),
    element: abilityElement(ultimate.abilityId),
    cooldownPct: ultimate.ready ? 0 : cooldownPercent(ultimate.cooldownLeft, ultimate.cooldownMax),
    secondsText:
      ultimate.ready || !(ultimate.cooldownLeft > 0)
        ? null
        : String(Math.ceil(ultimate.cooldownLeft)),
    ready: ultimate.ready,
  };
}

/** `R-21.14` — the arrow attribute badge's view. */
export interface ArrowAttributeView {
  readonly attributeId: string;
  readonly name: string;
  readonly iconId: string;
}

/** The badge for attribute `id` in `locale`, or `null` when none is active or the id is unknown. */
export function buildArrowAttributeView(
  id: string | null,
  locale: Locale = "en-US",
): ArrowAttributeView | null {
  const def = id === null ? undefined : arrowAttributeById(id);
  if (def === undefined) return null;
  return {
    attributeId: def.id,
    name: pickLocalized(locale, def.name, def.nameZhHant),
    iconId: def.iconId,
  };
}
