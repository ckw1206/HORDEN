/**
 * `ui/hub/hero-art` — the design system's per-hero art for the camp (CharacterCard,
 * CharacterStage): the frame colour (`--hero`, a `hero-<class>-*` token), the class emblem and
 * the portrait, as files under `public/assets/ui/heroes/`. A hero whose art is not drawn yet has no
 * entry and keeps the flat chip in the new frame; it never gets a placeholder image.
 */

/** The token each class's card frame takes (CharacterCard: Mage hood, Warrior tabard, Archer cloak). */
const HERO_FRAME_TOKEN: Readonly<Record<string, string>> = {
  mage: "hero-mage-hood",
  warrior: "hero-warrior-tabard",
  archer: "hero-archer-cloak",
};

/** Classes with a drawn emblem (`hero-<class>-emblem.svg`). */
const HERO_EMBLEMS: ReadonlySet<string> = new Set(["mage", "warrior", "archer"]);

/** Classes with a drawn portrait (`hero-<class>-portrait.png`, 256 × 256). */
const HERO_PORTRAITS: ReadonlySet<string> = new Set(["mage", "warrior", "archer"]);

function heroAsset(file: string): string {
  return `${import.meta.env.BASE_URL}assets/ui/heroes/${file}`;
}

/** The CSS colour of a class's frame, or `undefined` for a class with no hero palette. */
export function heroFrameColor(classId: string): string | undefined {
  const token = HERO_FRAME_TOKEN[classId];
  return token === undefined ? undefined : `var(--hz-${token})`;
}

/** The emblem file of a class, or `null` when it is not drawn yet. */
export function heroEmblemSrc(classId: string): string | null {
  return HERO_EMBLEMS.has(classId) ? heroAsset(`hero-${classId}-emblem.svg`) : null;
}

/** The portrait file of a class, or `null` when it is not drawn yet. */
export function heroPortraitSrc(classId: string): string | null {
  return HERO_PORTRAITS.has(classId) ? heroAsset(`hero-${classId}-portrait.png`) : null;
}
