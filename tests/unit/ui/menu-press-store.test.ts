import { describe, expect, it } from "vitest";
import { publishMenuPress, subscribeMenuPress } from "@/ui/store";

describe("R-33.10 menu press delivery", () => {
  it("R-33.10 hands one mask to every subscriber, even when one unsubscribes itself on the press", () => {
    const seen: string[] = [];
    const stopA = subscribeMenuPress((m) => seen.push(`a${m}`));
    const stopB = subscribeMenuPress((m) => {
      seen.push(`b${m}`);
      stopB();
    });
    const stopC = subscribeMenuPress((m) => seen.push(`c${m}`));
    publishMenuPress(3);
    publishMenuPress(4);
    stopA();
    stopC();
    publishMenuPress(5);
    expect(seen.filter((s) => s.endsWith("3")).sort()).toEqual(["a3", "b3", "c3"]);
    expect(seen.filter((s) => s.endsWith("4")).sort()).toEqual(["a4", "c4"]);
    expect(seen.some((s) => s.endsWith("5"))).toBe(false);
  });
});
