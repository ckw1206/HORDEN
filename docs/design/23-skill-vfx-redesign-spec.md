# 23 — Skill visual redesign: spec for approval

**Status:** PROPOSAL. No game code changes until the owner approves. Supersedes the look of `22-skill-vfx.md`
(its data shape, caps and event bindings stay; every shape key and look is redrawn from scratch).
**Scope:** the effects a skill plays when cast, in flight, on impact and lingering (all 25 skills, 3 ultimates and the
Verdant Maw summon). Monster status looks (burn, poison, freeze ...) are out of scope and untouched.
**Reference repo:** `github.com/achrefelouafi/LinearAbiltyCastingThreeJS` ("Elemental Sandbox"), **MIT licence**
(checked via GitHub API): code and techniques may be reused, with the licence notice kept in
`THIRD_PARTY_NOTICES` for any file ported. Its README says it uses no textures or sprites: everything is procedural
geometry, signed-distance and noise shaders, and GPU particles. The current game does the opposite (flat sprites from a
shared flipbook), which is why nothing looked like the reference.

## 1. Approach: bake what is expensive, shade what is cheap

| Layer | How | Why it is cheap |
|---|---|---|
| Hero models (meteor, tornado body, sword-wave, ice blades, rock spikes, vine, tendrils) | Built in Blender (`blender-image-to-3d` skill), exported as small GLB meshes (<= 600 tris each), vertex-colour + a 128 px baked noise ramp | One draw call per model type, instanced |
| Volumetric look (fire, smoke, lightning glow, water sheen) | **Baked flipbooks** from Blender Cycles volumes/Eevee, 8x8 atlas, 256 px cells; played on camera-facing or ground-aligned quads | Zero per-frame shading cost beyond a texture lookup; Kyle approved baking |
| Motion on the models (tornado spin, lava seams heating, ice growing) | Reference-repo shader trick: UV-scroll + colour-ramp erosion in a tiny shader on the baked mesh, driven by effect age | One uniform per effect, no allocations |
| Beams, bolts, ribbons, trails | Reference `RibbonGeometry` + vertex-shader placement (a strip, positioned entirely in the vertex shader) | One preallocated strip per pool slot |
| Ground marks (scorch, cracks, frost, fissures) | Reference `GroundDecals` / `GroundFissures` SDF shader on a shared quad | One shared geometry, tint uniform |
| Screen feel (ultimates only) | Reference `DistortionShader` heat-haze shockwave, `CameraShake`, short hit-stop; each skippable by reduced-motion | Dormant fast path when idle |
| Lights | No dynamic point lights. A cheap additive "floor glow" card under every hot effect | Avoids per-light cost |

Rules kept from `22` / `01` §25: effect caps, pooling, no allocation on the hot path, deterministic core untouched
(render reads snapshots only), reduced-motion path. Budget stays inside `VFX_SKILL_CPU_MS` and
`VFX_SKILL_DRAW_CALLS_MAX`; ultimates get an extra ceiling (below) because they fire rarely.

Pipeline: `tools/vfx/` gains Blender scripts per model and per flipbook row (re-using the existing headless Blender
5 flow in `tools/vfx/flipbook.py`), outputs committed as assets; a `vfx-lab` page (existing dev gallery) previews every
effect at gameplay size before it ships.

## 2. Beat grammar (every skill)

Anticipation (0.05-0.15 s, a hand/weapon glint or inward suction, readable at gameplay camera distance) →
Cast/launch → Travel (silhouette is unique per skill) → **Impact punch** (1-3 frames of white-hot core + shock ring)
→ Aftermath (embers, scorch, frost, settling dust). Normal skills: all beats <= the existing cast/impact caps.
Ultimates: a longer five-beat sequence (section 4).

## 3. Element design language

Each element has one dominant silhouette family, one motion verb, a 3-tone palette (dark rim / body / hot core), and
a ground mark. Palettes are the new targets; hex values are proposals for approval.

| Element | Silhouette | Motion verb | Palette (rim / body / core) | Ground mark | Reference-repo technique borrowed | Cost note |
|---|---|---|---|---|---|---|
| **Fire** | Teardrop flame tongues, jagged flame crown, rising embers | Lick upward, flicker, lift | `#5a1408` / `#ff6a1a` / `#fff1b0` | Charred scorch + glowing cracks that cool | `VolumetricFireMaterial` + `MeteorMaterial` seams that prise wider as it heats; scorch SDF | Flame = baked flipbook row; seams = 1 uniform |
| **Water** | Crescents, cresting waves, spears of water, droplet rings | Flow, curl, splash-and-fall | `#0a3b66` / `#2fa0e8` / `#d8f6ff` | Wet ring that fades, ripple | Ribbon strip with flow-scroll (like `LightningMaterial` ribbon but slow, smooth); ring SDF | Ribbon strip, shared |
| **Lightning** | Forked filaments, jagged beams, spark star | Strike, gutter, re-strike | `#2b1a66` / `#7b5cff` / `#ffffff` | Branching electric burn + dark scorch | `LightningMaterial` fractal filament bundle with strike-gutter-restrike envelope | One ribbon strip, 3 filaments in the shader |
| **Earth** | Angular rock spikes, boulders, root and thorn lines | Heave up, shatter, settle | `#2e2214` / `#8a6a3c` / `#d9c28a` | Rubble skirt, fault-line crack | `GroundFissures` crack network; instanced rock models | Instanced mesh, one draw call |
| **Shadow** | Tapering wisps, hooked claws, imploding voids | Drag backwards, implode, bleed | `#0b0614` / `#4b2a7a` / `#c78bff` (violet rim so it reads on dark ground) | Inverted dark pool with violet edge | Ribbon trail + `DistortionShader` implode lensing | Ribbon + shared lens pass |
| **Physical** | Crisp white-steel arcs, impact star, dust ring | Cut, whip, thud | `#2a2f3a` / `#cfd6e2` / `#ffffff` | Dust ring + chip marks | Hard-edged slash ribbon (single bright rim, no glow) + spark glints | Sprite + ribbon |
| **Poison** (colour token) | Bubbling spores, curling tendrils | Ooze, creep, pop | `#16300e` / `#6fcf3a` / `#e4ff8a` | Green puddle with bubble pops | `ParticleSystem` bubbles; tendril ribbon | Particles from shared pool |
| **Wind** (colour token) | Spiral bands, streak lines, vortex | Spiral up, shear | `#2d5a52` / `#8fe3d0` / `#f2fffb` | Swirling dust ring | Ribbon strip threaded along helix paths (the reference threads one strip along four parametric paths) | Strip, shared |
| **Arcane** (colour token) | Runic rings, floating shards | Pulse, orbit, snap | `#2a1060` / `#b05cff` / `#fde7ff` | Fading rune circle | SDF sigil shader (`ZoneIndicator` style) | Shared SDF quad |

## 4. Ultimates (R key): full redesign with animated models

Ultimates fire rarely, so each gets a higher ceiling: up to 12 draw calls, one pooled model set, one distortion pass,
one camera-shake burst and a 60-100 ms hit-stop at the climax. Everything respects reduced-motion (no shake,
no distortion, shorter fades).

### 4.1 Mage: Pyre Cataclysm (Fire)

- **Target look:** a **meteor falls from the sky and crashes into the target area**.
- Anticipation (0.3 s): the mage raises a hand, red-orange motes are sucked inward, a **targeting rune circle** burns
  into the ground at the ultimate's radius (the reference `ZoneIndicator`), sky above the zone darkens slightly.
- Travel (0.7 s): a **cratered, lava-seamed rock model** (about 2.5 m, modelled in Blender) enters from the top of
  the screen on a steep diagonal, trailing a long baked fire-and-smoke wake (flipbook strip along the path), its
  seams brightening as it falls (reference `MeteorMaterial`). A small shadow disc grows on the ground as warning.
- Impact (0.4 s): white-hot flash frame, shockwave ring on the ground, **heat-haze distortion shockwave**, camera shake
  and hit-stop; the rock **shatters into 6-8 flaming chunks** (instanced) that bounce outward; a **fire pillar** rises
  (flipbook column).
- Linger (matches the sim's burn time): molten cracks in the ground that dim from orange to dark, embers drifting
  up, scorch decal.
- Models to build: `meteor_rock.glb`, `meteor_chunk.glb` (x3 variants). Flipbooks: wake, explosion, pillar.

### 4.2 Archer: Quickening Gale (Wind, currently a self-buff)

- **Target look:** a **huge tornado that reaches the sky**, centred on the archer for the buff's duration (visual only;
  gameplay of the buff is unchanged unless you ask otherwise).
- Anticipation (0.25 s): arrows and leaves are pulled into a spiral around the archer, a rune ring blows open on the
  ground.
- Cast (0.6 s): the funnel **grows from the ground to beyond the top of the screen**: a tall tapered mesh (8-12 m,
  about 500 tris) with two counter-rotating shader-scrolled cloud layers, debris ribbons threaded along helical paths
  (reference ribbon-along-parametric-paths trick), 24 instanced leaves/arrows orbiting at different heights.
- Sustain: spin steady, base dust ring pulsing, small streaks following the archer's movement; the funnel is
  semi-transparent near the camera ray so the archer stays visible (gameplay clarity rule).
- Aftermath (0.5 s): the funnel thins from the top down, a final gust ring.
- Models: `tornado_funnel.glb`, `leaf.glb`. Flipbook: base dust, cloud noise tile.

### 4.3 Warrior: Sundering Arc (Physical, giant cone)

- **Target look:** the warrior carves a **colossal crescent of force** that tears the ground in a cone and leaves a
  split in the earth.
- Anticipation (0.3 s): weapon trails gather and the blade glows white; dust pulls back.
- Cast (0.45 s): a **giant crescent slash model** (hard steel-white edge, two layered rims) sweeps the full cone angle
  and then flies forward; ground **fissure network** opens along the cone (reference `GroundFissures`).
- Impact: shock ring, a wedge of **rock slabs** thrown up at the cone's edge (instanced), distortion pulse.
- Linger (1.2 s): the cracks stay with a dim white-orange seam; dust settles.
- Models: `sundering_crescent.glb`, `rock_slab.glb`.

### 4.4 Verdant Maw (Earth summon, currently has no effect at all)

- Anticipation: a seed glows and cracks the ground; vines creep outward.
- Summon: a **giant maw plant model** erupts (jaw-hinged mesh with a looping bite animation baked as a vertex
  animation), spits a ring of pollen. Linger for the summon's lifetime with idle sway; leaves at death with a
  bubble-pop puff.
- Models: `verdant_maw.glb` (skeletal clip baked to vertex-animation texture).

## 5. Normal skills (25), per hero

Shape keys are all replaced. "Borrow" names the reference technique.

### 5.1 Mage (Maren)

| Skill | Element | Cast | Projectile | Impact | Linger | Borrow |
|---|---|---|---|---|---|---|
| Ember Mote (basic) | Fire | Palm spark + tiny flame flash | A flame-bud: 3 layered teardrops tumbling, ember tail | Small fire burst, 4 embers, scorch speck | none | Flame flipbook; ember particles |
| Cinder Bolt | Fire | Hand glow, smoke puff | Dark smoke-core bolt with a lava crack trail (ribbon) | Burst with black smoke ring | Small scorch | Meteor-seam shader at small scale |
| Frost Shard | Water | Frost sparkle at the hand | A spinning ice crystal (faceted model, 3 sizes) with a cold vapour trail | Crystal shatters into 8 shards, frost ring | Thin frost patch | Reference procedural crystal geometry + `IceMaterial` |
| Voltaic Arc | Lightning | Spark crown | Forked chain beam between targets, re-striking | Spark star + small floor burn | none | `LightningMaterial` filament bundle |
| Flame Nova | Fire | Ring of fire erupts from the mage | Expanding flame wall ring (model: torus of tongues) | Outer flare | 0.4 s ember ring | Ring SDF + flame flipbook |
| Glacial Bloom | Water | Frost spreading from feet | Ice flower of crystal blades growing from the ground (reference Glacial Crown ring of blades) | Shatter on end | Frozen disc with breathing cold mist for the zone's lifetime | `GlacierMaterial`, frost field |
| Creeping Blight | Earth (poison) | Green swirl | Spore-trailing tendril that wriggles toward the target | Bubble pop burst | Green puddle 0.3 s | Tendril ribbon + bubbles |

### 5.2 Archer (Wren)

| Skill | Element | Cast | Projectile | Impact | Linger | Borrow |
|---|---|---|---|---|---|---|
| Swiftshot | Physical | Bowstring snap flash | Straight arrow with a thin white-steel streak and air ripple | Sharp spark star + chip marks | none | Hard-edged ribbon |
| Umbral Darts | Shadow | Dark wisps at the bow | Fan of 3-5 dark darts with violet-edged trails | Implode puff with lensing | none | Ribbon trail + distortion |
| Tide Lance | Water | Water gathers into a spear | A spear of flowing water (cresting ribbon around a core) | Splash crown + ring | Wet ring | Slow-flow ribbon |
| Skyfall Volley | Physical | Arrow glints raise to the sky | Dozens of arrows streak down in a cone, each with a trail and a ground thunk | Dust puff per arrow | Arrow field that fades after the zone | Instanced arrows + decals |
| Quickening Gale | Wind (ULT) | See 4.2 | | | | |

### 5.3 Warrior (Bram)

| Skill | Element | Cast | Projectile / travel | Impact | Linger | Borrow |
|---|---|---|---|---|---|---|
| Cleave (basic) | Physical | Weapon trail begins | Crisp white crescent slash sweep (ribbon) | Chip spark + dust | none | Hard ribbon |
| Bramble Sweep | Physical (earth tint) | Vines lash from the ground | Thorned vine whip (ribbon with spikes) | Thorn burst | none | Spline-growth tendril |
| Stone Eruption | Earth | Ground cracks at the cast point | Rock spikes burst up in a ring (instanced model) | Dust + chunk spray | Rubble skirt for the zone | `GroundFissures` + instanced rocks |
| Thornstorm Flurry | Physical | Fast triple trail | Three crescents in quick succession, shrinking | Triple spark | none | Hard ribbon |
| Cleaving Wave | Physical | Slash snap | Ground-hugging crescent wave that carves a groove | Rolling dust | Groove decal | Ribbon + decal |
| Wheeling Blade | Physical | Throw whoosh | Spinning bladed disc with a ring trail, returns | Spark per hit | none | Disc model + ribbon |
| Thornline Eruption | Earth | Ground tremor | Line of thorn spikes erupting in sequence | Splinters | Cracked line 0.4 s | Fault-line ruptures |
| Sundering Arc | Physical | ULT | | | | |

### 5.4 Evolutions and others

| Skill | Element | Target look | Borrow |
|---|---|---|---|
| Deep Current | Water | Ground-hugging flowing ring orbiting the hero, droplets thrown off | Slow-flow ribbon ring |
| Inferno Maelstrom | Fire | A vertical flame vortex around the hero, ember spiral | Helical ribbon + flame flipbook |
| Root Network | Earth (poison) | A web of roots growing across the ground, nodes pulse green | `GroundFissures` network as roots |
| Umbral Tempest | Shadow | A swarm of dark shards homing with violet trails, implode on hit | Ribbon swarm + lensing |

## 6. Mock-ups

`docs/design/23-mockups/` (generated for this spec): an element palette board and concept frames for each ultimate.
They are directional concepts for approval; final frames come from the Blender bakes after approval.
Mock-ups ship with this document.

## 7. Plan after approval (not started)

1. Blender: author the models in 4 (meteor, tornado, crescent, maw) and element models in 5; bake flipbook rows.
2. Port the shader/ribbon techniques into `render/effects` (MIT notice kept); replace shape keys one element at a time.
3. Update `22-skill-vfx.md`, `01-core-rules.md` §25 for the new ultimate ceiling (a rulebook change: needs approval, stated in
   section 4 as 12 draw calls and a 60-100 ms hit-stop), and the gallery tests.
4. Verify each effect in the gallery with a motion capture, and run the render budget check once.

## 8. Decisions needed from the owner

1. Approve the element palettes and silhouettes (section 3).
2. Approve the ultimates (section 4), including that the archer's tornado keeps the buff's gameplay and only changes the look.
3. Approve raising the ultimate render ceiling (4) as a rulebook change.
4. Mage ultimate: Pyre Cataclysm is not assigned to any class record in the data; confirm it is the Mage's ultimate.
