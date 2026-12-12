/**
 * `CreatureCollection` (`08` §4.2, R-15.7, R-15.8; UI v2 §5.3): one chip per creature over the
 * progress line; the viewed creature's details show the `UnlockDef` requirement text when it is
 * locked and its abilities when it is owned; the tab has no select or launch control; the text
 * has one definition in `UNLOCK_DEFS`; the screen has no canvas and imports no `sim`.
 */
import { Bestiary } from "@/ui/hub/bestiary/bestiary";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { CHARACTER_DEFS } from "@/content/creatures";
import { UNLOCK_DEFS } from "@/content/meta";
import { CreatureCollectionView } from "@/ui/hub/collection";
import { buildCreatureCards, unlockRequirementText } from "@/ui/hub/hub-view";

type El = ReactElement<Record<string, unknown>>;

function expand(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) expand(child as ReactNode, out);
    return out;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return out;
  const el = node as El;
  if (typeof el.type === "function" && el.type !== Bestiary) {
    return expand((el.type as (props: unknown) => ReactNode)(el.props), out);
  }
  if (typeof el.type !== "symbol") out.push(el);
  expand(el.props["children"] as ReactNode, out);
  return out;
}

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((c) => textOf(c as ReactNode)).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node !== "object" || node === null || !("props" in node)) return "";
  const el = node as El;
  if (typeof el.type === "function") {
    return textOf((el.type as (props: unknown) => ReactNode)(el.props));
  }
  return textOf(el.props["children"] as ReactNode);
}

function screenOf(owned: readonly string[], viewedId = "emberling"): ReactNode {
  const cards = buildCreatureCards(CHARACTER_DEFS, owned);
  return <CreatureCollectionView cards={cards} viewedId={viewedId} onView={() => undefined} />;
}

/** The element with a test id on the screen showing `viewedId`. */
function nodeOf(owned: readonly string[], viewedId: string, testId: string): El {
  const found = expand(screenOf(owned, viewedId)).find((e) => e.props["data-testid"] === testId);
  if (found === undefined) throw new Error(`no ${testId}`);
  return found;
}

describe("CreatureCollection (08 §4.2, R-15.7)", () => {
  it("draws one chip per creature and the owned / total progress line", () => {
    for (const def of CHARACTER_DEFS) {
      expect(nodeOf(["emberling"], "emberling", `collection-${def.id}`)).toBeDefined();
    }
    expect(textOf(nodeOf(["emberling"], "emberling", "collection-progress"))).toBe(
      "1 / 3 characters",
    );
  });

  it("a locked creature's details show the UnlockDef requirement text, and the tab has no select or launch control", () => {
    const node = nodeOf(["emberling"], "thornback", "creature-detail");
    const text = textOf(node);
    const thorn = UNLOCK_DEFS.find((d) => d.creatureId === "thornback");
    expect(thorn?.requirementText).toBeTruthy();
    expect(text).toContain(thorn?.requirementText);
    const inner = expand(node.props["children"] as ReactNode);
    expect(inner.filter((e) => e.type === "button" || e.type === "input")).toHaveLength(0);
    const all = expand(screenOf(["emberling"], "thornback"));
    const live = all.filter((e) => e.type === "button" && e.props["disabled"] !== true);
    expect(live).toHaveLength(0);
    expect(all.some((e) => e.props["data-testid"] === "begin-run")).toBe(false);
  });

  it("an owned creature's details show Unlocked, the starting ability and the ultimate", () => {
    const text = textOf(nodeOf(["emberling"], "emberling", "creature-detail"));
    expect(text).toContain("Unlocked");
    expect(text).toContain("Ember Mote");
    // R-20.1: the class name and its role line (04 §15.4) show on the details window.
    expect(text).toContain("Mage");
    expect(text).toContain("Fragile, slow to cast, unmatched over an area.");
    expect(text).toContain("Pyre Cataclysm");
    expect(text).toContain("Passive — not in this phase");
  });

  it("UI v3 §5.3: each chip shows the class tag and an Unlocked or Locked tag; only a locked chip shows the lock glyph and its requirementText (R-15.7)", () => {
    const owned = ["emberling"];
    const els = expand(screenOf(owned, "emberling"));
    const find = (id: string) => els.find((e) => e.props["data-testid"] === id);
    for (const def of CHARACTER_DEFS) {
      const locked = !owned.includes(def.id);
      const status = find(`collection-status-${def.id}`);
      expect(textOf(status)).toBe(locked ? "Locked" : "Unlocked");
      expect(textOf(find(`collection-class-${def.id}`))).not.toBe("");
      const lock = expand(status).some((e) => e.props["data-glyph"] === "lock");
      expect(lock).toBe(locked);
      const req = find(`collection-req-${def.id}`);
      if (!locked) expect(req).toBeUndefined();
      else {
        const text = UNLOCK_DEFS.find((d) => d.id === def.unlockRequirementId)?.requirementText;
        expect(text).toBeTruthy();
        expect(textOf(req)).toBe(text);
      }
    }
  });

  it("UI v3 §5.3: the selected chip is the only checked radio and the bar reports owned of total", () => {
    const els = expand(screenOf(["emberling", "aquafin"], "aquafin"));
    const radios = els.filter((e) => e.type === "input" && e.props["type"] === "radio");
    expect(radios.filter((e) => e.props["checked"] === true)).toHaveLength(1);
    expect(radios.find((e) => e.props["checked"] === true)?.props["data-testid"]).toBe(
      "collection-aquafin-radio",
    );
    const bar = els.find((e) => e.props["data-testid"] === "collection-bar");
    expect(bar?.props["role"]).toBe("progressbar");
    expect(bar?.props["aria-valuenow"]).toBe(2);
    expect(bar?.props["aria-valuemax"]).toBe(3);
  });

  it("UI v3 §5.3: the details window is captioned Read-only and the Bestiary replaces the Later shelf", () => {
    const els = expand(screenOf(["emberling"], "emberling"));
    const cap = els.find((e) => e.props["data-testid"] === "collection-readonly");
    expect(textOf(cap)).toBe("Read-only");
    expect(els.some((e) => e.type === Bestiary)).toBe(true);
    expect(els.some((e) => e.props["data-testid"] === "later-bestiary")).toBe(false);
  });

  it("the chip is a plain element: no canvas on the screen", () => {
    const els = expand(screenOf([]));
    expect(els.some((e) => e.type === "canvas")).toBe(false);
    expect(els.filter((e) => e.props["data-testid"] === "creature-chip")).toHaveLength(3);
  });

  it("requirement text has one definition, UNLOCK_DEFS, and an unknown id throws", () => {
    for (const def of CHARACTER_DEFS) {
      const unlock = UNLOCK_DEFS.find((d) => d.id === def.unlockRequirementId);
      expect(unlockRequirementText(def.unlockRequirementId)).toBe(unlock?.requirementText);
    }
    expect(() => unlockRequirementText("unlock_nothing")).toThrow(/UnlockDef/);
  });

  it("imports no sim module", () => {
    const dir = join(process.cwd(), "src/ui/hub/collection");
    for (const file of readdirSync(dir)) {
      expect(readFileSync(join(dir, file), "utf8")).not.toMatch(/from "@\/sim/);
    }
  });
});
