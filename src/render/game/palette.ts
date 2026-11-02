/**
 * `render/game/palette` — the game renderer's mesh-kind and tint tables
 * (`09` §3.1's per-entity-class representation, `16` §5.3 point 5's placeholder
 * art). L4, headless: plain data, no DOM, no WebGL, so the tables are unit-testable
 * and the browser spec can assert a decoded pixel against them without a canvas.
 *
 * **Why this declares its own palette rather than importing the lab's.** The lab's
 * `PALETTE` (`render/harness/lab-renderer.ts:45`) is explicitly *"the palette's
 * single declaration site"* (`AGENTS.md` §1), and `tools/read-playtest-artifacts.py`
 * **parses that literal** out of that file to verify captures against it. Two
 * consequences fix the decision:
 *
 * 1. **The lab's palette is not reachable from here anyway.** `render/harness`'s
 *    barrel exports `createLabRenderer`, `HIT_FLASH_S`, `LabFrame` and friends but
 *    **not** `PALETTE`, and `AGENTS.md` §3 forbids deep imports — `IA-1` requires
 *    every cross-module import to terminate at a barrel. Reaching into
 *    `@/render/harness/lab-renderer` would be a boundary violation; widening the
 *    lab's barrel to export a value whose docstring says a *tool parses its
 *    literal* would change what that tool is reading.
 * 2. **The two palettes answer different questions.** The lab's lanes are
 *    *element/status* hues for the damage and status labs (ember, aqua, thorn,
 *    shock, shadow, crit). The game renderer's lanes are the snapshot's
 *    `RenderReference.tint` lane for *archetype* read-out. Coupling them would mean
 *    a change to a lab's element colour silently recoloured a game enemy.
 *
 * So the game palette is declared here, beside the mesh-kind sizes that interpret
 * the other presentation lane. **The lab's `PALETTE` is left completely alone**,
 * and `tools/read-playtest-artifacts.py`'s parse of it is unaffected.
 *
 * **`15` §11.3.5's harness fate, decided here.** The harness's own docstring says
 * it *"is deleted at M6 … which is when the real renderer arrives"*, and M6 did
 * not delete it because it built no replacement. This module does **not** delete
 * `render/harness/**`: `tests/browser/m2-feel-harness.spec.ts` and the `pnpm feel`
 * driver depend on it (`M7-KICKOFF` §4B.1 point 1), and removing it would take
 * M2's and M4's evidenced captures with it. The harness stays as the **lab**,
 * reachable only behind its `?feel=1` gate; the game renderer is a separate module
 * beside it. The deletion is carried with that reason rather than done blind.
 */

/**
 * The game renderer's palette: one RGB triple in `0..1` per tint lane.
 *
 * Lane 0 is the **unspecified/grey** tint, which is also what
 * `publishRenderSnapshot` publishes when a slot has no `RenderReference` row
 * (`ref?.tint ?? 0`) — so an entity with no render reference draws as the honest
 * grey "no art assigned" rather than borrowing an archetype's colour.
 *
 * Lanes 1–6 are the six archetype tints `app/dev/fight-lab.ts` assigns
 * (`TINT_BY_ID`: basic, fast, tank, ranged, explosive, elite). They are read from
 * the **same hue family** the lab uses so a capture from either renderer is
 * legible side by side, but they are this module's values, not the lab's bindings.
 */
export const PALETTE: readonly (readonly [number, number, number])[] = [
  [0.75, 0.75, 0.78], // 0 — unspecified / grey (the `tint ?? 0` lane)
  [0.86, 0.42, 0.26], // 1 — basic_crawler (ember)
  [0.3, 0.62, 0.86], // 2 — fast_skitter (aqua)
  [0.46, 0.74, 0.36], // 3 — tank_bulwark (thorn)
  [0.88, 0.82, 0.34], // 4 — ranged_spitter (shock)
  [0.66, 0.44, 0.86], // 5 — explosive_bloom (shadow)
  [0.9, 0.36, 0.52], // 6 — elite_alpha (crit)
];

/** The number of palette entries; the tint lane is taken modulo this. */
export const PALETTE_LENGTH = PALETTE.length;

/**
 * The silhouette half-extent in metres for a mesh-kind lane, per `09` §3.1's
 * entity classes. `x` is the half-width across the entity's local X, `z` the
 * half-depth along its local Z (which is "forward", per `09` §11.3's `+Z`
 * convention), and `y` the drawn height above the ground.
 *
 * **Sized at least as large as the collision shape (`09` §3.4).** That rule —
 * *"the visible silhouette must be at least as large as the collision shape so a
 * player is never hit by something that looked smaller than it was"* — is the one
 * constraint these numbers serve. They are **placeholder art**, not `R-2.7`
 * capsule sizes: the real per-archetype meshes arrive with `public/assets/`
 * (`09` §11.3), which is not in the tree. The values are chosen to be comfortably
 * larger than the archetypes' capsules rather than to match them, because
 * *larger* is the legal direction and *smaller* is the defect.
 *
 * | Kind | Meaning (`09` §3.1's classes) | half-x | height | half-z |
 * |---|---|---|---|---|
 * | 0 | unspecified / projectile-sized | 0.15 | 0.3 | 0.15 |
 * | 1 | basic enemy | 0.40 | 0.9 | 0.40 |
 * | 2 | elite / tank enemy | 0.65 | 1.4 | 0.65 |
 * | 3 | boss | 1.60 | 3.0 | 1.60 |
 * | 4 | player | 0.45 | 1.1 | 0.45 |
 * | 5 | XP orb (`R-9.2`'s `ORB_RADIUS_M` neighbourhood) | 0.18 | 0.25 | 0.18 |
 * | 6 | heal globe (elite drop, `R-9.3`) | 0.25 | 0.35 | 0.25 |
 *
 * **`15` §11.3.2's constraint is not violated by owning these values.** The
 * harness's rule was "the lab invents no number"; these are *presentation
 * sizes* for placeholder geometry, which `09` §3 owns the render layer's right to
 * choose, and no gameplay rule reads them (the snapshot's `meshKind` lane is
 * produced by `sim`'s `RenderReference` store and is a presentation hint only,
 * `02` §7.4.1: `RenderReference` is *not* hashed).
 */
export const MESH_KIND_SIZE: readonly (readonly [halfX: number, height: number, halfZ: number])[] =
  [
    [0.15, 0.3, 0.15], // 0 — unspecified
    [0.4, 0.9, 0.4], // 1 — basic enemy
    [0.65, 1.4, 0.65], // 2 — elite / tank
    [1.6, 3.0, 1.6], // 3 — boss
    [0.45, 1.1, 0.45], // 4 — player
    [0.18, 0.25, 0.18], // 5 — XP orb
    [0.25, 0.35, 0.25], // 6 — heal globe
  ];

/**
 * The silhouette for a mesh-kind lane. An out-of-range kind is **not** silently
 * clamped to a valid one: it falls back to kind 0 ("unspecified"), the honest
 * "the sim published no known kind" value, which is visibly small and therefore
 * legible as a bug rather than masquerading as a real archetype (`AGENTS.md` §5).
 * A `meshKind` the snapshot carries is always an integer lane value; a fractional
 * or negative one is treated as unspecified.
 */
export function sizeForMeshKind(meshKind: number): readonly [number, number, number] {
  const index = Number.isInteger(meshKind) && meshKind >= 0 ? meshKind : 0;
  const size = MESH_KIND_SIZE[index];
  return size ?? MESH_KIND_SIZE[0]!;
}

/**
 * The RGB hue for a tint lane, in `0..1` per channel.
 *
 * The tint lane indexes {@link PALETTE}; a lane outside the palette wraps
 * (matching the lab renderer's own `((tint % len) + len) % len`, so a tint the
 * game treats as "lane 7" and the lab treats as "lane 0" cannot disagree). A
 * non-integer lane falls back to index 0 rather than producing `undefined`.
 */
export function colorForTint(tint: number): readonly [number, number, number] {
  if (!Number.isFinite(tint)) return PALETTE[0]!;
  const wrapped = ((Math.trunc(tint) % PALETTE_LENGTH) + PALETTE_LENGTH) % PALETTE_LENGTH;
  return PALETTE[wrapped]!;
}

/**
 * `09` §4.2's `PRES_SPAWN_FADE_S = 0.15 s` (**new (this document)**): the fade-in
 * window for an entity that appeared in the current snapshot only.
 *
 * Declared here, next to the placeholder art it modulates, because it is the one
 * tunable the interpolator's `spawned` flag exists to drive. It is a **render**
 * value: it scales a drawn alpha and reaches no sim state.
 */
export const PRES_SPAWN_FADE_S = 0.15;

/**
 * The cleared background for the game view.
 *
 * **Reused from `render/scene`'s `BACKGROUND_COLOR`**, which M0 declared as the
 * project's flat background. Importing it rather than writing a second literal
 * keeps one declaration site (`AGENTS.md` §1); the game view is a darker ground
 * plane over the same clear colour, so the two are visually consistent.
 */
export { BACKGROUND_COLOR } from "@/render/scene";
