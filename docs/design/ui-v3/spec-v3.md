# HORDEN UI/UX Specification, v3

A polish pass on the v2 storybook interface: real icons in place of monograms, a HUD you can read
in combat at a glance, and the screens brought up to date with what shipped after v2 (classes,
maps, gear, gold, the Armory).

| Field | Value |
| --- | --- |
| Status | Draft for owner review. §4 and §5.4 are built; rows marked _Proposed_ are not. `DECISIONS.md` D-523. |
| Amends | `ui-v2/spec-v2.md` §3.3's iconography row and §5.4. Every other v2 section stands. |
| Defers to | `08-ui-ux.md` for every rule source, data channel, honesty constraint and key binding; `01-core-rules.md` for every number. This spec states no game value. |
| Design system | The owner's HORDEN UI design system (D-606, D-607) now governs the HUD and the type: its tokens are `src/render/models/palette.ts` colours named through `src/ui/root/ui-tokens.ts`, and its fonts are self-hosted Noto Sans TC and Cinzel subsets (D-607). Before it, v3 used no design system. |
| Owner layer | L5 `ui` (`src/ui/**`); `tools/icons/` for the icon generator |
| Visual reference | The "HORDEN UI v3" design canvas: in-run HUD, HUD feedback states, icons, Level-up, Pause, Results, Start, Camp. Numbers and effect text on it are placeholders. |

A bare "§n" means a section of this spec; "v2 §n" is `ui-v2/spec-v2.md`; "08 §n" is `08-ui-ux.md`.

---

## §1 Review of the shipped v2 interface

v2's structure holds: the one-dock HUD, the Camp hub with tabs, the build inspector in Pause, the
step rail on Results. What still reads as a prototype is the surface.

| #   | Finding | Evidence on `dev` before v3 | Addressed in |
| --- | --- | --- | --- |
| V1  | Ability art is two letters | `monogram()` in the HUD slots, level-up cards, Pause rows, Laboratory and Results picks | §4 |
| V2  | The dock is wide and tall | 62% of the width, three stacked rows plus slot names under the slots; it covers the playfield where enemies approach from below | §5.4 |
| V3  | The numbers that matter are small | Health is 13px text beside a label, the timer 22px, with the same weight as the shield and XP | §5.4 |
| V4  | Status chips are words only | `BURN ×2` is plain text with no shape or colour cue at a glance | §5.4 H13 |
| V5  | The docs trail the code | v2 omits the Armory and Tree tabs, the gold chip, the classes, the map choice and the Loot panel; it still calls F2 unshipped | §5.2, §9 |

## §2 Principles

v2 §2's six principles stand. v3 adds two:

7. **Silhouette first.** Anything the player must recognise mid-fight (an ability, a status, a
   currency) has a shape, not just a word or a colour. The word stays beside it (principle 5).
8. **One big number per glance.** Each HUD cluster has a single dominant number: health in the
   dock, the timer top-right. Everything else in that cluster is set smaller.

## §3 Foundations: changes from v2

Colours, type, space, edges and elevation are v2 §3's, with these additions.

| Change | Value | Why |
| --- | --- | --- |
| Element tokens | `--hz-el-fire`, `--hz-el-water`, `--hz-el-lightning`, `--hz-el-shadow`, from `palette.ts`'s `fire`, `water`, `lightning`, `shadow` | Status icon tiles (H13). Used only behind an icon, never behind text. |
| `--hz-essence` | The accent token (`aqua_fin`) | The Essence chip's icon tile, so Essence and gold differ by colour and by shape |
| `--hz-ink-outline` | A 2px ink outline as a `text-shadow` | Cream numerals over an icon (the ultimate's seconds) |
| HUD type | Health number Silkscreen 22px; timer Silkscreen 32px | Principle 8 |
| Iconography | §4 replaces v2 §3.3's row | V1 |

## §4 Icons

### 4.1 Sources

| Set | Used for | Licence | Version |
| --- | --- | --- | --- |
| [game-icons.net](https://game-icons.net) by Lorc, Delapouite and contributors | Every content `iconId` (abilities, evolutions, upgrades, permanent upgrades, round events), the six status kinds, the gear slots | CC BY 3.0: attribution required | `@iconify-json/game-icons` 1.2.4 |
| [Pixelarticons](https://pixelarticons.com) free set by Gerrit Halfmann | Interface glyphs: heart, shield, clock, coins, essence, skull, map pin, lock, pause, play, settings, trophy, backpack, chart | MIT | `pixelarticons` 2.4.2 |

Both ship as SVG path data inside `src/ui/root/kit/icons/icon-data.ts`; neither package is a
dependency, nothing is fetched at runtime, and no raster file is added (v2 README "No raster
assets"). The game-icons silhouettes are smooth vector, not pixel art: a trial at 24×24 lost the
shapes, so they stay vector inside the square pixel frames, and the Pixelarticons glyphs carry the
pixel grid. The attribution line sits at the foot of the Settings panel in both locales, and the
full notices are `src/ui/root/kit/icons/NOTICE.md`.

### 4.2 Resolution rules

1. A view resolves an icon from the record's own `iconId`. The HUD slots and Pause rows use
   `AbilityDef.iconId`. A level-up card uses `UpgradeDef.iconId` when it has a drawn icon, else the
   icon of the ability the upgrade grants or levels (`firstDrawnIcon`). The Laboratory uses
   `MetaUpgradeDef.iconId`. Status chips use `status_<StatusKind>`.
2. An id with no drawn icon renders the v2 monogram of the display name. It never renders blank or
   a stand-in icon, so a content gap stays visible (`AGENTS.md` §5).
3. Icons are inline SVG filled with `currentColor`. The colour comes from the surrounding text
   colour, so the stylesheets still name only `--hz-*` tokens.
4. Icons are decorative (`aria-hidden`) wherever a name sits beside them or on the container. An
   icon that stands alone takes `label`.
5. Sizes: 36px in a 56px slot, 46px in the 72px ultimate, 40px on a level-up card, 30px in a Pause
   row, 32px in a Laboratory row, 22px in a Results pick, 14px in a status chip. Glyphs are 12–20px
   on the 24px grid with `shape-rendering: crispEdges`.

### 4.3 Adding or changing an icon

1. Add or change the row in `tools/icons/build-icon-data.mjs` (`GAME_ICONS` keyed by `iconId`, or
   `GLYPHS`).
2. Run it against unpacked copies of the two packages (the command is in the script's header). It
   fails on an unknown icon name.
3. Commit the regenerated `icon-data.ts`. `tests/unit/ui/icons.test.tsx` fails if any shipped
   ability, evolution, permanent upgrade or level-up card lacks a drawn icon.

The current map is the generator's table; the canvas's Icons artboard shows all 31 ability rows.
Each row is a proposal the owner may swap (D-523).

## §5 Screens

Status tags: **Built** is built with tests. **Proposed** is drawn on the canvas only.
**Needs owner** waits on a value or rule this spec may not invent.

### 5.4 In-run HUD (N8) — Superseded

**Superseded by the HORDEN UI design system's HudScreen (`DECISIONS.md` D-606).** The current layout and elements are `08` §6.2, §6.5, §6.8 and §6.10: the wave panel, the HP bar with the Lv/EXP row, the skill bar with the Flash slot, the minimap with the timer pill, and the objective card; run Essence and gold are in the pause menu. The tables below record the v3 build.

The data channels are 08 §6's, unchanged: everything reads the 10 Hz projection or a named event,
and nothing is per-frame (08 §6.3).

**Layout at 1280×720, UI scale 1.**

| Region | Content |
| --- | --- |
| Dock (bottom-centre, 56% wide, min 620px, on the safe margin) | Left column, the vitals: a head row with the heart glyph tile, the health number `hp / hpMax` at 22px (H1), the shield tag (glyph and `Shield +n`) when shield is above 0, then the dash pips (H14) at the row's end; the 20px health bar with its ghost and shield segment; the `Lv n` ink badge with the 10px XP bar and `xp / xpToNext` (H2, `MAX` at the cap). A 3px rule. Right column: four 56px slots (H6) and the 72px ultimate (H7). |
| Above the dock | Status chips (H13) on its top-left edge; the portal prompt (H12) centred. |
| Top-left window | Map-pin glyph and region name (H4), the objective (H5), the wave strip with its Elite tag (H11). |
| Top-right window | Clock glyph and timer at 32px (H3); the Essence chip (H8) and the gold chip (H8g), each an icon tile, a label and a number; the round tag (08 §6.8). |
| Top-centre, 44% wide | The boss bar (H9/H10): skull plate, name, Enraged tag, `Phase n / N` and pips, the 20px bar. The round banner under it. |
| Right edge, 30% down | Loot toasts (08 §16.4). |

**Element changes from v2.**

| # | v3 presentation | Status |
| --- | --- | --- |
| H1 | The number leads at 22px, and the word "Health" moves to the accessible name only, so the heart glyph carries the meaning visually. Shield is a cyan tag with a glyph, separate from the bar's segment. | Built |
| H2 | An ink `Lv n` badge, then a thin bar. The XP text is 11px. | Built |
| H3 | 32px with a clock glyph; the word "Time" is accessible-only. | Built |
| H6 | The icon (§4) at 36px; the level badge stays; the ink conic sweep stays. No name under the slot; the name is the slot's `aria-label`. **No seconds on slots**: interval abilities would flicker a number every heartbeat. | Built |
| H7 | The keycap moves onto the slot's top-left corner. While cooling, whole seconds left (rounded up) in cream with an ink outline; `Ready` under the slot when ready, with v2's gold ring and one shine. | Built |
| H8, H8g | Icon chips: the essence glyph on the accent tile, the coins glyph on the coin tile. The labels stay. | Built |
| H9 | A skull plate before the name; the bar is 20px. | Built |
| H13 | A 14px status icon on a tile in the kind's element colour (Burn fire, Slow and Freeze water, Shock lightning, Poison go, Vulnerability shadow), then the word and `×n`. | Built |
| H14 | Pips are diamonds; the class dash-style icon and the `Dash` label stay. | Built |

**Feedback states** (the canvas's "HUD feedback states" artboard):

| State | Presentation | Status |
| --- | --- | --- |
| Health loss | The ghost segment trails the fill (v2 §7) | Built (v2) |
| Hurt flash | One danger-outline flash on the dock when HP drops | Proposed: the projection publishes on HP-band edges and the heartbeat, so a per-hit flash would need an event subscription (08 §6.1) |
| Low health (F7) | A danger outline pulsing on the health bar and a warning vignette, both static with reduced motion | Needs owner: a new `R-*` threshold (v2 §5.4 note 6, D-441) |
| Level reached | The XP bar flashes gold before Level-up opens | Proposed: Level-up opens on the same edge, so the flash would need a short hold before it, which no rule gives |
| Ultimate ready | Gold, ring, one shine, `Ready` | Built |
| Boss phase change | The bar dims and reads `Phase n` (08 §6.6) | Built (v2) |

**Reduced motion and high contrast**: v2 §7 and §8 unchanged. The high-contrast sweep pattern
applies to the icon slots as it did to the monogram slots.

### 5.5 Level-up (N9) — Built in part

Built: the card's icon box is 56px and draws the card's icon (§4.2 rule 1).
Proposed (canvas): a rarity-coloured header band (Common sand, Rare blue with the v2 double border,
Legendary gold) and a level-change tag (`LV 2 → 3`, `NEW`, `EVOLVE`) beside the name.

### 5.6 Pause (N10) — Built in part

Built: each active row in the Build tab leads with a 40px icon tile.
Proposed (canvas): the ultimate as its own row; Run-so-far's four cells (kills, dealt, taken, wave)
under the build on one tab.

### 5.7 Run results (N12) — Built in part

Built: the picks recap draws icons. Proposed (canvas): the shipped Loot panel as its own window
between Essence and Unlocked, with a rarity tile and an item icon per row, and a `Gold` total.

### 5.1 Start (N-1) — Proposed

The v2 layout with a 96px wordmark and a gold offset shadow, a play glyph on the Play button and
three creature silhouettes in the flat-ground placeholder for F8. No behaviour change.

### 5.2 Camp (N1–N3) — Proposed, amended by the gap pass

**Superseded by the HORDEN UI design system's CampScreen (`DECISIONS.md` D-608); `08` §5 is current.**

The shipped content drawn: the tabs including Armory (and the Tree tab, shipped in B5 after the
canvas was drawn), the Essence and gold chips with icons, each creature chip with its class tag
(`MAGE`, `ARCHER`, `WARRIOR`; the chips already show class pictures, D-517), and the details window
showing the basic attack, ultimate, dash style and weapon type with icons. The launch bar adds the
shipped `MAP` segmented control before Mode and Difficulty.

#### 5.2 amendments (gap pass)

Top bar (all hub tabs): six tabs CAMP · COLLECTION · ARMORY · SKILL TREE · STATISTICS · SETTINGS (the Laboratory is retired, `01` R-15.15, `DECISIONS.md` D-576) at Silkscreen 11px, 9px side padding, the active tab gold with 3px ink side rules and `aria-current="page"`. Q and E keycaps flank the tab strip (they cycle tabs, `08` §16.1). Wordmark 18px. Then the Essence chip (accent tile and the essence glyph), the gold chip (gold tile and the coins glyph) and the language menu. At UI scale above 1 the tab strip scrolls horizontally and keeps the active tab in view; it never wraps or truncates a label.

Details window: under the name row, `<Class> — <roleLine>` from the class record (`08` §16.4).

The launch bar is two rows. Row 1: Map, Mode, Difficulty, Route, Begin run. Row 2, under a dashed rule: the label CHALLENGE · OPTIONAL, LAID OVER EITHER MODE, a wrapping radio-chip group (None, then each `ChallengeDef.displayName` in registry order; the selected chip ink-filled) and the chosen challenge's description in Lora italic under it. A segmented control does not fit seven options at 1280px; the chip group keeps the radiogroup semantics and keyboard model of the shipped control (`challenge-group`).

### 5.3 Hub tabs (N4–N7, `08` §16.2–16.3) — Proposed, built in the gap pass

All tabs: the §5.2 top bar, the sun-warm ground with a grass band, C1 windows with the sand title strip and a right-aligned caption.

| Tab | Layout | States drawn |
| --- | --- | --- |
| Collection (N4) | Left window "Characters": progress bar n / N characters, 3-column grid of large C11 chips (portrait, name, class tag, Unlocked/Locked tag; a locked chip shows the lock glyph and its requirementText), a C16 Later shelf "Bestiary — not in this phase". Right: Camp's details window, captioned READ-ONLY, with no launch bar. | selected, unlocked, locked |
| Laboratory (N5) — **retired** (R-15.15, D-576), kept as the drawn record | Centred window "Upgrade Laboratory", caption PERMANENT · HUB ONLY. Row: 52px icon slot (`MetaUpgradeDef.iconId`), name and next-delta line, level pips with Lv L / max, cost (essence tile and number, right-aligned), 250px action button. The first purchasable row gets a pale-gold row tint and the one gold Purchase with Enter. | purchasable, Max level, Insufficient Essence — need N, Effect capped badge, purchase toast |
| Armory (`08` §16.2) | Header row: Class segmented and ←/→; materials bar right (Gold, Ember Shards as a teal diamond, Aether Cores as a magenta round chip: shapes, not glyph characters). Three windows: Equipped (paper doll, 2-column slot list: 56px rarity-tiled slot, slot word, item name, rarity mark; empty slots dashed at 60%); Inventory (n / `INVENTORY_CAPACITY` in the caption; Slot filter button, Rarity chip filter All ◇ ◆ ✦ ★; 6-column grid of 56px rarity tiles with a +level badge; another class's item at 70% with a corner class letter); Item card (header band in the rarity colour with ink text at 18px bold or larger, icon tile, `<mark> <Rarity> · <Slot> · +n`; tags for class and rerolls made; Implicit row; Affix rows as a radiogroup, each current → next with next greyed; the selected affix outlined and named on the Reroll button; actions Equip (gold), Upgrade with cost, Reroll with cost, Salvage (danger) with refund). | selected slot, selected item, selected affix, the five disabled labels (Need N more X, Max level, Unequip to salvage, only, Inventory full) |
| Skill Tree (`08` §16.3) | Header: Class segmented and ←/→, Points n / `TREE_POINTS_MAX` chip, Reset tree with the refund. Graph window (836px): the tree at its layout coordinates scaled to fit, start node a gold diamond, branch names in 11px label caps near each spoke. Node shapes by kind: bud 12px square, bloom 20px ringed circle, heartwood 30px hexagon. Node styles by state (shape fill and stroke, never colour alone): allocated = ink fill with a gold core; available = cream fill with a dashed ink stroke and an ink core; locked = sand fill, grey stroke, 75% opacity. Links: allocated 5px ink, frontier 2px dashed ink, locked 2px grey. Selected node: gold disc with an ink ring behind it. Legend strip under the graph. Right: node card (name, kind tag, state tag, Entries in stat units, Price with essence tile, gold Allocate with Enter, disabled-reason labels). A heartwood card adds the rule text, then its drawback on its own line. | allocated / available / locked, selected, three disabled reasons |
| Statistics (N6) | Window "Statistics", caption PROFILE · THIS DEVICE, 3×3 grid of C12 cells: 40px glyph tile, label and a Silkscreen 26px value, exactly the nine `08` §4.4 fields. | populated; a fresh profile shows 0 and 00:00:00, never blanks |
| Settings (N7; same panel as N11) | One window, caption SAVED ON THIS DEVICE. Left: section nav (Controls, Display, Accessibility; current one gold), then the C16 Later shelf with the seven exact "— not in this phase" strings. Right: grouped rows (label and help text left, control right). Rows whose value is session-only (`08` Deferred 12: invert-Y, UI scale) carry a SESSION ONLY tag. Footer: the icon credit line. In-run (N11) the same panel opens over Pause and Difficulty reads "set at run start". | toggles on/off, session-only tags |

### 5.8 Flow and dialog states — Proposed, built in the gap pass

| State | Presentation |
| --- | --- |
| Boot · loading (N0 B) | The Start BEGIN window body swaps in place: "Loading content…" and a green progress bar; `role="status"`. |
| Boot · failed (N0 C) | Same window, title strip in `ember_body`; "The game could not start" / "The content did not load."; Retry (gold, Enter) and Back (Esc); `role="alert"`. |
| Round-end choice (`08` §7.8) | The Level-up overlay with the header "Round N cleared — choose a reward" in gold outlined caps and no prompt line; the three cards keep the §5.5 rarity band and level tag. |
| Results · guest (T6) | Unlock card tagged EARNED, NOT KEPT YET (dashed); the C4 notice with an 8px ink left edge; the C3 rank line; a gold Keep progress? button; then Saving… → Progress kept. |
| Confirm (C14) | Scrim; dialog with an `ember_body` title strip; focus opens on the safe choice (Keep item / Keep tree); the destructive action is the danger button. Salvage (Epic, Ultimate) and Reset tree use it. |
| Toasts and notices (C13) | Cream window with a 10px state bar: green for success, the rarity colour for loot ("✦ Epic gear", drawn by the HUD loot toast), danger for a refusal (`role="alert"`, e.g. "The change could not be saved. Nothing was spent."). A failed Retry uses the one-line ink notice class (`08` §8.5). |

## §6 Accessibility

v2 §8 stands. Added by v3:

- Visual-only labels ("Health", "Time") stay in the DOM as accessible text, so a screen reader
  and the tests read the same words.
- Every icon is either decorative beside text or labelled. No meaning rests on an icon alone or on
  a colour alone: status tiles pair colour, shape and word.
- Status tile colours sit behind an icon only, so the 4.5:1 text contrast rule is untouched.

## §7 Open questions for the owner

1. **F7 low-health threshold:** the `R-*` value, or keep F7 deferred.
2. **Hurt and level flashes:** worth an event subscription in the HUD (08 §6.1 allows events), or
   leave them out.
3. **Icon picks:** the 67 rows in `tools/icons/build-icon-data.mjs`. Swap any by name.
4. **Credits surface:** the Settings footer line meets CC BY's "reasonable manner"; a credits
   screen is the alternative.
5. **Proposed screens (§5.1, §5.2, the rest of §5.5–§5.7):** which to build next.
6. **Challenge control at 1280px:** the two-row launch bar with a wrapping chip group (§5.2), or a dropdown. The canvas draws the chip group.

## §8 Engineering record

| Piece | Where |
| --- | --- |
| Icon components | `src/ui/root/kit/icons/game-icon.tsx` (`GameIcon`, `Glyph`, `hasGameIcon`, `firstDrawnIcon`), exported from `ui/root/kit` |
| Icon data | `src/ui/root/kit/icons/icon-data.ts`, generated by `tools/icons/build-icon-data.mjs`; notices in `NOTICE.md` beside it |
| HUD | `src/ui/hud/hud.tsx` (dock columns, chips), `ability-bar.tsx` and `ability-view.ts` (`iconId`, `secondsText`), `run-extras.tsx` (glyphs, status icons), `hud-css.ts` |
| Tokens | `src/ui/root/ui-tokens.ts` (`el-*`, `--hz-essence`, `--hz-ink-outline`) |
| Screens | `level-up-overlay.tsx` and `upgrade-copy.ts` (`iconId`), `pause-menu.tsx` and `pause-view.ts`, `results-screen.tsx` and `results-view.ts`, `laboratory.tsx`, `settings-panel.tsx` (credits) |
| Tests | `tests/unit/ui/icons.test.tsx` (coverage, fallback, notices); `tests/unit/ui/hud-dock.test.tsx` (v3 dock order, icons, ultimate seconds); `tests/browser/ui-v2-hud.spec.ts` (56% dock, no slot names, 1024×600 fit) |

## §9 Amendments made with this spec

- `08` header: damage numbers are built; the off switch is not. §2.4's rationale names the missing
  setting, not a missing render path. §6.2 H6 note: icons, monogram fallback, no drawn name. §6.5:
  the v3 dock and the gold chip.
- `ui-v2/spec-v2.md`: status row; §5.2 shipped-content note; §5.4 superseded note; §5.5 note 4 and
  §5.6 note 3 marked built. `ui-v2/README.md`: the v3 pointer, icons, the shipped-where list.
- `09` §2.4: `EffectsRoot` is built (damage numbers, skill effects, loot); post-processing is not.
- `15` §13.1 branch table: B2, B4, B5 and B6 built.
- `DESIGN-CHARTER.md` P4 line: what is built and what is not.
- `DECISIONS.md` D-523.
