/**
 * Skill Tree screen (`08` §16.3, `21` §8, `08` §10). Rules: R-22.13 (states, ranks, points,
 * gate), R-22.14 (price and refusal reasons), R-22.4 (respec refund named, behind a confirm),
 * R-22.7 (keystone text with its drawback), R-22.10 (every node an icon, a rank and a
 * description), R-22.16 and R-22.17 (tuning and signature lines), R-22.21 (rank requirement
 * named on a disabled Allocate). The view's parts that hold
 * state (the canvas) are covered by the markup tests and the browser spec.
 */
import type { ReactElement, ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  SKILL_TREE_DEFS,
  treeByClass,
  TREE_GUARANTEE_MAX,
  TREE_KEYSTONE_GATE,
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
  TREE_PHONE_MAX_WIDTH,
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
const WARRIOR = treeByClass("warrior") as SkillTreeDef;
const heartwoods = Object.fromEntries(HEARTWOOD_EFFECTS.map((e) => [e.id, e]));
const input = (over: Partial<TreeInput> = {}): TreeInput => ({
  tree: TREE,
  allocated: {},
  spent: 0,
  essenceBalance: 1000,
  selectedId: null,
  heartwoods,
  ...over,
});
const card = (selectedId: string, over: Partial<TreeInput> = {}, locale?: "zh-Hant-TW") =>
  buildTreeView(input({ selectedId, ...over }), locale).card!;

describe("buildTreeView", () => {
  it("R-22.13: styles the start held, the three trunks' first passives available and the rest locked", () => {
    const v = buildTreeView(input());
    const state = (id: string) => v.nodes.find((n) => n.id === id)?.state;
    expect(state("mage_start")).toBe("allocated");
    for (const dir of ["pyreheart", "rimeweaver", "ward"]) {
      expect(state(`mage_${dir}_t1`)).toBe("allocatable");
      expect(state(`mage_${dir}_t2`)).toBe("locked");
    }
    expect(v.pointsText).toBe(`0 / ${TREE_POINTS_MAX}`);
    expect(v.pointsLeft).toBe(TREE_POINTS_MAX);
    expect(v.canRespec).toBe(false);
  });

  it("R-22.13: a rank-1 passive is held but not maxed, a rank-4 one is maxed; the keystone and crossing max at 1", () => {
    const v = buildTreeView(
      input({ allocated: { mage_pyreheart_t1: 1, mage_pyreheart_t2: 4 }, spent: 120 }),
    );
    const node = (id: string) => v.nodes.find((n) => n.id === id)!;
    expect([
      node("mage_pyreheart_t1").rank,
      node("mage_pyreheart_t1").maxRank,
      node("mage_pyreheart_t1").maxed,
    ]).toEqual([1, 4, false]);
    expect([node("mage_pyreheart_t2").rank, node("mage_pyreheart_t2").maxed]).toEqual([4, true]);
    expect(node("mage_start").isStart).toBe(true);
    expect(node("mage_pyreheart_sig").state).toBe("allocatable");
    expect(v.pointsUsed).toBe(5);
  });

  it("R-22.14: names the refusal on a disabled Allocate, and Rank up on a held node", () => {
    expect(card("mage_pyreheart_t1")).toMatchObject({
      canAllocate: true,
      allocateLabel: "Allocate",
      priceText: "30",
    });
    expect(card("mage_pyreheart_t2")).toMatchObject({
      canAllocate: false,
      allocateLabel: "Not connected",
    });
    expect(card("mage_pyreheart_t1", { essenceBalance: 10 })).toMatchObject({
      canAllocate: false,
      allocateLabel: "Need 30 Essence",
    });
    expect(
      card("mage_pyreheart_t1", { allocated: { mage_pyreheart_t1: 1 }, spent: 30 }),
    ).toMatchObject({
      canAllocate: true,
      allocateLabel: "Rank up",
      priceText: "62",
    });
    expect(
      card("mage_pyreheart_t1", { allocated: { mage_pyreheart_t1: 4 }, spent: 70 }),
    ).toMatchObject({
      canAllocate: false,
      allocateLabel: "Maxed",
      priceText: "—",
    });
    expect(card("mage_start")).toMatchObject({ canAllocate: false, priceText: "—" });
  });

  it("R-22.13: names the keystone gate and the points held in its direction", () => {
    const six = {
      mage_pyreheart_t1: 1,
      mage_pyreheart_t2: 1,
      mage_pyreheart_sig: 1,
      mage_pyreheart_a1: 1,
      mage_pyreheart_a2: 1,
      mage_pyreheart_a3: 1,
    };
    const c = card("overcharge", { allocated: six, spent: 400 });
    expect(c.canAllocate).toBe(false);
    expect(c.allocateLabel).toBe(`Needs ${TREE_KEYSTONE_GATE} points in this direction`);
    expect(c.gate).toEqual({ need: TREE_KEYSTONE_GATE, have: 6 });
    expect(card("mage_pyreheart_t1").gate).toBeNull();
  });

  it("R-22.21: names the points a rank 3 or rank 4 needs in the direction, and allows it at the gate", () => {
    const seven = {
      mage_pyreheart_t1: 2,
      mage_pyreheart_t2: 2,
      mage_pyreheart_sig: 1,
      mage_pyreheart_a1: 2,
    };
    expect(card("mage_pyreheart_t1", { allocated: seven, spent: 400 })).toMatchObject({
      canAllocate: false,
      allocateLabel: "Needs 8 points in this direction",
      priceText: "—",
    });
    expect(
      card("mage_pyreheart_t1", { allocated: seven, spent: 400 }, "zh-Hant-TW").allocateLabel,
    ).toBe("需要 8 點（此方向）");
    const eight = { ...seven, mage_pyreheart_b1: 1 };
    expect(card("mage_pyreheart_t1", { allocated: eight, spent: 500 })).toMatchObject({
      canAllocate: true,
      allocateLabel: "Rank up",
      priceText: "429",
    });
    const thirteen = { ...eight, mage_pyreheart_t1: 3, mage_pyreheart_a1: 4, mage_pyreheart_b1: 2 };
    expect(card("mage_pyreheart_t1", { allocated: thirteen, spent: 900 })).toMatchObject({
      canAllocate: false,
      allocateLabel: "Needs 14 points in this direction",
    });
    expect(card("mage_pyreheart_t1", { allocated: eight, spent: 500 }).maxRank).toBe(4);
  });

  it("R-22.13: shows All points spent at the cap", () => {
    const held = {
      mage_pyreheart_t1: 4,
      mage_pyreheart_t2: 4,
      mage_rimeweaver_t1: 4,
      mage_rimeweaver_t2: 4,
      mage_ward_t1: 4,
      mage_ward_t2: 4,
      mage_pyreheart_sig: 1,
      mage_rimeweaver_sig: 1,
      mage_ward_sig: 1,
      mage_pyreheart_a1: 4,
      mage_pyreheart_b1: 4,
      mage_rimeweaver_a1: 4,
      mage_rimeweaver_b1: 4,
      mage_ward_a1: 2,
      mage_ward_b1: 2,
      mage_pyreheart_a2: 1,
      mage_rimeweaver_a2: 1,
      mage_ward_a2: 1,
    };
    const v = buildTreeView(
      input({ allocated: held, selectedId: "mage_pyreheart_b2", essenceBalance: 1e9, spent: 9000 }),
    );
    expect(v.pointsUsed).toBe(TREE_POINTS_MAX);
    expect(v.pointsText).toBe("50 / 50");
    expect(v.card?.allocateLabel).toBe("All points spent");
  });

  it("R-22.15, R-22.16: writes a passive's entry per rank, a tuning per ability, and a bundle", () => {
    expect(card("mage_pyreheart_t1").lines).toEqual(["+4.8% Area Damage"]);
    expect(card("mage_pyreheart_t1").linesLabel).toBe("perRank");
    expect(card("mage_pyreheart_a2").lines).toEqual(["Ember Mote: +15% status chance"]);
    const wide = buildTreeView({
      ...input({ selectedId: "warrior_wildfury_a2" }),
      tree: WARRIOR,
    }).card!;
    expect(wide.lines).toEqual(["Cleave: +20° arc"]);
    const quiver = buildTreeView({
      ...input({ selectedId: "archer_skysquall_a2" }),
      tree: treeByClass("archer")!,
    }).card!;
    // R-22.23: an attribute tuning names its attribute, or the active one.
    expect(quiver.lines).toEqual(["Active arrow attribute: +10% status chance"]);
    const chain = buildTreeView({
      ...input({ selectedId: "archer_skysquall_b2" }),
      tree: treeByClass("archer")!,
    }).card!;
    expect(chain.lines).toEqual(["Stormfletch Arrow: +1 bounce"]);
    const ward = card("mage_ward_a2");
    expect(ward.lines).toEqual(["+1.8% Damage Reduction", "+9% Max HP %"]);
    expect(ward.linesLabel).toBe("entries");
  });

  it("R-22.7: writes a keystone's effect and its drawback on its own line", () => {
    const hw = card("lingering_hex");
    expect(hw.lines).toEqual(["×1.5 status duration"]);
    expect(hw.drawback).toEqual(["−10% Damage"]);
    expect(hw.kindLabel).toBe("Keystone");
    expect(hw.linesLabel).toBe("effect");
    const archer = buildTreeView({
      ...input({ selectedId: "splinterfletch" }),
      tree: treeByClass("archer")!,
    }).card!;
    expect(archer.lines).toContain("+2 projectiles per basic attack");
  });

  it("R-22.17: a signature skill names the ability it guarantees", () => {
    expect(card("mage_pyreheart_sig").signature).toBe("Flame Nova");
    expect(card("mage_pyreheart_sig", {}, "zh-Hant-TW").signature).toBe("烈焰新星");
    expect(card("mage_pyreheart_t1").signature).toBeNull();
  });

  it("R-22.4: names the refund on respec", () => {
    const v = buildTreeView(input({ allocated: { mage_pyreheart_t1: 1 }, spent: 30 }));
    expect(v.refund).toBe(30);
    expect(v.canRespec).toBe(true);
  });

  it("R-22.13: lists the linked nodes as prerequisites with which are held", () => {
    const c = card("mage_pyreheart_t2", { allocated: { mage_pyreheart_t1: 1 }, spent: 30 });
    expect(c.prerequisites.map((p) => [p.id, p.met])).toEqual([
      ["mage_pyreheart_t1", true],
      ["mage_pyreheart_sig", false],
    ]);
    expect(c.laneName).toBe("Pyreheart");
    expect(card("mage_start").prerequisites).toEqual([]);
  });

  it("R-22.10: names three lanes with their fantasy and the points held in each, in both languages", () => {
    const v = buildTreeView(
      input({
        allocated: { mage_pyreheart_t1: 2, mage_pyreheart_t2: 1, mage_pyreheart_sig: 1 },
        spent: 200,
      }),
    );
    expect(v.lanes.map((l) => l.name)).toEqual(["Pyreheart", "Rimeweaver", "Ward"]);
    expect(v.lanes.map((l) => [l.points, l.guaranteed])).toEqual([
      [4, true],
      [0, false],
      [0, false],
    ]);
    expect(v.lanes[0]!.maxPoints).toBeGreaterThan(16);
    const zh = buildTreeView(input(), "zh-Hant-TW");
    expect(zh.lanes.map((l) => l.name)).toEqual(["焚心", "織霜", "秘護"]);
    expect(zh.lanes[0]!.fantasy).toBe("燒盡整片戰場。");
  });

  it("R-22.10: gives every node of every class an icon, a rank n/max and a description", () => {
    for (const tree of SKILL_TREE_DEFS) {
      for (const node of tree.nodes) {
        const c = buildTreeView({ ...input({ selectedId: node.id }), tree }).card!;
        expect(c.description.length, node.id).toBeGreaterThan(10);
        expect(c.icon.primary, node.id).not.toBe("");
        expect(c.maxRank, node.id).toBe(node.kind === "start" ? 1 : node.maxRank);
        expect(c.rank, node.id).toBe(node.kind === "start" ? 1 : 0);
        expect(c.lines.length + c.drawback.length > 0 || node.kind === "start", node.id).toBe(true);
      }
    }
  });

  it("R-22.13: moves arrow keys to the linked neighbour in that direction (08 §10)", () => {
    const v = buildTreeView(input({ orientation: "across" }));
    expect(neighbourInDirection(v, "mage_start", 1, 0)).toBe("mage_rimeweaver_t1");
    expect(neighbourInDirection(v, "mage_rimeweaver_t1", -1, 0)).toBe("mage_start");
    expect(neighbourInDirection(v, "mage_rimeweaver_t1", 0, -1)).toBeNull();
    const down = buildTreeView(input({ orientation: "down" }));
    expect(neighbourInDirection(down, "mage_start", 0, 1)).toBe("mage_rimeweaver_t1");
  });

  it("R-22.14: writes the zh Need-N reason", () => {
    expect(card("mage_pyreheart_t1", { essenceBalance: 10 }, "zh-Hant-TW").allocateLabel).toBe(
      "需要 30 精華",
    );
  });
});

describe("SkillTreeView", () => {
  const props = (over: Partial<SkillTreeViewProps> = {}): SkillTreeViewProps => ({
    view: buildTreeView(input({ selectedId: "mage_pyreheart_t1" })),
    focusId: "mage_pyreheart_t1",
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
    expect(onAllocate).toHaveBeenCalledWith("mage_pyreheart_t1");
    const locked = byTest(
      expand(
        SkillTreeView(props({ view: buildTreeView(input({ selectedId: "mage_pyreheart_t2" })) })),
      ),
      "tree-allocate",
    )!;
    expect(locked.props["disabled"]).toBe(true);
    expect(locked.props["onClick"]).toBeUndefined();
  });

  it("R-22.4: keeps Reset disabled with nothing allocated, and enabled with a handler otherwise", () => {
    const off = byTest(expand(SkillTreeView(props())), "tree-respec")!;
    expect(off.props["disabled"]).toBe(true);
    expect(off.props["onClick"]).toBeUndefined();
    const onRespecAsk = vi.fn();
    const view = buildTreeView(input({ allocated: { mage_pyreheart_t1: 1 }, spent: 30 }));
    const on = byTest(expand(SkillTreeView(props({ view, onRespecAsk }))), "tree-respec")!;
    expect(on.props["disabled"]).toBe(false);
    (on.props["onClick"] as () => void)();
    expect(onRespecAsk).toHaveBeenCalledOnce();
  });

  it("R-22.4: names the refund in the confirm message and wires both choices", () => {
    const view = buildTreeView(input({ allocated: { mage_pyreheart_t1: 1 }, spent: 30 }));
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

  it("08 §16.3: shows the class switcher, marks the active class and moves with the arrow keys", () => {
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

  it("D-562: each class tab names the class's hero, with the class as its role, in both locales", () => {
    const expected = {
      "en-US": {
        archer: ["Wren", "Archer"],
        mage: ["Maren", "Mage"],
        warrior: ["Bram", "Warrior"],
      },
      "zh-Hant-TW": {
        archer: ["芮恩", "弓箭手"],
        mage: ["瑪倫", "法師"],
        warrior: ["布蘭", "戰士"],
      },
    } as const;
    for (const locale of ["en-US", "zh-Hant-TW"] as const) {
      const view = buildTreeView(input(), locale);
      const els = expand(SkillTreeView(props({ view, locale })));
      for (const [id, [hero, role]] of Object.entries(expected[locale])) {
        expect(textOf(byTest(els, `tree-class-${id}`)!.props["children"] as ReactNode)).toBe(
          `${hero}${role}`,
        );
        expect(textOf(byTest(els, `tree-class-role-${id}`)!.props["children"] as ReactNode)).toBe(
          role,
        );
      }
    }
  });

  it("selects a lane's first node from its chip", () => {
    const onLane = vi.fn();
    const chip = byTest(expand(SkillTreeView(props({ onLane }))), "tree-lane-chip-1")!;
    (chip.props["onClick"] as () => void)();
    expect(onLane).toHaveBeenCalledWith(1);
  });

  it("shows the toast and the refusal line", () => {
    const els = expand(SkillTreeView(props({ toast: "Point spent", notice: "Nope" })));
    expect(byTest(els, "tree-toast")).toBeDefined();
    expect(byTest(els, "tree-refusal")).toBeDefined();
    expect(byTest(expand(SkillTreeView(props())), "tree-toast")).toBeUndefined();
  });

  it("R-22.7: tags the card with kind and state, and puts a keystone drawback on its own line", () => {
    const view = buildTreeView(input({ selectedId: "lingering_hex" }));
    const els = expand(SkillTreeView(props({ view })));
    expect(textOf(byTest(els, "tree-card-kind")!)).toBe("Keystone");
    expect(textOf(byTest(els, "tree-card-state")!)).toBe("🔒 locked");
    expect(textOf(byTest(els, "tree-card-lines")!)).toBe("×1.5 status duration");
    expect(textOf(byTest(els, "tree-card-drawback")!)).toBe("−10% Damage");
    expect(textOf(byTest(els, "tree-card-gate")!)).toContain("needs 8 points");
    expect(byTest(expand(SkillTreeView(props())), "tree-card-drawback")).toBeUndefined();
  });

  it("R-22.17: with three signatures held, only the first TREE_GUARANTEE_MAX directions by points are marked", () => {
    const v = buildTreeView(
      input({
        allocated: {
          mage_pyreheart_sig: 1,
          mage_rimeweaver_sig: 1,
          mage_ward_sig: 1,
          mage_ward_t1: 2,
        },
        spent: 400,
      }),
    );
    expect(v.lanes.map((l) => l.guaranteed)).toEqual([true, false, true]);
    const chips = expand(SkillTreeView(props({ view: v })));
    const stars = [0, 1, 2].map((i) => textOf(byTest(chips, `tree-lane-chip-${i}`)!).includes("★"));
    expect(stars).toEqual([true, false, true]);
  });

  it("R-22.17: the signature copy says the guarantee holds for up to TREE_GUARANTEE_MAX directions", () => {
    const view = buildTreeView(input({ selectedId: "mage_pyreheart_sig" }));
    const els = expand(SkillTreeView(props({ view })));
    expect(textOf(byTest(els, "tree-card-signature")!)).toContain(
      `one of up to ${TREE_GUARANTEE_MAX} guaranteed`,
    );
    expect(view.card?.description ?? "").toContain(`up to ${TREE_GUARANTEE_MAX} guaranteed`);
    const zh = buildTreeView(input({ selectedId: "mage_pyreheart_sig" }), "zh-Hant-TW");
    expect(zh.card?.description ?? "").toContain(`最多 ${TREE_GUARANTEE_MAX} 個`);
  });

  it("R-22.17: a signature card says which ability it guarantees", () => {
    const view = buildTreeView(input({ selectedId: "mage_pyreheart_sig" }));
    expect(
      textOf(byTest(expand(SkillTreeView(props({ view }))), "tree-card-signature")!),
    ).toContain("Flame Nova");
  });

  it("has a complete zh-Hant catalog", () => {
    expect(missingKeys(TREE_CATALOG, "zh-Hant-TW")).toEqual([]);
    expect(treeStrings("zh-Hant-TW").heading).not.toBe(treeStrings("en-US").heading);
  });
});

describe("SkillTreeView markup (R-22.10)", () => {
  const html = (over: Partial<SkillTreeViewProps> = {}, locale?: "zh-Hant-TW") =>
    renderToStaticMarkup(
      <SkillTreeView
        view={buildTreeView(
          input({
            selectedId: "mage_pyreheart_t1",
            allocated: { mage_pyreheart_t1: 1, mage_pyreheart_t2: 4 },
            spent: 100,
            orientation: "across",
          }),
          locale,
        )}
        {...(locale === undefined ? {} : { locale })}
        focusId="mage_pyreheart_t1"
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
    expect(out.match(/data-tier="passive"/g)).toHaveLength(18);
    expect(out.match(/data-tier="skill"/g)).toHaveLength(12);
    expect(out.match(/data-tier="core"/g)).toHaveLength(4);
    for (const state of ["allocated", "allocatable", "locked"])
      expect(out).toContain(`data-state="${state}"`);
    expect(out.match(/data-icon="/g)!.length).toBeGreaterThan(TREE.nodes.length);
  });

  it("marks locked nodes with a padlock and maxed ones with a tick, and shows each rank (not colour alone)", () => {
    const out = html();
    expect(out).toContain('data-icon="lock"');
    expect(out).toContain('data-icon="check"');
    expect(out).toContain("1/4");
    expect(out).toContain("4/4");
    expect(out).toContain("0/1");
  });

  it("draws tuning skills with the ability's game icon", () => {
    expect(html()).toContain('class="tn-icon-game"');
    expect(html()).toContain('data-icon="ability:ico_ember_mote"');
  });

  it("has no legend to decode; it names lanes, points and the saved state", () => {
    const out = html();
    expect(out).not.toContain("tree-legend");
    expect(out).toContain('data-testid="tree-lane-0"');
    expect(out).toContain('data-testid="tree-points"');
    expect(out).toContain('data-testid="tree-saved"');
    expect(out).toContain('data-testid="tree-zoom-in"');
  });

  it("R-22.4: disables the single-node refund and says why", () => {
    const out = html();
    expect(out).toMatch(/data-testid="tree-refund-node"[^>]*disabled/);
    expect(out).toContain("Single nodes are not refunded");
  });

  it("writes no English name in the zh-Hant screen", () => {
    const out = html({}, "zh-Hant-TW");
    expect(out).toContain("焚心");
    for (const word of [
      "Pyreheart",
      "Rimeweaver",
      "Kindled Mind",
      "Area Damage",
      "Keystone",
      "Passive",
    ]) {
      expect(out).not.toContain(word);
    }
  });
});

describe("phone view width (R-22.11)", () => {
  it("R-22.20: pins TREE_PHONE_MAX_WIDTH to its rulebook row", () => {
    const rulebook = readFileSync("docs/design/01-core-rules.md", "utf8");
    const line = rulebook.split("\n").find((l) => l.startsWith("| `TREE_PHONE_MAX_WIDTH`"));
    expect(line, "no TREE_PHONE_MAX_WIDTH row").toBeDefined();
    expect(Number((line?.split("|")[2] ?? "").trim())).toBe(TREE_PHONE_MAX_WIDTH);
  });
});
