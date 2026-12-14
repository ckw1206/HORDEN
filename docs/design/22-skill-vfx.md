# 22 — Skill visual effects

**Status:** P4 (`15-roadmap.md` §13, branch B6), built in part: §7 says what is built. The skills it
names are built (branch B3, `04` §15), with no new events: a bounce shows as the next `DamageDealt` of the
same `abilityId`, a contagion spread as a `StatusApplied` on the target the tick after the death. The
requirement is the
owner's (`DECISIONS.md` D-474); the effect designs are owner-to-confirm.
**Owner layer(s):** L4 `render` (`render/effects`), L6 `app/dev` (the gallery lab).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` §25 (every number and the colour
language), `09-presentation.md` §6 (the effect registry, emitters, budget and overflow policy),
§10.13 (the material library), `13-performance.md` §3 rows 9–10 and §9, `04` §15 (the skills).
**Rule IDs owned:** none. Every number is in `01-core-rules.md` §25 and cited by ID.

## 1. Purpose

Every class skill looks like itself. Effects are simple — procedural meshes, decals and particles
from the shared material library — but no two skills share one, and each element reads at a glance
by colour and by motion (R-25.1, R-25.2). This document is the per-skill specification an
implementer builds from.

## 2. Data shape

A skill's effect set is a record in the presentation effect registry (`09` §6.1–§6.2), keyed by
`vfx_<skillId>`:

```ts
interface VfxSetDef {
  id: `vfx_${string}`;            // vfx_<skillId>; R-25.1
  skillId: string;                // an ability id or a dash-style id
  shape: VfxShapeKey;             // §3; unique across all sets (R-25.1)
  colour: VfxColourToken;         // R-25.2's token
  cast?: EffectDef;               // 09 §6.1 shape; lifetimeS ≤ VFX_CAST_MAX_S (R-25.3)
  travel?: EffectDef;             // lives with its projectile or movement
  impact?: EffectDef;             // lifetimeS ≤ VFX_IMPACT_MAX_S
  linger?: EffectDef & { lifetimeFrom: "sim" | "authored" };  // "sim" for zones and buffs (R-25.3)
}
```

Event bindings extend `09` §6.4. For a skill with a set: `AbilityFired` plays `cast` and starts
`travel` on the spawned projectile or movement; `DamageDealt` with that `abilityId` plays `impact`
on the target (coalesced per R-25.4); a zone, buff or line plays `linger` for its sim lifetime. The
generic `fx_<abilityId>_cast`, `fx_trail_<element>` and `fx_hit_<element>` bindings of `09` §6.4
remain for damage with no skill set (enemy attacks, hazards, round-event stars). Status effects keep
`fx_status_<kind>`.

## 3. The effect table

One row per skill; 28 sets. Rows 4 to 7 (the elemental arrows) are retired: those skills became the Archer's arrow attributes (`01` R-21.14), drawn as the `swiftshot` body with a coloured glow (§4); the other rows keep their numbers. "—" is an empty phase. Durations are within R-25.3's bounds; "sim" means
the linger lasts the zone's or buff's sim lifetime.

| # | Skill | Class | Colour | Shape key | Cast | Travel | Impact | Linger |
|---|---|---|---|---|---|---|---|---|
| 1 | `swiftshot` | Archer | physical | `needle` | bowstring glint, a thin white arc, 0.06 s | thin white streak with a short fading trail | four sparks and a chip of dust, 0.12 s | — |
| 2 | `tide_lance` | Archer | water | `spear` | water ring at the bow, 0.12 s | elongated water spear trailing spiralling droplets | splash crown rising and falling, 0.25 s | — |
| 3 | `umbral_darts` | Archer | shadow | `dart_fan` | three violet puffs in a fan, 0.10 s | three smoke-tailed darts that wobble | smoke implodes into the target, 0.20 s | — |
| 8 | `skyfall_volley` | Archer | physical | `arrow_rain` | five streaks shoot straight up from the player, 0.20 s | — | each tick, arrows fall as vertical streaks into the circle, dust puffs where they land | dashed white-gold ground ring at the zone radius, sim |
| 9 | `quickening_gale` | Archer | wind | `orbit_ribbons` | a gust ring blowing out to 6 m, a sixteen-streak spiral updraft to 3.2 m, twelve swirls flung to 4.5 m and a hot core at chest height, 0.5 s (R-25.11) | — | — | eight mint ribbons orbit the player at two heights over dark under-strokes that keep them legible on grass, a faint ground ring, and a gust pulse ring every second, sim (the buff) |
| 10 | `dash` (Archer) | Archer | wind | `afterimage` | dust kick at the start, 0.10 s | three fading silhouettes along the path | — | — |
| 11 | `ember_mote` | Mage | fire | `ember_orb` | small orange orb pops from the hand, 0.08 s | slow homing orb with a curling flicker trail | tiny ember pop, 0.15 s | — |
| 12 | `cinder_bolt` | Mage | fire | `smoke_bolt` | hand flare, 0.10 s | Blaze Pillar (D-709): a fast column of flame jetted at the target | rising flame flare with scattered embers, 0.30 s | — |
| 13 | `frost_shard` | Mage | water | `spin_shard` | crystal grows at the hand, 0.15 s | spinning ice shard | shard shatters into fragments, 0.30 s | — |
| 14 | `voltaic_arc` | Mage | lightning | `chain_beam` | hand spark, 0.08 s | jagged arc segments between chain targets, each lit one frame then fading 0.12 s, staggered | blue-white flash on each target, 0.10 s | — |
| 15 | `flame_nova` | Mage | fire | `fire_ring` | flame drawn inward to the player, 0.20 s | fire ring expands along the ground to the radius, 0.30 s | flicker on each target, 0.15 s | heat-shimmer ring, 0.4 s |
| 16 | `glacial_bloom` | Mage | water | `ice_flower` | blue glyph at the target point, 0.20 s | — | ice petals erupt in a flower pattern each tick | frosted circle with growing petals, sim |
| 17 | `creeping_blight` | Mage | poison | `spore_tendril` | green mist puff, 0.10 s | wobbling spore orb | spore pop, 0.20 s | on each contagion spread, a green tendril from the dead enemy to each new target, 0.3 s |
| 18 | `pyre_cataclysm` | Mage | fire | `fire_pillar` | a 3.5 m fire pillar, eight flames spreading to 1.5 m and a hot core, 0.45 s (R-25.11) | three thin fire rings, one per hit tick (0.4 s apart), each expanding to the 10 m radius with a 0.5 m band, the first carrying sixteen flame columns and rolling flame sprites, 1.2 s (R-25.11, R-25.12) | explosion on each target, 0.40 s | thin dark scorched ring at the radius (a 0.5 m band), sixteen rising embers and smoke curling off six scorched spots, 1.4 s |
| 19 | `blink` | Mage | arcane | `implode_burst` | particles pulled into the start point, 0.10 s | a thin magenta line from start to end, 0.05 s | burst out at the destination, 0.15 s | — |
| 20 | `cleave` | Warrior | physical | `crescent` | — | wide steel-white crescent sweeping the arc, 0.12 s | spark on each target, 0.10 s | — |
| 21 | `bramble_sweep` | Warrior | physical | `vine_whip` | — | pale thorned whip streaking the arc, 0.15 s | sparks and a scatter of thorns, 0.20 s | — |
| 22 | `stone_eruption` | Warrior | earth | `stone_spikes` | crack spreads under the target point, 0.15 s | — | stone spikes rise with a dust plume | rubble settling, sim (a ground zone, R-25.3) |
| 23 | `thornstorm_flurry` | Warrior | physical | `multi_crescent` | — | four short crescents, one per hit, alternating angle and each higher than the last, with thorn petals spiralling up | spark on each target per hit, 0.08 s | — |
| 24 | `cleaving_wave` | Warrior | physical | `ground_crescent` | blade flash, 0.08 s | three translucent crescent blades sliding along the ground, scratching a line behind them | cross-shaped slash mark, 0.20 s | — |
| 25 | `wheeling_blade` | Warrior | physical | `spin_disc` | — | spinning steel disc with a circular blur ring; a faint pull line to the player on the way back | ring of sparks, 0.15 s | — |
| 26 | `thornline_eruption` | Warrior | earth | `line_spikes` | crack runs forward along the line, 0.15 s | — | thorn spikes burst up one by one along the line, each on its eruption's tick, with brown dust | spikes sink back, 0.4 s |
| 27 | `sundering_arc` | Warrior | physical | `giant_cone` | the blade glows at the hand and a slash flares through the wind-up, sparks drawn in and a dust ring, 0.45 s (R-25.11) | five crescents tear across the true 140° cone out to its 8 m range, twelve shard streaks and eight dust spikes racing outward, 0.25 s (R-25.12) | heavy dust explosion, debris and a dust ring, with stun stars circling the head, 0.60 s | a three-crack fissure out to the cone's range with dust and rubble along it, 1.2 s |
| 28 | `leap` | Warrior | physical | `shockwave` | dust launch ring, 0.12 s | motion trail behind the player's arc | pale shockwave ring at the landing radius with sparks and dust, 0.30 s | scuffed ground, 0.5 s |
| 29 | `inferno_maelstrom` | Mage (evolution) | fire | `fire_vortex` | — | — | flicker on each target, 0.15 s | rotating flame vortex around the player, sim |
| 30 | `deep_current` | Archer (evolution) | water | `water_current` | — | — | bubble pop on each target, 0.15 s | circling water currents with bubbles, sim |
| 31 | `root_network` | Warrior (evolution) | poison | `root_web` | green roots sprout from the target point, 0.20 s | — | dripping root snap on each target, 0.15 s | green root lines spreading across the ground with rising mist, sim |
| 32 | `umbral_tempest` | Archer (evolution) | shadow | `shadow_storm` | violet swirl, 0.15 s | swirling shadow orbs orbiting their flight path | smoke implosion throwing off shadow orbs, 0.25 s | — |

Rows 29–32 belong to the class of each evolution's ingredient (R-21.1): `inferno_maelstrom` from
`cinder_bolt`, `deep_current` from `tide_lance`, `root_network` from `bramble_sweep`, `umbral_tempest`
from `umbral_darts` (`content/evolutions`).

## 4. Building blocks

Every effect is assembled from *layers* (R-25.8): each layer is one of fourteen primitives (R-25.9) —
orb, bar, ring, crescent, spike, **arrow**, **glow**, **streak** (a camera-facing ribbon: a trail, a spark, a
rain line), **bolt** (a jagged ribbon: lightning, thorned whips, roots), **flame** and **comet** (a flickering
teardrop), **crystal** (a faceted prism) **saw** (a toothed disc) and **sprite** (a camera-facing quad of one cell of the CC0 Kenney Particle Pack atlas: sparkles, smoke, lightning, debris, swirls, bursts) — arranged by one row of numbers and tinted by
R-25.2's tokens. A skill's look is a record of layers in `render/effects/shapes`: a projectile is typically an
arrow or comet, a trail ribbon behind it and a glow around it; a zone is a ground ring plus the pieces that
grow, orbit or fall. A cast with no layers of its own draws its element's *muzzle* and an impact its element's
*burst* (R-25.2's motion signatures: embers and flames rise, droplets fall and ripple, bolts fork and flash,
spikes and dust throw up, bubbles rise, shadow implodes), so every skill has a cast and an impact flourish and a
skill overrides only where its row of §3 says otherwise (ice shatters into crystals, thorns scatter, stone spikes
rise). The meshes are procedural (`09` §11.11) and each has a small shader (`material.ts`): faceted shading with
a dark rim so a pale part reads on bright ground, an additive-leaning radial glow, flickering flame, soft ribbons. Every
value the shader writes is finite: each `pow()` base is clamped at 0, and no `normalize()` or `atan()` takes a zero vector (R-29.13).
A new skill's set is one record plus one registry line; a new look is one entry in the shape table.
A record may author its linger apart from its travel body (`sundering_arc`'s fissure). An area look's layers that span the
skill's reach carry the `reach` flag and the record names the reach they are authored at (`refM`), so the drawing follows the
content's radius or range (R-25.12): `skyfall_volley`, `stone_eruption`, `glacial_bloom`, `flame_nova`, `thornline_eruption`
and the Warrior's and Mage's ultimates. `cleaving_wave` is not scaled: its body rides the projectile (R-32.2) and is the
blade, not the reach. The three ultimates have their own, larger bounds (R-25.11). A ring layer may name a `band`, the drawn
width of its band in metres: the layout passes the band's inner radius over its outer to the ring shader in the flicker slot, so
the band stays that wide as the ring spreads, where the ring mesh's own band (`RING_INNER` of the outer radius) would grow to
3 m at 10 m. The ultimates' reach rings are perimeter rings with a 0.5 m band (a presentation choice, R-25.11); no mesh is added
(R-25.9).
The **arrow** primitive is slim: a thin shaft, a short narrow head and a narrow cross of vanes, its proportions
owned by `render/effects/geometry` (`DECISIONS.md` D-571). Every look that draws it shares that one mesh (R-25.9
allows one mesh per primitive); a look that needs a heavier shaft, the lance of `tide_lance` (`spear`), gets it from
its own layer row, a larger size and a shorter aspect, never from a second arrow mesh or a branch on the skill.

**Arrow attribute glow (`01` R-21.14).** While an arrow attribute is active, the body of the class
basic attack's projectile (the Archer's `needle`) draws its trail and glow layers in the attribute's
colour (`render/effects/arrow-glow`: red fire, blue ice, yellow lightning, green poison); the shaft
keeps its steel. Render reads the attribute from the snapshot's `arrowAttribute` (`02` §9.1), so the
glow is presentation only, and a glowing body is counted in the renderer's stats (`arrowGlowing`,
`arrowGlow`) for the browser spec.

## 5. Budget

Per frame, skill effects stay within R-25.5's CPU and draw-call share. The worst case is the
Warrior's `thornline_eruption` plus `stone_eruption` plus the leap landing at the `13` §10 stress
load; branch B6 measures it with the P3 render counters (`README.md` commands table) and reports the
skill-effect draw calls and CPU time against R-25.5.

## 6. Tests

- **Headless, registry (`tests/render/vfx/`).** Every skill a class can use (each class's basic
  attack, pool, ultimate and dash style, and each pool ability's evolution) maps to exactly one set;
  set ids are unique; shape keys are unique; every set has at least two phases; each set's colour
  token matches its skill's element by R-25.2 (`physical` for the leap, whose landing strike is Physical; `wind` or `arcane` for the other skills with no element; `poison` for an Earth skill whose main status is Poison);
  every authored phase lifetime is within R-25.3; every zone or buff linger is `lifetimeFrom: "sim"`.
  Each check is tested both ways: a duplicated shape, a missing set or an over-long cast must fail.
  For R-25.11: an ultimate's travel phase is within `VFX_ULT_TRAVEL_MAX_S`, and no ultimate's ground body
  (travel and linger) draws a filled disc wider than 2 m (measured as layout draws it, reach scaling
  included) or a glow living past 0.5 s; for R-25.12, each reach shape's `refM` is its skill's radius,
  or the range of a cone or line, read from the content record, and the outer radius of its reach layers.
  The layout tests hold that a cone's and a line's linger turn with the cast's heading, that the run
  renderer passes that heading on, and that the pyre's rings draw their authored band at any spread.
- **Headless, finite output (`tests/unit/render/effects/material-finite.test.ts`).** Every `pow()` base in
  every family's vertex and fragment shader is clamped at 0, and no `normalize()` or `atan()` takes a
  vector that can be zero (R-29.13); the check is tested both ways.
- **Headless, pools.** The skill-effect pool's invariant test (allocate to capacity, release all,
  zero live), and the per-set cap recycling the oldest.
- **Browser (`@P4-vfx`).** A dev-surface gallery (`app/dev`) plays every set in isolation on a grid
  and captures `artifacts/browser/P4-vfx-gallery.png`; the spec crops each cell at its impact time,
  downsamples it to 8 × 8, and asserts three things: the grid has exactly one cell per registered set
  (a missing set fails), every cell differs from the same crop of an empty cell (a blank or
  unrendered set fails), and no two cells are identical. Then one in-run screenshot per
  class with every class skill granted through the dev surface: `P4-vfx-archer.png`,
  `P4-vfx-mage.png`, `P4-vfx-warrior.png`.
- **Browser (`@black-flicker`).** The Archer fires its basic attack and two projectile skills into a
  crowd for 320 consecutive frames, post forced on and off; no frame may be flat or mostly the page's
  clear colour (R-29.13). GPU-only evidence, run with `GPU_EVIDENCE=1` and skipped otherwise: a
  software rasteriser does not return NaN where a GPU does, so it passes there with or without the
  fix, and the headless check above is the guard.

## 7. Build status (branch B6)

**Built.** `src/render/effects`: `constants` (R-25.7 and the colour tokens of R-25.2), `shapes` (the
shape union: one record of layers per key, and the element muzzle and burst tables, R-25.8), `sets` (the registry: one `VfxSetDef` per skill, looked up by
skill id), `pool` (R-25.4's pool, per-set recycling, live cap and coalescing), `layout` (turns live
instances into per-primitive matrices, colours and effect parameters; a part fades by shrinking and by opacity), `geometry` and `material` (the fourteen meshes and their shaders, R-25.9; the sprite atlas is `assets/kenney/atlas.png` with its `License.txt`), `play` (starts a set's phases) and
`mesh` (fourteen instanced meshes, fourteen draw calls at most, R-25.9). The gallery lab is `src/app/dev/vfx-gallery.ts`
(`?vfx=1` in a dev build). Sets exist for all 28 skills of §3: the abilities and evolutions in the catalogue and the three
dash styles.

**Since the skill-effect upgrade (`01` §32, `DECISIONS.md` D-538).** A `sprite` layer can play a flipbook (R-32.1, `assets/flipbook/flipbook.png`, rendered by `tools/vfx/flipbook.py`); projectile skills ride their projectile (R-32.2); every skill has its own cast and impact from `render/effects/looks` (R-32.3); glows and sprites fade in over the ground (R-32.4); fire, water and earth hits leave ground marks (R-32.5). Not built: depth-texture soft particles and point lights for ultimates (D-538 says why).

**Differences from §3, all presentation.** The shapes are procedural from fourteen primitives (§4), so a
row's prose is approximated by layers, not drawn literally: a "decal" is a flat ring, a "fork" a jagged
ribbon, "droplets" are small orbs under gravity. The look of each set is the shape's layers plus its colour;
the registry test refuses two keys that draw the same picture. `stone_eruption` is a ground zone, so
its linger is `sim` (R-25.3), not the 0.6 s of its §3 row. Physical skills keep R-25.2's steel-white token;
they read by a gold accent, a dark rim and their sparks, not by hue. Choices the design left open are in
`DECISIONS.md` D-520.

**Also built (owner's rulings, `DECISIONS.md` D-503).** Zone and buff lingers take their lifetime from the
content record (`areaDurationS`, else `buffDurationS`) and start at the cast: a ground zone at the target,
every other linger at the origin. Number aggregation (R-24.11) merges normal hits keyed by target and
source. Essence wisps (R-24.6) spawn from a positioned `EssenceBanked` and are drawn by the orb mesh; the
event carries no position until branch B4, so none spawns today. The dash pips show the run class's
dash-style icon (`08` §16.4).

**Status-matched hits (`DECISIONS.md` D-618).** The hits of the skills that apply a status echo its look (`01` R-30.10): fire hits lift embers over a ring, `deep_current` spreads a ring at the feet, the poison hits puff and lift bubbles, `voltaic_arc`'s hit forks. The two widest centre glows are smaller to cut overdraw. The physical, shadow, wind, arcane and earth looks are unchanged.

**Staged ultimates (R-25.14).** The Mage ultimate `pyre_cataclysm` is the first staged ultimate (`render/effects/ult-*.ts`: `ult-data` headless timeline and budget, `ult-stage` pooled runner, `ult-meteor` layers and `ult-meteor-glsl` shaders, `ult-material` 3-stop ramp factory, `ult-assets` loader for `assets/ultimates/*.glb` and the flipbook); `render/scene/ultimate-rig` mounts it, `depth-prepass` and `distortion-pass` are the shared HIGH-tier passes; all four ultimates are staged (`ult-meteor`, `ult-gale`, `ult-arc`, `ult-maw` with their `-glsl` files, shared helpers in `ult-build`, one shared pooled light); draw calls per ultimate are in `ult-data` (`drawCalls`). In-game frames: `docs/design/23-mockups/ingame/`.

**Not built, and why.**
- *Dash-style effects* (`dash`, `blink`, `leap`): the snapshot exposes no dash state (the player row
  carries only position, heading and `grounded`) and no event marks a dash, so nothing cues the set in
  a run. The gallery plays them.
- *Travel of an instant or melee skill is a flight.* It flies from the cast origin to the target's position at the cast over the set's travel time. A projectile skill is different since `01` R-32.2: the projectile row's tint lane carries the ability row (D-525), so the skill's travel layers are drawn on the real projectile every frame and the generic bolt is hidden for it.
- *A target the previous frame did not draw* (it spawns and is hit in one frame): its number still
  draws, from the frame being drawn; its impact and crit burst do not.
- *In-run browser screenshots* drive the run renderer with synthetic snapshots through `skillCast` and
  `flashHit`; the dev surface cannot yet grant a class's skills in a live run.
- *Frame budget (§5) at the `13` §10 stress load.* The skill-effect share is measured alone: the §5 worst case played into one pool and one `createEffectMesh` on a GPU host (`tests/browser/status-gallery.spec.ts`, `STATUS_SHOTS=1`) cost a median of 0.11 to 0.17 ms of CPU per frame (95th percentile at most 0.21 ms) and 6 draw calls, within `VFX_SKILL_CPU_MS` and `VFX_SKILL_DRAW_CALLS_MAX` (`01` R-25.5). It is not a run of the P3 render counters.

**Layered normal skills (`23` §6.1, R-25.7).** The Mage's normal skills (`ember_mote`, `cinder_bolt`, `frost_shard`, `voltaic_arc`, `flame_nova`, `glacial_bloom`, `creeping_blight`, `inferno_maelstrom`) are drawn by the skill stage (`render/effects/skill-*.ts`, mounted by `render/scene/skill-rig`), not by the primitive layers: one pre-built instanced mesh per layer (`skill-kit`: body, motes, ground, billboard, or a custom mesh), every instance carries its birth time, and the shader computes the age, so a cast, hit or projectile only writes a few floats into a ring of slots (no per-particle CPU, no allocation). The registry is `skill-fx-data` (`SKILL_FX_DEFS`, headless) and `SKILL_BUILDERS`; the run renderer asks the stage first and plays the old set only for a skill it does not handle. Layers go through the Rim / Body / Hot-core ramp (`SKILL_RAMPS`, Ice is Water's cold variant), the shared soft-depth pre-pass and the baked flipbook. They are deliberately compact: no point lights, no distortion, no screen-wide flash. A skill costs at most `SKILL_FX_LAYERS_MAX` draw calls, all instances batched. Footprints that are gameplay (`flame_nova` radius, `glacial_bloom` radius and duration, `inferno_maelstrom` reach ring) are read from the ability record. Tests: `tests/render/vfx/skill-stage.test.ts`; capture: `tools/vfx/capture-skill.mjs` (frames in `23-mockups/ingame/<skill>/`).
