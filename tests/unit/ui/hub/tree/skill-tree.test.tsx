/**
 * Skill Tree screen (`08` §16.3, `08` §10). Rules: R-22.2 (states, points), R-22.3 (price and
 * refusal reasons), R-22.4 (respec refund named, behind a confirm), R-22.7 (heartwood text
 * with its drawback). The view is a hook-free tree, so the tests expand it.
 */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { treeByClass, TREE_POINTS_MAX, type SkillTreeDef } from "@/content/skill-trees";
import { HEARTWOOD_EFFECTS } from "@/sim/heartwoods";
import {
  buildTreeView,
  neighbourInDirection,
  SkillTreeView,
  treeStrings,
  TREE_CATALOG,
  type SkillTreeViewProps,
  type TreeInput,
} from "@/ui/hub/tree";
import { missingKeys } from "@/ui/root/kit";

type El = ReactElement<Record<string, unknown>>;
function expand(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const c of node) expand(c as ReactNode, out);
    return out;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return out;
  const el = node as El;
  if (typeof el.type === "function")
    return expand((el.type as (p: unknown) => ReactNode)(el.props), out);
  if (typeof el.type !== "symbol") out.push(el);
  expand(el.props["children"] as ReactNode, out);
  return out;
}
const byTest = (els: El[], id: string) => els.find((e) => e.props["data-testid"] === id);

const TREE = treeByClass("mage") as SkillTreeDef;
const heartwoods = Object.fromEntries(HEARTWOOD_EFFECTS.map((e) => [e.id, e]));
const input = (over: Partial<TreeInput> = {}): TreeInput => ({
  tree: TREE,
  allocated: [],
  spent: 0,
  essenceBalance: 1000,
  selectedId: null,
  heartwoods,
  ...over,
});

describe("buildTreeView", () => {
  it("styles the start allocated, its neighbours allocatable and the rest locked (R-22.2)", () => {
    const v = buildTreeView(input());
    const state = (id: string) => v.nodes.find((n) => n.id === id)?.state;
    expect(state("mage_start")).toBe("allocated");
    expect(state("mage_pyreheart_b1")).toBe("allocatable");
    expect(state("mage_pyreheart_b2")).toBe("locked");
    expect(v.pointsText).toBe(`0 / ${TREE_POINTS_MAX}`);
    expect(v.canRespec).toBe(false);
  });

  it("names the refusal reason on a disabled Allocate (R-22.2, R-22.3, 08 §16.3)", () => {
    const card = (sel: string, over: Partial<TreeInput> = {}) =>
      buildTreeView(input({ selectedId: sel, ...over })).card!;
    expect(card("mage_pyreheart_b1")).toMatchObject({
      canAllocate: true,
      allocateLabel: "Allocate",
      priceText: "30",
    });
    expect(card("mage_pyreheart_b2")).toMatchObject({
      canAllocate: false,
      allocateLabel: "Not connected",
    });
    expect(card("mage_pyreheart_b1", { essenceBalance: 10 })).toMatchObject({
      canAllocate: false,
      allocateLabel: "Need 30 Essence",
    });
    expect(card("mage_pyreheart_b1", { allocated: ["mage_pyreheart_b1"] })).toMatchObject({
      canAllocate: false,
      allocateLabel: "Allocated",
    });
    expect(card("mage_start")).toMatchObject({ canAllocate: false });
  });

  it("shows All points spent at the cap", () => {
    const held = TREE.nodes
      .filter((n) => n.id.startsWith("mage_pyreheart_") || n.id.startsWith("mage_rimeweaver_"))
      .map((n) => n.id)
      .slice(0, TREE_POINTS_MAX);
    const next = TREE.nodes.filter(
      (n) => n.id.startsWith("mage_pyreheart_") || n.id.startsWith("mage_rimeweaver_"),
    )[TREE_POINTS_MAX]!.id;
    const v = buildTreeView(input({ allocated: held, selectedId: next, essenceBalance: 1e9 }));
    expect(v.card?.allocateLabel).toBe("All points spent");
  });

  it("writes entries in stat units and a heartwood's drawback (R-22.6, R-22.7)", () => {
    expect(buildTreeView(input({ selectedId: "mage_pyreheart_b1" })).card?.lines).toEqual([
      "+4.8% Area Damage",
    ]);
    const hw = buildTreeView(input({ selectedId: "lingering_hex" })).card!;
    expect(hw.lines).toEqual(["−10% Damage", "×1.5 status duration"]);
    expect(hw.kindLabel).toBe("Heartwood");
  });

  it("names the refund on respec (R-22.4)", () => {
    const v = buildTreeView(input({ allocated: ["mage_pyreheart_b1"], spent: 30 }));
    expect(v.refund).toBe(30);
    expect(v.canRespec).toBe(true);
  });

  it("moves arrow keys to the linked neighbour in that direction (08 §10)", () => {
    const v = buildTreeView(input());
    expect(neighbourInDirection(v, "mage_start", 0, 1)).toBe("mage_pyreheart_b1");
    expect(neighbourInDirection(v, "mage_pyreheart_b1", 0, -1)).toBe("mage_start");
    expect(neighbourInDirection(v, "mage_pyreheart_b1", 1, 0)).toBeNull();
  });
});

describe("SkillTreeView", () => {
  const props = (over: Partial<SkillTreeViewProps> = {}): SkillTreeViewProps => ({
    view: buildTreeView(input({ selectedId: "mage_pyreheart_b1" })),
    focusId: "mage_pyreheart_b1",
    confirmingRespec: false,
    notice: null,
    onSelect: vi.fn(),
    onAllocate: vi.fn(),
    onRespecAsk: vi.fn(),
    onRespecCancel: vi.fn(),
    onRespecConfirm: vi.fn(),
    ...over,
  });

  it("renders every node with its state and one roving tab stop", () => {
    const els = expand(SkillTreeView(props()));
    const nodes = els.filter((e) => typeof e.props["data-node-id"] === "string");
    expect(nodes).toHaveLength(TREE.nodes.length);
    expect(nodes.filter((e) => e.props["tabIndex"] === 0)).toHaveLength(1);
    expect(byTest(els, "tree-node-mage_pyreheart_b2")?.props["data-state"]).toBe("locked");
    expect(byTest(els, "tree-node-lingering_hex")?.props["data-kind"]).toBe("heartwood");
  });

  it("calls onAllocate only when Allocate is enabled; a refused card has no handler", () => {
    const onAllocate = vi.fn();
    const ok = byTest(expand(SkillTreeView(props({ onAllocate }))), "tree-allocate")!;
    expect(ok.props["disabled"]).toBe(false);
    (ok.props["onClick"] as () => void)();
    expect(onAllocate).toHaveBeenCalledWith("mage_pyreheart_b1");
    const locked = byTest(
      expand(
        SkillTreeView(props({ view: buildTreeView(input({ selectedId: "mage_pyreheart_b2" })) })),
      ),
      "tree-allocate",
    )!;
    expect(locked.props["disabled"]).toBe(true);
    expect(locked.props["onClick"]).toBeUndefined();
  });

  it("puts the confirm dialog, with the refund named, in front of respec (R-22.4)", () => {
    const view = buildTreeView(input({ allocated: ["mage_pyreheart_b1"], spent: 30 }));
    expect(byTest(expand(SkillTreeView(props({ view }))), "tree-respec-confirm")).toBeUndefined();
    const els = expand(SkillTreeView(props({ view, confirmingRespec: true })));
    const dialog = byTest(els, "tree-respec-confirm")!;
    expect(String(dialog.props["aria-labelledby"] ?? "")).toContain("tree-respec-confirm");
    expect(
      String(
        expand(SkillTreeView(props({ view, confirmingRespec: true })))
          .map((e) => e.props["children"])
          .flat()
          .join(" "),
      ),
    ).toContain("30");
  });

  it("has a complete zh-Hant catalog", () => {
    expect(missingKeys(TREE_CATALOG, "zh-Hant-TW")).toEqual([]);
    expect(treeStrings("zh-Hant-TW").heading).not.toBe(treeStrings("en-US").heading);
  });
});
