/** Tree icons (`21` §8, R-22.10): original pixel art, one icon per distinct skill, none missing. */
import { describe, expect, it } from "vitest";
import { SKILL_TREE_DEFS, statLabel } from "@/content/skill-trees";
import { HEARTWOOD_IDS } from "@/content/skill-trees";
import { ICON_KEYS, iconBitmap, iconPath, iconSignature, nodeIcon } from "@/ui/hub/tree/tree-icons";

describe("tree icons (R-22.10)", () => {
  it("draws every icon as a well-formed bitmap with ink in it", () => {
    for (const key of ICON_KEYS) {
      const bitmap = iconBitmap(key);
      expect(bitmap, key).toBeDefined();
      expect(bitmap?.rows).toHaveLength(bitmap?.h ?? -1);
      for (const row of bitmap?.rows ?? []) expect(row, key).toHaveLength(bitmap?.w ?? -1);
      expect(iconPath(key), key).toMatch(/^M/);
    }
  });

  it("gives no two icons the same bitmap", () => {
    const seen = new Map<string, string>();
    for (const key of ICON_KEYS) {
      const body = (iconBitmap(key)?.rows ?? []).join("|");
      expect(seen.get(body), `${key} repeats ${seen.get(body)}`).toBeUndefined();
      seen.set(body, key);
    }
  });

  it("covers every start mark, heartwood and stat the trees use", () => {
    for (const id of HEARTWOOD_IDS) expect(iconBitmap(id), id).toBeDefined();
    for (const tree of SKILL_TREE_DEFS) {
      expect(iconBitmap(`start.${tree.classId}`), tree.classId).toBeDefined();
      for (const node of tree.nodes) {
        const icon = nodeIcon(tree, node);
        expect(iconBitmap(icon.primary), `${node.id} ${icon.primary}`).toBeDefined();
        if (icon.badge !== null) expect(iconBitmap(icon.badge), node.id).toBeDefined();
      }
    }
  });

  it("R-22.10: draws one icon per distinct skill within each class tree, and one skill per icon", () => {
    // A skill is its name plus what it grants; buds of one stat are the same skill.
    for (const tree of SKILL_TREE_DEFS) {
      const iconOfSkill = new Map<string, string>();
      const skillOfIcon = new Map<string, string>();
      for (const node of tree.nodes) {
        const entry = node.entries?.[0];
        const skill =
          node.kind === "bud"
            ? `bud:${statLabel(entry?.stat ?? "damagePct", entry?.element).en}`
            : `${node.kind}:${node.displayName}`;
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

  it("never lets one icon mean two different effects across classes", () => {
    const stats = new Map<string, string>();
    for (const tree of SKILL_TREE_DEFS) {
      for (const node of tree.nodes) {
        if (node.kind === "start" || node.heartwoodId !== undefined) continue;
        const sig = iconSignature(nodeIcon(tree, node));
        const set = (node.entries ?? []).map((e) => `${e.stat}${e.element ?? ""}`).join("+");
        expect(stats.get(sig) ?? set, sig).toBe(set);
        stats.set(sig, set);
      }
    }
  });
});
