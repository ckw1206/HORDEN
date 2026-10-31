# 08 — UI and UX

**Status:** authoritative for the interface; complete for MVP.
**Owner layer(s):** L5 `ui` (owner: screens, HUD, overlays, input mapping consumed by UI, settings surfaces, accessibility), with L6 `app` (`app/routes`, `app/run` — composition and routing) and L3 `services` (`services/input`, `services/settings`, `services/sim-bridge`) as the named seams it depends on.
**Depends on:** `DESIGN-CHARTER.md` §2 (binding: layer model, the "UI reads a view-model, never per-frame sim state" rule, §3 house style); `01-core-rules.md` (all numbers, cited by `R-*` and never restated — this document states no game values); `02-simulation.md` (§3.5 `InputFrame`, §6 pause matrix, §8.2 the frozen event catalogue, §9.2 the throttled UI-state projection); `05-progression-meta.md` (the level-up FSM §3, the run-result payload §6, the laboratory §9, unlocks §10, statistics §11); `07-world-stages.md` (region names, portal prompt, the events the HUD consumes); `10-modules.md` (§3 module map — every screen named here lives in a module that document already defines); `13-performance.md` (§9 degradation tiers, §3 row 8 damage-number cap); `docs/horden_spec_and_development_plan_init.md` §12 (UI subject matter) and §20 (the MVP ceiling); `AGENTS.md` §3 (§ no per-frame React state) and §5 (no fake functionality).
**Referenced by:** `14-testing.md` (UI fixture-projection tests, browser-flow tests), `15-roadmap.md` (Phase 2 UI tasks, Phase 6 accessibility and settings), `11-content-schemas.md` (the `iconId`/`name`/`description` copy fields the cards render), `12-save.md` (the persisted settings shape).
**Rule IDs owned:** none. Every number lives in `01-core-rules.md`; this document implements and cites `R-*`. Where it must fix a value the rulebook leaves open (default key bindings, UI scale bounds, minimum viewport), that value is marked `[DEFAULT — see OPEN-QUESTIONS]` and recorded in the trailing `## Deferred` section.

---

## 1. Purpose and boundary

This is the authoritative document for **the interface**: the screens the player navigates, the HUD they read during a run, the overlays that interrupt a run, what the player can press, and the settings and accessibility surfaces that change how all of it behaves. It owns **layout, screen states, interaction, and copy-level structure** — the shape of what is on screen and what happens when the player acts on it.

It does **not** own:

- **Any game number.** Health values, XP curves, cooldowns, drop weights, phase thresholds and every other tunable live in `01-core-rules.md`. Where a card shows an effect, this document says *which field* it renders and *which rule* governs it; it never restates the value.
- **The simulation.** What happens on the tick, when a level-up is offered, how the run result is computed — all owned by `02-simulation.md` and `05-progression-meta.md`. This document consumes their projections and events.
- **World-space rendering.** Damage numbers, telegraph indicators, hit flashes, VFX and screen shake are *presented in the 3D scene* and owned by `09-presentation.md`; this document owns only the **screen-space** portion of combat readability (§9) and the accessibility toggles that gate the world-space effects.
- **The event catalogue and the projection shape.** Both are frozen in `02-simulation.md` §8.2 and §9.2. This document uses their names **verbatim** and never invents one; a name it needs but cannot find is listed in `## Deferred`.

### 1.1 The hard rule this document is built on

**UI never reads per-frame simulation state directly, and never mutates authoritative run state.** The two halves, both binding (`AGENTS.md` §3, `02-simulation.md` §9.2, `10-modules.md` rule IR-5):

1. **Read path.** The UI subscribes to the **throttled UI-state projection** (`UiState`, `02-simulation.md` §9.2) — published on transition edges plus a low-frequency heartbeat while `RUN_ACTIVE`, **never per tick**. The projection is pushed into a Zustand store by `services/sim-bridge`; React components subscribe to slices of that store. `ui/**` may not import `sim/**` at all (IR-5), so the boundary is enforced by the build, not by discipline. Discrete moments (a level-up offered, a boss intro, the run ending) arrive as **events** (`02-simulation.md` §8.2) and are the trigger for opening overlays; the projection carries the steady-state numbers an open overlay reads.
2. **Write path.** UI state changes that affect the run (pause, resume, abandon, restart, and a level-up selection / reroll / banish / skip) are **commands sent down** through the bridge described in §3.4 — `commands down, events up` (`10-modules.md` rule IR-12). The UI never reaches into the sim. Everything else the UI owns is UI-only Zustand state (which tab is open, the selected character, scroll position) and touches nothing below it.

### 1.2 The MVP ceiling and the honesty rule

The screens in §2 are exactly the set the init brief §12 and §20 ask for; nothing is added for later phases (no achievements screen — explicitly forbidden by `05-progression-meta.md` §12; no monetisation, accounts or social features — `AGENTS.md` §5). Per `AGENTS.md` §5 and init brief §23 rule 12, **no screen ships a control that renders but does nothing**. A surface whose backing feature is not in this phase is either visible-and-disabled with the label `not in this phase`, or it is not shipped. The specific disabled states are enumerated where the control appears (§2.4, §5.4, §7.5, §11.4).

---

## 2. Screen inventory and navigation graph

Every screen the MVP needs, as nodes; every legal move between them, as edges. A node is **full-screen** (it replaces the previous screen) or **modal** (it renders over a live or frozen scene, which is never unmounted while it is open). The run scene is reached only through `Run`, which is the only node that hosts the 3D canvas (§3.2).

### 2.1 The nodes

| # | Node | Module (`10-modules.md` §3.1) | Presentation | Reached from | Back / cancel action |
|---|---|---|---|---|---|
| N0 | `Boot` | `app/App.tsx` (route shell) | full-screen | app start / reload | none — self-transitions to `MainMenu` when content load resolves; on load error, shows a labelled failure panel with a retry control (no dead end) |
| N1 | `MainMenu` | `ui/hub` | full-screen | `Boot`; `RunResults`; any hub screen | none needed — it is the root; `Esc` is inert here |
| N2 | `CharacterSelect` | `ui/hub` | full-screen | `MainMenu` | `Esc` / Back → `MainMenu` (preserves the highlighted creature) |
| N3 | `ModeRegionSelect` | `ui/hub` | full-screen | `CharacterSelect` (after a creature is selected) | `Esc` / Back → `CharacterSelect` |
| N4 | `CreatureCollection` | `ui/hub` | full-screen | `MainMenu`; `Statistics` | `Esc` / Back → `MainMenu` |
| N5 | `UpgradeLaboratory` | `ui/hub` | full-screen | `MainMenu` | `Esc` / Back → `MainMenu` |
| N6 | `Statistics` | `ui/hub` | full-screen | `MainMenu` | `Esc` / Back → `MainMenu` |
| N7 | `SettingsHub` | `ui/hub` | full-screen | `MainMenu` | `Esc` / Back → `MainMenu` (same settings store as `SettingsOverlay`) |
| N8 | `Run` | `app/run` (hosts `ui/hud`) | full-screen (canvas + HUD) | `ModeRegionSelect` → begin run | `Esc` → `PauseMenu` (never a bare exit: leaving the run is only ever through pause → Exit) |
| N9 | `LevelUpOverlay` | `ui/overlays` | modal over `Run` | `Run` (on the `LevelUpOffered` event) | **no cancel exists** (`05-progression-meta.md` §3.4): only a candidate selection or Skip leaves it |
| N10 | `PauseMenu` | `ui/overlays` | modal over frozen `Run` | `Run` (`Esc`); `SettingsOverlay` Back | Resume → `Run`; Exit → `RunResults` (abandoned) |
| N11 | `SettingsOverlay` | `ui/hub` render, mounted by `ui/overlays` | modal over `PauseMenu` | `PauseMenu` → Settings | `Esc` / Back → `PauseMenu` |
| N12 | `RunResults` | `ui/overlays` | full-screen over frozen `Run` | `Run` (session enters `RUN_RESULTS`, R-1.14) | Retry → `Run` (new run); Main Menu → `MainMenu`; neither is a dead end |
| N13 | `PerfOverlay` | `render`/`ui` (dev only) | modal, dev-gated | `Run`, `F3` or `?perf=1` (`13-performance.md` §11.3) | `F3` again closes it |

The **boss health bar** and the **region/wave progress indicator** are not nodes: they are HUD elements that appear and disappear inside `Run` (§6.6, §6.7). The **level-up "forced choice" at a region transition** (R-1.10) reuses `N9` unchanged — the session is `REGION_TRANSITION` and the same overlay opens (`05-progression-meta.md` §3.1).

### 2.2 The edges

| From → To | Trigger | Condition |
|---|---|---|
| `Boot` → `MainMenu` | content registry validated and loaded | on success; on failure `Boot` stays and shows the error panel |
| `MainMenu` → `CharacterSelect` | "Play" | always |
| `MainMenu` → `CreatureCollection` / `UpgradeLaboratory` / `Statistics` / `SettingsHub` | the respective button | always |
| `CharacterSelect` → `ModeRegionSelect` | "Select" on an **unlocked** creature | locked creatures cannot advance (the Select control is disabled, §5.4) |
| `ModeRegionSelect` → `Run` | "Begin run" | mode chosen (Classic or Survival, R-1.3); the app builds `SimDeps` and calls `createSim` (`02-simulation.md` §2.1) |
| `Run` → `LevelUpOverlay` | `LevelUpOffered` event | session entered `LEVEL_UP` (R-9.8); the overlay is driven by `UiState.choice` |
| `LevelUpOverlay` → `Run` | selection or Skip applied (`UpgradeApplied` / `LevelUpSkipped`) | `pendingLevelCount` reaches 0 (`05-progression-meta.md` §3.2); a queued multi-level re-opens `LevelUpOverlay` immediately |
| `Run` → `PauseMenu` | `Esc` | session `RUN_ACTIVE`/`BOSS_INTRO`; requests `PAUSED` (R-14.9) |
| `PauseMenu` → `Run` | Resume | clears the accumulator (R-14.9) |
| `PauseMenu` → `SettingsOverlay` | Settings | always |
| `PauseMenu` → `RunResults` | Exit run, **after a confirm** | outcome `abandoned` (R-1.11c, `05-progression-meta.md` §6.1) |
| `Run` → `RunResults` | session enters `RUN_RESULTS` | player death (R-7.8) or final-boss victory (R-1.11a) |
| `RunResults` → `Run` | Retry | a **new** run: new `runSeed` (R-1.2), new `createSim` (§8.4) |
| `RunResults` → `MainMenu` | Main Menu | after the settle write is acknowledged |
| any hub node → `MainMenu` | `Esc` / Back | always |

### 2.3 The no-dead-ends rule

**Every node has at least one exit that does not require completing gameplay, and no exit depends on an action the player cannot take.** Concretely:

- `Boot` on content-load failure shows the failure and a Retry control (a labelled, working control — not a dead spinner).
- `LevelUpOverlay` is the single node with no cancel, and this is deliberate and safe: **Skip is always available** (`R-9.10`) and the overlay can always be left by selecting a card or skipping (`05-progression-meta.md` §3.4). `Esc` is deliberately **inert** here so a reflex cancel cannot strand the run; it is never routed to a "close".
- `PauseMenu` always reaches `Run` (Resume) and always reaches `MainMenu` (Exit run → `RunResults` → Main Menu).
- `RunResults` → Main Menu is unconditional and does not wait on a network or a save beyond the single settle transaction (`R-18.8`).
- Settings and hub screens never gate progression: closing them returns to the node they were opened from.

### 2.4 Disabled-and-labelled surfaces

Per `AGENTS.md` §5, the only legal partial state is visible-and-disabled. In this MVP these are:

| Surface | Where | State | Label |
|---|---|---|---|
| Locked creatures in the collection and character select | `CreatureCollection`, `CharacterSelect` | rendered, Select disabled | the unlock requirement text (R-15.7) |
| Mode "Challenge" | `ModeRegionSelect` | not shipped at all — Challenge is declared out of MVP (R-1.3) | — (absent, not a disabled button) |
| `INTERACT` binding | input config | declared in the `InputFrame` contract (`R-14.6`) but no MVP action consumes it; **not surfaced in any key-binding list** so it is not a fake control | — |

No other control is disabled. A control that appears to work but does nothing is a defect (`AGENTS.md` §5).

---

## 3. Application shell and routing

### 3.1 Composition and the routing decision

**Decision: a two-route shell at `app/routes` (hub route, run route) with a Zustand-driven screen stack for the hub's sub-screens.** One-line justification: the module map already fixes exactly two top-level routes (`10-modules.md` §3.1 `app/routes/` — "hub route, run route"; §7.9 adds a screen by a single line in `app/routes/index.tsx`), and a full router dependency is not needed for a linear hub — so the *route* granularity is fixed by the module map and the *sub-screen* navigation is plain Zustand state, which keeps the hub testable without a router and adds no dependency the MVP scope did not ask for.

```ts
// ui/store/hub-store.ts — UI-only state (no sim, no gameplay)
interface HubStore {
  screen: 'mainMenu' | 'characterSelect' | 'modeRegionSelect'
        | 'collection' | 'laboratory' | 'statistics' | 'settings';
  selectedCreatureId: CreatureId | null;
  selectedMode: 'classic' | 'survival';
  history: HubScreen[];          // a stack, so Back is always defined (§2.3)
  push(s: HubScreen): void;
  back(): void;
}
```

The run route owns its own UI store (§3.3) so a run and the hub never share a mutable screen field.

### 3.2 Where the 3D canvas lives, and its lifetime

- **The run canvas is mounted once per run**, inside `app/run` (`RunRoute`), and **stays mounted for the whole run**. `LevelUpOverlay`, `PauseMenu`, `SettingsOverlay`, `RunResults` and `PerfOverlay` all render as React overlays **over the live canvas**; none of them unmounts it. Unmounting the canvas on every level-up would destroy and rebuild the WebGL context and the pooled `InstancedMesh` buffers — a hitch the perf budget does not have room for (`13-performance.md` §4.3 rebuilds the *sim* grid per tick, but the render instance buffers are preallocated once, §5.4).
- **The canvas unmounts exactly once per run**: when the run route is left for the hub (from `RunResults` → Main Menu, or `PauseMenu` → Exit → `RunResults` → Main Menu). Pools and the GL context are disposed at that point; the next run builds a fresh sim and a fresh canvas.
- **Character preview is a separate, hub-scoped canvas.** `CharacterSelect` renders its model preview in its own small R3F `<Canvas>` scoped to that screen; it uses the shared actor renderer but reads no sim (there is no sim in the hub). It does not share the run canvas.
- **The run route is the only place the sim exists.** The hub has no `Sim`, no `SimLoop`, and holds no run state. This is why navigating to a menu is safe (§3.3).

### 3.3 What happens to an in-progress run when the player navigates to a menu

Three distinct cases, all explicit:

| Navigation | Run state | Mechanism |
|---|---|---|
| `Run` → `PauseMenu` → `SettingsOverlay` → Back | **preserved, frozen** | session stays `PAUSED` (R-14.9); the panel is a modal over the same canvas; nothing is torn down |
| `Run` → `PauseMenu` → Resume | **preserved, resumes** | accumulator cleared to 0 (`R-14.9`, `R-18.9`), so paused time is never banked |
| `Run` → (`Esc`) → `PauseMenu` → **Exit run** → `RunResults` → Main Menu | **settled and discarded** | outcome `abandoned` (`R-1.11c`) → the single settle transaction (`R-18.8`) banks the run Essence and stats — killed-essence already banked is kept (`R-15.10`) and only the unearned completion bonus is forfeited (`05-progression-meta.md` §6.1); then the canvas unmounts |

**There is no "navigate to a hub menu mid-run" path other than Exit.** From inside a run the only hub-facing exit is `PauseMenu → Exit run`, and it always goes through `RunResults` (so the settle happens and the player sees what they earned). The run timer only advances in `RUN_ACTIVE`/`BOSS_INTRO` (R-1.15), so a paused run loses no run time.

### 3.4 The write path: `RunUiBridge` (commands down)

Since `ui/**` may not import `sim/**` (IR-5), the UI cannot call the sim. The assembly layer (`app/run`) constructs a bridge and injects it into the UI store; the UI holds only this interface:

```ts
// app/run/run-ui-bridge.ts — designed here; the sink is provided by app/run
interface RunUiBridge {
  // session control
  pause(): void;                     // → session PAUSED (R-14.9)
  resume(): void;                    // → session RUN_ACTIVE
  abandonRun(): void;                // → RUN_RESULTS, outcome 'abandoned' (R-1.11c)
  restartRun(): void;                // → tear down, new runSeed, createSim (R-1.2)
  // level-up selection (05 §3.4: the sim stays frozen until a selection arrives)
  selectUpgrade(upgradeDefId: UpgradeDefId): void;
  skipLevelUp(): void;               // R-9.10
  reroll(): void;                    // R-9.10
  banish(upgradeDefId: UpgradeDefId): void; // R-9.10
}
```

`RunUiBridge` is the only UI→sim channel and it is a **command** surface (no reads, no state exposure). The read channel is the projection (§1.1). The bridge is what makes pause/resume and level-up selection possible without the UI touching sim state — `commands down, events up` (`10-modules.md` IR-12). The sim-side intake that receives these commands is **not** part of `02-simulation.md` §2.1's public surface (`createSim`, `stepSimulation`); that absence is flagged in `## Deferred`.

---

## 4. Main menu and the meta screens

All five hub screens are full-screen, live in `ui/hub`, read durable state through `services/save`, and never touch a sim.

### 4.1 `MainMenu` (N1)

| Region | Content | Interaction | Source |
|---|---|---|---|
| Title / identity | game name, original-IP wordmark | none | static |
| Primary action | **Play** | → `CharacterSelect` | — |
| Meta row | **Creature Collection**, **Upgrade Laboratory**, **Statistics**, **Settings** | one button each → its screen | — |
| Currency chip | current **Essence** balance | read-only | durable balance (`R-15.1` tracks `totalEssenceEarned`; the balance is the save's Essence field, `05` §8) |
| Build footer | `CONTENT_VERSION` string | read-only | `R-16.8` |

No **Achievements** entry: achievements are out of MVP (`05-progression-meta.md` §12). No account or "store" affordance (init brief §9: no pay-to-win; `R-15.11`).

### 4.2 `CreatureCollection` (N4)

Every field from init brief §9.2, per creature in the roster (MVP: the three of `R-15.7`). One card per creature:

| Field | Rendered from | Locked presentation |
|---|---|---|
| Creature preview | the creature's model + a slow idle turntable | preview shown **silhouetted / desaturated**, still identifiable |
| Name | `CREATURE_DEFS[id].name` | same |
| Description | `CREATURE_DEFS[id].description` (original IP, init brief §1.2) | same |
| Statistics | the record's base max health, base move-speed modifier, and per-stat modifiers (`R-15.8`) | shown (a locked creature may be inspected) |
| Starting ability | `startingAbilityId` → its `name` + `description` (`04` §3) | shown |
| Passive | `passiveId` → name + description | shown |
| Ultimate | `ultimateId` → name + description | shown |
| Unlock status + requirement | `UNLOCK_DEFS` (`05` §10.6): `starter` / `bossDefeat guardian_rootbeast` / `stageCompletion classic` | shown verbatim as the requirement text (R-15.7) |

The collection is **read-only**: it displays; it does not select or launch a run. Its only actions are Back → `MainMenu` and a per-card "View" that expands the full stat/ability panel in place. Locked cards show the requirement but have no Select control at all (not a disabled one) — the selection control lives only in `CharacterSelect` (§5).

### 4.3 `UpgradeLaboratory` (N5)

The permanent-upgrade lab, driven by `META_UPGRADE_DEFS` (`10-modules.md` §3.1 R16). MVP ships exactly the five upgrades of `R-15.5` (`vitality`, `power`, `agility`, `precision`, `recovery`). `Fortune` and `Magnetism` are post-MVP (`R-15.5`, `01` Deferred item 5) and are **not shown**.

Layout: one row per upgrade, each row showing name, icon, current level `L`, next-level effect delta, next-level cost, and a Purchase button.

**Validation states** — exactly the three the purchase check can return (`05-progression-meta.md` §9.4, ordered):

| State | Condition | Control | Message |
|---|---|---|---|
| Purchasable | below max level and balance ≥ cost | **enabled** | cost + effect delta |
| `MAX_LEVEL` | `level >= META_UPGRADE_LEVEL_MAX` (R-15.5) | **disabled** | "Max level" |
| `INSUFFICIENT_ESSENCE` | balance < `cost(level)` (`R-15.11` context) | **disabled** | "Insufficient Essence — need N" |
| Effect capped *(orthogonal to the three)* | the level is buyable but this stat's meta contribution would exceed `META_STAT_MULT_CAP` (R-15.9) | **enabled** | "Effect capped" badge (`05` Deferred Q-5.F default) |
| Locked | *(no prerequisites exist in MVP — `05` §9.4)* | never occurs | — |

No prerequisites exist between the five upgrades in MVP (`05` §9.4), so there is no locked state. A purchase is **hub-only** (`R-18.15`): the Purchases button refuses to appear mid-run because the laboratory screen is unreachable from `Run`. On a valid purchase `services/save/meta` deducts the cost, increments the level, persists once (`R-18.8`), and the row re-renders from the new durable state; the approved event `MetaUpgradePurchased` is what the UI reacts to (see `## Deferred`).

The laboratory reflects the **anti-trivialization cap** honestly: it shows "Effect capped" and still allows buying past the binding level (`R-15.9`; the cap is applied later in `recomputeDerivedStats`, `05` §5.3), rather than pretending the purchase is blocked.

### 4.4 `Statistics` (N6)

Renders exactly the persisted set of `R-15.1` / `05` §11.1, and nothing else (no per-run history — `05` §11.3 says the durable document holds only totals):

| Row | Field |
|---|---|
| Total runs | `totalRuns` |
| Total kills | `totalKills` |
| Bosses defeated | `bossesDefeated` |
| Stages completed | `stagesCompleted` |
| Creatures unlocked | `creaturesUnlocked` (derived from the unlock-set size, `05` §11.4) |
| Total playtime | `totalPlaytimeS`, formatted hh:mm:ss |
| Best survival time | `bestSurvivalTimeS` |
| Best run score | `bestRunScore` |
| Total Essence earned | `totalEssenceEarned` |

This screen has no "clear statistics" control: nothing in the rulebook grants one and adding it would be scope creep (`AGENTS.md` §5).

### 4.5 `SettingsHub` (N7) and `SettingsOverlay` (N11)

A single settings component rendered in two hosts (full-screen in the hub, modal over `PauseMenu`), backed by one settings store (§11). Closing either returns to its opener (§2.3). The full setting list is §11; nothing here mutates a run except a subset that is explicitly run-start-only (§11.4).

---

## 5. Character selection

`CharacterSelect` (N2) shows one creature at a time with a horizontal roster strip to switch; every field of init brief §12.2 is present. It reads the durable unlock set (R-15.7) and `CREATURE_DEFS` (`04`, `R-15.8`); it mutates nothing but the hub store's `selectedCreatureId`.

### 5.1 Layout and every displayed field

| Panel | Field | Source | Notes |
|---|---|---|---|
| Left (preview) | **model preview** | the creature's GLB, hub-scoped canvas | slow idle turntable; the run canvas is not involved (§3.2) |
| Left | visual identity | model, silhouette, materials, animation (`R-15.8`) | distinct silhouettes are a design pillar (init brief §1.3) |
| Header | **name** | `CREATURE_DEFS[id].name` | original IP |
| Header | **description** | `CREATURE_DEFS[id].description` | original IP (init brief §1.2) |
| Right (stats) | **stats** | base max health, base move-speed modifier, per-stat modifiers (`R-15.8`) | relative bars + numbers; values come from data, not from this doc |
| Right | **starting ability** | `startingAbilityId` → name, element, description (occupies active slot 1, `R-5.1`) | labelled "Starting ability" |
| Right | **passive** | `passiveId` → name + description | labelled "Passive" |
| Right | **ultimate** | `ultimateId` → name + description + its cooldown (`R-5.15`) | labelled "Ultimate" |
| Right | **unlock status** | `UNLOCK_DEFS` (R-15.7, `05` §10.6) | unlocked → "Unlocked"; locked → requirement text |
| Footer | **selection action** | "Select" button | enabled iff unlocked (§5.4) |

Angle values (none are shown on this screen) would follow `R-2.1` (degrees only in UI text); the only angle shown anywhere in the UI is the mouse-sensitivity note in settings (§11).

### 5.2 Locked-creature presentation

A locked creature is fully **inspectable** — name, description, stats, and all three abilities are shown — because the collection/select screens are how the player learns what they are working toward (init brief §9). The differences, and only these:

- the preview is desaturated/silhouetted;
- a single **locked banner** shows the unlock requirement verbatim from `UNLOCK_DEFS` (e.g. `bossDefeat guardian_rootbeast` → "Defeat the Rootbeast Guardian", `stageCompletion classic` → "Complete a Classic run");
- the **Select** button is **disabled** and labelled with the requirement, never hidden-but-clickable;
- keyboard/mouse can still move focus to it and read the panel (no trap).

### 5.3 Selection → run transition

`Select` on an unlocked creature records `selectedCreatureId` and pushes `ModeRegionSelect` (N3). N3 shows:

| Element | Options | Rule |
|---|---|---|
| **Mode** | `Classic`, `Survival` | R-1.3 (Challenge and co-op absent — out of MVP) |
| **Region** (Classic only) | the three regions of the single map, in order, region 1 selectable | `R-13.1`, `R-1.4`; the run always starts at region 1 — the control is a *preview of the route*, not a free pick |
| **Difficulty** | `Easy` / `Normal` / `Hard` | R-11.5 `DIFFICULTY_SETTING_MULT`; a run-start setting (§11.4) |
| Summary | the chosen creature, mode, difficulty | read-back |
| **Begin run** | primary action | builds `SimDeps` and calls `createSim` (`02` §2.1) |

"Begin run" is the only edge from N3 to `Run` (N8). Survival shows no region row (R-1.12: no regions) — the row is absent, not a disabled control.

### 5.4 Disabled states on this screen

| Control | Disabled when | Reason |
|---|---|---|
| `Select` (N2) | the highlighted creature is locked | R-15.7 — locked creatures cannot start a run |
| `Begin run` (N3) | no creature selected, or no mode chosen | the sim cannot be built without a `creatureId` and a `mode` (`SimDeps`, `02` §2.2) |

These are the only disabled controls on the two screens; each is disabled with a visible label explaining why.

---

## 6. In-game HUD

### 6.1 The data channel, stated once

Every HUD element below reads the **throttled UI-state projection** (`UiState`, `02-simulation.md` §9.2) unless its row says otherwise. The projection is published **on transition edges** (HP band change, level change, phase change, cooldown-ready change, boss phase change) **plus a low-frequency heartbeat at 10 Hz while `RUN_ACTIVE`** — it is never published per tick (`02` §9.2; the exact heartbeat rate is that doc's `[DEFAULT]`, carried forward here). The HUD therefore rerenders at most ~10×/s plus edges, never 60×/s, which is the whole point of the boundary (`AGENTS.md` §3, init brief §15.1).

Two column values recur and are defined here so the table can cite them:

- **"projection (edge)"** — updates when the projection republishes, i.e. on the named edge or the heartbeat; not per frame.
- **"event"** — the element subscribes to a discrete event from `02-simulation.md` §8.2 (`02` §9.3: event-driven pieces are separate from the steady-state projection).

Numbers that a row displays are always `UiState` fields or event payload fields; the HUD **formats** them but never computes them.

### 6.2 HUD element table

| # | Element | Displays | Data source (`02` §9.2 field / §8.2 event) | Update cadence | Screen anchor | Hidden / empty state |
|---|---|---|---|---|---|---|
| H1 | **Health bar** | current `hp` / `hpMax`, plus `shield` as a nested segment | projection `hp`, `hpMax`, `shield` | projection (edge on HP-band change + 10 Hz heartbeat) | bottom-left | never hidden; at 0 the run is ending (`R-7.8`) |
| H2 | **XP bar + level** | `level` label; fill = `xp / xpToNext` | projection `level`, `xp`, `xpToNext` (curve per `R-9.5`) | projection (edge on level change + heartbeat) | top-centre | at the level cap the bar shows **full + "MAX"**, no fill creep (`R-9.6`) |
| H3 | **Run timer** | `runTimeS` as mm:ss | projection `runTimeS` (`R-1.15` basis) | projection (heartbeat; ticks only advance in `RUN_ACTIVE`/`BOSS_INTRO`, `R-1.15`) | top-right | never hidden |
| H4 | **Region name** | the current region's display name | projection `regionIndex` → `RegionDef.displayName` (`07` §2, `R-13.1`) | projection (edge on `RegionTransitionCompleted`) | top-left | never hidden in `Run` |
| H5 | **Current objective** | the objective line | projection `objective` (a `string`, `02` §9.2) rendered verbatim | projection (edge + heartbeat) | top-left, under the region name | blank string renders nothing (no empty box) |
| H6 | **Ability icons + levels** | one slot per active ability: icon, `level`, and a radial cooldown sweep | projection `activeAbilities[]` = `{slotIndex, abilityId, level, cooldownLeft, cooldownMax}` (`R-5.1`, `R-5.17`) | projection (edge on cooldown-ready change + heartbeat) | bottom-centre | empty slots render as **empty sockets** up to the slot cap (`R-5.1`); never a fake ability |
| H7 | **Ultimate cooldown** | ultimate icon + radial cooldown + "ready" state | projection `ultimate` = `{abilityId, cooldownLeft, cooldownMax, ready}` (`R-5.15`) | projection (edge on ready change + heartbeat) | bottom-right | never hidden; shows the ultimate ready glow when `ready` |
| H8 | **Run currency** | Essence earned **this run** | projection `essenceRunTotal` | projection (heartbeat) | top-right, under the timer | never hidden; shows `0` at run start |
| H9 | **Boss health bar** | boss `hp` / `hpMax` | projection `boss` = `{handle, phase, hp, hpMax}` (`R-12.1`) | projection (edge on boss phase change + heartbeat) | top-centre, below the XP bar | **hidden when `boss` is `undefined`** (no boss alive) — present only during a boss encounter |
| H10 | **Boss phase pips** | "Phase n / `BOSS_PHASE_COUNT`" and lit pips | projection `boss.phase`; transitions from `BossPhaseChanged` | projection (edge on `BossPhaseChanged`) | on the boss bar | hidden with H9 |
| H11 | **Region/wave progress** | wave `k` of `WAVES_PER_WAVE_REGION` (wave regions) | events `WaveStarted` / `WaveCompleted` (`regionIndex`, `waveIndex`, `R-1.6`) | event | top-left, under the objective | hidden in the final-boss region and in Survival (no waves) |
| H12 | **Portal prompt** | "Hold position to activate" + a charge ring | events `PortalSpawned`, `PortalChargeChanged` (`chargeTicks`, `R-1.9`) | event | bottom-centre, above the ability bar | hidden until `PortalSpawned`; charge ring fills with `chargeTicks / (PORTAL_CHARGE_TIME_S × 60)` |
| H13 | **Status/effect chips** | active status kinds on the player with stack counts | events `StatusApplied` / `StatusExpired` (`R-8.3`) | event | under the health bar | hidden when the player carries no status instances |

Notes constraining specific rows:

- H1/H2/H8 read the **projection**, so a potion-fast HP change between heartbeats shows at the next edge or heartbeat — the UI is *not* a per-frame truth display, by design. This is a deliberate latency floor; the elements that must feel instantaneous (damage numbers, hit flashes) are event-driven and live in the render layer (§9).
- H2's fill is `xp / xpToNext` using the integer table (`R-9.5`, `R-16.6`); the UI does no `Math.pow`.
- H6's radial sweep uses `cooldownLeft / cooldownMax` for the **interval/cooldown** of that ability (`R-5.3`); cooldowns persist across pause and transitions (`R-5.17`), and the projection carries them, so the sweep is correct on resume.
- H3, H7, H8 use `R-1.15`, `R-5.15`, and the run ledger (`R-15.4`) respectively; the HUD never reads the ledger directly — `essenceRunTotal` is the projection's mirror of it.

### 6.3 The 10 Hz heartbeat, restated as a rule

**No HUD element may subscribe to a per-frame source.** The only per-frame path in the interface is the render layer's interpolation of world-space visuals (`09-presentation.md`), which is not the HUD. A HUD widget that re-renders every frame would violate `AGENTS.md` §3 and defeat the projection in `02` §9.2; it is a defect caught by the UI fixture-projection test (`14-testing.md`), which renders a HUD from a **static** `UiState` and asserts render counts do not grow with simulated time.

### 6.4 The run-currency and region persistence nuance

H8 (`essenceRunTotal`) resets to 0 at each new run, not at region transitions (`R-13.5`: build/level/XP/Essence carry over a region transition). H4/H11 reset with the region. H2 (level/XP) carries across transitions (`R-13.5`).

### 6.5 Screen anchors and layout

The HUD is a fixed screen-space overlay on top of the canvas, organised as: **top-left** region + objective + wave progress; **top-centre** XP bar with the boss bar beneath; **top-right** timer with run currency beneath; **bottom-left** health with status chips; **bottom-centre** the ability bar with the portal prompt above it; **bottom-right** the ultimate. All anchors are CSS flex regions inside `ui/hud`, using `ui/theme` tokens, scaled by the UI-scale setting (§11).

### 6.6 Boss health bar — phased presentation

The boss bar (H9/H10) appears on `BossIntroStarted` and disappears on `BossDefeated`/despawn. Its presentation encodes the boss's phase FSM (`R-12.3`, `R-12.2`) **without the UI computing the FSM**:

- **Phase pips**: `BOSS_PHASE_COUNT` pips; lit pips = `boss.phase` (1..N), from the projection; the pip lights on the `BossPhaseChanged` edge.
- **Phase transition**: during a `PHASE_TRANSITION` (`R-12.5`) the bar does **not** animate a fake refill; it briefly dims and shows "Phase n" as the pip advances. The sim already i-frames and telegraphs this (`R-12.5`); the bar only reflects it.
- **Enrage**: on `BossEnraged` the bar adds a persistent "Enraged" marker (`R-12.7`). No number is shown for the multipliers — they are rulebook values (`R-12.7`).
- **Thresholds**: the bar does **not** draw its own 66 %/33 % notches as separate truth; the pips are the truth. (`R-12.3` fixes the thresholds; the sim owns them.)
- The `damageCapPerHit`/CC-immunity rules (`R-12.10`) are not surfaced as bar UI; they are readable in play via the telegraphs (`09-presentation.md`).

### 6.7 Region/wave progress indicator

H11 is a **strip** in wave regions (region 1 and region 2, `R-1.5`): `WAVES_PER_WAVE_REGION` segments, `k` filled as `WaveCompleted` arrives for the current `regionIndex`. The elite final wave (`R-1.7`) is marked with an "Elite" tag on the last segment. During the inter-wave pause (`R-11.17`) the strip shows the completed count with no active sweep.

Because the projection does not carry `waveIndex`, H11 is **event-driven**; it is seeded on `Run` mount from the current `objective` string and `regionIndex`, then advanced by `WaveStarted`/`WaveCompleted`. If an event is missed across a region transition the strip re-seeds from the post-transition `regionIndex` and `RegionTransitionCompleted`. This is a design note, not an invented field — see `## Deferred` item 5.

---

## 7. Level-up overlay

`LevelUpOverlay` (N9) is a modal over the frozen run. It opens when the session enters `LEVEL_UP` and the `LevelUpOffered` event arrives (`02` §8.2, `05` §3.3); it reads candidates from `UiState.choice`.

### 7.1 Candidate card design

`CHOICE_COUNT` cards (`R-9.8`; the MVP presents exactly three — `05` §4.4). Each card, per init brief §12.4:

| Field | Rendered from | Notes |
|---|---|---|
| **Icon** | the def's `iconId` (`04` §3), resolved through the icon table | UI never hardcodes an icon by name |
| **Name** | `UpgradeDef.name` | original IP |
| **Description** | `UpgradeDef.description` | |
| **Rarity** | the candidate's `rarity` (`R-10.2`) | shown as a **labelled** chip (Common/Rare/Epic/Legendary) + a distinct border glyph — never colour alone (§12) |
| **Current and new level** | `current` = the source's level (0 if the upgrade is unowned); `new` = `current + 1` | for `NewAbility` the level row reads "New"; for `Special`/evolution it reads "Evolve" |
| **Actual effect** | the effect copy: for an `AbilityUpgrade` it is the ability track's `effectText` for the new level (`04` §6, verbatim); otherwise the def's effect text | the card shows the **real** delta, not flavour |
| **Category tag** | the candidate's category (`R-10.1`) | helps the player read "is this a new ability or an upgrade" |

```ts
// ui/overlays/level-up/level-up-view.ts — pure view model, no sim
interface LevelUpCardView {
  upgradeDefId: UpgradeDefId;
  name: string;
  description: string;
  iconId: string;
  rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary';
  category: 'NewAbility' | 'AbilityUpgrade' | 'Attribute' | 'Passive' | 'Special';
  currentLevel: number;      // 0 when unowned
  newLevel: number;          // currentLevel + 1 (or the evolution output's start level, R-10.12)
  effectText: string;        // the real effect copy
  drawnIndex: number;        // ordering key: ascending drawnIndex (R-9.9)
}
interface LevelUpView {
  level: number;             // the level being resolved
  cards: LevelUpCardView[];  // ascending drawnIndex (R-9.9), stable order
  rerolls: number;           // R-9.10 budget, from UiState.choice
  banishes: number;          // R-9.10 budget
}
```

Card order is **ascending `drawnIndex`** (`05` §4.2), with the ties the rule fixes (`R-9.9`); the UI does not re-sort. This order must be stable across a reroll only in the sense that a fresh draw yields a fresh order — the UI never reorders what it is given.

### 7.2 Rarity presentation

Rarity (`R-10.2`) is conveyed by **three redundant channels** together: a rarity label word, a border/style treatment, and a small shape glyph. No rarity is distinguishable by colour alone (§12). Rarity does not change the card's layout (a Legendary card is not an unreadable ornament); it changes accent, never legibility.

### 7.3 Reroll / banish / skip affordances

| Affordance | Budget source | Enabled when | Disabled state | Effect (command) |
|---|---|---|---|---|
| **Reroll** | `UiState.choice.rerolls` (`R-9.10`, `REROLLS_BASE`) | `rerolls > 0` | **disabled + "No rerolls"** when 0 — the base loop has none (`R-9.10`) | `bridge.reroll()` → fresh draw (`05` §4.5) |
| **Banish** | `UiState.choice.banishes` (`BANISHES_BASE`) | `banishes > 0` **and** a card is focused/selected as the banish target | disabled + "No banishes" when 0 | `bridge.banish(id)` → permanently removes that offer for the run (`R-9.10`) |
| **Skip** | n/a — always available (`R-9.10`) | always | never disabled | `bridge.skipLevelUp()` → banks `SKIP_ESSENCE` (`R-9.10`) |

`REROLLS_BASE` and `BANISHES_BASE` are both zero in the MVP (`R-9.10`), so the reroll and banish controls render **present but disabled with the "No …" label** — this is the legal partial state (`AGENTS.md` §5): the mechanic exists as a settable count in the rulebook and the control is a labelled, disabled affordance, not a fake button. A reroll used when no eligible upgrade remains is refunded by the sim (`R-18.20`, `05` §4.5), so the UI never needs to model that case — it just reflects the returned budget.

### 7.4 Keyboard and mouse interaction

| Input | Action |
|---|---|
| Mouse hover / click on a card | focus / select |
| `1` / `2` / `3` | select card by position (same order as displayed) |
| `Tab` / `Shift+Tab`, `←` / `→` | move focus between cards |
| `Enter` / `Space` | select the focused card |
| `R` | reroll (disabled when none) |
| `B` | banish the focused card (disabled when none) |
| `S` | skip this level-up |
| `Esc` | **inert** — there is no close action (`05` §3.4) |

Selecting a card sends `bridge.selectUpgrade(id)`; the sim applies it at `LU_APPLY` on the next tick (`05` §3.2) and the overlay closes when the projection reports the level-up resolved. `Space` is safe to reuse for "confirm" here because movement/jump are frozen during `LEVEL_UP` (`R-14.3`, `R-14.4`) and `pressed` bits are cleared on entering `LEVEL_UP` (`R-18.2`) — a jump press cannot leak into the frozen sim.

### 7.5 Disabled states, enumerated

The only disabled controls on this overlay are **Reroll** and **Banish** when their budget is zero (§7.3). Every card is always selectable; Skip is always enabled. No card is ever disabled (a candidate is by construction eligible — `R-10.6`, `05` §4.2).

### 7.6 The queued multi-level case

A single orb can cross several thresholds, producing a `pendingLevelCount > 1` queue (`05` §2.5, `R-9.9`). The UI handles this without changing the overlay's shape:

- The overlay resolves **one level at a time**; on selection/Skip the sim loops `LU_EXIT → LU_PRESENT` immediately while levels remain (`05` §3.2), republishing `LevelUpOffered` with the next `level` and a **fresh** `candidates` set.
- Because the **grace step does not re-run** for a queued level (`05` §3.3), the overlay reopens on the same frame the previous one closes — it must not play its open animation again on a queued reopen, or the player sees a stutter. The overlay tracks a `queueDepth` derived from consecutive `LevelUpOffered` events and suppresses the entry animation for depth > 1.
- The reroll/banish budgets are **per run**, not per screen (`R-9.10`), so they do **not** refresh between queued levels; the budget shown is whatever `UiState.choice` reports.

### 7.7 Relationship to the pause matrix (`02` §6)

The overlay is the UI face of the `LEVEL_UP` row of the pause matrix (`02-simulation.md` §6):

- On entry the session is `LEVEL_UP`; after the `LEVEL_UP_GRACE_TICKS` grace (`R-14.4`) all gameplay systems are frozen except `CleanupSystem` and `UpgradeSystem` (selection resolution only) — so the world behind the overlay is still, and the HUD values behind it hold.
- The projection continues to publish `choice` while `LEVEL_UP` (the level-up candidate set is part of `UiState`, `02` §9.2), so the overlay is fed the same way the HUD is.
- On resolution the session returns to `RUN_ACTIVE` (`05` §3.2) and the overlay unmounts; the accumulator was already cleared on state entry (`R-18.9`), so no paused time is banked.
- A death during grace or with a queued level-up **discards** the level-up (`R-18.7`, `05` §3.5): the sim goes to `RUN_RESULTS` and the overlay is torn down by the route (→ `RunResults`); the UI must not fight this — it simply follows the `SessionPhaseChanged` event.

---

## 8. Pause and run results

### 8.1 `PauseMenu` (N10)

Opened by `Esc` during `RUN_ACTIVE`/`BOSS_INTRO`, which requests `PAUSED` (`R-14.9`). While `PAUSED`, `02` §6 freezes essentially all gameplay systems; the UI is live. Contents, per init brief §12.5:

| Panel | Content | Source | Notes |
|---|---|---|---|
| Header | "Paused", run seed short-id, region name, timer | projection `regionIndex`, `runTimeS` | frozen values |
| Buttons | **Resume**, **Settings**, **Exit run** | — | Resume clears the accumulator (`R-14.9`, `R-18.9`) |
| **Current build inspector** | the player's actives (slot, ability, level, evolution state), passives, attributes | projection `activeAbilities[]` + the build summary the projection carries | read-only list; no reordering in MVP |
| **In-pause statistics panel** | current run's live counters | projection's run-stat mirror: level, XP, kills, damage dealt/taken, Essence this run, region/wave | the same counters that seed the `RunResult` (`R-15.4`) |

The build inspector is a **read-only** view of the current build — the player cannot drop or reorder abilities here (nothing in the rulebook grants it; adding it would be scope creep). It does not read `sim`; it renders the projection's set.

**Exit run** requires a **confirm step** ("Abandon this run? Essence earned is kept.") because it is destructive-ish; on confirm it calls `bridge.abandonRun()` → `RUN_RESULTS` with outcome `abandoned` (`R-1.11c`). There is no "Quit to desktop" mid-run beyond this path.

### 8.2 Relationship to the pause matrix (`02` §6)

- Only `RUN_ACTIVE` and `BOSS_INTRO` may request `PAUSED` (`02` §6 legal transitions); `Esc` during `LEVEL_UP` is inert (§7.4), during `RUN_RESULTS` is inert, and during `PAUSED` it is the **Resume** action.
- The pause never advances the run timer (`R-1.15`), cooldowns (`R-5.17`), or the accumulator (`R-18.9`) — the UI simply stops driving the loop; the frozen projection behind the menu shows the paused values.
- `Services` that are not gameplay (settings persistence, audio) remain live while paused, which is why Settings works inside the pause (§11).

### 8.3 `RunResults` (N12)

Reached when the session enters `RUN_RESULTS` — player death (`R-7.8`) or final-boss victory (`R-1.11a`) — or via `PauseMenu → Exit run` (abandoned, `R-1.11c`). It is a full-screen overlay over the frozen run, fed by the `RunEnded` event's `RunResult` payload (`05` §6).

Every field of init brief §12.5 plus the run-result payload:

| Field | Source (`RunResult`, `05` §6) | Notes |
|---|---|---|
| Outcome | `outcome` (`victory` / `dead` / `abandoned`) | drives the headline; `abandoned` is labelled as such |
| Run time / survival time | `runTimeS`, `survivalSeconds` | `survivalSeconds` is the Survival-mode metric (`R-1.13`) |
| Player level | `playerLevel` | |
| Regions cleared | `regionsCleared` | |
| Kills | `totalKills`, with the by-tier breakdown `killsByTier` | breakdown shown as a small table |
| Bosses defeated | `bossesDefeated` (the guardian counts as a boss kill; the unlock it grants is `R-15.7`) | |
| Damage dealt / taken | `damageDealt`, `damageTaken` | |
| Score | `score` (`R-1.13` `score` formula) | Classic vs Survival scores are not compared (they use different formulas, `R-1.13`) |
| Essence earned | `essenceEarned`, plus `essenceBySource` | the ledger split (`R-15.4`) — kills, objectives, bosses, survival bonus |
| Unlocks earned | `unlocksEarned` | the creature ids unlocked this run (`R-15.7`) |
| Seed | `runSeed`, `mode`, `contentVersion` | shown for reproducibility (`R-16.8`) |

### 8.4 The reward / unlock reveal sequence

A short, **skippable** sequence (any key/click advances; nothing here is a timed gate), in order:

1. **Outcome headline** — e.g. "Defeated" / "Region Cleared" / "Run Abandoned".
2. **Stat roll-up** — the table above, revealed as a whole (no count-up animation for users with reduced motion, §12).
3. **Essence reveal** — `essenceBySource` items tick into a total; the durable balance updates from the settle write (`RunResultCommitted`, see `## Deferred`). With reduced motion, the total appears instantly.
4. **Unlock reveal** — one card per id in `unlocksEarned` (`CreatureUnlocked`, see `## Deferred`), shown with the creature's silhouette resolving into full colour; with reduced motion, shown static.
5. **Actions** — **Retry** and **Main Menu**.

The reveal is *presentation of data already in `RunResult`*; it never computes Essence or unlocks itself. If the settle write has not yet been acknowledged, the actions **wait briefly** (a labelled "Saving…" chip) rather than showing an uncommitted balance — the screen never displays a number it cannot stand behind.

### 8.5 Retry semantics

**Retry starts a genuinely new run.** Explicitly:

| Retained | Re-rolled / reset |
|---|---|
| the creature (`creatureId`), mode, difficulty (the run's `SimDeps`) | the **`runSeed`** — a new seed (`R-1.2`), so layout, offers and drops differ |
| nothing else from the sim | all run state: player build, level, XP, Essence-this-run, region/wave, RNG streams (`R-1.2`) |
| the durable save (Essence balance, unlocks, meta levels) | — these persist across Retry as across any run (§4.3) |

Mechanically Retry calls `bridge.restartRun()`: the run route tears down the current sim and canvas, builds a fresh `SimDeps` from the same creature/mode/difficulty, generates a new seed, and calls `createSim` (`02` §2.1). A Retry from an `abandoned` result is identical to a Retry from a `dead` result.

---

## 9. Damage numbers, telegraphs and floating text

Combat readability is split across two documents along one line: **screen-space UI belongs here; world-space rendering belongs to `09-presentation.md`.** This section owns the split, the UI-layer policy, and the caps; it does not own the sprites, fonts or emitters, which `09` owns.

### 9.1 Ownership split

| Element | Owner | Where it lives | Data source |
|---|---|---|---|
| Damage numbers (floating `-12`) | **`09-presentation.md`** | world-space, pooled sprites above the hit entity | `DamageDealt` event (`02` §8.2) |
| Hit flash / impact VFX | `09` | world-space | `DamageDealt` |
| Boss/attack telegraphs (ground decals, wind-up tells) | `09` | world-space | `TelegraphStarted` (`R-12.6`) |
| Screen shake | `09` (gated by this doc's toggle, §12) | camera | `R-4.5` |
| **Damage-number cap & aggregation policy** | **this doc (policy), `13` (value)** | — | — |
| **Toggle to disable damage numbers** | **this doc (§12)** | settings | — |
| Floating **UI** text (e.g. "Level 5", "+200 Essence", unlock toasts) | **this doc** | screen-space, `ui/hud`/`ui/overlays` | projection edges / events |
| Off-screen enemy/objective indicators | this doc (anchor policy), `09` (drawing) | edge-of-screen | event |

The rule of thumb: **if the text must sit at a world position and move with the camera, `09` owns it; if it is pinned to a screen region, this doc owns it.**

### 9.2 The damage-number cap and aggregation policy

Damage numbers are the classic screen-flood; the cap exists so they cannot. This document **adopts `13-performance.md`'s tier cap** rather than inventing one:

- **Live cap** = `13-performance.md`'s `PERF_DAMAGE_NUMBERS_LIVE_MAX`, which decreases per degradation tier (§3 row 8 / §5 x of `13`). The render layer must never hold more than the tier's max live number sprites.
- **When the pool is full**, the policy is **accumulate, do not drop silently**: rather than discarding the newest hit, the render layer merges the incoming damage into the **nearest live number** on the same entity within a short window and re-renders it with the summed value (a rising counter), so no damage is invisible and no number is a lie. The accumulation window and merge radius are `[DEFAULT]` values, recorded in `## Deferred` (they are tuning, not a rule).
- **Aggregation by group**: multi-hit and AoE hits on the same entity inside one window collapse into one number for that entity; the count of collapsed hits may be shown as a small ×n suffix.
- **Boss hits are exempt from merge-into-neighbour** where the merge would hide a `damageCapPerHit` clamp (`R-12.10`) — a clamped hit must be visibly singular so the player can read the cap.

The tier change is driven by the same degradation controller `13` defines; the UI reads the **effective tier** as a read-only value (it does not choose it) and adjusts nothing but its own scale (§11).

### 9.3 Floating UI text (this doc's own layer)

Floating UI text that is *not* world-anchored (level-up banners, Essence-earned toasts, unlock banners, region-entry title cards) is:

- **screen-space**, anchored to a HUD region, not to an entity;
- **event-driven** (one toast per event, never per frame);
- **capped and queue-limited**: at most a small fixed number of concurrent toasts (`[DEFAULT]`, `## Deferred`), with older non-critical toasts collapsing into a counter rather than stacking into the play area;
- **motion-gated** by the reduced-motion flag (§12): with reduced motion, toasts cross-fade instead of sliding/springing.

A region-entry title card is the only full-width centered UI banner; it is short-lived, non-blocking, and suppressed under reduced motion (fade only).

### 9.4 Telegraph legibility (the seam this doc sets, `09` implements)

Telegraphs are drawn by `09`, but this document fixes the constraint that makes them readable: **a telegraph must be distinguishable without colour** (§12) — a shape/pattern difference (e.g. a filled vs hatched decal) accompanies any colour cue, and telegraph timing follows `R-12.6` (the sim owns the wind-up length; the renderer animates the decal over exactly that duration, never a decorative one). The sim telegraph duration is simulation truth (`R-12.6`); the renderer must not stretch it for looks.

---

## 10. Input model

### 10.1 The two consumers, and why they do not conflict

There are exactly two input consumers, and they are separated by **ownership of the key**, decided statically by the current session phase:

1. **`services/input` → `InputFrame`** (sampled, gameplay). Movement, camera look, jump, dash, ultimate and lock-on are sampled by `services/input` each rendered frame and latched into an `InputFrame` (`02` §3.5) consumed by the sim. This is the "`commands down`" path for *continuous* gameplay input; it is not a UI event.
2. **React UI handlers** (event-driven, menus). Pause, menu navigation, level-up selection, reroll/banish/skip, and settings controls are handled by React `onKeyDown`/`onClick` and never enter the `InputFrame`.

They cannot conflict because:

- **A key is owned by exactly one consumer at a time**, gated by session phase. While a modal overlay (`PAUSED`, `LEVEL_UP`, `RUN_RESULTS`) is open, `services/input` stops sampling gameplay keys (it emits a **zeroed** movement axis and all-clear buttons), and the UI owns the keyboard. While `RUN_ACTIVE`/`BOSS_INTRO`, the UI owns only the Pause key; every other key belongs to `services/input`.
- **`pressed` bits are cleared on every state entry** (`R-18.2`), so a press that lands as an overlay opens cannot leak into the frozen sim as a buffered edge.
- **The sim's own phase gating is the backstop** (`R-14.3`, `R-14.4`): even if a stray axis arrived, movement is frozen during `LEVEL_UP`/`PAUSED`. The UI's modality gate is a UX nicety layered on a sim guarantee.

```ts
// services/input — design shape (no body)
interface InputSample {           // one rendered frame of raw input
  moveX: number; moveY: number;   // -1..1, already camera-relative intent (R-3.3)
  lookDx: number; lookDy: number; // raw pointer delta, scaled by camSensitivity (R-4.2)
  jump: boolean; dash: boolean; ultimate: boolean; lockOn: boolean;
}
// → latched into InputFrame: { move, aimYaw, aimPitch, buttons, pressed, seq } (02 §3.5)
```

### 10.2 Default key map

The rulebook fixes the *ultimate* default key (`R-5.15`: `R`) and lock-on (`R-4.4`: `Q`); it does not fix the rest, so the remaining bindings are this document's **[DEFAULT — see `## Deferred`]** values:

| Action | Default binding | Consumer | Rule |
|---|---|---|---|
| Move (camera-relative) | `W` `A` `S` `D` | `InputFrame.move` | `R-3.3`, `R-14.6` |
| Camera look (yaw/pitch) | mouse move (pointer-lock) | `InputFrame.aimYaw`/`aimPitch` (derived, `R-14.7`) | `R-4.2`, `R-4.7` |
| Jump | `Space` | `InputFrame` `JUMP` bit | `R-3.8` |
| Dash | `Shift` (left) | `InputFrame` `DASH` bit | `R-3.13` |
| Ultimate | `R` | `InputFrame` `ULTIMATE` bit | `R-5.15` |
| Lock-on / cycle target | `Q` | `InputFrame` `LOCK_ON` bit | `R-4.4` |
| Pause / resume | `Esc` (alias `P`) | **React UI** | `R-14.9` |
| Menu confirm | `Enter` / click | **React UI** | — |
| Menu back / cancel | `Esc` | **React UI** | — |
| Level-up card 1/2/3 | `1` `2` `3` | **React UI** | §7.4 |
| Level-up focus | `Tab` `Shift+Tab` `←` `→` | **React UI** | §7.4 |
| Level-up reroll / banish / skip | `R` / `B` / `S` | **React UI** (only while `LEVEL_UP`) | §7.4 |

The `InputFrame` button bits are fixed by `02` §3.5 — `JUMP=1`, `DASH=2`, `ULTIMATE=4`, `LOCK_ON=8`, `INTERACT=16`. `INTERACT` is declared in the contract but no MVP action consumes it; it is therefore **not bound to any key and not shown in the key list** (§2.4).

### 10.3 Pointer lock and mouse sensitivity

- Clicking the run canvas requests **Pointer Lock**; mouse deltas then drive aim yaw/pitch (`R-4.2` angles; `R-14.7` aims derived from angles, never the reverse).
- `Esc` exits pointer lock (browser behaviour) *and* is mapped to Pause; the input service treats the pointer-lock exit as the pause request, so there is one player-visible action.
- **Mouse sensitivity is exposed** as the `camSensitivity` setting (`R-4.2`), applied to the pointer delta before it becomes `aimYaw`/`aimPitch`. Range and default are the rulebook's (`R-14.11` settings list); the UI presents it as a slider with a live preview, in "degrees" units per `R-2.1`.
- `invertY` (if shipped) and `camSensitivity` are the only camera feel settings in MVP (init brief §12.6); camera distance/FOV that `13` may expose are read-only diagnostics, not player settings.

### 10.4 Gamepad stance

Per init brief §3.3, gamepad support is **optional and post-desktop**; this document **declares gamepad out of MVP**. The seam is named so it is cheap later:

- `services/input` already produces an `InputFrame` (§10.1); a gamepad backend is a **second producer of the same `InputFrame`** (sample pad → latch), needing **no** change to the sim, the UI, or the projection. That is the whole seam: `InputFrame` is the abstraction, and it already exists (`02` §3.5).
- Rebinding and a controller-config screen are **not** shipped (they would be scope the brief did not ask for). The key map is fixed at the defaults in §10.2. A read-only "Controls" panel in Settings (§11) lists the bindings; it does not rebind.

---

## 11. Settings

One settings store, `ui/store/settings-store.ts`, backed by `services/settings`, persisted through `services/save` (`R-18.8`: a settings change is written once, debounced). The persisted shape is owned by `12-save.md`; this document owns the **control set** and the **live-vs-restart** classification.

### 11.1 The setting list (MVP)

| Setting | Control | Values / range | Owner of the value | Persisted |
|---|---|---|---|---|
| **Graphics quality tier** | dropdown | `Auto`, `High`, `Medium`, `Low` — **exactly `13-performance.md`'s tiers**, no new ones | `13` | yes |
| **Master volume** | slider | 0–100 % | `services/audio` | yes |
| **Music volume** | slider | 0–100 % | `services/audio` | yes |
| **SFX volume** | slider | 0–100 % | `services/audio` | yes |
| **Mouse sensitivity** | slider | `camSensitivity` range (`R-4.2`) | `services/input` | yes |
| **Invert Y** | toggle | on/off | `services/input` | yes |
| **UI scale** | segmented | `0.8`, `1.0`, `1.25`, `1.5` **`[DEFAULT]`** | `ui/theme` | yes |
| **Screen shake** | toggle | on/off (feeds `reduceMotion`, `R-4.5`) | `13`/`09` (effect), this doc (control) | yes |
| **Damage numbers** | toggle | on/off | `09` (effect), this doc (control) | yes |
| **Reduced motion** | toggle | on/off (`reduceMotion`, `R-14.11`) | render + sim-at-run-start | yes |
| **Difficulty** | segmented | `Easy` / `Normal` / `Hard` (`R-11.5`) | sim (`RunConfig`) | yes |
| **Controls (read-only)** | panel | the §10.2 bindings | this doc | no |

No FOV slider, no resolution picker, no fullscreen toggle, and no key rebinding are shipped — none is asked for by init brief §12.6, and the browser owns fullscreen/resolution. `qualityTier` maps 1:1 onto `13-performance.md`'s tiers; this document **does not invent a tier** (`13` §3).

### 11.2 Where settings live

- **UI store**: in-memory current values, the single source the screens read.
- **Persistence**: `services/settings` serialises the store and hands it to `services/save`, which writes it in the single durable document (`R-18.8`). The settings shape and version are owned by `12-save.md`.
- **Defaults**: applied on first boot when no durable document exists (the defaults themselves are rulebook values where the rulebook gives them, e.g. `camSensitivity`; UI-scale and the key map are this doc's `[DEFAULT]`s).
- A settings change is a **hub-level or pause-level** action; it is always allowed in the hub, and allowed from `PauseMenu` because settings are a non-gameplay service (§8.2).

### 11.3 Live vs restart

| Setting | Takes effect | Note |
|---|---|---|
| Graphics quality tier | **live** | `13` §9.1 pins that a tier change is applied without a reload; the UI just sets the tier and the degradation controller reacts |
| Master / Music / SFX volume | **live** | audio services respond immediately |
| Mouse sensitivity, Invert Y | **live** | applied to the next pointer sample |
| UI scale | **live** | CSS-variable change on the root; no reload |
| Screen shake / Damage numbers | **live** | render toggles (§9.2, `R-4.5`) |
| Reduced motion | **live for rendering; run-start for simulation** | the render shadow is live, but the boss-intro duration it feeds is read once at run construction and passed into the sim (`R-14.11`: "never read from the DOM mid-run"), halving it (`R-12.9`) and framing (`R-4.6`) at the next boss intro. The control is labelled so this is not surprising |
| Difficulty | **run-start only** | baked into the sim's `RunConfig` at `createSim`; changing it mid-run does **not** apply (the control is on `ModeRegionSelect`, §5.3, and is not offered inside a run) |

The `Reduced motion` and `Difficulty` rows are the only two that are not fully live; both carry their timing in the control's helper text so the player is not misled.

### 11.4 The run-start-only controls, restated

`Difficulty` is chosen on `ModeRegionSelect` (§5.3) and is fixed for the run. It is shown read-only in the pause settings so the player can see the current run's difficulty, but its control is disabled inside a run with the label "set at run start". No other setting is run-start-only.

---

## 12. Accessibility

Proportional to an MVP: this is the set the init brief's spirit and `R-14.11`'s flags support, and nothing more. It is not a full accessibility suite (no screen-reader narration of gameplay, no full remap) — those are named as deferred, not half-built.

### 12.1 No information conveyed by colour alone

The rule, applied everywhere status or category is shown: **every colour cue has a redundant non-colour channel.**

| Surface | Redundancy |
|---|---|
| Rarity (cards, collection) | rarity **word** (Common/Rare/Epic/Legendary) + a **shape glyph** + the accent colour (`R-10.2`) |
| Boss phase pips | numeric "Phase n / N" text beside the pips (`R-12.3`) |
| Status/effect chips | a **distinct icon shape** per status kind and a stack-count numeral (`R-8.3`) |
| Element type (abilities/enemies) | an element **glyph** + label, not colour alone |
| Health / XP bars | numeric values shown alongside the bar, plus shape/length, not colour alone |
| Telegraphs (`09`) | shape/pattern difference accompanies colour (§9.4) |
| Level-up "ready"/"disabled" affordances | text label ("No rerolls") plus the disabled styling, never colour only |

### 12.2 The MVP toggles

| Toggle | Effect | Rule |
|---|---|---|
| **Reduced motion** | disables screen shake entirely (`R-4.5`); halves the boss-intro duration (`R-12.9`), which the run reads at construction (`R-14.11`); the boss framing follows (`R-4.6`); makes UI reveals/title-cards fade instead of slide/spring; disables the character-select turntable spin | `R-14.11` |
| **Screen shake** | a direct on/off that also sets the rotation part of `reduceMotion` (`R-4.5`) | `R-4.5` |
| **Damage numbers** | hides the world-space numbers (owned by `09`), leaving only the HP bar motion | §9.2 |
| **UI scale** | `0.8`–`1.5` (§11.1) — scales HUD, menus and card text | this doc |

### 12.3 Reduced-motion behaviour, stated concretely

With `reduceMotion` on:

- no camera shake (`R-4.5`) and the boss-intro duration is halved (`R-12.9`) with framing following (`R-4.6`);
- the run-results reveal (§8.4) shows final values directly — no counting, no cards flying in;
- toasts and the region-entry title card cross-fade in place (§9.3);
- the level-up overlay opens/closes by fade, with no card-flip; this also covers the queued-reopen path (§7.6);
- the character-select turntable does not auto-rotate.

The **sim-side** half of `reduceMotion` (the boss-intro duration handed to the sim) is read at run construction and is not live mid-run (`R-14.11`, §11.3) — the control's helper text says so.

### 12.4 Explicitly out of MVP

Screen-reader narration of gameplay, full key **rebinding**, colour-blind **palette** selection, subtitle/caption systems, and a dedicated high-contrast mode are **not in this phase** and are not rendered as disabled controls (they would be unimplemented menus). They are recorded in `## Deferred` as future work so the intent is not lost. Where a simple property already satisfies a concern (the colour redundancy in §12.1 satisfies the common colour-vision cases without a palette picker), that is preferred over adding a setting.

---

## 13. Responsive and platform policy

**Desktop-first, single supported class.** The game targets mouse+keyboard on a desktop browser.

| Concern | Policy |
|---|---|
| **Minimum supported viewport** | `1280 × 720` CSS px **`[DEFAULT]`** — the HUD's six anchor regions and the three-card level-up row are laid out to fit here without overlap |
| **Below minimum** | between `960 × 540` and the minimum, the app runs and the HUD stays legible via the **UI-scale floor** (`0.8`) plus a single non-blocking banner ("Best played at 1280×720 or larger"); no feature is disabled |
| **Unsupported floor** | below `960 × 540` the run route refuses to start a run and shows a labelled notice with the required minimum; the hub screens remain navigable |
| **Aspect ratio** | any ≥ 16:9-ish desktop ratio; the HUD anchors to the viewport edges, and the canvas fills the route |
| **Mobile / touch** | **out of MVP** (init brief §3.3 desktop-first; no touch controls are designed) |
| **Gamepad** | out of MVP, seam named (§10.4) |
| **Window resize / DPR** | the canvas resizes live (`13` owns renderer sizing); the UI re-lays-out; no reload |
| **Fullscreen** | the browser's own fullscreen (no in-app control) — not a shipped setting (§11.1) |

Touch handlers, on-screen sticks, and a mobile layout are **not** built; a mobile browser meets the unsupported-floor notice above, which is the honest "not in this phase" outcome rather than a fake mobile UI.

---

## 14. Traceability

In-scope rule IDs, the section of this document that implements them, and the module that owns the implementation. (Rule IDs are owned by `01-core-rules.md`; this table shows where the UI discharges them.)

| R-ID | Subject (as used by the UI) | Section | Module |
|---|---|---|---|
| `R-1.3` | mode selection (Classic/Survival) | §5.3 | `ui/hub` |
| `R-1.6` | waves per region (progress strip) | §6.2 H11, §6.7 | `ui/hud` |
| `R-1.7` | elite final wave marker | §6.7 | `ui/hud` |
| `R-1.9` | portal charge prompt | §6.2 H12 | `ui/hud` |
| `R-1.11` | run end conditions (results) | §8.3 | `ui/overlays` |
| `R-1.13` | score & survival scoreboard | §8.3 | `ui/overlays` |
| `R-1.14` | session phases / lifecycle | §2, §7.7, §8.2 | `ui/store`, `ui/overlays` |
| `R-1.15` | run timer semantics | §6.2 H3 | `ui/hud` |
| `R-2.1` | angles in degrees only in UI text | §10.3 | `ui/hub` |
| `R-3.3` | camera-relative movement | §10.1, §10.2 | `services/input` |
| `R-3.8` | jump | §10.2 | `services/input` |
| `R-3.13` | dash | §10.2 | `services/input` |
| `R-4.2` | camera sensitivity | §10.3, §11.1 | `services/input` |
| `R-4.4` | lock-on / target cycle | §10.2 | `services/input` |
| `R-4.5` | screen shake / reduce-motion | §11.3, §12.2 | `render`/`13` (control: `ui/hub`) |
| `R-4.6` | boss-intro framing under reduce-motion | §11.3, §12.3 | `render` (control: `ui/hub`) |
| `R-4.7` | aim derived from angles | §10.3 | `services/input` |
| `R-5.1` | ability slots (icon bar, empty sockets) | §6.2 H6 | `ui/hud` |
| `R-5.3` | cooldown radial (interval source) | §6.2 H6 | `ui/hud` |
| `R-5.15` | ultimate cooldown + default key | §6.2 H7, §10.2 | `ui/hud`, `services/input` |
| `R-5.17` | cooldowns persist across pause | §6.2 H6, §8.2 | `ui/hud` |
| `R-7.8` | player death → results | §8.3 | `ui/overlays` |
| `R-8.3` | status/effect chips | §6.2 H13, §12.1 | `ui/hud` |
| `R-9.5` | XP curve (bar fill) | §6.2 H2 | `ui/hud` |
| `R-9.6` | level cap ("MAX") | §6.2 H2 | `ui/hud` |
| `R-9.8` | level-up FSM / `CHOICE_COUNT` | §7.1 | `ui/overlays` |
| `R-9.9` | candidate ordering (stable `drawnIndex`) | §7.1 | `ui/overlays` |
| `R-9.10` | reroll/banish/skip budgets | §7.3 | `ui/overlays` |
| `R-9.11` | fallback ladder (always a legal offer) | §7.5 | (sim-owned; UI renders) |
| `R-10.1` | upgrade category tags | §7.1 | `ui/overlays` |
| `R-10.2` | rarity presentation | §7.2, §12.1 | `ui/overlays` |
| `R-10.6` | candidate eligibility | §7.5 | (sim-owned; UI renders) |
| `R-10.12` | evolution reveal / "Evolve" label | §7.1 | `ui/overlays` |
| `R-11.5` | difficulty setting | §5.3, §11.1, §11.4 | `ui/hub` |
| `R-11.17` | inter-wave pause (strip state) | §6.7 | `ui/hud` |
| `R-12.1` | boss health bar | §6.2 H9 | `ui/hud` |
| `R-12.3` | boss phases (pips) | §6.2 H10, §6.6 | `ui/hud` |
| `R-12.5` | phase transition (bar does not fake a refill) | §6.6 | `ui/hud` |
| `R-12.7` | enrage marker | §6.6 | `ui/hud` |
| `R-12.10` | damage cap (singular clamped hit) | §9.2 | `09`/`ui` |
| `R-13.1` | region names | §6.2 H4 | `ui/hud` |
| `R-13.5` | what carries across a region transition | §6.4 | `ui/hud` |
| `R-14.3` | movement gating during overlays | §7.4, §10.1 | (sim-owned; UI respects) |
| `R-14.4` | level-up grace (frozen systems) | §7.7 | (sim-owned; UI respects) |
| `R-14.6` | `InputFrame` contract | §10.1, §10.2 | `services/input` |
| `R-14.7` | aim derivation | §10.3 | `services/input` |
| `R-14.9` | pause state | §8.1, §8.2 | `ui/overlays` |
| `R-14.11` | accessibility flags / settings | §11.1, §12 | `ui/hub` |
| `R-15.1` | statistics set | §4.4 | `ui/hub` |
| `R-15.4` | run essence ledger (`essenceBySource`) | §6.2 H8, §8.3 | `ui/hud`, `ui/overlays` |
| `R-15.5` | meta upgrade list / max level | §4.3 | `ui/hub` |
| `R-15.7` | unlocks / creature roster (guardian-defeat unlock shown in results) | §4.2, §5.2, §8.3 | `ui/hub`, `ui/overlays` |
| `R-15.8` | creature record fields | §4.2, §5.1 | `ui/hub` |
| `R-15.9` | meta cap ("Effect capped") | §4.3 | `ui/hub` |
| `R-15.11` | purchase cost / no pay-to-win | §4.3 | `ui/hub` |
| `R-16.6` | integer XP table | §6.2 H2 | (data; `ui/hud` consumes) |
| `R-16.8` | content version string (build footer, results seed row) | §4.1, §8.3 | `ui/hub`, `ui/overlays` |
| `R-18.2` | input edge clearing on state entry | §7.4, §10.1 | `services/input` |
| `R-18.7` | death discards a queued level-up | §7.7 | (sim-owned; UI follows) |
| `R-18.8` | durable write cadence (settings, settle) | §11.2, §8.4 | `services/save` |
| `R-18.9` | accumulator cleared on state entry | §8.1, §8.2 | (sim-owned; UI respects) |
| `R-18.15` | hub-only purchases | §4.3 | `ui/hub` |
| `R-18.20` | reroll refund | §7.3 | `ui/overlays` |

**Coverage count: 63 distinct rule IDs in the table above; 72 distinct rule IDs cited across the whole document** (the extra nine appear in prose only: `R-1.2`, `R-1.4`, `R-1.5`, `R-1.10`, `R-1.12`, `R-12.2`, `R-12.6`, `R-12.9`, `R-15.10`). Every cited ID was checked to exist in `01-core-rules.md`; none was invented. Section §9.2's damage-number cap is `13-performance.md`'s `PERF_DAMAGE_NUMBERS_LIVE_MAX` (cited by name, not an `R-` ID, because it is a performance budget, not a rulebook rule), and the layer/architecture rules above are cited from `AGENTS.md` §3 and `10-modules.md` (IR-5, IR-12).

---

## 15. What this document does not own

Stated plainly so no reader looks here for it:

- **Game numbers.** Every tunable lives in `01-core-rules.md`. If this document says "the card shows the effect", the value is the rulebook's, looked up by `R-*`, never copied here.
- **Simulation behaviour.** When a level-up is offered, what a boss does, how the run result is computed — `02-simulation.md` and `05-progression-meta.md`. This document consumes their projections and events.
- **World-space rendering.** Damage numbers, telegraphs, VFX, hit flashes and screen shake as *drawn* — `09-presentation.md`. This document owns only the screen-space portion of combat readability and the toggles that gate the world-space effects (§9).
- **The event catalogue and the projection shape.** Frozen in `02-simulation.md` §8.2 / §9.2. This document uses their names verbatim and never extends them.
- **The module map and layer rules.** `10-modules.md` — every screen here is placed into a module that document already defines.
- **Degradation tiers.** `13-performance.md` — the graphics settings map onto its tiers and add none.
- **Save schema and versioning.** `12-save.md` — this document names the control set and the persistence trigger (`R-18.8`), not the shape on disk.
- **Content copy** (names, descriptions, icon ids). The content records and `11-content-schemas.md`; the UI renders whatever they provide.

---

## Deferred (needs a decision)

Each line names the gap, the minimal default this document uses inline, and — where relevant — the exact event or field name that could not be found in `02-simulation.md`'s frozen catalogue and therefore must **not** be invented by an implementer.

1. **Non-catalogue events the results/reveal flow needs.** `CreatureUnlocked { creatureId, runId }` (`05` §10.4), `RunResultCommitted { runId, essenceAdded, newBalance }` and `MetaUpgradePurchased` (`05` §8.2 / §9.4) are declared by the progression/save layer but are **absent from `02-simulation.md` §8.2's frozen catalogue**. The results reveal (§8.4) and the lab (§4.3) assume they exist. **Default used inline:** the UI reacts to `RunEnded`'s `RunResult` and to these three names; if the catalogue is not amended by its owner, the reveal derives committed Essence client-side from `RunResult.essenceEarned` and shows unlocks from `RunResult.unlocksEarned`. **Decision needed:** extend the `02` catalogue with these three, or confirm they are a separate save-layer bus.
2. **UI→sim command intake.** `RunUiBridge` (§3.4) sends pause/resume/abandon/restart/level-up/resolve/reroll/banish/skip down, but `02-simulation.md` §2.1's public surface exposes only `createSim` / `stepSimulation`; the **command sink** the bridge targets is unspecified. **Default used inline:** `app/run` injects a sink; the sim exposes one `ApplyRunCommand(sim, cmd)` entrypoint. **Decision needed:** name the command API in `02`.
3. **`objective` string ownership.** `UiState` carries `objective: string` (`02` §9.2, sim-composed) while `07-world-stages.md` describes the objective text as UI-composed. **Default used inline:** the sim publishes `objective` and the HUD renders it verbatim (§6.2 H5). **Decision needed:** confirm the sim is the composer.
4. **`ChoiceCandidate` field set.** `02` §9.2 references `ChoiceCandidate[]`; `05` §4.2 defines `UpgradeChoice { upgradeDefId, rarity, drawnIndex }`. **Default used inline:** a candidate carries exactly those three fields plus the def lookup.
5. **`waveIndex` is not in the projection.** The wave progress strip (§6.7) needs the current wave; the projection carries only `regionIndex` and `objective`. **Default used inline:** H11 is event-driven off `WaveStarted`/`WaveCompleted`, re-seeded on `RegionTransitionCompleted`. **Decision needed:** if per-frame-ish accuracy is wanted, add `waveIndex`/`waveTotal` to `UiState`.
6. **Default key bindings.** The rulebook fixes only ultimate (`R-5.15`) and lock-on (`R-4.4`). **Default used inline:** WASD / Space / Shift / R / Q / Esc per §10.2. **Decision needed:** ratify or move to the control settings source.
7. **UI scale values and minimum viewport.** **Default used inline:** UI scale `{0.8, 1.0, 1.25, 1.5}`; minimum viewport `1280×720`. **Decision needed:** ratify (they are design constants with no rulebook ID).
8. **Damage-number merge window/radius and toast concurrency cap.** **Default used inline:** a short merge window and a small fixed toast cap (§9.2, §9.3), tuned against `13`'s tiers. **Decision needed:** own these in `13-performance.md` or here.
9. **Icon resolution.** `04-abilities-upgrades.md` §3 assigns `iconId` resolution to `render`; the level-up card is `ui`. **Default used inline:** the render layer's icon table resolves `iconId`; the UI composes the flat card chrome. **Decision needed:** confirm the UI does not need its own icon table.
10. **Post-MVP accessibility surfaces.** Screen-reader narration, key rebinding, colour-blind palettes, captions, high-contrast mode (§12.4). **Default used inline:** none shipped; not rendered as disabled controls. **Decision needed:** schedule or drop.