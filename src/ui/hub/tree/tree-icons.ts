/**
 * `ui/hub/tree/tree-icons` — the icon set of the Tree screen (`21` §8, R-22.10). The stat
 * glyphs, tuning-field glyphs, start marks and keystone emblems are 1-bit bitmaps drawn for
 * this game and rendered as crisp `<path>` rectangles in the current text colour: the glyphs
 * are 12 × 12 character art, the emblems 16 × 16 shapes rasterised once at load. A tuning skill
 * draws the game icon of the ability it changes (the one the player sees in the run's HUD,
 * `ui/root/kit/icons`) with its field glyph as a badge.
 *
 * One icon per distinct skill: a passive draws its stat's glyph (every passive of one stat is
 * the same effect), a tuning skill its ability's icon with its field, a bundle skill and a
 * crossing their first stat's glyph with the second as a badge, a keystone and a start node an
 * emblem of their own.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import {
  ARROW_ATTRIBUTE_ACTIVE,
  arrowAttributeById,
  arrowAttributesOf,
} from "@/content/arrow-attributes";
import {
  isKind,
  type SkillTreeDef,
  type TreeEntry,
  type TreeNode,
  type TreeTuning,
  type TuningField,
} from "@/content/skill-trees";

/** 12 × 12 stat glyphs: `#` is ink. */
const STAT_ART: Readonly<Record<string, readonly string[]>> = {
  damagePct: [
    "..........##",
    ".........###",
    "........###.",
    ".......###..",
    "......###...",
    ".#...###....",
    ".##.###.....",
    "..#####.....",
    "...###......",
    "..####......",
    ".##..##.....",
    "##..........",
  ],
  basicAttackDamagePct: [
    "......#...##",
    ".....##..##.",
    "....##..##..",
    "...##..##...",
    "..##..##....",
    ".##..##.....",
    "##..##......",
    "#..##.......",
    "..##........",
    ".##.........",
    "............",
    "............",
  ],
  basicAttackSpeedPct: [
    "............",
    "##....##....",
    ".##....##...",
    "..##....##..",
    "...##....##.",
    "....##....##",
    "....##....##",
    "...##....##.",
    "..##....##..",
    ".##....##...",
    "##....##....",
    "............",
  ],
  critChance: [
    ".....##.....",
    "...######...",
    "..##.##.##..",
    ".##..##..##.",
    ".#........#.",
    "###..##..###",
    "###..##..###",
    ".#........#.",
    ".##..##..##.",
    "..##.##.##..",
    "...######...",
    ".....##.....",
  ],
  critMultiplier: [
    ".....##.....",
    ".....##.....",
    "....####....",
    "##.######.##",
    ".##########.",
    "..########..",
    "..########..",
    ".##########.",
    "##.######.##",
    "....####....",
    ".....##.....",
    ".....##.....",
  ],
  maxHealthPct: [
    "............",
    ".####..####.",
    "############",
    "############",
    "############",
    ".##########.",
    "..########..",
    "...######...",
    "....####....",
    ".....##.....",
    "............",
    "............",
  ],
  maxHealthFlat: [
    "............",
    ".####..####.",
    "##..####..##",
    "#..........#",
    "#....##....#",
    ".#...##...#.",
    "..#......#..",
    "...#....#...",
    "....#..#....",
    ".....##.....",
    "............",
    "............",
  ],
  healthRegenPerSecond: [
    "....####....",
    "....####....",
    "....####....",
    "############",
    "############",
    "############",
    "############",
    "....####....",
    "....####....",
    "....####....",
    "............",
    "............",
  ],
  moveSpeedPct: [
    "............",
    "...####.....",
    "...####.....",
    "...####.....",
    "...####.....",
    "...#####....",
    "...######...",
    "...#######..",
    "..#########.",
    ".###########",
    ".###########",
    "............",
  ],
  evadeChance: [
    "...######...",
    "..########..",
    ".##########.",
    ".##..##..##.",
    ".##..##..##.",
    ".##########.",
    ".##########.",
    ".##########.",
    ".##########.",
    ".##########.",
    ".##.####.##.",
    ".#...##...#.",
  ],
  dashRechargePct: [
    "...#####.#..",
    "..##....###.",
    ".##....#####",
    ".#.......##.",
    "#...........",
    "#..........#",
    "#..........#",
    ".#........#.",
    ".##......##.",
    "..##....##..",
    "...######...",
    "............",
  ],
  skillCooldownPct: [
    ".##########.",
    ".##########.",
    "..#......#..",
    "...##..##...",
    "....####....",
    ".....##.....",
    ".....##.....",
    "....####....",
    "...##..##...",
    "..#.####.#..",
    ".##########.",
    ".##########.",
  ],
  areaDamagePct: [
    "............",
    "...######...",
    "..##....##..",
    ".##..##..##.",
    "##..####..##",
    "#..######..#",
    "#..######..#",
    "##..####..##",
    ".##..##..##.",
    "..##....##..",
    "...######...",
    "............",
  ],
  "elementPct.Fire": [
    ".....#......",
    ".....##.....",
    "....###.....",
    "...####..#..",
    "..#####.##..",
    "..########..",
    ".##########.",
    ".####..####.",
    ".###....###.",
    ".####..####.",
    "..########..",
    "...######...",
  ],
  "elementPct.Water": [
    ".....##.....",
    ".....##.....",
    "....####....",
    "....####....",
    "...######...",
    "..########..",
    ".##########.",
    ".#.########.",
    ".#.########.",
    ".##########.",
    "..########..",
    "...######...",
  ],
  "elementPct.Lightning": [
    ".......###..",
    "......###...",
    ".....###....",
    "....###.....",
    "...#######..",
    "..#######...",
    ".....###....",
    "....###.....",
    "...###......",
    "..###.......",
    ".##.........",
    "#...........",
  ],
  "elementPct.Earth": [
    "............",
    ".....##.....",
    "....####....",
    "...######.#.",
    "..########.#",
    ".##########.",
    "############",
    "############",
    "############",
    "............",
    "............",
    "............",
  ],
  damageReduction: [
    ".##########.",
    ".##########.",
    ".####..####.",
    ".###....###.",
    ".####..####.",
    ".##########.",
    "..########..",
    "..########..",
    "...######...",
    "....####....",
    ".....##.....",
    "............",
  ],
  pickupRadiusPct: [
    "###......###",
    "###......###",
    "###......###",
    "###......###",
    "###......###",
    "####....####",
    ".####..####.",
    "..########..",
    "...######...",
    "............",
    "............",
    "............",
  ],
};

/** 12 × 12 glyphs for the ability track fields a tuning changes (`R-22.16`), drawn as a skill's badge. */
const FIELD_ART: Readonly<Record<string, readonly string[]>> = {
  "field.projectileCountAdd": [
    "............",
    "#...........",
    "##....#.....",
    "###...##....",
    "##....###...",
    "#.....##....",
    "......#.....",
    "#...........",
    "##..........",
    "###.........",
    "##..........",
    "#...........",
  ],
  "field.piercingAdd": [
    "......#.....",
    "......#.....",
    "......#.....",
    "......#..#..",
    "###########.",
    "......#..#..",
    "......#.....",
    "......#.....",
    "......#.....",
    "............",
    "............",
    "............",
  ],
  "field.statusChanceAdd": [
    ".....##.....",
    ".....##.....",
    "....####....",
    "...######...",
    "..##.###.#..",
    "..#.#####...",
    "..########..",
    "..##.##.##..",
    "...######...",
    "....####....",
    "............",
    "............",
  ],
  "field.bounceCountAdd": [
    "............",
    "##..........",
    "###.........",
    ".###........",
    "..###.......",
    "...###..###.",
    "....###.###.",
    ".....###.##.",
    "......###...",
    "......##....",
    "............",
    "............",
  ],
  "field.radiusAdd": [
    "............",
    "...######...",
    "..#......#..",
    ".#........#.",
    ".#...##...#.",
    ".#..####..#.",
    ".#..####..#.",
    ".#...##...#.",
    ".#........#.",
    "..#......#..",
    "...######...",
    "............",
  ],
  "field.rangeAdd": [
    "............",
    "....#...#...",
    "...##...##..",
    "..###...###.",
    ".########.##",
    "..###...###.",
    "...##...##..",
    "....#...#...",
    "............",
    "............",
    "............",
    "............",
  ],
  "field.angleDegAdd": [
    "#...........",
    "##..........",
    "###.........",
    "####......##",
    "#####...###.",
    "######.###..",
    "########....",
    "###########.",
    "............",
    "............",
    "............",
    "............",
  ],
  "field.knockbackAdd": [
    "............",
    "......#.....",
    "......##....",
    "###...###...",
    "####..####..",
    "#####.#####.",
    "####..####..",
    "###...###...",
    "......##....",
    "......#.....",
    "............",
    "............",
  ],
  "field.multiHitTicksAdd": [
    "............",
    "..#..#..#...",
    "..#..#..#...",
    ".##.##.##...",
    ".##.##.##...",
    "##.##.##....",
    "##.##.##....",
    "#..#..#.....",
    "#..#..#.....",
    "............",
    "............",
    "............",
  ],
  "field.lineCountAdd": [
    "............",
    "..##..##..##",
    ".####.####.#",
    ".####.####.#",
    "..##..##..##",
    "............",
    "############",
    "............",
    "............",
    "............",
    "............",
    "............",
  ],
};

type Op =
  | { readonly add: "poly"; readonly pts: readonly (readonly [number, number])[] }
  | { readonly add: "circle"; readonly c: readonly [number, number]; readonly r: number }
  | {
      readonly add: "line";
      readonly a: readonly [number, number];
      readonly b: readonly [number, number];
      readonly w: number;
    }
  | { readonly sub: "poly"; readonly pts: readonly (readonly [number, number])[] }
  | { readonly sub: "circle"; readonly c: readonly [number, number]; readonly r: number }
  | {
      readonly sub: "line";
      readonly a: readonly [number, number];
      readonly b: readonly [number, number];
      readonly w: number;
    };

const ADD = (op: Op): boolean => "add" in op;

function inPoly(x: number, y: number, pts: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i] as readonly [number, number];
    const [xj, yj] = pts[j] as readonly [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function lineHit(
  x: number,
  y: number,
  a: readonly [number, number],
  b: readonly [number, number],
  w: number,
): boolean {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy)) <= w / 2;
}

function covers(op: Op, x: number, y: number): boolean {
  const kind = "add" in op ? op.add : op.sub;
  if (kind === "poly")
    return inPoly(x, y, (op as { pts: readonly (readonly [number, number])[] }).pts);
  if (kind === "circle") {
    const c = op as { c: readonly [number, number]; r: number };
    return Math.hypot(x - c.c[0], y - c.c[1]) <= c.r;
  }
  const l = op as { a: readonly [number, number]; b: readonly [number, number]; w: number };
  return lineHit(x, y, l.a, l.b, l.w);
}

/** Rasterise shape ops on a `size` × `size` grid, sampling each pixel centre. */
function rasterise(size: number, ops: readonly Op[]): string[] {
  const rows: string[] = [];
  for (let y = 0; y < size; y++) {
    let row = "";
    for (let x = 0; x < size; x++) {
      let on = false;
      for (const op of ops) if (covers(op, x + 0.5, y + 0.5)) on = ADD(op);
      row += on ? "#" : ".";
    }
    rows.push(row);
  }
  return rows;
}

const hex = (r: number): [number, number][] =>
  [0, 1, 2, 3, 4, 5].map((i) => [
    8 + r * Math.cos((Math.PI / 3) * i),
    8 + r * Math.sin((Math.PI / 3) * i),
  ]);
const ray = (angle: number, from: number, to: number): Op => ({
  add: "line",
  a: [8 + from * Math.cos(angle), 8 + from * Math.sin(angle)],
  b: [8 + to * Math.cos(angle), 8 + to * Math.sin(angle)],
  w: 1.5,
});

/** 16 × 16 emblems: one start mark per class and one heartwood emblem per effect id. */
const EMBLEM_SHAPES: Readonly<Record<string, readonly Op[]>> = {
  "start.warrior": [
    { add: "line", a: [7.5, 1], b: [7.5, 15.5], w: 2 },
    {
      add: "poly",
      pts: [
        [8.5, 1],
        [15.5, 0],
        [15.5, 10],
        [8.5, 8.5],
      ],
    },
    { sub: "circle", c: [18.5, 5], r: 5.2 },
  ],
  "start.archer": [
    { add: "circle", c: [4, 8], r: 8 },
    { sub: "circle", c: [4, 8], r: 6 },
    {
      sub: "poly",
      pts: [
        [-1, -1],
        [4, -1],
        [4, 17],
        [-1, 17],
      ],
    },
    { add: "line", a: [4, 1], b: [4, 15], w: 1 },
    { add: "line", a: [3, 8], b: [15, 8], w: 1.6 },
    {
      add: "poly",
      pts: [
        [12, 5],
        [16, 8],
        [12, 11],
      ],
    },
  ],
  "start.mage": [
    { add: "line", a: [3, 14.5], b: [9.5, 8], w: 2.2 },
    { add: "circle", c: [11, 5], r: 4.4 },
    { sub: "circle", c: [11, 5], r: 2.2 },
    { add: "circle", c: [11, 5], r: 0.9 },
    { add: "line", a: [14.5, 11], b: [14.5, 14], w: 1.2 },
    { add: "line", a: [13, 12.5], b: [16, 12.5], w: 1.2 },
  ],
  hair_trigger: [
    { add: "line", a: [3, 8], b: [14, 8], w: 1.8 },
    {
      add: "poly",
      pts: [
        [11, 4],
        [16, 8],
        [11, 12],
      ],
    },
    { add: "line", a: [0, 4], b: [6, 4], w: 1.3 },
    { add: "line", a: [0, 12], b: [6, 12], w: 1.3 },
    { add: "line", a: [0.5, 8], b: [1.5, 8], w: 1.3 },
  ],
  splinterfletch: [
    { add: "line", a: [0.5, 8], b: [7, 8], w: 1.8 },
    { add: "line", a: [7, 8], b: [13, 2.5], w: 1.6 },
    { add: "line", a: [7, 8], b: [13, 13.5], w: 1.6 },
    { add: "line", a: [7, 8], b: [13, 8], w: 1.6 },
    {
      add: "poly",
      pts: [
        [11, 0.4],
        [15.8, 1.2],
        [14.2, 6],
      ],
    },
    {
      add: "poly",
      pts: [
        [11, 15.6],
        [15.8, 14.8],
        [14.2, 10],
      ],
    },
    {
      add: "poly",
      pts: [
        [12.5, 5.5],
        [16, 8],
        [12.5, 10.5],
      ],
    },
  ],
  overcharge: [
    { add: "circle", c: [8, 8], r: 4.4 },
    {
      sub: "poly",
      pts: [
        [9.5, 4.5],
        [6, 8.6],
        [8, 8.6],
        [6.6, 11.6],
        [10.2, 7.2],
        [8.2, 7.2],
      ],
    },
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ray((Math.PI / 4) * i, 6, 8.2)),
  ],
  lingering_hex: [
    { add: "poly", pts: hex(7.8) },
    { sub: "poly", pts: hex(5.6) },
    { add: "circle", c: [8, 8], r: 2.4 },
    { add: "line", a: [8, 0.5], b: [8, 4], w: 1.3 },
    { add: "line", a: [8, 12], b: [8, 15.5], w: 1.3 },
  ],
  sapfury: [
    {
      add: "poly",
      pts: [
        [2, 14.5],
        [1.5, 7],
        [7, 1.5],
        [14.5, 1.5],
        [14.5, 8],
        [9, 14],
      ],
    },
    { sub: "line", a: [3.5, 13], b: [11.5, 5], w: 1.3 },
    { sub: "line", a: [7, 9.5], b: [7, 5.2], w: 1 },
    { sub: "line", a: [7, 9.5], b: [11, 9.5], w: 1 },
  ],
  thistledrift: [
    { add: "line", a: [1, 4], b: [9, 4], w: 1.6 },
    { add: "line", a: [3, 8], b: [13, 8], w: 1.6 },
    { add: "line", a: [1, 12], b: [8, 12], w: 1.6 },
    { add: "circle", c: [11.5, 4], r: 3 },
    { sub: "circle", c: [11.5, 4], r: 1.3 },
    { add: "circle", c: [10.5, 12], r: 2.6 },
    { sub: "circle", c: [10.5, 12], r: 1 },
  ],
  aegis_mind: [
    { add: "circle", c: [8, 8], r: 7.4 },
    { sub: "circle", c: [8, 8], r: 5.4 },
    { add: "circle", c: [8, 8], r: 3.6 },
    { sub: "circle", c: [8, 8], r: 1.6 },
    { add: "line", a: [8, 0.5], b: [8, 3], w: 1.4 },
    { add: "line", a: [8, 13], b: [8, 15.5], w: 1.4 },
  ],
  faultbreaker: [
    {
      add: "poly",
      pts: [
        [0, 10],
        [5, 10],
        [7, 7],
        [9, 11],
        [11, 6],
        [16, 6],
        [16, 16],
        [0, 16],
      ],
    },
    { sub: "line", a: [8, 8], b: [7, 13], w: 1.2 },
    {
      add: "poly",
      pts: [
        [6, 0.5],
        [10, 0.5],
        [9, 5],
        [7, 5],
      ],
    },
  ],
  bulwark_stance: [
    {
      add: "poly",
      pts: [
        [1.5, 1],
        [14.5, 1],
        [14.5, 9],
        [8, 15.5],
        [1.5, 9],
      ],
    },
    {
      sub: "poly",
      pts: [
        [3.5, 3],
        [12.5, 3],
        [12.5, 8.3],
        [8, 12.7],
        [3.5, 8.3],
      ],
    },
    { add: "line", a: [8, 4], b: [8, 10], w: 1.8 },
    { add: "line", a: [5.2, 6.4], b: [10.8, 6.4], w: 1.8 },
  ],
};

/** The padlock and the maxed tick, drawn on nodes. */
const BADGE_ART: Readonly<Record<string, readonly string[]>> = {
  lock: [
    "..####..",
    ".##..##.",
    ".#....#.",
    ".#....#.",
    "########",
    "########",
    "###..###",
    "###..###",
    "########",
    "########",
  ],
  check: ["......##", ".....###", "#...###.", "##.###..", "#####...", ".###....", "..#....."],
};

export interface Bitmap {
  readonly w: number;
  readonly h: number;
  readonly rows: readonly string[];
}

const BITMAPS: Readonly<Record<string, Bitmap>> = {
  ...Object.fromEntries(
    Object.entries({ ...STAT_ART, ...FIELD_ART }).map(([k, rows]) => [k, { w: 12, h: 12, rows }]),
  ),
  ...Object.fromEntries(
    Object.entries(EMBLEM_SHAPES).map(([k, ops]) => [
      k,
      { w: 16, h: 16, rows: rasterise(16, ops) },
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(BADGE_ART).map(([k, rows]) => [
      k,
      { w: (rows[0] ?? "").length, h: rows.length, rows },
    ]),
  ),
};

/** Every icon key, for the tests and the contact sheet. */
export const ICON_KEYS: readonly string[] = Object.keys(BITMAPS);

export function iconBitmap(key: string): Bitmap | undefined {
  return Object.prototype.hasOwnProperty.call(BITMAPS, key) ? BITMAPS[key] : undefined;
}

const pathCache = new Map<string, string>();
/** The bitmap as one SVG path of unit squares, in a box `size` units wide; `""` for an unknown key. */
export function iconPath(key: string): string {
  const cached = pathCache.get(key);
  if (cached !== undefined) return cached;
  const bitmap = iconBitmap(key);
  let d = "";
  if (bitmap !== undefined) {
    bitmap.rows.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (row[x] !== "#") {
          x++;
          continue;
        }
        let end = x;
        while (end < row.length && row[end] === "#") end++;
        d += `M${x} ${y}h${end - x}v1h${x - end}z`;
        x = end;
      }
    });
  }
  pathCache.set(key, d);
  return d;
}

/** The glyph key of one stat entry. */
export function statGlyphKey(entry: TreeEntry): string {
  return entry.stat === "elementPct" && entry.element !== undefined
    ? `elementPct.${entry.element}`
    : entry.stat;
}

export interface NodeIcon {
  /** A bitmap key, or `ability:<iconId>` for a class ability's own game icon. */
  readonly primary: string;
  /** A second bitmap key drawn as a corner badge: a bundle's second stat, a tuning's field. */
  readonly badge: string | null;
}

/** Prefix of a {@link NodeIcon} key that names a game ability icon rather than a bitmap. */
export const ABILITY_ICON_PREFIX = "ability:";

/** The bitmap that stands for a tuning field; the stat glyph where one already says it. */
function fieldGlyph(field: TuningField): string {
  if (field === "cooldownMult") return "skillCooldownPct";
  if (field === "critChanceAdd") return "critChance";
  return `field.${field}`;
}

/**
 * `R-22.23` — an attribute tuning's icon: the named attribute's; for `active`, the first
 * attribute of the tree's class.
 */
function attributeIcon(tree: SkillTreeDef, tuning: TreeTuning): string {
  const id = tuning.attributeIds?.[0];
  const def =
    id === ARROW_ATTRIBUTE_ACTIVE
      ? arrowAttributesOf(tree.classId)[0]
      : arrowAttributeById(id ?? "");
  return def?.iconId ?? "";
}

/** The icon of one node of `tree`. */
export function nodeIcon(tree: SkillTreeDef, node: TreeNode): NodeIcon {
  if (isKind(node, "start")) return { primary: `start.${tree.classId}`, badge: null };
  if (node.heartwoodId !== undefined) return { primary: node.heartwoodId, badge: null };
  const tuning = node.tunings?.[0];
  if (tuning !== undefined) {
    const ability = ABILITY_DEFS.find((a) => a.id === tuning.abilityIds[0]);
    return {
      primary: `${ABILITY_ICON_PREFIX}${ability?.iconId ?? attributeIcon(tree, tuning)}`,
      badge: fieldGlyph(tuning.field),
    };
  }
  const entries = node.entries ?? [];
  const first = entries[0];
  const second = entries[1];
  return {
    primary: first === undefined ? "" : statGlyphKey(first),
    badge: second === undefined ? null : statGlyphKey(second),
  };
}

/** Two nodes are the same skill when they draw the same icon. */
export function iconSignature(icon: NodeIcon): string {
  return `${icon.primary}+${icon.badge ?? ""}`;
}
