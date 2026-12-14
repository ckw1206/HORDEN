# 23 — Skill visual redesign (v2): spec for approval

**Status:** PROPOSAL, revised to the owner's quality standard. No game code changes until approved.
A working prototype exists (section 8) and proves the pipeline at gameplay scale.
**Scope:** every effect a skill plays when cast: cast, projectile, impact, linger. All 25 skills, the 3 ultimates and
the Verdant Maw summon. Monster status looks are out of scope. Current models and sprites are not reused as a base.
**Supersedes the look (not the data shape) of** `22-skill-vfx.md`. Event bindings, caps and the registry shape stay.
**Reference repo:** `github.com/achrefelouafi/LinearAbiltyCastingThreeJS`, **MIT licence** (GitHub API).

## 1. The standard (owner, mandatory)

Every effect is built from layers, not one primitive:

1. **Core layer:** a high-energy, HDR hot centre.
2. **Flow / shell layer:** a procedural shell with UV-scrolled noise eroded through a colour ramp.
3. **Environment / physical layer:** ground marks, debris and particles that interact with the world.
4. **Custom shaders** with physical colour ramps, **depth-based soft intersections** (nothing clips geometry), and a
   dedicated **screen-space distortion** pass.
5. **Hybrid pipeline (owner ruling, replaces the old "no textures" rule):**
   a. Baked Blender flipbooks and textures for organic, non-repeating shapes: smoke plumes, fluid splashes, shatter
      masks, magic-circle decals.
   b. Procedural shaders and geometry for ribbons, trails, distortion, core glows, Fresnel shells and physics-driven
      debris and particles.
   c. Both go through the same **3-stop ramp (Rim / Body / Hot Core)**, the same **soft-depth** fade and the same **HDR
      bloom**. A baked texture's greyscale feeds the ramp; it is never drawn as a raw unlit PNG.
6. **Stability:** strict object pooling, a fixed light budget, shader pre-compile before the first visible frame,
   explicit disposal of every geometry, material and render target.

## 2. How the standard fits a horde game (refinements and divergences)

| Standard says | Horde-scale refinement | Why |
|---|---|---|
| Dedicated distortion pass | One shared full-screen post pass for the whole game, dormant (zero cost) unless a skill sets a distortion uniform. Normal skills get a small ring; ultimates get a shockwave plus heat haze. | A pass per effect would cost a full-screen read each; one shared pass is constant cost |
| Soft depth intersection | One shared depth pre-pass of the opaque scene (ground, props, characters), sampled by every translucent effect. Mobile/low tier falls back to a constant fade. | 1 extra opaque render, then free per effect |
| GPU-instanced particles | One instanced draw per particle kind **per effect type**, all instances of that type across the screen batched; ballistic motion computed in the vertex shader from `age + seed` (no CPU per-particle update). | 30 Fireballs = 1 draw call, not 30 |
| Fixed light budget | **Zero dynamic point lights for normal skills.** Ground "fake light" uniforms (up to 4 glow centres) feed the ground shader. Ultimates may use 1 pooled point light. | Point lights multiply shading cost across a horde scene |
| Shader pre-compile | All effect programs are compiled in the loading screen with `renderer.compile`, so no first-cast hitch. | Prototype: 21-27 programs, compiled before frame 0 |
| Baked vs procedural | Baked flipbooks are kept for the **fireball/explosion plume, smoke, mist and (later) shatter masks and magic circles**; every ribbon, trail, shell, ring, ember, shard and debris piece is procedural. | A volumetric plume costs ~0 per frame baked, and Blender Cycles looks better than a few noise taps |
| Real 3D models | Hero models (meteor rock, tornado funnel, crescent, maw) are built in Blender (<= 600 tris) and shaded by the same ramps. Prototype uses a displaced icosphere in place of the Blender rock; see section 9, risk 1. | Silhouette quality; models are one instanced draw each |
| Per-skill uniqueness | Each skill keeps a unique **silhouette** (rail, cone, ring, spiral, spikes, helix) and the element's ramp; layers are shared code, not copy-paste. | Anti "recoloured spinning torus" |

Budget (peak combat): normal skills <= 6 draw calls each at most, **all instances of one type batched**; total added
VFX draw calls <= 45 desktop, <= 20 mobile; ultimate <= 12 draw calls, one shockwave pass, one optional pooled light.
These are the `VFX_SKILL_*` rulebook values plus an ultimate ceiling that needs approval (question 3).

## 3. Shared building blocks (written once, used by every skill)

| Block | What it is | Used for |
|---|---|---|
| `ramp3` shader chunk | 3-stop colour ramp (Rim / Body / Hot Core) per element + HDR hot gain | every effect |
| `softDepth` chunk | opaque depth pre-pass sample, fade within N metres of a surface | shells, fire, mist, rings |
| Flow shell | cone/cylinder/sphere mesh + fbm noise scrolled along a path, eroded by age, through the ramp, Fresnel edge | trails, wakes, pillars, shields |
| Ribbon strip | one preallocated strip positioned in the vertex shader | beams, bolts, whips, chain arcs |
| Instanced debris | `InstancedBufferGeometry`, ballistic + bounce + spin from `age, seed` in the vertex shader | shards, rocks, arrows, thorns |
| Instanced motes | billboard quads with SDF glow, drag and drift in the vertex shader | embers, sparks, frost, spores |
| Ground SDF quads | decals drawn as signed-distance shapes plus voronoi cracks | runes, rings, scorch, frost, roots |
| Flipbook player | baked 8 x 8 atlas row, frame blend, greyscale through the ramp, soft depth | plumes, smoke, mist, splashes |
| Post pass | bloom (HDR, threshold) + shockwave ring + heat haze, idle fast path | ultimates, big impacts |
| Pool + disposal | pooled effect instances, `dispose()` on every geometry/material/RT | all |

## 4. Element ramps (Rim / Body / Hot Core) and silhouette families

| Element | Rim | Body | Hot core | Silhouette family | Motion verb |
|---|---|---|---|---|---|
| Fire | `#1a0603` | `#ff4a0a` | `#fff0a0` (HDR) | flame tongues, seamed rock, wake | lick up, heat, flicker |
| Water | `#06285a` | `#2fa0e8` | `#e6faff` | crescents, spears, crowns, rings | flow, curl, splash |
| Lightning | `#1e1250` | `#7b5cff` | `#ffffff` | forked filaments, spark star | strike, gutter, re-strike |
| Earth | `#2e2214` | `#8a6a3c` | `#d9c28a` | spikes, slabs, root web, fissures | heave, shatter, settle |
| Shadow | `#0b0614` | `#4b2a7a` | `#c78bff` | wisps, hooks, lensing voids | drag, implode, bleed |
| Physical | `#2a2f3a` | `#cfd6e2` | `#ffffff` | hard crescents, impact star, dust | cut, whip, thud |
| Poison | `#16300e` | `#6fcf3a` | `#e4ff8a` | tendrils, spore bubbles | ooze, creep, pop |
| Wind | `#2d5a52` | `#8fe3d0` | `#f2fffb` | helical bands, funnel, streaks | spiral, shear |
| Arcane | `#2a1060` | `#b05cff` | `#fde7ff` | runic rings, orbiting shards | pulse, orbit, snap |

(Ice, used by Frost Shard and Glacial Bloom, is Water's cold variant: rim `#05204d`, body `#1a8cff`, core `#e6ffff`. Star, used by the Star Fall event's falling star (D-712), is the palette's gold: rim `#4a2f0c`, body `#ffd45e`, core `#fff6ee`.)

## 5. Ultimates (R key), layer by layer

Beat grammar: anticipation -> cast/travel -> **hold (50-100 ms) and impact punch** -> payload -> cooling aftermath.
Reduced-motion: no shake, no distortion, shorter fades.

### 5.1 Mage: Pyre Cataclysm (Fire) — meteor from the sky (prototype built)
| Layer | Build | Technique |
|---|---|---|
| Anticipation (env) | Ground rune: SDF rings, 12 ticks, rotating triangle, inner flower; fades in 0.5 s; sky dims 35% by the grade | ground SDF quad, rune later baked in Blender (flipbook rule 5a) |
| Core | Cratered rock (Blender model in production; prototype: displaced icosphere), **ridged-noise lava seams that widen as it falls**, hard facets, Fresnel ember rim | seam ramp driven by `uHeat` (reference `MeteorMaterial`) |
| Flow shell | Wake: tapered cone, fbm scrolled along the path, eroded toward the tail, Fresnel + soft depth | procedural flow shell |
| Impact core | HDR flash sphere (0.3 s) | procedural |
| Impact plume | Fireball billboard from the **baked Blender explosion flipbook**, greyscale -> fire ramp, soft depth | hybrid 5a + 5c |
| Pillar | Open cylinder, fbm scrolling upward, eroded by age | procedural flow shell |
| Environment | Expanding ground shock ring (SDF + noise), **molten crack network** (voronoi edges, cools orange -> dark over ~4 s), soot disc | ground SDF quads |
| Particles | 44-72 ballistic rock chunks (bounce, spin, cool from glowing to basalt), 420 embers drifting up | instanced vertex-shader motion |
| Distortion | Shockwave ring + heat-haze column, hit-stop 60-100 ms, camera shake | shared post pass |
| Light | Floor glow uniform (0.8 on approach, 5 at impact decaying) | no dynamic light |
| Draw calls (prototype) | rock, wake, fireball, pillar, flash, rune, shock ring, scorch, debris, embers = 10 | within the proposed 12 |

### 5.2 Archer: Quickening Gale (Wind) — tornado to the sky
Anticipation: leaves and arrows spiral inward, wind rune ring (ground SDF). Core: bright inner funnel column (HDR,
narrow). Flow shell: **two counter-rotating tapered funnel shells (8-12 m), fbm scrolled helically through the Wind ramp,
Fresnel, soft depth, thinner near the camera line so the archer stays visible**. Baked: dust skirt flipbook at the base
and the cloud noise tile. Particles: 24-40 instanced leaves and arrows orbiting at different heights (vertex shader).
Environment: swirling ground dust ring SDF. Distortion: gentle heat-haze style shear around the funnel. Aftermath:
thins top-down, final gust ring. Gameplay unchanged (visual only).

### 5.3 Warrior: Sundering Arc (Physical, cone)
Anticipation: blade glow, trailing ribbon gathers. Core: white-hot edge of a giant crescent. Flow shell: crescent
ribbon with scrolled noise and Fresnel, two layered rims. Environment: **fissure network along the cone** (voronoi
cracks, glow then dim seam, 1.2 s linger), thrown rock slabs (instanced). Baked: dust plume flipbook along the cone.
Distortion: forward shockwave pulse. Particles: sparks and chips.

### 5.4 Verdant Maw (Earth summon)
Seed crack decal (ground SDF), vine tendril ribbons creeping outward, **maw plant model** (Blender: two separate jaw halves,
each a thick shell with its own teeth and a dark hollow inside, hinged at the back; one merged mesh, one draw call, its
open-wide-then-bite poses driven by the timeline in the vertex shader, the whole maw tilted up and turned toward the
camera so the gameplay view looks into the mouth), pollen ring (baked mist flipbook through the Poison ramp), idle sway, leaf puff on death.

## 6. Normal skills (each is layered: core + flow shell + environment + particles)

Common rule: one unique silhouette, 2-3 layers on the projectile, a punchy hit (HDR flash + one shell + particle burst +
ground mark), and the element's ramp.

### 6.1 Mage
| Skill | Core | Flow / shell | Environment | Particles | Baked piece | Distortion |
|---|---|---|---|---|---|---|
| Ember Mote | hot flame-bud | teardrop flame shell, flicker | scorch speck | embers | flame flipbook on hit | none |
| Blaze Pillar (`cinder_bolt`, D-709) | white-hot axis of a flame column | noise-torn flame jet with racing embers | scorch ring | sparks, ember spray | rising flame flare on hit | tiny |
| Frost Shard (**prototype built**) | faceted crystal, Fresnel + sparkle | vapour cone trail | **frost ring**: SDF with 7 crystal spikes, voronoi ice, expands and freezes | spiralling frost motes, 36 shatter shards | mist puffs from the smoke flipbook through the Ice ramp | small ring |
| Voltaic Arc | white filament core | forked ribbon bundle, strike-gutter-restrike | branching electric burn | sparks | none | none |
| Flame Nova | ring of white-hot edge | expanding flame wall (shell) | scorch ring | embers | flame flipbook along the ring | ring |
| Glacial Bloom | ice crystal blades growing | blade shells with Fresnel | frozen disc + breathing mist for the zone | ice glints | mist flipbook | none |
| Creeping Blight | spore core | wriggling tendril ribbon | green puddle, bubble pops | spore bubbles | smoke flipbook (green) | none |

### 6.2 Archer
| Skill | Core | Flow / shell | Environment | Particles | Baked | Distortion |
|---|---|---|---|---|---|---|
| Swiftshot | bright arrow tip | thin air-ripple streak | chip marks | sparks | none | small ripple |
| Umbral Darts | dark core, violet rim | ribbon fan trails | void pool | wisps | smoke flipbook (dark) | implode lens |
| Tide Lance | water spear core | flowing crest ribbon | splash crown, wet ring | droplets | splash flipbook | none |
| Skyfall Volley | arrow glints | trails per arrow | decals + dust per arrow | instanced arrows | dust flipbook | none |

### 6.3 Warrior
| Skill | Core | Flow / shell | Environment | Particles | Baked | Distortion |
|---|---|---|---|---|---|---|
| Cleave | white edge | hard crescent ribbon | chip marks | sparks | none | none |
| Bramble Sweep | thorn core | thorned vine ribbon | thorn burst | leaves | none | none |
| Stone Eruption | rock spikes | dust shell | cracks + rubble | chunks | dust flipbook | none |
| Thornstorm Flurry | triple white edge | three crescents | none | sparks | none | none |
| Cleaving Wave | edge | ground-hugging crescent | groove decal | dust | dust flipbook | none |
| Wheeling Blade | disc core | ring trail | none | sparks | none | none |
| Thornline Eruption | spike cores | line of dust shells | fault-line crack | splinters | dust flipbook | none |

### 6.4 Evolutions
Deep Current (water ring orbit, droplets, soft-depth ground ring), Inferno Maelstrom (flame vortex shell + helix
ribbons + embers), Root Network (voronoi root web decal that pulses, tendril ribbons), Umbral Tempest (homing shard
swarm with violet rim trails and lensing).

## 7. Pipeline and plan after approval (not started)

1. Blender (`blender-image-to-3d`, Blender 5.3 on this PC): build the 4 ultimate models and element models; bake the
   flipbook rows (plume, smoke, mist, splash, shatter, rune) and a vertex-animation for the maw.
2. Land shared blocks (section 3) in `render/effects`, port ribbons/flow shell from the reference (MIT notice).
3. One element at a time, replace shape keys, with pooling, `renderer.compile` at load, `dispose()`.
4. Gallery lab capture per skill; render-budget check once.
5. Update `22-skill-vfx.md` and `01-core-rules.md` §25 for the ultimate ceiling (needs approval).

## 8. Prototype evidence (this change)

`tools/vfx-proto/` (three.js, Vite page, no game code touched): a real renderer with a depth pre-pass, soft-depth
shells, HDR bloom, distortion post, instanced debris/embers and the baked flipbook through the ramp.
Frames in `docs/design/23-mockups/prototype/`: meteor `meteor-0_3` (rune), `meteor-1_3` (falling), `meteor-1_5` (impact),
`meteor-1_7`, `meteor-2_8` (cracks and embers); frost shard `frost-0_45` (flight), `frost-0_95`, `frost-1_2` (frost ring
and shatter). Captured on the PC GPU (Edge, d3d11) at 1280 x 720; command: `node tools/vfx-proto/capture.mjs meteor
0.3,1.0,1.3,1.5,1.7,2.8` with the dev server on port 5193.

In-game frames of the staged meteor: `docs/design/23-mockups/ingame/` (capture: `node tools/vfx/capture-ultimate.mjs 5195`, dev server on port 5195).

## 9. Honest risks (what the prototype does not prove)

1. The meteor rock is a displaced sphere; it reads as a glowing ball. The Blender-modelled cratered rock is the biggest
   remaining quality step, along with a dark smoke layer behind the fire.
2. Prototype frame times were not measured (single effect, one GPU). The 12-draw ultimate and 45-draw combat ceilings
   need a horde-scale measurement before they become rules.
3. The baked flipbook is the existing 8-frame, 256 px atlas; a higher-quality bake (more frames, larger cells) is part of
   step 1 of the plan.

## 10. Questions for the owner

1. Approve the layer architecture and the divergences in section 2 (shared distortion pass, zero point lights for normal skills, batching)?
2. Approve the three ultimate designs and the Verdant Maw summon look (section 5)? Mage = Pyre Cataclysm: confirm (it is not assigned to a class in the data).
3. Approve raising the ultimate render ceiling to 12 draw calls, one shockwave pass and one pooled light (a rulebook change)?
4. Is the prototype direction right (colours, darkened sky during the ultimate, distortion strength), or should the meteor read less realistic / more stylised?
5. Mobile / low tier: keep a reduced fallback (no depth pass, no distortion), or not support it?
6. Blender models: OK to start with the four ultimate models first, then normal skills by hero?
