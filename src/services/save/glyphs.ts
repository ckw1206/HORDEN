/**
 * `services/save/glyphs.ts` — glyphs and ink (R-23.40, R-23.41): the settle's glyph drops and
 * their overflow, and the three camp operations (socket, fuse, reroll the sub-trait). Pure, like
 * `inventory.ts`: each operation returns a fresh `ProfileDoc` or a refusal that changed nothing.
 *
 * Weapon mastery (R-23.43) lives here too: a settle's victory counts toward the equipped weapon
 * base, and each rank it reaches pays a signature glyph.
 *
 * Glyphs are credited camp-side from the run's setup, like seals (R-23.37), so no run's hash or
 * result changes for them. Every roll is a pure function of the glyph's uid and a count.
 */

import { splitmix64Next } from "@/core/rng";
import {
  baseItemById,
  GLYPH_CAPACITY,
  GLYPH_DISSOLVE_INK,
  GLYPH_FUSE_INK,
  GLYPH_LEVEL_MAX,
  GLYPH_REROLL_INK,
  GLYPH_TRAITS,
  GLYPHS_PER_BOSS,
  glyphSocketsOf,
  isSignatureTrait,
  MASTERY_RANK_VICTORIES,
  MATERIAL_STACK_MAX,
  signatureTraitById,
  signatureTraitOf,
  type BuildStatKey,
} from "@/content/gear";
import type { RunResult } from "@/sim";
import {
  cloneInventory,
  type CampResult,
  type GlyphCreditReport,
  type MasteryCreditReport,
} from "./inventory";
import type { SealRunSetup } from "./seals";
import type { GlyphRecord, InventoryDoc, ProfileDoc } from "./types";

/** R-23.41 — glyphs one run pays: `GLYPHS_PER_BOSS` per boss defeated on Normal or Hard, any outcome. */
export function glyphsForRun(
  result: Pick<RunResult, "bossesDefeated">,
  setup: SealRunSetup,
): number {
  if (setup.difficulty === "Easy") return 0;
  const bosses = Number.isInteger(result.bossesDefeated) ? Math.max(0, result.bossesDefeated) : 0;
  return GLYPHS_PER_BOSS * bosses;
}

/* ------------------------------------------------------------------ *
 * Rolls                                                               *
 * ------------------------------------------------------------------ */

const SEED_UID_SHIFT = 20n;
const MASK_64 = 0xffffffffffffffffn;
/** R-23.41 — the XOR that keeps glyph seeds apart from the item reroll and upgrade seeds (R-23.20, R-23.25). */
const GLYPH_SEED_XOR = 1n << 62n;

/** R-23.41 — SplitMix64 draws in `[0, 1)` seeded with `(uid × 2^20 + n) XOR 2^62`. */
function glyphDraws(uid: number, n: number): () => number {
  let state = (((BigInt(uid) << SEED_UID_SHIFT) + BigInt(n)) & MASK_64) ^ GLYPH_SEED_XOR;
  return () => {
    const step = splitmix64Next(state);
    state = step.state;
    return Number(step.value >> 11n) / 2 ** 53;
  };
}

/** A uniform pick from `list` (non-empty) with draw `u`. */
function pick<T>(list: readonly T[], u: number): T {
  return list[Math.min(list.length - 1, Math.floor(u * list.length))] as T;
}

/** R-23.41 — glyph `uid`'s drop roll (`n = 0`): a uniform trait, then a uniform different sub-trait. */
export function rollGlyph(uid: number): { trait: BuildStatKey; sub: BuildStatKey } {
  const draw = glyphDraws(uid, 0);
  const trait = pick(GLYPH_TRAITS, draw());
  const sub = pick(
    GLYPH_TRAITS.filter((t) => t !== trait),
    draw(),
  );
  return { trait, sub };
}

/* ------------------------------------------------------------------ *
 * Settle credit                                                       *
 * ------------------------------------------------------------------ */

function bankInk(inv: InventoryDoc, amount: number): void {
  inv.ink = Math.min(MATERIAL_STACK_MAX, inv.ink + amount);
}

/**
 * R-23.41 — credit `count` fresh level-1 glyphs to `inv` in place (uids from `nextGlyphUid`), then
 * dissolve loose glyphs past `GLYPH_CAPACITY` — lowest level first, then latest uid — for
 * `GLYPH_DISSOLVE_INK × level` ink each. A signature glyph is never dissolved (R-23.43).
 */
export function creditGlyphs(inv: InventoryDoc, count: number): GlyphCreditReport {
  for (let i = 0; i < count; i += 1) {
    const uid = inv.nextGlyphUid;
    inv.nextGlyphUid += 1;
    inv.glyphs.push({ uid, ...rollGlyph(uid), level: 1, rerolls: 0, socketedIn: null });
  }
  let dissolvedInk = 0;
  let loose = inv.glyphs.filter((g) => g.socketedIn === null).length;
  let dissolvable = inv.glyphs.filter((g) => g.socketedIn === null && !isSignatureTrait(g.trait));
  while (loose > GLYPH_CAPACITY && dissolvable.length > 0) {
    let at = -1;
    inv.glyphs.forEach((g, i) => {
      if (g.socketedIn !== null || isSignatureTrait(g.trait)) return;
      const best = inv.glyphs[at];
      if (
        best === undefined ||
        g.level < best.level ||
        (g.level === best.level && g.uid > best.uid)
      )
        at = i;
    });
    const [removed] = inv.glyphs.splice(at, 1) as [GlyphRecord];
    dissolvedInk += GLYPH_DISSOLVE_INK * removed.level;
    loose -= 1;
    dissolvable = dissolvable.filter((g) => g.uid !== removed.uid);
  }
  bankInk(inv, dissolvedInk);
  return { found: count, dissolvedInk };
}

/**
 * R-23.43 — a settle's mastery: a victory on Normal or Hard with a weapon equipped adds one to
 * that base's count; reaching rank `k` (`MASTERY_RANK_VICTORIES`) pays one level-`k` glyph of the
 * base's signature trait, its sub-trait rolled like a drop's. In place; `null` when nothing counts.
 */
export function creditMastery(
  inv: InventoryDoc,
  result: Pick<RunResult, "outcome">,
  setup: SealRunSetup,
): MasteryCreditReport | null {
  const baseId = setup.weaponBaseId;
  if (result.outcome !== "victory" || setup.difficulty === "Easy" || baseId === undefined) {
    return null;
  }
  const signature = signatureTraitOf(baseId);
  if (signature === undefined) return null;
  const victories = (inv.mastery[baseId] ?? 0) + 1;
  inv.mastery[baseId] = victories;
  const rank = MASTERY_RANK_VICTORIES.indexOf(victories) + 1;
  if (rank === 0) return { baseId, victories, rankReached: null };
  const uid = inv.nextGlyphUid;
  inv.nextGlyphUid += 1;
  inv.glyphs.push({
    uid,
    trait: signature.id,
    level: rank,
    sub: rollGlyph(uid).sub,
    rerolls: 0,
    socketedIn: null,
  });
  return { baseId, victories, rankReached: rank };
}

/* ------------------------------------------------------------------ *
 * Camp operations                                                     *
 * ------------------------------------------------------------------ */

function withGlyphs(profile: ProfileDoc, inventory: InventoryDoc): ProfileDoc {
  return { ...profile, inventory };
}

/** R-23.40 — a weapon's socketed glyphs in socket (uid) order. */
export function socketedGlyphs(inv: InventoryDoc, itemUid: number): GlyphRecord[] {
  return inv.glyphs.filter((glyph) => glyph.socketedIn === itemUid);
}

/**
 * R-23.40 — socket glyph `glyphUid` in weapon `itemUid`, or take it out with `itemUid = null`.
 * A socketed glyph moves. Refused for a non-weapon, a signature glyph on another base (R-23.43), a
 * weapon with no free socket, or (taking one out) a full loose pouch.
 */
export function socketGlyph(
  profile: ProfileDoc,
  glyphUid: number,
  itemUid: number | null,
): CampResult {
  const glyph = profile.inventory.glyphs.find((g) => g.uid === glyphUid);
  if (glyph === undefined) return { ok: false, reason: "no-such-glyph" };
  if (itemUid === null) {
    if (glyph.socketedIn === null) return { ok: true, doc: profile };
    const loose = profile.inventory.glyphs.filter((g) => g.socketedIn === null).length;
    if (loose >= GLYPH_CAPACITY) return { ok: false, reason: "glyphs-full" };
  } else {
    const item = profile.inventory.items.find((candidate) => candidate.uid === itemUid);
    if (item === undefined) return { ok: false, reason: "no-such-item" };
    if (baseItemById(item.baseId)?.slot !== "weapon") return { ok: false, reason: "not-a-weapon" };
    const signature = signatureTraitById(glyph.trait);
    if (signature !== undefined && signature.baseId !== item.baseId) {
      return { ok: false, reason: "wrong-base" };
    }
    if (glyph.socketedIn === itemUid) return { ok: true, doc: profile };
    if (socketedGlyphs(profile.inventory, itemUid).length >= glyphSocketsOf(item.awakening)) {
      return { ok: false, reason: "no-free-socket" };
    }
  }
  const inv = cloneInventory(profile.inventory);
  (inv.glyphs.find((g) => g.uid === glyphUid) as GlyphRecord).socketedIn = itemUid;
  return { ok: true, doc: withGlyphs(profile, inv) };
}

/** R-23.41 — the ink fusing a glyph at `level` costs, or `null` at `GLYPH_LEVEL_MAX`. */
export function glyphFuseInk(level: number): number | null {
  return level >= GLYPH_LEVEL_MAX ? null : (GLYPH_FUSE_INK[level - 1] ?? null);
}

/** R-23.41 — the loose glyph `glyphUid` fuses with: the lowest-uid other loose glyph of its trait and level. */
export function fusePartnerOf(inv: InventoryDoc, glyph: GlyphRecord): GlyphRecord | undefined {
  return inv.glyphs.find(
    (g) =>
      g.uid !== glyph.uid &&
      g.socketedIn === null &&
      g.trait === glyph.trait &&
      g.level === glyph.level,
  );
}

/**
 * R-23.41 — fuse glyph `glyphUid` with its partner (`fusePartnerOf`): the partner is consumed and
 * the glyph rises one level, keeping its sub-trait and socket. Costs `GLYPH_FUSE_INK` by level.
 */
export function fuseGlyph(
  profile: ProfileDoc,
  glyphUid: number,
): CampResult<{ readonly ink: number; readonly level: number }> {
  const glyph = profile.inventory.glyphs.find((g) => g.uid === glyphUid);
  if (glyph === undefined) return { ok: false, reason: "no-such-glyph" };
  const ink = glyphFuseInk(glyph.level);
  if (ink === null) return { ok: false, reason: "max-glyph-level" };
  const partner = fusePartnerOf(profile.inventory, glyph);
  if (partner === undefined) return { ok: false, reason: "no-fuse-partner" };
  if (profile.inventory.ink < ink) return { ok: false, reason: "no-ink" };
  const inv = cloneInventory(profile.inventory);
  inv.glyphs = inv.glyphs.filter((g) => g.uid !== partner.uid);
  const kept = inv.glyphs.find((g) => g.uid === glyphUid) as GlyphRecord;
  kept.level += 1;
  inv.ink -= ink;
  return { ok: true, doc: withGlyphs(profile, inv), ink, level: kept.level };
}

/**
 * R-23.41 — reroll glyph `glyphUid`'s sub-trait: a uniform pick over the traits other than its
 * main and its current sub, drawn from seed count `rerolls + 1`. Costs `GLYPH_REROLL_INK`.
 */
export function rerollGlyph(
  profile: ProfileDoc,
  glyphUid: number,
): CampResult<{ readonly ink: number; readonly sub: BuildStatKey }> {
  const glyph = profile.inventory.glyphs.find((g) => g.uid === glyphUid);
  if (glyph === undefined) return { ok: false, reason: "no-such-glyph" };
  if (profile.inventory.ink < GLYPH_REROLL_INK) return { ok: false, reason: "no-ink" };
  const draw = glyphDraws(glyph.uid, glyph.rerolls + 1);
  const sub = pick(
    GLYPH_TRAITS.filter((t) => t !== glyph.trait && t !== glyph.sub),
    draw(),
  );
  const inv = cloneInventory(profile.inventory);
  const target = inv.glyphs.find((g) => g.uid === glyphUid) as GlyphRecord;
  target.sub = sub;
  target.rerolls += 1;
  inv.ink -= GLYPH_REROLL_INK;
  return { ok: true, doc: withGlyphs(profile, inv), ink: GLYPH_REROLL_INK, sub };
}
