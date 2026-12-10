import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { heroEmblemSrc, heroPortraitSrc } from "@/ui/hub/hero-art";

describe("hero art files", () => {
  it.each(["mage", "warrior", "archer"])("%s has a portrait and an emblem that exist", (id) => {
    const portrait = heroPortraitSrc(id);
    const emblem = heroEmblemSrc(id);
    expect(portrait).toContain(`hero-${id}-portrait.png`);
    expect(emblem).toContain(`hero-${id}-emblem.svg`);
    expect(existsSync(`public/assets/ui/heroes/hero-${id}-portrait.png`)).toBe(true);
    expect(existsSync(`public/assets/ui/heroes/hero-${id}-emblem.svg`)).toBe(true);
  });
  it("an unknown class has none", () => {
    expect(heroPortraitSrc("x")).toBeNull();
    expect(heroEmblemSrc("x")).toBeNull();
  });
});
