/**
 * `CreatureCollection` (`08` §4.2, R-15.7, R-15.8): a locked card shows the `UnlockDef`
 * requirement text and has no Select control; an owned card shows its abilities; the text
 * has one definition in `UNLOCK_DEFS`; the screen has no canvas and imports no `sim`.
 */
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
  if (typeof el.type === "function") {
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

function screenOf(owned: readonly string[]): ReactNode {
  const cards = buildCreatureCards(CHARACTER_DEFS, owned);
  return <CreatureCollectionView cards={cards} onBack={() => undefined} />;
}

/** The card element for an id, found in the unexpanded host tree of the screen. */
function cardNode(owned: readonly string[], id: string): El {
  const found = expand(screenOf(owned)).find((e) => e.props["data-testid"] === `collection-${id}`);
  if (found === undefined) throw new Error(`no card ${id}`);
  return found;
}

describe("CreatureCollection (08 §4.2, R-15.7)", () => {
  it("draws one card per creature", () => {
    for (const def of CHARACTER_DEFS) expect(cardNode(["emberling"], def.id)).toBeDefined();
  });

  it("a locked card shows the UnlockDef requirement text and has no select control", () => {
    const node = cardNode(["emberling"], "thornback");
    const inner = expand(node.props["children"] as ReactNode);
    const text = textOf(node);
    const thorn = UNLOCK_DEFS.find((d) => d.creatureId === "thornback");
    expect(thorn?.requirementText).toBeTruthy();
    expect(text).toContain(thorn?.requirementText);
    expect(inner.filter((e) => e.type === "button" || e.type === "input")).toHaveLength(0);
    expect(inner.some((e) => String(e.props["data-testid"] ?? "").includes("select"))).toBe(false);
    expect(text).not.toContain("Select");
  });

  it("an owned card shows Unlocked, the starting ability and the ultimate", () => {
    const text = textOf(cardNode(["emberling"], "emberling"));
    expect(text).toContain("Unlocked");
    expect(text).toContain("Cinder Bolt");
    expect(text).toContain("Pyre Cataclysm");
    expect(text).toContain("Passive — not in this phase");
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
