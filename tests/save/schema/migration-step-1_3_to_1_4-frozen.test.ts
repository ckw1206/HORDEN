/**
 * The `1.3 → 1.4` profile step is frozen (`12-save.md` §16.2, §6.3): which classes it resets is
 * fixed at the classes that had a tree when `1.4` shipped, not read from the live content
 * registry. Here the registry is replaced by one where a future class `druid` has a tree and the
 * shipped classes have none; the step must migrate exactly as it did when `1.4` shipped.
 */
import { describe, expect, it, vi } from "vitest";
import { migrate_1_3_to_1_4 } from "@/services/save/migrations/step-1_3_to_1_4";
import type { SaveEnvelope } from "@/services/save/types";
import { V13_ENVELOPE, clone } from "../service/env";

vi.mock("@/content/skill-trees", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/content/skill-trees")>();
  const druidTree = real.treeByClass("archer");
  return {
    ...real,
    treeByClass: (classId: string) => (classId === "druid" ? druidTree : undefined),
  };
});

type Env = { payload: Record<string, unknown> } & Record<string, unknown>;

describe("migrate_1_3_to_1_4 ignores the live tree registry (12 §16.2, R-22.4)", () => {
  it("resets the shipped classes and carries a later class's entry over unchanged", () => {
    const env = clone(V13_ENVELOPE) as unknown as Env;
    const byClass = (env.payload["skillTrees"] as { byClass: Record<string, unknown> }).byClass;
    byClass["archer"] = { allocated: ["archer_quickdraw_b1"], essenceSpent: 40 };
    byClass["druid"] = { x: 1 };
    const balance = (env.payload["currency"] as { essenceBalance: number }).essenceBalance;

    const out = migrate_1_3_to_1_4(env as unknown as SaveEnvelope<unknown>) as unknown as Env;
    const payload = out.payload as {
      currency: { essenceBalance: number };
      skillTrees: { byClass: Record<string, unknown> };
    };
    expect(payload.skillTrees.byClass["archer"]).toEqual({ allocated: {}, essenceSpent: 0 });
    expect(payload.skillTrees.byClass["druid"]).toEqual({ x: 1 });
    expect(payload.currency.essenceBalance).toBe(balance + 40);
  });
});
