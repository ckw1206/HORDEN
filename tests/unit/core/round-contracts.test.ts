/**
 * `tests/unit/core/round-contracts` — the P1.5 contract types (`01` R-19.7, `11` §5.21, `02`
 * §9.2): the round-event vocabulary against the R-19.7 table, a `RoundEventDef` built from
 * the design's own example, and `UiProjection`'s `round` and `choice.source` fields.
 *
 * The type-level halves are checked by `pnpm run typecheck` (this file is part of it): an
 * exhaustive `switch` over `choice.source` stops compiling if the union gains or loses a
 * member, and the `RoundEventDef` literal stops compiling if a field is dropped. The
 * runtime halves read the rulebook table from disk, so a constant edited in the code
 * alone fails against the rule.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { UiProjection } from "@/core/contracts";
import {
  ROUND_EVENT_EFFECT_KEYS,
  ROUND_EVENT_IDS,
  type RoundEventDef,
  type RoundEventEffectKey,
} from "@/content/keys";

const CORE_DOC = readFileSync("docs/design/01-core-rules.md", "utf8");

/** R-19.7's table rows: `| \`id\` | Display name | weight | minRound | duration | \`effect_key\` |`. */
function catalogueRows(): { id: string; effectKey: string }[] {
  const start = CORE_DOC.indexOf("**R-19.7 ");
  const end = CORE_DOC.indexOf("**R-19.8 ");
  if (start < 0 || end < 0) throw new Error("R-19.7 not found");
  return [
    ...CORE_DOC.slice(start, end).matchAll(/^\|\s*`([a-z_]+)`\s*\|.*\|\s*`([a-z_]+)`\s*\|\s*$/gm),
  ].map((m) => ({ id: m[1]!, effectKey: m[2]! }));
}

describe("R-19.7 / 11 §5.21: the round-event vocabulary", () => {
  it("parses the four catalogue rows (non-vacuous)", () => {
    expect(catalogueRows()).toHaveLength(4);
  });

  it("ROUND_EVENT_IDS is exactly R-19.7's ids, in table order", () => {
    expect([...ROUND_EVENT_IDS]).toEqual(catalogueRows().map((r) => r.id));
  });

  it("ROUND_EVENT_EFFECT_KEYS is exactly R-19.7's effect keys, in table order", () => {
    expect([...ROUND_EVENT_EFFECT_KEYS]).toEqual(catalogueRows().map((r) => r.effectKey));
  });

  it("a RoundEventDef built from 11 §5.21's example record type-checks and names a known id and key", () => {
    const demonSurge = {
      id: "demon_surge",
      displayName: "Demon Surge",
      description: "More demons, double XP.",
      weight: 25,
      minRound: 2,
      modes: ["classic", "survival"],
      durationS: 20,
      effect: { key: "director_modifier", params: { spawnMult: 1.6, xpMult: 2.0 } },
      presentation: { iconId: "icon_surge", tint: "tint_event_surge" },
    } as const satisfies RoundEventDef;
    expect(ROUND_EVENT_IDS).toContain(demonSurge.id);
    const key: RoundEventEffectKey = demonSurge.effect.key;
    expect(ROUND_EVENT_EFFECT_KEYS).toContain(key);
  });
});

/** Exhaustive over `choice.source`: a member added or removed is a compile error here. */
function describeSource(source: NonNullable<UiProjection["choice"]>["source"]): string {
  switch (source) {
    case "level":
      return "level-up";
    case "round":
      return "round-end";
  }
}

describe("02 §9.2: UiProjection round and choice.source", () => {
  it("carries the round index and the active event, both optional", () => {
    const idle: Pick<UiProjection, "round"> = {};
    const between: Pick<UiProjection, "round"> = { round: { index: 2 } };
    const active: Pick<UiProjection, "round"> = {
      round: { index: 3, event: { id: "star_fall", remainingS: 12.5, durationS: 20 } },
    };
    expect(idle.round).toBeUndefined();
    expect(between.round?.event).toBeUndefined();
    expect(active.round?.event?.id).toBe("star_fall");
  });

  it("choice.source names a level-up or a round-end choice; roundIndex rides with the latter", () => {
    const level: NonNullable<UiProjection["choice"]> = {
      source: "level",
      level: 4,
      candidates: [],
      rerolls: 1,
      banishes: 1,
    };
    const round: NonNullable<UiProjection["choice"]> = {
      source: "round",
      level: 4,
      roundIndex: 2,
      candidates: [],
      rerolls: 1,
      banishes: 1,
    };
    expect(describeSource(level.source)).toBe("level-up");
    expect(describeSource(round.source)).toBe("round-end");
    expect(round.roundIndex).toBe(2);
  });
});
