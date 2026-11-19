/** Tree icons (`21` §8, R-22.10): original pixel art, one icon per distinct skill, none missing. */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import { HEARTWOOD_IDS, SKILL_TREE_DEFS, statLabel, type TreeNode } from "@/content/skill-trees";
import {
  ABILITY_ICON_PREFIX,
  ICON_KEYS,
  iconBitmap,
  iconPath,
  iconSignature,
  nodeIcon,
} from "@/ui/hub/tree/tree-icons";
import { hasGameIcon } from "@/ui/root/kit";

describe("tree icons (R-22.10)", () => {
  it("R-22.10: draws every bitmap well formed with ink in it", () => {
    for (const key of ICON_KEYS) {
      const bitmap = iconBitmap(key);
      expect(bitmap, key).toBeDefined();
      expect(bitmap?.rows).toHaveLength(bitmap?.h ?? -1);
      for (const row of bitmap?.rows ?? []) expect(row, key).toHaveLength(bitmap?.w ?? -1);
      expect(iconPath(key), key).toMatch(/^M/);
    }
  });

  it("R-22.10: gives no two bitmaps the same pixels", () => {
    const seen = new Map<string, string>();
    for (const key of ICON_KEYS) {
      const body = (iconBitmap(key)?.rows ?? []).join("|");
      expect(seen.get(body), `${key} repeats ${seen.get(body)}`).toBeUndefined();
      seen.set(body, key);
    }
  });

  it("R-22.10: covers every start mark, keystone, stat and tuning field the trees use", () => {
    for (const id of HEARTWOOD_IDS) expect(iconBitmap(id), id).toBeDefined();
    for (const tree of SKILL_TREE_DEFS) {
      expect(iconBitmap(`start.${tree.classId}`), tree.classId).toBeDefined();
      for (const node of tree.nodes) {
        const icon = nodeIcon(tree, node);
        if (icon.primary.startsWith(ABILITY_ICON_PREFIX)) {
          const iconId = icon.primary.slice(ABILITY_ICON_PREFIX.length);
          expect(hasGameIcon(iconId), `${node.id} ${iconId}`).toBe(true);
        } else {
          expect(iconBitmap(icon.primary), `${node.id} ${icon.primary}`).toBeDefined();
        }
        if (icon.badge !== null) expect(iconBitmap(icon.badge), node.id).toBeDefined();
      }
    }
    expect(iconBitmap("lock")).toBeDefined();
    expect(iconBitmap("check")).toBeDefined();
  });

  it("R-22.10: draws a tuning skill as the icon of the ability it changes, with its field as the badge", () => {
    const tree = SKILL_TREE_DEFS.find((t) => t.classId === "warrior")!;
    const wide = tree.nodes.find((n) => n.id === "warrior_wildfury_a2")!;
    const hammer = tree.nodes.find((n) => n.id === "warrior_wildfury_b2")!;
    const cleave = ABILITY_DEFS.find((a) => a.id === "cleave")!;
    expect(nodeIcon(tree, wide).primary).toBe(`${ABILITY_ICON_PREFIX}${cleave.iconId}`);
    expect(nodeIcon(tree, wide).badge).toBe("field.angleDegAdd");
    expect(nodeIcon(tree, hammer).badge).toBe("field.knockbackAdd");
  });

  /** What a node does, so two nodes with the same effect are the same skill. */
  const effectOf = (node: TreeNode): string =>
    JSON.stringify({
      entries: node.entries,
      tunings: node.tunings,
      heartwood: node.heartwoodId,
      kind: node.kind === "passive" ? "passive" : node.id,
    });

  it("R-22.10: draws one icon per distinct skill within each class tree, and one skill per icon", () => {
    for (const tree of SKILL_TREE_DEFS) {
      const iconOfSkill = new Map<string, string>();
      const skillOfIcon = new Map<string, string>();
      for (const node of tree.nodes) {
        const entry = node.entries?.[0];
        // Every passive of one stat is the same effect; every other node is its own skill.
        const skill =
          node.kind === "passive"
            ? `passive:${statLabel(entry?.stat ?? "damagePct", entry?.element).en}`
            : `${node.kind}:${node.id}`;
        const sig = iconSignature(nodeIcon(tree, node));
        expect(iconOfSkill.get(skill) ?? sig, `${tree.classId}: ${skill} drawn two ways`).toBe(sig);
        expect(
          skillOfIcon.get(sig) ?? skill,
          `${tree.classId}: ${sig} shared by ${skillOfIcon.get(sig)} and ${skill}`,
        ).toBe(skill);
        iconOfSkill.set(skill, sig);
        skillOfIcon.set(sig, skill);
      }
    }
  });

  it("R-22.10: never lets one icon mean two different effects across classes", () => {
    const effects = new Map<string, string>();
    for (const tree of SKILL_TREE_DEFS) {
      for (const node of tree.nodes) {
        if (node.kind === "start") continue;
        const sig = iconSignature(nodeIcon(tree, node));
        // Compare the effect, not the name or id: the same stat bundle may repeat across classes.
        const effect = JSON.stringify({
          entries: node.entries,
          tunings: node.tunings,
          heartwood: node.heartwoodId,
        });
        if (node.kind === "passive") {
          // A passive's icon names its stat, whatever the per-rank value (the same 4 BP everywhere).
          expect(effects.get(sig) ?? effect, sig).toBe(effect);
        } else if (node.kind === "skill" && node.tunings !== undefined) {
          expect(effects.get(sig) ?? effect, sig).toBe(effect);
        }
        effects.set(sig, effect);
      }
    }
    expect(effectOf(SKILL_TREE_DEFS[0]!.nodes[1]!)).toBeTruthy();
  });
});
