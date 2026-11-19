/**
 * Skill Tree screen (`08` §16.3, `08` §10). Rules: R-22.2 (states, points), R-22.3 (price and
 * refusal reasons), R-22.4 (respec refund named, behind a confirm), R-22.7 (heartwood text
 * with its drawback). The view is a hook-free tree, so the tests expand it.
 */
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  SKILL_TREE_DEFS,
  treeByClass,
  TREE_POINTS_MAX,
  type SkillTreeDef,
} from "@/content/skill-trees";
import { HEARTWOOD_EFFECTS } from "@/sim/heartwoods";
import {
  buildTreeView,
  neighbourInDirection,
  SkillTreeView,
  TreeCanvas,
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
  if (el.type === TreeCanvas) {
    out.push(el);
    return out;
  }
  if (typeof el.type === "function")
    return expand((el.type as (p: unknown) => ReactNode)(el.props), out);
  if (typeof el.type !== "symbol") out.push(el);
  expand(el.props["children"] as ReactNode, out);
  return out;
}
function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((c) => textOf(c as ReactNode)).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node !== "object" || node === null || !("props" in node)) return "";
  return textOf((node as El).props["children"] as ReactNode);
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
    expect(hw.lines).toEqual(["×1.5 status duration"]);
    expect(hw.drawback).toEqual(["−10% Damage"]);
    expect(hw.kindLabel).toBe("Heartwood");
  });

  it("names the refund on respec (R-22.4)", () => {
    const v = buildTreeView(input({ allocated: ["mage_pyreheart_b1"], spent: 30 }));
    expect(v.refund).toBe(30);
    expect(v.canRespec).toBe(true);
  });

  it("moves arrow keys to the linked neighbour in that direction (08 §10)", () => {
    const v = buildTreeView(input());
    const middle = v.layout.lanes[1]!.nodeIds.find((id) => v.layout.nodes[id]!.depth === 1)!;
    expect(neighbourInDirection(v, "mage_start", 0, 1)).toBe(middle);
    expect(neighbourInDirection(v, middle, 0, -1)).toBe("mage_start");
    expect(neighbourInDirection(v, middle, 1, 0)).toBeNull();
  });
});

describe("SkillTreeView", () => {
  const props = (over: Partial<SkillTreeViewProps> = {}): SkillTreeViewProps => ({
    view: buildTreeView(input({ selectedId: "mage_pyreheart_b1" })),
    focusId: "mage_pyreheart_b1",
    confirmingRespec: false,
    notice: null,
    onSelect: vi.fn(),
    onClass: vi.fn(),
    onAllocate: vi.fn(),
    onLane: vi.fn(),
    onRespecAsk: vi.fn(),
    onRespecCancel: vi.fn(),
    onRespecConfirm: vi.fn(),
    ...over,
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

  it("keeps Reset disabled with nothing allocated, and enabled with a handler otherwise (R-22.4)", () => {
    const off = byTest(expand(SkillTreeView(props())), "tree-respec")!;
    expect(off.props["disabled"]).toBe(true);
    expect(off.props["onClick"]).toBeUndefined();
    const onRespecAsk = vi.fn();
    const view = buildTreeView(input({ allocated: ["mage_pyreheart_b1"], spent: 30 }));
    const on = byTest(expand(SkillTreeView(props({ view, onRespecAsk }))), "tree-respec")!;
    expect(on.props["disabled"]).toBe(false);
    (on.props["onClick"] as () => void)();
    expect(onRespecAsk).toHaveBeenCalledOnce();
  });

  it("names the refund in the confirm message and wires both choices (R-22.4)", () => {
    const view = buildTreeView(input({ allocated: ["mage_pyreheart_b1"], spent: 30 }));
    const onRespecConfirm = vi.fn();
    const onRespecCancel = vi.fn();
    const confirm = expand(
      SkillTreeView(props({ view, confirmingRespec: true, onRespecConfirm, onRespecCancel })),
    ).find((e) => e.props["role"] === "dialog")!;
    expect(String(confirm.props["aria-labelledby"])).toContain("tree-respec-confirm");
    const buttons = expand(confirm).filter((e) => e.type === "button");
    expect(buttons).toHaveLength(2);
    for (const b of buttons) (b.props["onClick"] as () => void)();
    expect(onRespecConfirm).toHaveBeenCalledOnce();
    expect(onRespecCancel).toHaveBeenCalledOnce();
    expect(
      expand(confirm)
        .map((e) => textOf(e.props["children"] as ReactNode))
        .join(" "),
    ).toContain("◆ 30");
  });

  it("writes Splinterfletch's projectile add and the zh Need-N reason (R-22.7, R-22.3)", () => {
    const archer = treeByClass("archer") as SkillTreeDef;
    const sp = buildTreeView({ ...input({ selectedId: "splinterfletch" }), tree: archer }).card!;
    expect(sp.lines).toContain("+2 projectiles per basic attack");
    const zh = buildTreeView(
      input({ selectedId: "mage_pyreheart_b1", essenceBalance: 10 }),
      "zh-Hant-TW",
    );
    expect(zh.card?.allocateLabel).toBe("需要 30 精華");
  });

  it("shows the class switcher, marks the active class and moves with the arrow keys (08 §16.3)", () => {
    const onClass = vi.fn();
    const els = expand(SkillTreeView(props({ onClass })));
    const tabs = ["archer", "mage", "warrior"].map((id) => byTest(els, `tree-class-${id}`)!);
    expect(tabs.map((t) => t.props["aria-pressed"])).toEqual([false, true, false]);
    (tabs[2]!.props["onClick"] as () => void)();
    expect(onClass).toHaveBeenLastCalledWith("warrior");
    const key = (el: El, k: string) =>
      (el.props["onKeyDown"] as (e: unknown) => void)({ key: k, preventDefault: vi.fn() });
    key(tabs[1]!, "ArrowRight");
    expect(onClass).toHaveBeenLastCalledWith("warrior");
    key(tabs[1]!, "ArrowLeft");
    expect(onClass).toHaveBeenLastCalledWith("archer");
    key(tabs[0]!, "ArrowLeft");
    expect(onClass).toHaveBeenLastCalledWith("warrior");
  });

  it("shows the toast and the refusal line", () => {
    const els = expand(SkillTreeView(props({ toast: "Node allocated", notice: "Nope" })));
    expect(byTest(els, "tree-toast")).toBeDefined();
    expect(byTest(els, "tree-refusal")).toBeDefined();
    expect(byTest(expand(SkillTreeView(props())), "tree-toast")).toBeUndefined();
  });

  it("tags the card with kind and state, and puts a heartwood drawback on its own line (R-22.7)", () => {
    const view = buildTreeView(input({ selectedId: "lingering_hex" }));
    const els = expand(SkillTreeView(props({ view })));
    expect(textOf(byTest(els, "tree-card-kind")!)).toBe("Heartwood");
    expect(textOf(byTest(els, "tree-card-state")!)).toBe("🔒 locked");
    expect(textOf(byTest(els, "tree-card-lines")!)).toBe("×1.5 status duration");
    expect(textOf(byTest(els, "tree-card-drawback")!)).toBe("−10% Damage");
    expect(byTest(expand(SkillTreeView(props())), "tree-card-drawback")).toBeUndefined();
  });

  it("has a complete zh-Hant catalog", () => {
    expect(missingKeys(TREE_CATALOG, "zh-Hant-TW")).toEqual([]);
    expect(treeStrings("zh-Hant-TW").heading).not.toBe(treeStrings("en-US").heading);
  });
});

describe("tree view-model for the redesigned screen (R-22.10)", () => {
  const trees = SKILL_TREE_DEFS;

  it("R-22.10: gives every node of every class an icon, a rank n/max and a description", () => {
    for (const tree of trees) {
      for (const node of tree.nodes) {
        const card = buildTreeView({ ...input({ selectedId: node.id }), tree }).card!;
        expect(card.description.length, node.id).toBeGreaterThan(10);
        expect(card.icon.primary, node.id).not.toBe("");
        expect([card.rank, card.maxRank]).toEqual([node.kind === "start" ? 1 : 0, 1]);
        expect(card.lines.length + card.drawback.length > 0 || node.kind === "start", node.id).toBe(
          true,
        );
      }
    }
  });

  it("names three lanes per class with their own progress and the theme stats (21 §3.2)", () => {
    const v = buildTreeView(input({ allocated: ["mage_pyreheart_b1"], spent: 30 }));
    expect(v.lanes.map((l) => l.name)).toEqual(["Pyreheart", "Ward", "Rimeweaver"]);
    expect(v.lanes.map((l) => l.owned)).toEqual([1, 0, 0]);
    expect(v.lanes.reduce((n, l) => n + l.total, 0)).toBe(TREE.nodes.length - 1);
    expect(v.lanes[0]!.theme).toBe("Area Damage · Fire Damage · Cooldown Reduction");
    const zh = buildTreeView(input(), "zh-Hant-TW");
    expect(zh.lanes.map((l) => l.name)).toEqual(["焚心", "秘護", "織霜"]);
    expect(zh.lanes[0]!.theme).toBe("範圍傷害 · 火焰傷害 · 冷卻縮減");
  });

  it("lists the linked nodes as prerequisites with which are met (R-22.2)", () => {
    const card = buildTreeView(
      input({ selectedId: "mage_pyreheart_b2", allocated: ["mage_pyreheart_b1"], spent: 30 }),
    ).card!;
    expect(card.prerequisites.map((p) => [p.id, p.met])).toEqual([
      ["mage_pyreheart_b1", true],
      ["mage_pyreheart_b3", false],
    ]);
    expect(card.laneName).toBe("Pyreheart");
    expect(buildTreeView(input({ selectedId: "mage_start" })).card!.prerequisites).toEqual([]);
  });

  it("counts points used and left against the cap (R-22.2)", () => {
    const v = buildTreeView(
      input({ allocated: ["mage_pyreheart_b1", "mage_pyreheart_b2"], spent: 70 }),
    );
    expect([v.pointsUsed, v.pointsMax, v.pointsLeft]).toEqual([
      2,
      TREE_POINTS_MAX,
      TREE_POINTS_MAX - 2,
    ]);
  });
});

describe("SkillTreeView markup (R-22.10)", () => {
  const html = (over: Partial<SkillTreeViewProps> = {}, locale?: "zh-Hant-TW") =>
    renderToStaticMarkup(
      <SkillTreeView
        view={buildTreeView(
          input({
            selectedId: "mage_pyreheart_b1",
            allocated: ["mage_pyreheart_b1"],
            spent: 30,
            orientation: "across",
          }),
          locale,
        )}
        {...(locale === undefined ? {} : { locale })}
        focusId="mage_pyreheart_b1"
        confirmingRespec={false}
        notice={null}
        onClass={vi.fn()}
        onSelect={vi.fn()}
        onAllocate={vi.fn()}
        onLane={vi.fn()}
        onRespecAsk={vi.fn()}
        onRespecCancel={vi.fn()}
        onRespecConfirm={vi.fn()}
        {...over}
      />,
    );

  it("draws every node with an icon, tier, state, and exactly one tab stop", () => {
    const out = html();
    expect(out.match(/data-node-id="/g)).toHaveLength(TREE.nodes.length);
    expect(out.match(/tabindex="0"/g)?.length).toBe(1);
    expect(out.match(/data-tier="passive"/g)).toHaveLength(30);
    expect(out.match(/data-tier="skill"/g)).toHaveLength(8);
    expect(out.match(/data-tier="core"/g)).toHaveLength(3);
    for (const state of ["allocated", "allocatable", "locked"])
      expect(out).toContain(`data-state="${state}"`);
    expect(out.match(/data-icon="/g)!.length).toBeGreaterThan(TREE.nodes.length);
  });

  it("marks locked nodes with a padlock and owned ones with a tick, and shows each rank (not colour alone)", () => {
    const out = html();
    expect(out).toContain('data-icon="lock"');
    expect(out).toContain('data-icon="check"');
    expect(out).toContain("1/1");
    expect(out).toContain("0/1");
  });

  it("has no legend to decode; it names lanes, points and the saved state", () => {
    const out = html();
    expect(out).not.toContain("tree-legend");
    expect(out).toContain('data-testid="tree-lane-0"');
    expect(out).toContain('data-testid="tree-points"');
    expect(out).toContain('data-testid="tree-saved"');
    expect(out).toContain('data-testid="tree-zoom-in"');
  });

  it("disables the single-node refund and says why (R-22.4)", () => {
    const out = html();
    expect(out).toMatch(/data-testid="tree-refund-node"[^>]*disabled/);
    expect(out).toContain("Single nodes are not refunded");
  });

  it("writes no English name in the zh-Hant screen", () => {
    const out = html({}, "zh-Hant-TW");
    expect(out).toContain("焚心");
    for (const word of ["Pyreheart", "Ward", "Rimeweaver", "Area Damage", "Heartwood"])
      expect(out).not.toContain(word);
  });
});
