/** Shared fixtures for the run-UI tests: projections, offers, a recording bridge, a tree walker. */

import { vi } from "vitest";
import type { ReactElement, ReactNode } from "react";
import type {
  ProfileReadModel,
  RunResultSummary,
  RunUiBridge,
  UiProjection,
} from "@/core/contracts";
import type { UpgradeDefId } from "@/core/ids";
import type { UpgradeCopyResolver } from "@/ui/overlays";

/** The gold and inventory fields of a profile read model with nothing owned (`R-23.1`, `R-23.17`). */
export const GEAR_PROFILE_FIELDS = {
  goldBalance: 0,
  inventory: {
    items: [],
    equipped: {},
    emberShards: 0,
    aetherCores: 0,
    mendingSigils: 0,
    wardenSeals: 0,
    hardenedSeals: 0,
    glyphs: [],
    ink: 0,
    mastery: {},
  },
  skillTrees: {},
} as const satisfies Pick<ProfileReadModel, "goldBalance" | "inventory" | "skillTrees">;

export function uid(slug: string): UpgradeDefId {
  return slug as UpgradeDefId;
}

export function projection(over: Partial<UiProjection> = {}): UiProjection {
  return {
    phase: "RUN_ACTIVE",
    hp: 80,
    hpMax: 100,
    shield: 0,
    level: 3,
    xp: 40,
    xpToNext: 100,
    runTimeS: 75.9,
    regionIndex: 0,
    objective: "",
    essenceRunTotal: 0,
    goldRunTotal: 0,
    activeAbilities: [],
    ultimate: { abilityId: "ult", cooldownLeft: 0, cooldownMax: 10, ready: true },
    dash: { charges: 1, chargesMax: 1, rechargeLeft: 0, rechargeMax: 0 },
    regionNameKey: "",
    ...over,
  };
}

export function choice(
  over: Partial<NonNullable<UiProjection["choice"]>> = {},
): NonNullable<UiProjection["choice"]> {
  return {
    source: "level",
    level: 4,
    rerolls: 0,
    banishes: 0,
    candidates: [
      { upgradeDefId: uid("up_a"), rarity: "Common", drawnIndex: 0 },
      { upgradeDefId: uid("up_b"), rarity: "Rare", drawnIndex: 1 },
      { upgradeDefId: uid("up_c"), rarity: "Legendary", drawnIndex: 2 },
    ],
    ...over,
  };
}

export function levelUpProjection(
  over: Partial<NonNullable<UiProjection["choice"]>> = {},
): UiProjection {
  return projection({ phase: "LEVEL_UP", choice: choice(over) });
}

export const summary: RunResultSummary = {
  runSeed: 7,
  contentVersion: "fixture",
  mode: "classic",
  outcome: "failure",
  runTimeS: 125.4,
  survivalSeconds: 125.4,
  playerLevel: 7,
  regionsCleared: 1,
  killsByTier: {
    basic: 143,
    fast: 0,
    tank: 0,
    ranged: 0,
    explosive: 0,
    elite: 0,
    miniboss: 0,
    guardian: 0,
    finalboss: 0,
  },
  totalKills: 143,
  bossesDefeated: 0,
  damageDealt: 0,
  damageTaken: 0,
  score: 0,
  essenceBySource: {
    kill: 20,
    elite: 3,
    boss: 0,
    regionClear: 5,
    skip: 1,
    xpCap: 2,
    runComplete: 0,
    survivalScore: 0,
    roundEvent: 0,
  },
  essenceEarned: 31,
  unlocksEarned: [],
};

export const fixtureCopy: UpgradeCopyResolver = (id) => {
  const names: Record<string, string> = {
    up_a: "Sharpened Claws",
    up_b: "Thick Hide",
    up_c: "Wildfire Heart",
  };
  const name = names[id];
  return name === undefined
    ? undefined
    : {
        name,
        description: `Copy for ${name}`,
        category: "Attribute",
        ability: null,
        replaces: [],
      };
};

export function fakeBridge() {
  const bridge = {
    pause: vi.fn(),
    resume: vi.fn(),
    abandonRun: vi.fn(),
    restartRun: vi.fn(),
    selectUpgrade: vi.fn(),
    skipLevelUp: vi.fn(),
    reroll: vi.fn(),
    banish: vi.fn(),
    quitToMenu: vi.fn(),
    keepProgress: vi.fn(),
  };
  return bridge satisfies RunUiBridge;
}

/** Every element in a (hook-free) React tree whose `data-testid` is `id`. */
export function byTestId(node: ReactNode, id: string): ReactElement<Record<string, unknown>>[] {
  const found: ReactElement<Record<string, unknown>>[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) {
      for (const child of n) walk(child as ReactNode);
      return;
    }
    if (typeof n !== "object" || n === null || !("props" in n)) return;
    const el = n as ReactElement<Record<string, unknown>>;
    if (el.props["data-testid"] === id) found.push(el);
    walk(el.props["children"] as ReactNode);
  };
  walk(node);
  return found;
}

/** The physical-position `code` a layout-independent binding matches (`08` §10.2). */
function deriveCode(key: string): string {
  if (key === " ") return "Space"; // a real keyboard emits code `Space` for the space bar
  if (key.length === 1 && key >= "1" && key <= "9") return `Digit${key}`;
  if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`;
  return key;
}

export function keyEvent(
  key: string,
  over: Partial<{
    code: string;
    repeat: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
  }> = {},
) {
  return {
    key,
    code: deriveCode(key),
    repeat: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...over,
    preventDefault: vi.fn(),
  };
}

/** SSR output with React's `<!-- -->` text-node separators removed, so assertions read as text. */
export function plain(html: string): string {
  return html.replaceAll("<!-- -->", "");
}
