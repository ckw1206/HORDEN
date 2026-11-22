# HORDEN UI/UX Specification, v2

A cozy storybook interface for a horde-survivor: components, screens, interaction and the features
worth building next.

This file is the Markdown transcription of the original v2 design canvas (an HTML export, removed
from the repository; it is in git history). Every section §1–§11 of the canvas is reproduced here.
Mockups are described in prose under a **Mockup** heading. Section
numbers (§1–§11), component IDs (C1–C17), feature IDs (F1–F10) and review IDs (R1–R7) are the
spec's own labels and are cited by other files; never renumber them. A bare "§n" in this file
means a section of this spec; a section of `08-ui-ux.md` is written "08 §n".

| Field | Value |
| --- | --- |
| Status | Approved for build; §10 amendments applied to `08-ui-ux.md` (`DECISIONS.md` D-440). **Partly superseded by UI v3** (`../ui-v3/spec-v3.md`, `DECISIONS.md` D-523): §3.3's iconography row and §5.4's HUD layout are v3's; every other section stands. |
| Supersedes | The visual, layout and flow layer of `docs/design/08-ui-ux.md`. Every rule source, number source and honesty constraint in 08 stands unless §10 lists an amendment. |
| Owner layer | L5 `ui` (screens, HUD, overlays); L6 `app` (`app/shell`) for screen-flow changes in §5.0 |
| Reads | `src/ui/**`, `render/models/palette.ts`, `content/**` on `dev` |

**Placeholders, not values.** Creature portraits (flat swatches), ability icons (two-letter
monograms; replaced by open-source icons in UI v3 §4), every em-dash stat and every illustrative number in the mockups (costs, kills, Essence,
times, levels, the content version) are placeholders. All values come from content and the
projection; this spec states no game numbers. Numbers come from `01-core-rules.md` by rule ID.

**Artboard.** Screen mockups are drawn on a 16:9 artboard 1000 units wide in `cqw` units
(1cqw ≈ 10px at 1000px, 12.8px at 1280px), so proportions are exact and absolute px values scale.
Implement at a 1280×720 base, scaled by the UI-scale setting (08 §11). Positions below are given in
cqw on that artboard (100cqw wide, 56.25cqw tall). Only the pixel/parchment windows are the target look.

**Mockup variants.** The original canvas had three toggles ("Tweaks"): `hudLayout` (`dock` | `corners`),
`guestRun` (Results guest path vs profile path) and `lockedCreature` (Camp with a locked creature).
Both sides of each toggle are described below.

---

## §1 Review of today's UI

The architecture is right and stays: view-models built by pure functions, a 10 Hz projection,
commands down and events up, and honest disabled states. What fails is the surface. It reads as a
form-based prototype, not a game.

| #   | Finding                                                    | Evidence                                                                                                                                                        | Addressed in              |
| --- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| R1  | Every screen is a centred button stack                     | `.hz-stack` in `hub-css.ts`: Start, Main Menu and Settings show 3–5 buttons of equal weight with no focal point and no world behind them.                       | §2.1, §5.1, §5.2          |
| R2  | Five screens before the first enemy                        | Start → Boot → Main Menu → Character Select → Mode/Region → Run (08 §2.2).                                                                                      | §5.0 Camp, F1 Quick Run   |
| R3  | "Not in this phase" rows are as loud as live ones          | Eleven disabled surfaces (08 §2.4) at full size next to working controls.                                                                                       | C16 Later shelf           |
| R4  | The HUD tours the screen                                   | Health bottom-left, XP top-centre, abilities bottom-centre, ultimate bottom-right (08 §6.5).                                                                    | §5.4 Dock HUD             |
| R5  | Upgrade cards bury the decision                            | `level-up-overlay.tsx` stacks name, rarity and description; the level change and the real effect have no emphasis.                                             | C10, §5.5                 |
| R6  | Results is one long column                                 | Outcome, a 9-row ledger, kills by tier and the guest notices share one column; _Keep progress?_ is easy to miss.                                               | §5.7                      |
| R7  | No in-run build visibility                                 | The pause build inspector and run stats ship disabled (08 §8.1, P2 amendment).                                                                                  | F2                        |

---

## §2 Principles

1. **The world is the menu.** Screens are framed windows over a living scene, never blank pages.
   The hub keeps the meadow in view; overlays dim the run but never hide it entirely.
2. **One gold button per view.** A gold fill marks the single primary action. Everything else is
   cream, sand or outline. If two things are gold, one is wrong.
3. **Glance, then read.** Everything you need to survive the next second lives in one dock under
   your eye line. Everything else can wait for the pause.
4. **Honest, but quiet.** Disabled controls keep their exact 08 §2.4 label and stay inert with no
   handler bound. They are grouped onto one shelf and set smaller, never hidden.
5. **Never colour alone.** Every bar shows its number, every rarity has a word, a glyph and a
   border, and every state has a text label (08 §12.1).
6. **Keys on everything.** Each actionable control shows its keycap. The whole game can be played
   from the keyboard without opening a menu with the mouse.

(The review table cites "§2.1" for principle 1.)

---

## §3 Foundations

The in-game language is a _storybook pixel cabin_: parchment windows, carved tan title bars, ink
outlines, square corners and a hard offset shadow. Every colour is an existing token in
`render/models/palette.ts`. The UI keeps naming palette tokens through `ui-tokens.ts` and never uses
literals. Mixes are `color-mix()` of tokens.

### 3.1 Colour roles

The hex column is the palette value at the time of writing, given for recognition only;
`palette.ts` owns the value and UI code never writes a hex literal.

| UI token → palette                    | Hex (reference)              | Role                                            | Rule                                          |
| ------------------------------------- | ---------------------------- | ----------------------------------------------- | --------------------------------------------- |
| `--hz-ink` → ink                      | #2b2140                      | Outlines, text, keycaps, scrim base             | All outlines 3px at 1× UI scale               |
| `--hz-cream` → flower_white           | #fff6ee                      | Window body, secondary buttons                  | Default surface                               |
| `--hz-sand` → path_sand **new**       | #ecd9ab                      | Wells, slots, inputs, the Later shelf           | Recessed areas only                           |
| `--hz-bar` = bark 55% + sand **new**  | `color-mix` of #a9783f, sand | Window title bars                               | Never used for buttons                        |
| `--hz-gold` → flower_gold             | #ffd45e                      | Primary action, ultimate ready, Legendary       | One primary per view                          |
| `--hz-hp` → flower_pink               | #ff8fc2                      | Health fill                                     | Always with a numeric readout                 |
| `--hz-shield` → aqua_body             | #63c9ff                      | Shield segment                                  | Sits after HP, divided by a 2px ink rule      |
| `--hz-xp` → orb_xp                    | #59e0ff                      | XP fill, XP pickups toast                       | —                                             |
| `--hz-go` → grass_mid **new**         | #70cf5c                      | Progress, focus ring in game UI, "kept" states  | Focus is a 3px ring plus a 2px ink outline    |
| `--hz-boss` → boss_main **new**       | #6a52c2                      | Boss bar fill, phase pips                       | —                                             |
| `--hz-danger` → warning **new**       | #ff4a2e                      | Destructive outline, low-HP pulse, off-screen threat | Never a fill behind text                 |

Two further surfaces: the **page ground** is `sun_warm` (#fff1cf, the hub background tint), and the
**scrim** `--hz-scrim` is ink at 55% (§3.3). The only non-palette colours in the whole spec are the
flags in C17: US #b22234 / #ffffff / #3c3b6e and ROC #fe0000 / #000095 / #ffffff.

### 3.2 Type

- **Silkscreen** covers titles, labels, keycaps and every number. It is always set in uppercase
  with +0.12em tracking (0.12–0.14em), at 11 / 13 / 16 / 22 / 32 / 56px. Specimen: "LEVEL UP 8".
- **Pixelify Sans** covers names, effect text and body, at 14 / 16 / 20px, weight 500–600. Effect
  text is never smaller than 16px. Specimen: "Cinder Bolt fires one extra ember."
- **Lora italic** is for flavour, descriptions and one-line notices only. It never carries a number
  or an action. Specimen: "A small fire spirit that burns its foes with embers."
- **zh-Hant** (F9): Silkscreen and Pixelify Sans have no CJK glyphs; Traditional Chinese uses
  _Cubic 11_ (俐方體11號, an open-source pixel CJK font) at ≥14px, with no uppercase and no tracking.
  Silkscreen stays for digits and keycaps.

Fonts are self-hosted OFL files (`DECISIONS.md` D-443).

### 3.3 Space, edges, elevation, scale

| Aspect           | Rule                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Grid             | A 4px base with steps of 4 · 8 · 12 · 16 · 24 · 32 · 48. The HUD safe margin is 24px at 1× and scales with UI scale (08 §11).                                                                                                              |
| Edges            | Square corners everywhere. Outer outline 3px ink. Inner wells have a 2px ink border with an inset shadow of `inset 0 3px 0 rgba(ink,.12)`.                                                                                                  |
| Elevation        | One step only: a hard `4px 4px 0 rgba(ink,.25)` under windows (`.35` over a scrim). Buttons carry an inset bottom lip, `inset 0 -4px 0 rgba(ink,.18)` (primary) or `.12` (secondary), which collapses to 0 when pressed (a 2px drop). |
| Scrim            | `--hz-scrim` (ink 55%) under the Level-up, Pause and Results overlays.                                                                                                                                                                      |
| Iconography      | Pixel icons on a 16px grid, drawn at 32px and scaled 1×/2× with `image-rendering: pixelated`. Resolved through each def's `iconId`. Until art lands, slots show a 2-letter monogram of the name (today's behaviour, made consistent).       |
| Minimum viewport | 1280×720 is designed. At 1024×600 the dock compresses: ability names drop and keycaps stay.                                                                                                                                                |
| Focus            | A 3px `--hz-go` outline at 2px offset, plus the ink border. Never the browser default.                                                                                                                                                     |
| Disabled         | 50% opacity on sand, with the reason as the label.                                                                                                                                                                                         |
| Hit target       | Minimum 44×44px.                                                                                                                                                                                                                           |

---

## §4 Components

There are seventeen components, each shown with its states. C17, the language menu, is specified
with F9 (§9). Names map to `hz-*` classes (§11). The specimens are drawn at 1× UI scale.

### C1 · Window

A title bar (Silkscreen 13px, padding 6/12, bottom border 3px ink, `--hz-bar` fill, optional 26px
close or Back), a cream body with 12px padding, and optional wells. Every screen and overlay is
built from windows. Close is shown only where 08 grants an exit. The Level-up window has no close
(08 §7.4).

**Mockup.** A window titled `PANTRY OF SKILLS` with a close "×" at the right of its bar; the body
holds the Silkscreen line `3 / 8 ABILITIES DISCOVERED` and below it a sand well labelled
"Well · recessed content".

### C2 · Button

Variants: primary (gold, one per view), secondary (cream), destructive (warning outline that opens
a C14 confirm first) and disabled (50%, sand, and its reason as the label). Silkscreen 14px,
padding 12/18, can carry a C4 keycap. Hover tints cream 8% toward sand. Pressed removes the lip and
drops 2px. Minimum height 44px.

**Mockup.** A row of buttons: gold `BEGIN RUN` with an `ENTER` keycap; cream `SETTINGS`; `EXIT RUN`
with a warning-coloured outline; a cream button shown `FOCUSED` with the grass ring; and a disabled
sand button at 50% reading `NO REROLLS`.

### C3 · Icon button and C4 · Keycap

**C3 · Icon button**: 44×44, and it needs an `aria-label`. **C4 · Keycap**: an ink chip with a
cream label and a 2px bark under-lip, Silkscreen 11px. A keycap reads from the binding table
(08 §10.2), so a rebind changes every keycap.

**Mockup.** Three square icon buttons showing `?`, `♪` and `⌂`, then keycaps `1`, `R`, `ESC` and
`SPACE`.

### C5 · Slot

Holds abilities, the ultimate, upgrades and creatures. 56px square, or 72px for the ultimate; sand
fill, 3px ink border. The level badge sits bottom-right. Cooldown is an ink conic sweep of
`cooldownLeft / cooldownMax` (08 §6.2 H6). Ultimate ready adds a gold ring and fill (H7). An empty
slot is a dashed socket and never a fake ability. Focused takes the grass ring.

**Mockup.** Five slots with captions: `CB` with badge `3`, caption READY; `FN` with badge `1` under
a partial ink conic sweep, caption COOLDOWN; `PC` on gold with a gold ring, caption ULT READY; a
dashed empty socket, caption EMPTY; `TL` with the grass focus ring, caption FOCUSED.

### C6 · Bar

Health: 18px, with a shield segment after HP split by a 2px ink rule (H1). XP: 10px, showing full
+ _MAX_ at the cap (H2). Boss: 16px, with phase pips and an Enraged marker (H9, H10). Bars draw no
threshold notches of their own (08 §6.6). Each bar's number is always rendered as text.

**Mockup.** A health bar labelled `HEALTH` reading `84 / 120 · +18` with a pink fill and an aqua
shield segment after it; an XP bar labelled `LV 8` reading `340 / 520 XP`; a boss bar labelled
`ROOTBEAST` reading `PHASE 2 / 3` with lit pips and an `ENRAGED` tag.

### C7 · Tag

Rarity uses three channels (word, glyph and border, 08 §7.2): ◇ Common (2px border), ◆ Rare (3px
double border), ✦ Epic (inset cream ring on sand), ★ Legendary (gold fill). There are also
category tags (ink chip), status chips with stack counts (H13) and state tags. Rarity changes the
accent and never the layout.

**Mockup.** `◇ COMMON`, `◆ RARE`, `✦ EPIC`, `★ LEGENDARY`, a category tag `NEW ABILITY`, a status
chip `BURN ×2`, and a state tag `KEPT ✓` in grass.

### C8 · Segmented and C9 · Toggle and slider

**C8 · Segmented** (mode, difficulty): arrow keys `←`/`→` move between options. **C9 · Toggle and
slider** (settings): toggles always show ON/OFF as text; sliders show their value and step by 5%
on `←`/`→`.

**Mockup.** A segmented control `EASY | NORMAL | HARD` with NORMAL selected; a toggle row "Reduce
motion" reading `ON`; a slider row "UI scale" reading `110%`.

### C10 · Upgrade card

About 25cqw wide. The rarity header carries the hotkey. The icon and name sit with a level line
(_Lv 2 → 3_, _New_ or _Evolve_, 08 §7.1). The effect well is the largest text on the card. **New:**
an owned ability shows a "+Δ" compare row (F3): dashed, Now → Next, free slots, or the ability it
replaces. Then come the italic description and the category tag. Focused: lifts 8px and takes the
grass ring.

**Mockup.** A card whose header reads `1` (hotkey) and `★ LEGENDARY` on gold; an `IM` monogram
icon beside the name "Inferno Maelstrom" with level line `EVOLVE`; an effect well reading "Effect
text from the def, verbatim"; an italic line "Description from UpgradeDef.description"; the
category tag `SPECIAL`.

### C11 · Creature chip

A 2D portrait in the creature's palette (08 §3.2, no canvas), with states selected (gold + ring),
idle, and locked (desaturated, still identifiable, still inspectable, 08 §5.2). Swatches stand in
for portrait art.

**Mockup.** Three chips: `EMBERLING` selected (gold with ring), `AQUAFIN` idle, and `🔒︎ THORNBACK`
locked and desaturated.

### C12 · Stat cell and ledger

Used by Statistics (the nine fields, 08 §4.4) and the Results Essence ledger (R-15.4 order).
Numbers are set in Silkscreen with tabular figures, and a value below zero renders as "—".

**Mockup.** Two stat cells, `BEST SURVIVAL 00:18:42` and `TOTAL KILLS 12,904`, and a ledger with
rows `Kills 42`, `Bosses 30` and a total row `Total ◆ 86`.

### C13 · Notice and toast; C14 · Confirm

**C13 · Notice and toast.** A notice is a one-line, non-modal message (08 §7.5 class), Lora italic
with a 6px left accent. A toast is an ink chip, auto-dismisses after 2.4s and is announced by
`role="status"`. **C14 · Confirm**: the safe option is the primary and holds focus by default.

**Mockup.** A notice "Your character's rank was kept on this device." with a grass left accent; a
toast `✓ UPGRADE PURCHASED · HARDENED VESSEL 3/5`; a confirm window titled `EXIT RUN` with the text
"Abandon this run? Essence earned is kept." and buttons gold `KEEP PLAYING` (focused) and a
warning-outlined `ABANDON`.

### C15 · Tooltip (new)

Appears on hover **or focus** after 300ms, anchored to the side away from the screen edge, and is
never needed to understand an action. It is used for HUD slots in pause and Collection cards.

**Mockup.** A `CB` slot with a tooltip window: "Cinder Bolt" with `LV 3`, the line "Current track
effect text (04 §6)", then `NEXT · LV 4` and "Next-level effect text, verbatim".

### C16 · Later shelf (new)

The one home for 08 §2.4 surfaces on a screen. It is a dashed sand well titled
`LATER · NOT IN THIS PHASE` (shortened to `LATER` where space is tight, as on Start). Each entry is a
`<button disabled>` with no handler, its full exact label as visible text, at 13px and 60% opacity.
The shelf always sits last in focus order. When a service ships, its entry leaves the shelf in the
same change that binds the control.

**Mockup.** A shelf titled `LATER · NOT IN THIS PHASE` holding four entries: "Master volume — not
in this phase", "Music volume — not in this phase", "SFX volume — not in this phase", "Graphics
quality — not in this phase".

### C17 · Language menu

Specified with F9 in §9. Summary: a button with a flag (24×16) and `EN ▾` / `中文 ▾`; the dropdown is
a C1 window titled `LANGUAGE · 語言` whose rows show a flag (30×20), the endonym and ✓ on the
selected row. Locales: `en-US` (US flag) and `zh-Hant-TW` (中華民國 flag). Flags are pure CSS
gradients; production can use small pixel-art flag sprites.

---

## §5 Screens

### 5.0 Navigation graph

Main Menu, Character Select and Mode/Region merge into one **Camp** screen. Collection, Laboratory,
Statistics and Settings become tabs of the hub's top bar, with no Back chain. Boot keeps its
load-gate contract (08 §2.5.3) but renders inside the Start window. From launch to the first enemy
now takes **2 activations** (Play, Begin run), down from 5.

```text
TODAY     START → BOOT → MAIN MENU → CHARACTER → MODE → RUN
PROPOSED  START · BOOT INLINE → CAMP ⇄ COLLECTION · LAB · STATS · SETTINGS
          → RUN ⇄ LEVEL-UP · PAUSE → RESULTS → RETRY ↺ RUN · CAMP
```

The node and edge tables that bind this graph are 08 §2.1 and §2.2, as amended (§10).

### 5.1 Start (N-1) with Boot inline (N0)

**Mockup.** A full 16:9 artboard on a flat grass-over-sun-warm ground, the corner caption
`LIVE SCENE · MEADOW IDLE CAMERA` at top-left marking where the F8 scene goes.

- **Top-right (2.4cqw in):** the C17 language button (flag + `EN ▾`), drawn open: below it the
  dropdown window `LANGUAGE · 語言` with rows "English ✓" (selected) and "繁體中文".
- **Top-left (from 6cqw, 4.5cqw):** the wordmark `HORDEN` (Silkscreen 700, about 84px at 1000px)
  and under it the tagline, string **C2** (08 §2.5.5): "No account needed — runs are kept only if
  you keep them. Rank is always kept."
- **Left (6cqw, 20.5cqw; 36cqw wide):** a C1 window titled `BEGIN`. Body, top to bottom: a
  full-width gold **PLAY** button with an `ENTER` keycap; the helper text, string **C1** in Lora
  italic: "No account needed — a run is kept only if you choose "Keep progress?" at its end; your
  character's rank is always kept on this device"; then a C16 shelf titled `LATER` holding "Sign in
  — not in this phase" and "Create account — not in this phase".
- **Bottom-centre:** `CONTENT VERSION 0.3.0` (placeholder; the value is `CONTENT_VERSION`, R-16.8).
- **Right (6cqw in, from 30cqw; 30cqw wide):** the two alternate bodies of the same window, shown
  side by side for reference: `STATE B · LOADING` "Loading content…" with a progress bar, and
  `STATE C · FAILED` "The game could not start" / "The content did not load." with buttons `RETRY`
  and `BACK`.

Notes:

1. The wordmark and the C2 tagline sit over the live meadow, so the game is visible before the
   first click.
2. Play is the only gold control. `Enter` activates it because it has autofocus.
3. The two account entries move onto a C16 shelf with their labels exact and no handler bound
   (08 §2.4).
4. On Play, the window body swaps to state B in place. A failure shows state C with Retry and Back,
   which keeps Boot's two exits (08 §2.5.3).
5. The scene is a read-only idle camera that needs no content (F8). Until F8 ships, a flat ground
   colour is used.
6. The language menu (C17, F9) sits top-right and is shown open here. It is available before Boot
   because it reads only the settings store.

### 5.2 Camp: Main Menu + Character Select + Mode (N1–N3 merged)

**Mockup.**

- **Top bar (full width, 5cqw tall, cream, 3px ink bottom rule):** wordmark `HORDEN`, then the tabs
  `CAMP · COLLECTION · LABORATORY · STATISTICS · SETTINGS` with CAMP gold (active); at the right end
  the C17 button `EN ▾`, then the Essence chip `◆ 1,240 ESSENCE` (placeholder balance).
- **Left (4cqw, 8cqw; 40×26cqw):** a dashed portrait area captioned `CREATURE PORTRAIT · 2D ART`.
  Below it (from 36cqw) the roster strip of C11 chips `EMBERLING`, `AQUAFIN`, `THORNBACK` with the
  hint `← → TO SWITCH`. In the unlocked variant EMBERLING is selected; in the locked variant
  THORNBACK is selected and shows the lock.
- **Right (4cqw in, from 8cqw; 48cqw wide):** the details window. Unlocked variant: name
  `EMBERLING` with tag `UNLOCKED ✓`, italic description "A small fire spirit that burns its foes
  with embers and a cataclysmic pyre." Locked variant: `THORNBACK` with tag `LOCKED`, "A hardy
  bramble beast that sweeps its foes aside and summons a verdant maw." Then stat bars `MAX HEALTH —`
  and `MOVE SPEED —` (em-dash placeholders); a `CB` slot with `STARTING ABILITY` "Cinder Bolt"; a
  `PC` slot with `ULTIMATE` "Pyre Cataclysm"; the passive row "Passive — not in this phase".
- **Bottom launch bar (4cqw margins, 2.4cqw from the bottom):** `MODE` segmented
  `CLASSIC | SURVIVAL`; `DIFFICULTY` segmented `EASY | NORMAL | HARD`; the read-only route
  `ROUTE · A CLASSIC RUN VISITS THESE IN ORDER` "The Outer Reaches → The Deeper Grove → Rootheart
  Sanctum"; and the gold **BEGIN RUN** with `ENTER` keycap. Locked variant: the button is disabled
  and reads `🔒︎ COMPLETE A CLASSIC RUN`.

Notes:

1. The top bar replaces the meta row (08 §4.1). The tabs are full-screen hub screens, so switching
   tabs needs no Back chain, and `Q`/`E` cycle through them. The Essence chip is always visible.
2. The roster strip and the details window are 08 §5.1, field for field. A locked creature is still
   fully inspectable (toggle _Locked creature_ in Tweaks).
3. The launch bar holds Mode, Difficulty and the read-only route (08 §5.3). Survival removes the
   route text instead of disabling it.
4. Begin run is the only gold control. While locked it is disabled and carries the requirement text
   from `UNLOCK_DEFS` as its label (08 §5.4).
5. The last creature, mode and difficulty are remembered in UI settings, so returning players see
   `Enter` → run (F1).
6. The language button sits at the right end of the top bar, before the Essence chip, on every hub
   tab (C17, F9).
7. Stat numbers come from `CHARACTER_DEFS`. The em-dashes are placeholders; this spec states no game
   values.


**Shipped since this section was written.** The top bar carries six tabs, `CAMP · COLLECTION ·
ARMORY · TREE · STATISTICS · SETTINGS` (the Laboratory is retired, `01` R-15.15, `DECISIONS.md` D-576) (the Armory is B4's gear screen,
`20-equipment.md`; the Tree is B5's skill tree, `21-skill-tree.md`),
and a gold chip beside the Essence chip (08 §16.4). The creatures carry their class (Archer, Mage,
Warrior; `01` §20) and the launch bar has a `MAP` choice (Verdant Wilds, Ashen Highlands;
`07b-ashen-highlands.md`). UI v3 §5.2 draws these.

### 5.3 Hub tabs: Laboratory (drawn), Collection, Statistics, Settings

**Retired since this section was written:** the Laboratory tab and its mockup below are removed (`01` R-15.15, `DECISIONS.md` D-576); the Collection, Statistics and Settings rows still hold.

**Mockup (Laboratory).** The same top bar as Camp. A centred window (12cqw side margins, from 8cqw)
titled `UPGRADE LABORATORY` with the right-hand caption `PERMANENT · HUB ONLY`. Five rows, each with
a monogram slot, the name with its next delta, level pips, the cost and the action:

| Icon | Row                                                   | Cost (placeholder) | Action                      |
| ---- | ----------------------------------------------------- | ------------------ | --------------------------- |
| HV   | Hardened Vessel — "Next: +Δ max health"               | ◆ 300              | `PURCHASE` (gold, the first purchasable row) |
| KS   | Kindled Strength — "Max level"                        | —                  | `MAX LEVEL` (disabled)      |
| FS   | Fleet Step — "Next: +Δ move speed"                    | ◆ 1,600            | `NEED ◆ 360 MORE` (disabled) |
| KE   | Keen Eye — `EFFECT CAPPED` badge, "Next: +Δ (clamped) precision" | ◆ 900   | `PURCHASE` (cream)          |
| MT   | Mending Touch — "Next: +Δ recovery"                   | ◆ 100              | `PURCHASE` (cream)          |

| Tab        | Layout                                                                                                                                                                                                                                               | Source (unchanged)                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Laboratory | One row per upgrade: icon, name with next delta, level pips _L / max_, cost, and action. The first purchasable row holds the gold Purchase; the other Purchase buttons are cream. Refusals render as the button label. A purchase fires a C13 toast and updates the Essence chip. | 08 §4.3, `META_UPGRADE_DEFS`. Costs shown are illustrative. |
| Collection | A 3-column grid of C11 chips over a pantry-style progress line, _"2 / 3 characters"_. Selecting one opens a details window identical to Camp's, read-only. It never launches a run.                                                                  | 08 §4.2                                                  |
| Statistics | A 3×3 grid of C12 stat cells holding exactly the nine fields. A fresh profile shows zeros and `00:00:00`.                                                                                                                                           | 08 §4.4                                                  |
| Settings   | Left: section list (Controls, Display, Accessibility). Right: rows of C9 controls. A C16 Later shelf at the bottom holds audio, graphics quality and damage numbers. In-run, the same panel opens as a window over Pause.                         | 08 §11, §4.5                                             |

The Laboratory refusal labels map onto 08 §4.3's states: purchasable, `MAX LEVEL`, `NEED ◆ N MORE`
(the insufficient-Essence state) and `EFFECT CAPPED` (the orthogonal badge; the row stays
purchasable). Their exact copy is 08 §4.3's.

### 5.4 In-run HUD (N8)

The **Dock** layout gathers H1, H2, H6, H7 and H14 into one bottom-centre window. Tweaks toggles to
the 08 §6.5 corner layout for comparison. Data channels are unchanged: everything reads the 10 Hz
projection and nothing is per-frame (08 §6.3).

**Mockup (Dock).** Centre caption `3D RUN SCENE`.

- **Top-left window (2.4cqw in):** region `THE OUTER REACHES`, the objective line "Objective string,
  verbatim", and a `WAVE` strip whose last segment carries the `ELITE` tag.
- **Top-right window:** `07:42` timer, `◆ 86` run Essence, `ROUND 4`.
- **Top-centre (42cqw wide):** the boss bar `ROOTBEAST` `PHASE 2/3`, and beneath it the round
  banner `DEMON SURGE`.
- **Right edge (at 24cqw):** an off-screen marker with a warning-coloured outline, `◀ ELITE · 18M`
  (F6).
- **Above the dock (17.5cqw from the bottom):** the portal prompt "Hold position to activate" with
  its charge ring.
- **Dock (bottom-centre, 62cqw wide, 2.4cqw from the bottom):** an XP strip on top labelled `LV 8`
  `340/520`; then a row with the health bar `HEALTH 84/120 +18`, the status chip `BURN ×2` and the
  `DASH` pips; then four ability slots (`CB` badge 3, `FN` badge 1 under a cooldown sweep, and two
  empty dashed sockets; the slot count is the slot cap, R-5.1); then the gold ultimate slot `PC`
  with the caption `Q · READY`. The mockup's `Q` is illustrative: the keycap reads the binding
  table, and the ultimate's default key is `R` (`R-5.15`, 08 §10.2), so the build shows `R · READY`.

**Mockup (Corners, today's 08 §6.5 for comparison).** Health window bottom-left (24cqw wide) with
`HEALTH 84/120 +18`; the ability bar bottom-centre with `CB`, `FN` slots; the gold ultimate `PC`
bottom-right (7cqw square); the XP bar `LV 8` top-centre (30cqw wide, at 16cqw).

Notes:

_Superseded by UI v3 §5.4: the dock is now 56% wide (at least 620px) and two columns, vitals and
slots, with icons in the slots and no names under them. The notes below record the v2 layout._

1. **Dock** (bottom-centre, 62% width): an XP strip on top, then health with shield, status chips
   (H13) and dash pips (H14), then four ability slots (H6), then the ultimate (H7) with its keycap.
2. Top-left: region (H4), objective (H5) and wave strip (H11) with the Elite tag. Top-right: timer
   (H3), run Essence (H8) and round index.
3. Top-centre: the boss bar (H9/H10), visible only while `boss` is defined, with the round banner
   beneath it (`role="status"`).
4. The portal prompt (H12) floats just above the dock, where the eye already is.
5. **New F6:** edge markers for off-screen elites and bosses show the direction and an integer
   distance from the projection. _Deferred:_ needs a projection change; not built in this phase
   (`DECISIONS.md` D-441).
6. **New F7:** at a low-HP threshold the health bar pulses and a warning-tinted vignette shows.
   Reduced motion makes both static. The mockup's "≤25%" is illustrative: the threshold is a new
   `R-*` value that does not exist yet. _Deferred:_ not built in this phase (`DECISIONS.md` D-441).

### 5.5 Level-up and round-end choice (N9)

**Mockup.** Scrim over the run. Centred header in cream: `LEVEL UP 8` and "Choose an upgrade".
Three C10 cards in a row (from 12cqw, 2cqw apart):

1. Header `1` `◇ COMMON`; `CB` "Cinder Bolt" `LV 3 → 4`; effect "Track effect text for Lv 4";
   dashed compare row `Now → NEXT +Δ`; italic "Description from the def."; tag `ABILITY UPGRADE`.
2. Header `2` `◆ RARE`; `FS` "Frost Shard" `NEW`; effect "Def effect text, verbatim"; compare row
   `Slot 3 OF 4 FREE`; italic "Description from the def."; tag `NEW ABILITY`.
3. Header `3` `★ LEGENDARY`; `IM` "Inferno Maelstrom" `EVOLVE`; effect "Evolution output effect";
   compare row `Replaces FLAME NOVA`; italic "Description from the def."; tag `SPECIAL`.

Footer (centred, 2.6cqw from the bottom): disabled `NO REROLLS`, disabled `NO BANISHES`, and
`SKIP · +◆ ESSENCE` with keycap `Esc`.

Notes:

1. The header reads _Level up N_ with the italic prompt, or _Round N cleared — choose a reward_
   with no prompt (08 §7.8).
2. Cards keep the drawn order. The focused card lifts 8px and takes the grass ring, and its hotkey
   is drawn in the rarity header.
3. The **F3 compare row** (dashed) answers "what changes?": _Now → Next_ for upgrades, free slots
   for a new ability, and the replaced ability for an evolution.
4. Reroll and Banish show disabled with their "No …" label while the budget is 0 (08 §7.3).
   Built: `level-up-overlay.tsx` renders both, disabled with the "No …" label at a budget of 0.
5. There is no close; `Esc` skips the offer (08 §7.4). Queued levels reopen with no entry animation
   (08 §7.6).

### 5.6 Pause (N10) with build inspector

**Mockup.** Scrim over the run.

- **Left window (6cqw, 6cqw; 28cqw wide)** titled `PAUSED`: a header grid `REGION` "The Outer
  Reaches", `TIME` `07:42`, `SEED` `#A3F2`; then gold `RESUME` with keycap `ESC`, cream `SETTINGS`,
  and warning-outlined `EXIT RUN`.
- **Right window (from 38cqw to 6cqw from the right, 6cqw top and bottom)** with tabs `BUILD` and
  `RUN SO FAR`. Build tab: `ACTIVE · 2 / 4`, then `CB` "Cinder Bolt" `LV 3 · NEXT LV 4` and `FN`
  "Flame Nova" `LV 1 · EVOLVES →`; then `ATTRIBUTES & PASSIVES · IN PICK ORDER` with chips
  "Tempered Force ×2", "Light Step", "Flame Core", "Swift Stride". A `RUN SO FAR` block: `KILLS 214`,
  `DEALT 18.2K`, `TAKEN 640`, `WAVE 3/4`.

Notes:

1. The left window holds the header (region, time and seed short-id) and the three live buttons.
   Resume is gold and also bound to `Esc`, which is the fresh gesture that re-locks the pointer
   (08 §10.3).
2. Exit run is destructive: it opens the C14 confirm, whose default focus is _Keep playing_.
3. The right window is **F2**: the build inspector and run-so-far, fed by the UI-side reducers
   08 §8.1 already specifies. Built: both tabs are live (`ui/overlays/pause`); the C16 shelf entries
   for them are gone.
4. Hovering a build entry shows a C15 tooltip with its current and next effect text.
5. Settings opens in the left window, and the right window is not drawn while it is open. The
   left window then spans from 6cqw to 6cqw from the right, the area of both windows, and the
   settings panel lays itself out by that width (08 §4.5).

### 5.7 Run results (N12)

**Mockup.** Scrim over the run.

- **Top-left headline** in cream: `DEFEATED` and the italic subline "Your creature was defeated."
- **Top-right step rail:** `1 OUTCOME`, `2 STATS`, `3 ESSENCE`, `4 UNLOCKS`, `5 ACTIONS`.
- **Window 1 (4cqw, 13cqw; 30cqw wide)** `THIS RUN`: six stat cells `RUN TIME 12:08`, `LEVEL 14`,
  `KILLS 512`, `SCORE 8,340`, `REGIONS 1`, `BOSSES 1`, then the link "Kills by type, damage, seed ·
  details".
- **Window 2 (36cqw; 28cqw wide)** `ESSENCE`: ledger `Kills 42`, `Elites 12`, `Bosses 30`, `Regions
  cleared 20`, a collapsed row `5 sources at zero 0`, and `Total ◆ 104`.
- **Window 3 (right; 28cqw wide)** `UNLOCKED · RECAP`: an unlock card "Aquafin" with the tag
  `EARNED, NOT KEPT YET` (guest) or `KEPT ✓` (profile); then `F5 · PICKS IN ORDER` showing
  `CB › FN › TF › LS › FC › +9`.
- **Action bar (4cqw margins, 2.6cqw from the bottom).** Guest variant: notices **C3** "Your
  character's rank was kept on this device." and **C4** "Unlocks and Essence from this run are kept
  only if you choose Keep progress.", then gold `KEEP PROGRESS?` (C5) with keycap `K`, and `RETRY`
  with keycap `R`. Profile variant: "Progress kept · balance ◆ 1,344" and gold `RETRY` `R`. Both
  variants end with `CAMP` `ESC`.

All numbers are placeholders from `RunResult` (05 §6).

Notes:

1. Three windows (This run, Essence, Unlocked · Recap) replace the single column. The 08 §8.4
   reveal plays left to right, and any key advances it. The step rail at top-right shows where you
   are.
2. The ledger lists the nine sources in R-15.4 order and collapses zero-value rows into one line.
   Kills by type, damage and seed open in a details drawer.
3. **Guest path** (Tweaks → Guest run): _Keep progress?_ becomes the one gold action, and C3 and C4
   sit beside it as notices. No _Saving…_ chip renders (08 §2.5.5).
4. Profile path: Retry is gold, and the committed balance shows after `RunResultCommitted`.
   "Main Menu" is renamed **Camp**.
5. **F5 recap**: the picks in order, read from the F2 build reducer.

---

## §6 Interaction & input

| Context    | Keys                                                                                     | Notes                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Any window | `Tab`/`Shift+Tab` focus · `Enter`/`Space` activate · `Esc` back                          | Focus is a grass ring with a 2px ink outline, never the browser default                 |
| Hub        | `Q`/`E` previous/next tab · `←`/`→` creature · `Enter` Begin run                         | New; replaces the Back chain                                                            |
| Run        | The 08 §10.2 map, unchanged · `Esc` pause                                                | The dock shows the ultimate keycap from the binding table                               |
| Level-up   | `1`–`3` pick · `←`/`→` focus · `R` reroll · `B` banish · `Esc` skip                      | No close: `Esc` resolves the offer (08 §7.4)                                            |
| Pause      | `Esc` resume · `Tab` moves between Build and Run so far                                  | —                                                                                       |
| Results    | Any key advances the reveal · `R` retry · `K` keep progress (guest) · `Esc` Camp         | Advancing never activates an action                                                     |

Pointer targets are at least 44×44px. A hover is never the only way to reveal information, because
tooltips also open on focus. Every window gives initial focus to its primary action, except a
confirm, which focuses its safe option.

---

## §7 Motion & feedback

Every moment has a reduced-motion fallback (08 §12.3).

| Moment         | Motion                                                                                   | Duration             | Reduced motion                       |
| -------------- | ---------------------------------------------------------------------------------------- | -------------------- | ------------------------------------ |
| Window open    | Rises 8px with an opacity fade, using stepped easing (`steps(4)`) for a pixel feel       | 160ms                | Fade only                            |
| Button press   | The lip collapses and the button drops 2px                                               | 60ms                 | Unchanged; this is not motion        |
| Level-up cards | Cards deal in drawn order, 40ms apart. Queued levels skip this (08 §7.6)                 | 220ms                | Cards appear together                |
| Bar change     | Fill moves to the new value and a ghost segment trails a damage loss                     | 200ms                | Instant                              |
| Ultimate ready | Gold ring and a one-shot shine                                                           | 400ms                | Gold ring only                       |
| Round banner   | Slides down from under the boss bar                                                      | `PRES_EVENT_BANNER_S` | Appears in place (08 §6.8)          |
| Results reveal | Ledger rows tick in and the total counts up                                              | ≤1.2s total          | Shown static (08 §8.4)               |
| Low HP (F7)    | Health bar pulse and vignette                                                            | 900ms loop           | Static vignette with a "LOW" tag     |

The durations are UI presentation timings owned by this spec, not game rules; the round banner's
duration is the `09` constant it names. The C13 toast's 2.4s auto-dismiss and C15's 300ms open
delay are of the same kind. The Low HP row applies only when F7 ships (D-441).

---

## §8 Accessibility

- Ink on cream, sand and gold all exceed 4.5:1. Cream text is used only on ink. Text is never set
  on bark, pink or aqua fills.
- Bars carry numbers. Rarity, status and states each carry a word. Shield is told apart from health
  by a divider rule as well as by colour.
- UI scale runs 80–150% (08 §11) and scales every dimension in this spec, the dock included. At
  ≥130% the dock wraps the ability slots onto a second row.
- Silkscreen is never smaller than 11px at 1× scale. Body and effect text is never smaller than
  14px.
- HUD elements are not focusable (08 §10.7). Banners and toasts use `role="status"`. Overlays are
  `role="dialog"` with `aria-modal`.
- **New toggle:** _High-contrast HUD_ gives dock windows a 100% opaque cream and a 4px outline, and
  adds hatching to the cooldown sweep (08 §11.1).

---

## §9 New features for engineering

These features are worth building. Each one lists its data source so nothing renders that the sim
or save cannot back (`AGENTS.md` §5). The priority is the spec's recommendation. **Sim** means it
needs a `02` §9.2 projection change and **Save** means it needs a `12` schema change. Everything
else is UI-only. The **Status** column is the owner's decision (`DECISIONS.md` D-441).

| ID  | Feature                       | What it does                                                                                                                                                                | Data / dependency                                                                                          | Priority | Status                                   |
| --- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------- |
| F1  | Camp + Quick Run              | Merges N1–N3 (§5.2) and remembers the last creature, mode and difficulty, so a returning player goes from Play to Enter to the run.                                        | UI settings store · `ui/store/hub-store` change                                                            | P0       | In scope                                 |
| F2  | Build inspector & Run so far  | Pause shows actives, attributes and passives in pick order, plus live kills, damage and wave.                                                                              | UI-side reducers over `UpgradeApplied`, `AbilityEvolved`, `EntityDied`, `DamageDealt` (08 §8.1)            | P0       | In scope                                 |
| F3  | Upgrade compare               | A _Now → Next_ row on cards and C15 tooltips on slots.                                                                                                                     | Effect text of the current and next level (04 §6)                                                          | P0       | In scope                                 |
| F4  | Bestiary                      | A pantry-style grid of foes and bosses with a "6 / 9 discovered" progress line. Undiscovered foes show as silhouettes, and each entry has flavour text and where it was found. | **Save**: a per-tier "seen" set · content `displayName`                                                   | P2       | Deferred; C16 entry                      |
| F5  | Run recap                     | The Results screen shows the picks in order.                                                                                                                               | The F2 reducer, frozen at `RunEnded`                                                                       | P1       | In scope                                 |
| F6  | Off-screen threat markers     | Screen-edge arrows for elites and bosses, with distance.                                                                                                                   | **Sim**: a projected list of threat bearings at 10 Hz                                                      | P1       | Deferred; C16 entry                      |
| F7  | Low-health warning            | A pulse and vignette at a low-HP threshold (illustrated as ≤25%), with an audio cue once audio exists.                                                                    | Projection `hp`/`hpMax`; the threshold is a new `R-*` value                                                | P1       | Deferred; C16 entry                      |
| F8  | Living title scene            | The meadow idle camera behind Start and Camp.                                                                                                                              | A render-only scene that loads no content (§5.1)                                                           | P2       | Not decided; flat ground until it ships  |
| F9  | Language menu                 | English and 繁體中文 (Traditional Chinese), switchable live from Start, the Camp top bar and Settings (C17).                                                               | Keyed string catalogs · settings `locale` · a CJK pixel font                                               | P1       | In scope                                 |
| F10 | First-run hints               | One-line, dismissible hints the first time a player dashes, levels up or sees a portal.                                                                                   | UI settings flags, never sim state                                                                         | P2       | Not decided; not shipped until decided   |

A deferred feature renders as a C16 Later shelf entry with its label as visible text, a
`<button disabled>` with no handler (08 §2.4 lists the entries and where each sits). It adds no
`R-*` value, no save-schema change and no projection change.

### F2 · State (UI-only)

- **F2 reducers** (UI-only, reset at Run mount): build over `UpgradeApplied` and `AbilityEvolved`;
  run stats over `EntityDied` and `DamageDealt`; the wave is the projection's `waveIndex`. F5 reads the build reducer,
  frozen at `RunEnded`.

### F9 · Language menu (C17)

**Mockup.** The C17 button (US flag + `EN ▾`) above the open dropdown window `LANGUAGE · 語言`,
rows "English ✓" and "繁體中文", each with its flag.

- **Placement.** The language button appears in three places: the top-right corner of Start (§5.1),
  the hub top bar just before the Essence chip on every tab (§5.2, §5.3), and the first row of
  Settings → Display. It is hidden during a run; to change language mid-run, open Pause → Settings.
- **Control.** A C3-sized button shows the current flag (24×16) and code (`EN ▾` / `中文 ▾`). It
  opens a C1 dropdown window titled `LANGUAGE · 語言` with one row per locale, each row showing its
  flag (30×20) and its endonym. Arrow keys move, `Enter` picks and `Esc` closes. The check mark and
  focus ring give the selected state, so it is not told by colour alone.
- **Locales.** `en-US` (default) shows the US flag. `zh-Hant-TW` shows the 中華民國 (Republic of
  China) flag. Each row's label is always written in its own language and is never translated.
- **Strings.** Every `*-strings.ts` becomes a keyed catalog per locale. The owner-ratified strings
  C1–C5 and the 08 §2.4 "not in this phase" labels need owner-ratified zh-Hant translations before
  shipping (the team drafts them; `DECISIONS.md` D-442). Content text (`displayName`,
  `description`) gains per-locale fields in `11`. A missing key falls back to English and is
  visible in dev.
- **Type.** Silkscreen and Pixelify Sans have no CJK glyphs. For zh-Hant, use _Cubic 11_ (an
  open-source Traditional Chinese pixel font) at ≥14px, turn off uppercase and tracking, and keep
  Silkscreen for digits and keycaps.
- **Layout.** Buttons size to their content and wrap to a second line rather than truncating.
  Numbers and times format through `Intl` with the active locale.
- **Persistence.** The locale is stored in the settings store, applies live with no reload, and is
  read before Start renders. It does not touch the run hash.
- **Flags.** Pure CSS gradients from the colours in §3.1; production can use small pixel-art flag
  sprites.

---

## §10 Amendments to 08

All seven are approved by the owner (`DECISIONS.md` D-440) and applied in `08-ui-ux.md`.

| 08 §             | Change                                                                                                                                                                                                       | Needs                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| §2.1, §2.2, §3.1 | N1–N3 become one `camp` hub screen. The hub stack becomes tabs `camp \| collection \| laboratory \| statistics \| settings`. Boot renders inside the Start window and keeps its states and both exits.      | Owner sign-off · `HubStore` type change   |
| §2.4             | All disabled surfaces render inside a C16 Later shelf. The strings and the no-handler rule are unchanged.                                                                                                    | —                                         |
| §4.1             | The meta row becomes the top bar, and "Main Menu" is renamed "Camp" on Results.                                                                                                                              | Copy change in `results-strings.ts`       |
| §6.5             | The anchors move to the Dock layout (§5.4), keeping the same elements and sources.                                                                                                                           | —                                         |
| §7.3             | No change, but the code must render Reroll and Banish disabled with "No …" labels instead of hiding them.                                                                                                   | Done: `level-up-overlay.tsx` renders both |
| §8.1             | The build inspector and run stats ship as F2.                                                                                                                                                                | Reducers already specified                |
| §11.1            | Adds _Language_ (F9) and _High-contrast HUD_ (§8).                                                                                                                                                           | Settings schema                           |

---

## §11 Engineering handoff

Class names were proposals; the table records the names and files that shipped.

| C#       | Component                                                  | Class / file (as shipped)                                                                                                                                                       |
| -------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1       | Window                                                     | `.hz-window`, `.hz-window-bar`, `.hz-window-title`, `.hz-window-body`, `.hz-well` in `ui/root/kit/window-css.ts` (`WINDOW_CSS`, with `FONT_FACE_CSS`); every rule is scoped under `.hz-v2` |
| C2–C4    | Button, icon button, keycap                                | `.hz-btn[data-variant=primary\|secondary\|danger]`, `.hz-icon-btn`, `<kbd class="hz-key">` (`WINDOW_CSS`)                                                                    |
| C5–C6    | Slot, bar                                                  | `ui/hud/ability-bar.tsx`: `.hz-slot` (`.hz-slot-mono`, `.hz-slot-badge`, `.hz-slot-sweep`), `.hz-slot-ult`, `.hz-ult`; `.hz-bar` with `.hz-bar-fill`, `.hz-bar-ghost`, `.hz-bar-shield`; the dock is `.hz-dock` made of `.hz-hud-window`s (`ui/hud/hud-css.ts`) |
| C7–C9    | Tag, segmented, toggle/slider                              | `.hz-tag[data-rarity\|data-kind]` (H13 chips: `.hz-tag.hz-status-chip`), `.hz-seg`, `button.hz-toggle[aria-pressed]`, `input.hz-slider` + `.hz-slider-value`; Camp's mode and difficulty use native radios styled as `.hz-seg-option` (`ui/hub/hub-css.ts`) |
| C10–C12  | Upgrade card, creature chip, stat cell                     | `.hz-card` (`ui/overlays/level-up`), `ui/hub/collection/creature-chip.tsx` (`.hz-silhouette`), `.hz-stat-cell` / `.hz-ledger` (`ui/hub/statistics`, `ui/overlays/results`) |
| C13–C17  | Notice/toast, confirm, tooltip, Later shelf, language menu | `ui/root/kit/`: `notice.tsx` (`Notice`, `Toast`), `confirm.tsx`, `tooltip.tsx`, `later-shelf.tsx`, `locale-menu.tsx`; also `i18n.ts` (catalogs, `formatNumber`, `formatClock`) and `monogram.ts`. Screens import the kit from `ui/root/kit`, not `ui/root`, to keep the import graph acyclic |
| Tokens   | New palette mappings                                       | `ui-tokens.ts`: `sand`, `bark`, `bar`, `go`, `boss`, `danger`, `ground`, plus the space, type and font tokens (§3.1)                                                         |
| Screens  | Start, Camp, hub tabs                                      | `ui/start/start-screen.tsx` (Boot body from `boot-screen.tsx`), `ui/shell/hub-shell.tsx` + `top-bar.tsx`; `ui/hub/camp.tsx` (was `mode-region-select.tsx`), `creature-details.tsx` (was `character-select.tsx`), `settings-screen.tsx` (was `main-menu.tsx`) |

### 11.1 Implementation constraints

- React + Zustand under `src/ui/**`, keeping the current pattern of a pure view-model builder plus a
  connected component.
- CSS stays in the existing `*-css.ts` string modules and reads `--hz-*` custom properties generated
  by `src/ui/root/ui-tokens.ts`. **No hex literals in UI code.** Every colour is a palette token
  from `src/render/models/palette.ts`.
- No raster assets. Portraits and icons are placeholders until the art lands, and icons resolve
  through each def's `iconId`.
- Relevant source: `src/ui/root/ui-tokens.ts`, `src/ui/hub/*`, `src/ui/start/*`, `src/ui/hud/*`,
  `src/ui/overlays/{level-up,pause,results,settings}/*`, `src/ui/store/hub-store.ts`,
  `src/ui/store/settings-store.ts`.

### 11.2 State changes

- **`HubStore`**: `screen` becomes `'camp' | 'collection' | 'laboratory' | 'statistics' |
  'settings'`, used as tabs with no history stack. Keep `selectedCreatureId`. Add
  `selectedDifficulty` and `lastLoadout` (session memory; the difficulty alone is durable, through
  `SettingsDoc.difficulty`, 08 §3.1).
- **Settings store**: add `locale: 'en-US' | 'zh-Hant-TW'` (read before Start renders, applied live,
  not folded into the run hash) and `highContrastHud: boolean`.
- **F2 reducers**: §9.

### 11.3 i18n (F9)

- Convert each `*-strings.ts` into a keyed catalog per locale.
- Content `displayName` and `description` gain per-locale fields (`11-content-schemas.md`).
- A missing key falls back to English and is flagged visibly in dev.
- Buttons size to their content and wrap rather than truncate.
- Numbers and times format through `Intl` with the active locale.

### 11.4 Open questions and their answers

The spec's open questions for the owner were: sign-off on the Camp merge (§10), the F7 threshold
value, the F4 save-schema change, and zh-Hant translations of C1–C5. Answers (`DECISIONS.md`
D-440–D-443): the Camp merge and every §10 amendment are approved; F4, F6 and F7 are deferred and
render as C16 entries, so no F7 threshold and no F4 save change are needed now; zh-Hant strings are
drafted by the team pending owner review. Still open: F8 and F10 (no decision; neither ships until
one is taken). Durability is settled: `locale` and `highContrastHud` persist in `SettingsDoc`
(`12` §5.2 A5); `lastLoadout` is session memory, and only its difficulty is durable (08 §3.1).
