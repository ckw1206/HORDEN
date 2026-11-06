/**
 * The purchase affordability check is strict `<` on the balance (05 §9.4
 * `canPurchase`; price per R-15.5's cost column): a balance equal to the price
 * buys, one point short does not. No numbered rule in `01-core-rules.md` states
 * the comparison itself.
 */

import { describe, expect, it } from "vitest";
import { applyPurchase, priceOf } from "@/services/save/meta";
import { makeProfile } from "./fixtures";

describe("05 §9.4 affordability is strict `<` (price from R-15.5)", () => {
  it("balance == price succeeds and leaves exactly zero", () => {
    const price = priceOf("precision", 4);
    const result = applyPurchase(
      makeProfile({ balance: price, levels: { precision: 4 } }),
      "precision",
    );
    expect(result.outcome).toBe("ok");
    expect(result.doc.currency.essenceBalance).toBe(0);
    expect(result.doc.metaUpgrades.levels.precision).toBe(5);
  });

  it("balance == price - 1 refuses, reports the price and returns the input unchanged", () => {
    const price = priceOf("precision", 4);
    const input = makeProfile({ balance: price - 1, levels: { precision: 4 } });
    const result = applyPurchase(input, "precision");
    expect(result).toStrictEqual({ doc: input, event: null, outcome: "insufficient", cost: price });
    expect(result.doc).toBe(input);
  });

  it("balance == price + 1 succeeds and leaves exactly one", () => {
    const price = priceOf("precision", 4);
    const result = applyPurchase(
      makeProfile({ balance: price + 1, levels: { precision: 4 } }),
      "precision",
    );
    expect(result.outcome).toBe("ok");
    expect(result.doc.currency.essenceBalance).toBe(1);
  });
});
