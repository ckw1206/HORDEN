# 08 — UI and UX

**Status:** authoritative for the interface design. **Build status:** built. The production page mounts `src/app/shell` (`Start`, `Boot` and the six hub tabs, drawn by `ui/shell`, `ui/start`, `ui/hub`) and, once a run begins, `src/app/run` (the canvas plus `ui/root`, `ui/hud`, `ui/overlays`). Not built: `PerfOverlay` (N13), the §13 viewport banner and refusal, the damage-number off switch (the numbers themselves are built in `render/feedback`, `09` §7), and audio (`docs/STATUS.md`). The in-run HUD and the screens' icons follow UI v3 (`ui-v3/spec-v3.md`). **Adopted stack** (`DECISIONS.md` D-14): React for menus, HUD and screens, a Zustand UI view-model store fed by the render-layer snapshot, three.js rendering; Tailwind is deferred. Module paths below are the shipped ones unless marked planned.
**Owner layer(s):** L5 `ui` (owner: screens, HUD, overlays, input mapping consumed by UI, settings surfaces, accessibility), with L6 `app` (`app/shell`, `app/hub`, `app/run` — composition and screen flow) and L3 `services` (`services/input`, `services/settings`) as the named seams it depends on. The projection is pushed into the `ui/store` run store by `app/run` (`run-driver.ts`); `ui/sim-bridge` (IR-5a) is not built, and `services/sim-bridge` never exists (`10-modules.md` §3.2 LAY-1).
**Depends on:** `DESIGN-CHARTER.md` §2 (binding: layer model, the "UI reads a view-model, never per-frame sim state" rule, §3 house style); `01-core-rules.md` (all numbers, cited by `R-*` and never restated — this document states no game values); `02-simulation.md` (§3.5 `InputFrame`, §6 pause matrix, §8.2 the frozen event catalogue, §9.2 the throttled UI-state projection); `05-progression-meta.md` (the level-up FSM §3, the run-result payload §6, unlocks §10, statistics §11); `07-world-stages.md` (region names, portal prompt, the events the HUD consumes); `10-modules.md` (§3 module map — every screen named here lives in a module that document already defines); `13-performance.md` (§9 degradation tiers, §3 row 8 damage-number cap); `docs/horden_spec_and_development_plan_init.md` §12 (UI subject matter) and §20 (the MVP ceiling); `AGENTS.md` §3 (§ no per-frame React state) and §5 (no fake functionality).
**Rule IDs owned:** none. Every number lives in `01-core-rules.md`; this document implements and cites `R-*`. Where it must fix a value the rulebook leaves open (default key bindings, UI scale bounds, minimum viewport), that value is marked `[DEFAULT — see §Deferred]` and recorded in the trailing `## Deferred` section.
**Visual and layout layer:** `docs/design/ui-v2/spec-v2.md` (UI/UX v2) owns the look and layout of every screen in this document: tokens, type, the components C1–C17, the screen layouts, motion and the per-screen keys. This document keeps every rule source, number source and honesty constraint, with the spec's §10 amendments applied in the sections below (`DECISIONS.md` D-440). "UI v2 §n" cites a section of that spec.
**Scope note (not a rule ID):** §2.5's `Start` (N-1) screen is a direct owner instruction; it overrides `AGENTS.md` §5's scope ceiling for this one screen (§1.3). No `R-*` ID exists for it.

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

1. **Read path.** The UI subscribes to the **throttled UI-state projection** (`UiState`, `02-simulation.md` §9.2) — published on transition edges plus a low-frequency heartbeat while `RUN_ACTIVE`, **never per tick**. The projection is pushed into the `ui/store` run store by `app/run` (`run-driver.ts`, at most once per frame); React components subscribe to slices of that store. `UiProjection` is a `core/contracts` type, so no `ui/**` module imports `sim`: every `ui/**` module is bound by IR-5 and may not import `sim/**` at all, so the boundary is enforced by dependency-cruiser, not by discipline (`10-modules.md` §3.2 LAY-1). `ui/sim-bridge`, the one module IR-5a would allow a type-only `sim/index` import, is not built. Discrete moments (a level-up offered, a boss intro, the run ending) arrive as **events** (`02-simulation.md` §8.2) and are the trigger for opening overlays; the projection carries the steady-state numbers an open overlay reads.
2. **Write path.** UI state changes that affect the run (pause, resume, abandon, restart, and a level-up selection / reroll / banish / skip) are **commands sent down** through the bridge described in §3.4 — `commands down, events up` (`10-modules.md` rule IR-12). The UI never reaches into the sim. Everything else the UI owns is UI-only Zustand state (which tab is open, the selected character, scroll position) and touches nothing below it.

### 1.2 The MVP ceiling and the honesty rule

The screens in §2 are exactly the set the init brief §12 and §20 ask for; nothing is added for later phases (no achievements screen — explicitly forbidden by `05-progression-meta.md` §12; no monetisation, accounts or social features — `AGENTS.md` §5). Per `AGENTS.md` §5 and init brief §23 rule 12, **no screen ships a control that renders but does nothing**. A surface whose backing feature is not in this phase is either visible-and-disabled with the label `not in this phase`, or it is not shipped. The specific disabled states are enumerated where the control appears (§2.4, §2.5, §5.4, §7.5, §11.4).

### 1.3 The scope override that admits the start screen (`N-1 Start`)

**Scope-override line, recorded because `AGENTS.md`'s preamble requires it:** the three-option start screen of §2.5 is a **new direct owner instruction that overrides `AGENTS.md` §5's ceiling ("no alerting, telemetry, **accounts**, monetisation, social features") for this one screen** — per that preamble, *"If a direct instruction conflicts with a rule here, follow the instruction and say in one line which rule it overrode."* The overridden rule is `AGENTS.md` §5's scope ceiling, and the override is bounded to the start screen: it admits **two visibly-disabled, labelled entries**, not an accounts feature.

What the override does **not** do — stated so a future reader does not read this screen as scope creep, and so no implementer builds more than was asked:

- **No backend, no authentication, no session, no profile ids, and no user table are designed, implied, or scheduled here.** `12-save.md` §12.3 stands unchanged: *"No accounts, no authentication, no session, no profile ids, no user table."* This document does not amend `12`, which owns persistence, and restates none of its rules (§15).
- The MVP remains the **single local profile** with the fixed key `"local"` that `12-save.md` §3.2 declares. The start screen chooses *how the player enters the game*; it does not choose *which profile is loaded*, because there is exactly one.
- The two account entries are **not wired to anything and never will be in this phase**; they are the `AGENTS.md` §5 legal partial state — visibly disabled, labelled, and inert.
- **This screen does not mean account support is coming.** A future phase that adds accounts is a future owner decision with its own brief, its own `12` §12 seam work, and its own roadmap slot; nothing in this document schedules it, sizes it, or presupposes it.

---

## 2. Screen inventory and navigation graph

Every screen the MVP needs, as nodes; every legal move between them, as edges. A node is **full-screen** (it replaces the previous screen) or **modal** (it renders over a live or frozen scene, which is never unmounted while it is open). The run scene is reached only through `Run`, which is the only node that hosts the 3D canvas (§3.2).

### 2.1 The nodes

| # | Node | Module (`10-modules.md` §3.1) | Presentation | Reached from | Back / cancel action |
|---|---|---|---|---|---|
| N-1 | `Start` | `ui/start` (hosted by `ui/shell`, mounted by `app/shell`) | full-screen | app start / reload | none needed — it is the root; it has two live exits (§2.5) |
| N0 | `Boot` | `ui/start` (`boot-screen.tsx`; content load run by `app/shell`) | inside the `Start` window (UI v2 §5.1) | `Start` → **Play** | none — self-transitions to `Camp` when content load resolves; on load error, shows a labelled failure panel with a retry control (no dead end) |
| N1 | `Camp` | `ui/hub` | full-screen hub tab (the default tab) | `Boot`; `RunResults`; any hub tab | none needed — it is the root; `Esc` is inert here |
| N2 | *retired: merged into `Camp` (N1)* | — | — | — | the roster and the creature details are Camp's (§5.1) |
| N3 | *retired: merged into `Camp` (N1)* | — | — | — | mode, difficulty and the route are Camp's launch bar (§5.3) |
| N4 | `CreatureCollection` | `ui/hub` | full-screen hub tab | any hub tab (top bar, `Q`/`E`) | `Esc` → the `Camp` tab; any tab through the top bar |
| N5 | `UpgradeLaboratory` | — | **retired** (R-15.15, `DECISIONS.md` D-576): the Lab is removed; the ID is kept so citations resolve and names no screen | — | — |
| N6 | `Statistics` | `ui/hub` | full-screen hub tab | any hub tab (top bar, `Q`/`E`) | `Esc` → the `Camp` tab; any tab through the top bar |
| N7 | `SettingsHub` | `ui/hub` | full-screen hub tab | any hub tab (top bar, `Q`/`E`) | `Esc` → the `Camp` tab; any tab through the top bar (same settings store as `SettingsOverlay`) |
| N8 | `Run` | `app/run` (hosts `ui/hud`) | full-screen (canvas + HUD) | `Camp` → Begin run | `Esc` → `PauseMenu` (never a bare exit: leaving the run is only ever through pause → Exit) |
| N9 | `LevelUpOverlay` | `ui/overlays` | modal over `Run` | `Run` (on the `LevelUpOffered` event) | **no cancel exists** (`05-progression-meta.md` §3.4): only a candidate selection or Skip leaves it |
| N10 | `PauseMenu` | `ui/overlays` | modal over frozen `Run` | `Run` (`Esc`); `SettingsOverlay` Back | Resume → `Run`; Exit → `RunResults` (abandoned) |
| N11 | `SettingsOverlay` | `ui/settings` panel, hosted by `ui/overlays/settings` (and by `ui/hub/settings-screen` for N7) | modal over `PauseMenu` | `PauseMenu` → Settings | `Esc` / Back → `PauseMenu` |
| N12 | `RunResults` | `ui/overlays` | full-screen over frozen `Run` | `Run` (session enters `RUN_RESULTS`, R-1.14) | Retry → `Run` (new run); Camp → `Camp`; neither is a dead end |
| N13 | `PerfOverlay` | `render`/`ui` (dev only) | modal, dev-gated | `Run`, `F3` or `?perf=1` (`13-performance.md` §11.3); planned, not built (the dev overlay is `?debug=1`, `ui/debug`) | `F3` again closes it |

**The hub is one screen with eight tabs (UI v2 §5.0, §16.1; `HUB_TABS` in `src/ui/store/hub-store.ts`).** `Camp` (N1) merges the former main menu, character select and mode/region select; `CreatureCollection` (N4), the Armory (§16.2), the Skill Tree (§16.3), `Statistics` (N6), History (§4.4a), Leaderboard (§4.4b) and `SettingsHub` (N7) are tabs of its top bar, with no Back chain. N2, N3 and N5 are retired IDs, kept so citations elsewhere resolve; they name no screen.

The **boss health bar** and the **region/wave progress indicator** are not nodes: they are HUD elements that appear and disappear inside `Run` (§6.6, §6.7). The **level-up "forced choice" at a region transition** (R-1.10) reuses `N9` unchanged — the session is `REGION_TRANSITION` and the same overlay opens (`05-progression-meta.md` §3.1).

### 2.2 The edges

| From → To | Trigger | Condition |
|---|---|---|
| `Start` → `Boot` | **Play** | always — the only live edge out of `Start`; the two account entries are disabled and emit no edge (§2.5) |
| `Boot` → `Start` | Back | always — including from the content-load failure panel, so the failure state still has two exits (§2.3, §2.5.3) |
| `Boot` → `Camp` | content registry validated and loaded | on success; on failure `Boot` stays and shows the error panel |
| any hub tab → any other hub tab (`Camp`, `CreatureCollection`, Armory, Skill Tree, `Statistics`, `SettingsHub`) | the top-bar tab, or `Q`/`E` (previous/next) | always |
| `Camp` → `Run` | "Begin run" | the highlighted creature is **unlocked** (Begin run is disabled with the requirement text otherwise, §5.4) and a mode is chosen (Classic or Survival, R-1.3); the app builds `SimDeps` and calls `createSim` (`02-simulation.md` §2.1) |
| `Run` → `LevelUpOverlay` | `LevelUpOffered` event | session entered `LEVEL_UP` (R-9.8); the overlay is driven by `UiState.choice` |
| `LevelUpOverlay` → `Run` | selection or Skip applied (`UpgradeApplied` / `LevelUpSkipped`) | `pendingLevelCount` reaches 0 (`05-progression-meta.md` §3.2); a queued multi-level re-opens `LevelUpOverlay` immediately |
| `Run` → `PauseMenu` | `Esc` | session `RUN_ACTIVE`/`BOSS_INTRO`; requests `PAUSED` (R-14.9) |
| `PauseMenu` → `Run` | Resume | clears the accumulator (R-14.9) |
| `PauseMenu` → `SettingsOverlay` | Settings | always |
| `PauseMenu` → `RunResults` | Exit run, **after a confirm** | outcome `abandoned` (`R-1.11`'s abandonment clause (c), `05-progression-meta.md` §6.1) |
| `Run` → `RunResults` | session enters `RUN_RESULTS` | player death (R-7.8) or final-boss victory (`R-1.11`'s victory clause (a)) |
| `RunResults` → `Run` | Retry | a **new** run: new `runSeed` (R-1.2), new `createSim` (§8.4) |
| `RunResults` → `Camp` | Camp | after the settle write is acknowledged |
| any hub tab other than `Camp` → `Camp` | `Esc` | always; on `Camp` itself `Esc` is inert |

### 2.3 The no-dead-ends rule

**Every node has at least one exit that does not require completing gameplay, and no exit depends on an action the player cannot take.** Concretely:

- `Boot` on content-load failure shows the failure and a Retry control (a labelled, working control — not a dead spinner).
- `Start` is the app root and has **no back action, and needs none**: its Play entry is always enabled and always reaches `Boot` (§2.5), so the root is never a trap. Its two account entries are disabled by construction, and **a disabled control is not an exit** — the rule is satisfied by Play alone, not by three working options.
- `LevelUpOverlay` is the single node with no cancel, and this is deliberate and safe: **Skip is always available** (`R-9.10`) and the overlay can always be left by selecting a card or skipping (`05-progression-meta.md` §3.4). `Esc` is routed to **skip** here (§7.4) and never to a "close" — there is none: skip is one of the resolving actions, so the reflex press costs the offer and still cannot strand the run.
- `PauseMenu` always reaches `Run` (Resume) and always reaches `Camp` (Exit run → `RunResults` → Camp).
- `RunResults` → Camp is unconditional and does not wait on a network or a save beyond the single settle transaction (`R-18.8`).
- Hub tabs never gate progression: every tab reaches every other tab through the top bar, and `SettingsOverlay` returns to `PauseMenu`.

### 2.4 Disabled-and-labelled surfaces

Per `AGENTS.md` §5, the only legal partial state is visible-and-disabled. In this MVP these are:

| Surface | Where | State | Label |
|---|---|---|---|
| **Sign in** | `Start` (N-1) | rendered, **disabled**, no handler bound (**amended by `DECISIONS.md` D-665:** when cloud save is configured, Start shows a live Sign in with Google button instead) | **`Sign in — not in this phase`** (exact string, §2.5) |
| **Create account** | `Start` (N-1) | rendered, **disabled**, no handler bound | **`Create account — not in this phase`** (exact string, §2.5) |
| Locked creatures in the collection and on Camp | `CreatureCollection`, `Camp` (Begin run) | rendered, Begin run disabled on Camp | the unlock requirement text (R-15.7) |
| Mode "Challenge" | `Camp` | shipped as its own **Challenge** segmented control, not a third mode (R-1.3's amendment, R-1.17) | `None` plus each `ChallengeDef.displayName` |
| `INTERACT` binding | input config | declared in the `InputFrame` contract (`R-14.6`) but no MVP action consumes it; **not surfaced in any key-binding list** so it is not a fake control | — |
| **Passive** of a creature whose `passiveTraitId` is null | `Camp` (§5.1 Passive row), `CreatureCollection` | the row renders, with no description and nothing to select | **`Passive — not in this phase`** |
| **Graphics quality tier** | `SettingsHub`, `SettingsOverlay` (§11.1) | dropdown rendered, **disabled**, no handler bound | **`Graphics quality — not in this phase`** |
| ~~**Master, Music and SFX volume**~~ | `SettingsHub`, `SettingsOverlay` (§11.1) | **no longer shelved**: live sliders in the Audio section, `DECISIONS.md` D-540, `R-31.2` | — |
| ~~**Damage numbers**~~ | `SettingsHub`, `SettingsOverlay` (§11.1) | **no longer shelved**: a live toggle in the Look and feel section, `DECISIONS.md` D-551, `R-24.16` | — |
| **Bestiary** (UI v2 F4) | `CreatureCollection` tab | entry rendered, **disabled**, no handler bound | **`Bestiary — not in this phase`** |
| **Threat markers** (UI v2 F6) | `SettingsHub`, `SettingsOverlay` (Display) | entry rendered, **disabled**, no handler bound | **`Threat markers — not in this phase`** |
| **Low-health warning** (UI v2 F7) | `SettingsHub`, `SettingsOverlay` (Accessibility) | entry rendered, **disabled**, no handler bound | **`Low-health warning — not in this phase`** |

No other control is disabled. A control that appears to work but does nothing is a defect (`AGENTS.md` §5).

Two constraints apply to the two account rows and to nothing else in this table:

- **The label is carried by the control, not only by a tooltip.** Each of the two entries renders its full label string as visible text next to the disabled control. A hover-only tooltip is **not** sufficient: it is invisible to a keyboard-only or touch user and it disappears the moment focus moves, which would leave a control that renders and does nothing — the exact defect `AGENTS.md` §5 names.
- **"Disabled" means no handler, and this is checkable.** The two entries are `<button disabled>` (or equivalent) with **no `onClick` bound at all** — not a handler that returns early, and not a route that exists but is unreachable. Neither writes to `ui`, `app`, `services` or storage, and neither is a `HubScreen` in §3.1's union. Disabled-by-convention ("the handler does nothing") is the fake functionality this table exists to prevent.

**P2 rows (`DECISIONS.md` D-94, G9).** The rows from **Passive** to **Damage numbers** were appended for P2 (the build inspector and in-pause statistics rows left the table when UI v2 F2 bound them, §8.1): each names a control whose backing service does not exist yet (no passive content, no UI-side build or run-stat reducer, no degradation controller, no audio module, no damage-number setting: the numbers render (`render/feedback`), but nothing reads an off switch or a tier). Both constraints above apply to them as well: the full label is visible text beside or inside the control, and no `onClick` or `onChange` is bound. When the service lands, its row is removed from this table in the same change that binds the control. The controls that work in P2 are mouse sensitivity, invert Y, UI scale, screen shake, reduced motion and the difficulty read-out (§11.1, §11.4). Damage numbers have since left this table (`DECISIONS.md` D-551).

**UI v2 rows (`DECISIONS.md` D-441).** The last three rows name UI v2 features the owner deferred: the Bestiary (F4, needs a `12` save-schema change), off-screen threat markers (F6, needs a `02` §9.2 projection change) and the low-health warning (F7, needs a new `R-*` threshold). None of those changes is made; each row is a disabled entry only, under both constraints above. Their labels are drafts pending owner review (D-441).

**Where these surfaces render (UI v2 C16).** On every screen, the "— not in this phase" entries of this table render inside that screen's one **Later shelf**: a dashed sand well titled `LATER · NOT IN THIS PHASE`, set at 13px and 60% opacity, last in focus order. Each entry is still a `<button disabled>` with no handler and its full label as visible text; the strings and the no-handler rule are unchanged, and the shelf only groups and quiets them. The locked-creature state and the null-passive row are not shelf entries: they stay where §5 places them (the disabled Begin run carrying the requirement text, and the Passive row of the details window).
### 2.5 `Start` (N-1) — the three-option entry screen

Three options to start gaming: **Play**, **Sign in** and **Create account**. Play is live; the two account entries are the labelled, disabled entries of §2.4. Play opens a **guest session** (§2.5.2): an unconverted guest run credits no Essence, unlocks, meta-upgrade levels, statistics or stage completions (`12` §8.1.2); each run's results step offers a **"Keep progress?"** conversion into the one local profile (`12` §8.1's T6); and the one thing a guest run persists unprompted is the **personal rank** (`12` §2.9's D8 lane; the `05` §17 local rank).

**The node is new, and `Boot` keeps its job.** The three options are not merged into `N0`:

1. **`N0`'s job is a load gate, and a chooser is not a load gate.** `N0` waits on content validation and holds the labelled failure panel with Retry. A chooser in the same node would put three unrelated buttons in front of a player whose content failed to parse.
2. **Loading/error semantics stay where §2.3 puts them.** `N-1` is upstream of `N0`, so `Boot` is entered only on Play and the failure panel always appears after the player's deliberate entry (§2.5.3).
3. **Composition is unchanged.** §3.1 fixes one screen state (`ShellScreen`) with no router. `Start` lives in `ui/start` and is one member of that state, as `N0` is (§3.1a).
4. **`ui` owns screen state.** `Start` is a UI-only screen with no sim and no storage.

**`Boot` renders inside the `Start` window (UI v2 §5.1).** `N0` keeps its node, its job, its states and both exits; only its rendering moves. On Play the body of Start's `BEGIN` window swaps in place to the loading state ("Loading content…" with a progress bar); a failure swaps it to the failed state ("The game could not start" / "The content did not load.") with Retry and Back. The `'boot'` member of `ShellScreen` is that swap. The layout of the three options (Play as the one gold control with C1 under it, the two account entries on a C16 shelf, C2 as the tagline under the wordmark) is UI v2 §5.1's.

#### 2.5.1 The three options, exactly

| Option | State | Behaviour | Module |
|---|---|---|---|
| **Play** | **live** | enters the single-profile flow `Start` → `Boot` → `N1 Camp`; the session it opens is **guest-mode**: it credits the local profile only when the player answers "Keep progress?" at a run's results step (`12` §8.1's T6), and its one unprompted persistence is the personal rank (`12` §8.1.2) | `ui/start` → `app/shell` |
| **Sign in** | **disabled + labelled** | none. No handler, no route, no write. Label: **`Sign in — not in this phase`** | `ui/start` (inert) |
| **Create account** | **disabled + labelled** | none. No handler, no route, no write. Label: **`Create account — not in this phase`** | `ui/start` (inert) |

Play's copy states the persistence truth (§2.5.5). The account rows are not an account path (`AGENTS.md` §5, §1.3).

In code terms the live half is one screen change and one store field, and the disabled half is contractually inert:

```ts
// ui/store/hub-store.ts — UI-only state; no sim, no storage, no services
type ShellScreen = 'start' | 'boot' | HubTab | 'run';   // N-1, N0, the hub tabs, N8
const BACK_TARGET = { start: null, boot: 'start', /* … */ };  // 'start' has no back (§2.3)
interface HubState {
  screen: ShellScreen;                     // seeded 'start'
  play(): void;                            // 'start' → 'boot'; the ONLY live edge out of Start
  back(): void;                            // Esc: move to BACK_TARGET[screen]; inert at a root
}
```

There is deliberately **no `signIn()` and no `createAccount()`** on this store, and no `'signIn' | 'createAccount'` member in `ShellScreen` (`ui/store/hub-store.ts`). The absence is the enforcement: wiring a disabled entry requires adding a type member, which is a design change. A disabled `<button>` raises no click event.

#### 2.5.2 Guest play — the session-only mode

**Decision.** Play is a session-only mode. An unconverted guest run credits no Essence, unlocks, meta-upgrade levels, statistics or stage completions; its **rank is kept**; and its account half is kept only if the player says so at that run's results step (`12` §8.1.2). "Account" here is the one local profile (`12` §3.2's `"local"` key), not an account system: `12` §12.3's no-accounts position and the init brief §20 ceiling stand.

- **Play enters the same flow regardless of persistence.** `Start` → `Boot` → `N1 Camp`, one local profile, no second profile. What differs is the persistence outcome, which `12` §8.1 owns: the T1 row suppresses the account half for a guest session, the guest settle writes the rank lane only (§8.1.1's T5-alone case), and T6 is the player-triggered conversion. A run is never resumable; a conversion folds the frozen in-memory `RunResult`.
- **The UI must state the persistence truth in both directions.** No sentence may claim progress is saved by default, and none may claim the rank is not kept. The sentence `No account needed — progress is saved on this device` is false under this decision and must not ship, and neither must a bare "saves nothing" / "nothing is saved".
- **This document alters no `12` rule.** It states the interface half — what the player is told and what the results screen may claim.
- **Cost.** A guest mode needs a save-trigger suppression (`12` §8.1), a rank-only settle for the L6 composition root to call (`SaveService.settleCharacterRank`, reached through `app/run/run-settlement.ts`'s `RunSaveSeam`; `SaveBoundary` is unchanged), and a discard policy. The owner accepted discarding the never-banked account half of an unconverted guest session against `12` §9.4's loss line (the fourth acceptable-loss bullet).
- **What (b) is not.** Not an account system, not an authentication path, not a second profile, not a session-scoped save cache. Per `AGENTS.md` §5 it is a UI messaging change over the `12` persistence contract, and no worker may build more than that from this document.

#### 2.5.3 What "load error" now means, and why the ordering is safe

`N-1` runs **before content load**, and this change makes the ordering deliberate rather than incidental. The consequence, stated explicitly:

- **Content load is still exactly as late as it was.** Entering `Boot` is what starts (or resumes waiting on) the content registry build; the start screen itself reads **no** content — no creature record, no icon, no upgrade def, no region name. Its three options are static copy. There is nothing on `N-1` that could fail validation, so nothing on `N-1` can be blocked by a content failure — which is what makes it safe to render *before* the thing that can fail.
- **A load failure is still a labelled failure panel with Retry, not a dead end.** `Boot`'s existing behaviour is unchanged: on failure it stays on screen, names the failure, and offers Retry (§2.3). The only new fact is that the player has already pressed Play to get there, so the panel reads as *"the game could not start"* rather than as a silent hang on launch. That is a strictly better error experience, not a changed contract: `11-content-schemas.md` §8.3's production rule — fail closed, show the error, do not start a run — is satisfied identically in both orderings.
- **The window in which a failure can occur is unchanged.** Because `N-1` loads nothing, the set of inputs that can make content validation fail is the same set as before. The start screen adds no new failure mode and no new loader.
- **Back is defined from the failure panel.** `Boot` → `Start` is an edge (§2.2), so a player who lands on the failure panel can return to the start screen and read the options again. This is what keeps §2.3's no-dead-ends rule true for the pair: `Boot` always has two exits (Retry, and Back to `Start`), and `Start` always has Play.

#### 2.5.4 What the start screen explicitly does not do

- **It does not create, choose, or name a profile.** There is one local profile (`12` §3.2) and the screen has no concept of which one to load.
- **It does not gate, delay, or replace `Boot`'s content wait.** Play is a transition, not a load; the registry work begins on entry to `Boot` exactly as it does today.
- **It does not touch `services/save` directly.** It neither reads nor writes the durable record, and it adds no `12` §8.1 trigger — a screen that appears before any run cannot; **T6 hangs off the results screen (`N12`, §8.4), never off `Start`** (`12` §8.1.2). What guest mode does to persistence happens on the **run path below this screen** (the account-half suppression and the results-step conversion call `12` §8.1/§8.1.2 now specify — §2.5.5); the start screen itself still writes nothing, and its only guest-mode job is to say so truthfully, which includes the rank exception (§2.5.5).
- **It does not persist the choice, and it does not need the hub's tab state.** Which screen is showing is UI-only Zustand state in `ui/store/hub-store.ts` (§3.1a), discarded on reload; a reload returns to `Start`, which is the root. (The hub has no Back chain; its tabs are §3.1's.)

#### 2.5.5 What guest mode requires of the UI

This subsection states the interface consequences only; the persistence design is `12`'s.

**Start-screen helper text.** The binding meaning, in the order the player needs it: **(i)** no account needed; **(ii)** nothing a guest run earns is added to the profile unless the player keeps that run at its results step (`12` §8.1's T6); **(iii)** the character's rank is kept on this device regardless (`12` §8.1.2; `05` §17). The owner-ratified strings: **C1** `No account needed — a run is kept only if you choose "Keep progress?" at its end; your character's rank is always kept on this device` (helper text) and the short variant **C2** `No account needed — runs are kept only if you keep them. Rank is always kept.` Which rendering carries C1 and which C2 is a layout call (`## Deferred` item 14).

**Results screen on the guest path (§8.4).** The account-lane rules below apply to an unconverted guest run:

- The **"Saving…" chip must not appear against any account-side lane**: waiting on an acknowledgement that will never arrive is `AGENTS.md` §5's fake functionality. It may render while a conversion the player accepted is in flight (the T6 commit's acknowledgement arrives) and then clears to the committed balance as §8.4 step 3 describes.
- The **Unlock reveal (§8.4 step 4) must not present an unlock as banked** until the player converts the run. The card may be shown (the `RunResult` carries `unlocksEarned`), but the screen carries the not-kept message beside it and renders no durable-balance update.
- §2.3's no-dead-ends rule holds: declining or ignoring **Keep progress?** leaves both exits live (`12` §8.1.2).
- A **rank-persisted notice**: the screen must not carry a bare "nothing was saved" line and instead states that the rank was kept. **C3** `Your character's rank was kept on this device.`
- An **unbanked notice beside the reveal**: **C4** `Unlocks and Essence from this run are kept only if you choose Keep progress.`

Both notices are plain one-line notices in §7.5's class (a line, not a modal). The convert action itself — one-shot, current run only — is §8.4 step 5.

---

## 3. Application shell and routing

### 3.1 Composition and the routing decision

**Decision: no router.** `ShellScreen` (`'start' | 'boot' | HubTab | 'run'`, `ui/store/hub-store.ts`) is the whole screen state; `ui/shell/screen-flow.ts` lists the edges as data; `app/shell/app-controller.ts` owns the two app edges (`beginRun`, `quitRun`) and builds the run from `app/run`. One-line justification: a router dependency is not needed for a linear hub, so navigation is plain Zustand state, which keeps the hub testable without a router and adds no dependency the MVP scope did not ask for.

```ts
// ui/store/hub-store.ts — UI-only state (no sim, no gameplay)
type HubTab = 'camp' | 'collection' | 'armory' | 'tree' | 'statistics' | 'settings';
interface HubState {
  screen: ShellScreen;                    // a hub tab here; no history stack (UI v2 §5.0)
  selectedCreatureId: string;
  selectedMode: RunMode;                  // R-1.3
  selectedDifficulty: RunDifficulty;      // 'Easy' | 'Normal' | 'Hard', R-11.5
  selectedChallengeId: string | null;     // R-1.17
  selectedMapId: string;                  // R-26.1; Verdant Wilds by default
  lastLoadout: Loadout | null;            // UI v2 F1
}
```

The tabs replace the stack: every tab is reachable from every other, so Back needs no history (§2.3). UI v2 F1 also remembers the last creature, mode, difficulty and challenge (`lastLoadout`) so a returning player's Camp opens on them; it lives in the hub store for the session; of its four fields only the difficulty survives a reload, through `SettingsDoc.difficulty` (§11.1), because `12` declares no field for the creature, the mode or the challenge.

The run owns its own UI store (`ui/store/run-ui-store.ts`, §3.3) so a run and the hub never share a mutable screen field.

### 3.1a Pre-route screens: where `Start` (N-1) and `Boot` (N0) live

`Start` and `Boot` are two members of `ShellScreen`, drawn by the hub shell before the hub tabs. The tree:

```
app/shell/app-shell.tsx     mountApp: save service, input service, notices, hub shell
  └─ ui/shell/hub-shell     reads ShellScreen
       ├─ ui/start  (N-1)   screen === 'start'  → the three-option entry screen (§2.5)
       ├─ ui/start  (N0)    screen === 'boot'   → content-load gate inside the Start window
       └─ ui/hub (N1, N4…N7) the hub tabs (§3.1)
  └─ app/run   (N8)         screen === 'run'    → run surface built by app-controller beginRun
```

- **There is no router to grow.** `N-1` and `N0` are two `ShellScreen` members; adding the start screen does **not** violate the decision §3.1 records.
- **`ui/start` is a sibling of `ui/hub`, not a `HubTab`.** `HubTab` is the **hub's** tab union; `'start'` and `'boot'` are separate `ShellScreen` members (`ui/store/hub-store.ts`, §2.5.1). A `'signIn'` or `'createAccount'` member must never be added to either union — neither screen exists.
- **`ui/start` sits at L5 `ui` and imports nothing below `services`.** It reads no sim, no save, no content: its three options are static copy plus one screen transition (§2.5.3). The composition is `app/shell` (L6) mounting `ui/shell`, which reads `ShellScreen` to decide what to draw — the same downward direction as any other `app` → `ui` render, not an upward import.

### 3.2 Where the 3D canvas lives, and its lifetime

- **The run canvas is mounted once per run**, inside `app/run` (the run surface, `run-surface.ts`), and **stays mounted for the whole run**. `LevelUpOverlay`, `PauseMenu`, `SettingsOverlay`, `RunResults` and `PerfOverlay` all render as React overlays **over the live canvas**; none of them unmounts it. Unmounting the canvas on every level-up would destroy and rebuild the WebGL context and the pooled `InstancedMesh` buffers — a hitch the perf budget does not have room for (`13-performance.md` §4.3 rebuilds the *sim* grid per tick, but the render instance buffers are preallocated once, §5.4).
- **The canvas unmounts exactly once per run**: when the run is left for the hub (from `RunResults` → Camp, or `PauseMenu` → Exit → `RunResults` → Camp). Pools and the GL context are disposed at that point; the next run builds a fresh sim and a fresh canvas.
- **There is no hub canvas: the creature preview is a 2D chip** (`DECISIONS.md` D-210, D-303). `Camp` and `CreatureCollection` draw a still, HTML-and-CSS silhouette chip in the creature's palette (`CharacterDef.modelId` keys the colours), desaturated when locked; neither screen mounts a three.js canvas. This resolves the conflict between this section (the canvas is mounted only by `Run`, the node table of §2.1) and the earlier §4.2 and §5.1 rows that asked for a model with a turntable.
- **No WebGL context is created before the player has chosen.** `Start` (N-1) and `Boot` (N0) both render **without a `<Canvas>`**: the start screen is HTML only (§2.5.1), and `Boot`'s load gate is a status/failure panel, not a scene — a canvas mounted solely to show a spinner would allocate a GL context the safe-start window may never use, and on a load failure it would be allocated and torn down for nothing. **The first WebGL context in the app's life is created by the run canvas on `Run` mount** (`DECISIONS.md` D-210, D-303), **after** a deliberate player action (Play, a creature, a mode, Begin run), never on launch. The `PerfOverlay` (`N13`) is dev-gated and likewise does not create one.
- **The run is the only place the sim exists.** The hub has no `Sim`, no `SimLoop`, and holds no run state. This is why navigating to a menu is safe (§3.3).

### 3.3 What happens to an in-progress run when the player navigates to a menu

Three distinct cases, all explicit:

| Navigation | Run state | Mechanism |
|---|---|---|
| `Run` → `PauseMenu` → `SettingsOverlay` → Back | **preserved, frozen** | session stays `PAUSED` (R-14.9); the panel is a modal over the same canvas; nothing is torn down |
| `Run` → `PauseMenu` → Resume | **preserved, resumes** | accumulator cleared to 0 (`R-14.9`, `R-18.9`), so paused time is never banked |
| `Run` → (`Esc`) → `PauseMenu` → **Exit run** → `RunResults` → Camp | **settled and discarded** | outcome `abandoned` (`R-1.11`'s abandonment clause (c)) → `RunResults`; the rank lane is settled (`12` §8.1.2); Essence and stats bank (`R-18.8`) only if the player chooses **Keep progress?** (T6) — killed-essence is then kept (`R-15.10`) and only the unearned completion bonus is forfeited (`05-progression-meta.md` §6.1); then the canvas unmounts |

**There is no "navigate to a hub menu mid-run" path other than Exit.** From inside a run the only hub-facing exit is `PauseMenu → Exit run`, and it always goes through `RunResults` (so the settle happens and the player sees what they earned). The run timer only advances in `RUN_ACTIVE`/`BOSS_INTRO` (R-1.15), so a paused run loses no run time.

### 3.4 The write path: `RunUiBridge` (commands down)

Since `ui/**` may not import `sim/**` (IR-5), the UI cannot call the sim. The assembly layer (`app/run`) constructs a bridge and injects it into the UI store; the UI holds only this interface:

```ts
// core/contracts/run-ui-bridge.ts (interface); app/run/run-ui-bridge.ts (impl)
interface RunUiBridge {
  // session control
  pause(): void;                     // → session PAUSED (R-14.9)
  resume(): void;                    // → session RUN_ACTIVE
  abandonRun(): void;                // → RUN_RESULTS, outcome 'abandoned' (`R-1.11`'s abandonment clause (c))
  restartRun(): void;                // → tear down, new runSeed, createSim (R-1.2)
  // level-up selection (05 §3.4: the sim stays frozen until a selection arrives)
  selectUpgrade(upgradeDefId: UpgradeDefId): void;
  skipLevelUp(): void;               // R-9.10
  reroll(): void;                    // R-9.10
  banish(upgradeDefId: UpgradeDefId): void; // R-9.10
  // leaving the run
  quitToMenu(): void;                // results/pause → Camp; disposes the run
  keepProgress(): void;              // T6, `12` §8.1.2: settle the current run's account half once
}
```

`RunUiBridge` is the only UI→sim channel and it is a **command** surface (no reads, no state exposure). The read channel is the projection (§1.1). The bridge is what makes pause/resume and level-up selection possible without the UI touching sim state — `commands down, events up` (`10-modules.md` IR-12). The bridge calls `deliverLevelUpSelection` (`sim/progression`), `endRunManually` (`sim/session`) and the session FSM transitions directly from `app/run`; there is no separate command sink (`## Deferred` item 2).

---

## 4. Camp and the meta screens

All six hub tabs are full-screen, live in `ui/hub`, read durable state through `services/save`, and never touch a sim.

### 4.1 `Camp` (N1)

**Entry condition changed by §2.5:** `Camp` is reached only from `Boot` (N0), which is itself reached only by choosing **Play** on `Start` (N-1), and from `RunResults`. The three-option entry screen therefore sits *upstream* of this screen, not inside it. `Camp` is **not** the app root — `Start` is — and it does not restate the account entries: those belong to `N-1` alone and appear nowhere else (§2.5.4).

**`Camp` merges the main menu, character select and mode/region select (UI v2 §5.2).** It is the hub's default tab. Its creature panel and launch bar are §5; the hub-wide regions are:

| Region | Content | Interaction | Source |
|---|---|---|---|
| Top bar: identity | game name, original-IP wordmark | none | static |
| Top bar: tabs (replaces the meta row) | **Camp**, **Characters**, **Armory** (§16.2), **Skill Tree** (§16.3), **Statistics**, **Settings**; the active tab is gold | one tab each → its screen; `Q`/`E` cycle; present on every hub tab | — |
| Top bar: language | the C17 language button (UI v2 F9) | opens the language menu | settings store `locale` (§11.1) |
| Top bar: gold chip | current **gold** balance (`R-23.17`, §16.4), beside the Essence chip | read-only | durable balance (`CurrencyDoc.goldBalance`) |
| Top bar: currency chip | current **Essence** balance, at the right end of the bar | read-only | durable balance (`R-15.1` tracks `totalEssenceEarned`; the balance is the save's Essence field, `05` §8) |
| Primary action | **Begin run**, in the launch bar | → `Run` (§5.3) | — |
| Build version | `CONTENT_VERSION` string | read-only; shown bottom-centre on `Start` (UI v2 §5.1) and in the results seed row (§8.3) | `R-16.8` |

No **Achievements** entry: achievements are out of MVP (`05-progression-meta.md` §12). No account or "store" affordance (init brief §9: no pay-to-win; `R-15.11`) — and no sign-in or create-account entry either: the two disabled account controls live on `N-1` and are **not duplicated here**, because a second copy would be a second surface to keep labelled and would misleadingly suggest Camp is where accounts belong. Init brief §12.1's main-menu list is unchanged by §2.5; Camp carries it.

### 4.2 `CreatureCollection` (N4)

The player-facing name of this tab is **Characters** (zh-Hant 角色): the top-bar tab and the window heading carry it, and no visible string says "collection" (D-590). `CreatureCollection`, `hz-collection*` and the `collection` tab id are internal names and stay.

Every field from init brief §9.2, per creature in the roster (MVP: the three of `R-15.7`). One card per creature:

| Field | Rendered from | Locked presentation |
|---|---|---|
| Creature preview | a 2D silhouette chip in the creature's palette, no canvas and no turntable (§3.2) | the chip is **desaturated**, still identifiable |
| Name | `CHARACTER_DEFS[id].name` | same |
| Description | `CHARACTER_DEFS[id].description` (original IP, init brief §1.2) | same |
| Statistics | the record's base max health, base move-speed modifier, and per-stat modifiers (`R-15.8`) | shown (a locked creature may be inspected) |
| Starting ability | `startingAbilityId` → its `name` + `description` (`04` §3) | shown |
| Passive | `passiveTraitId` → name + description; a null id shows the §2.4 label `Passive — not in this phase` and no description | shown |
| Ultimate | `ultimateId` → name + description | shown |
| Unlock status + requirement | `UNLOCK_DEFS` (`05` §10.1, §10.6): `starter` / `bossDefeat guardian_rootbeast` / `stageCompletion classic`; the line shown is the record's `requirementText` | shown verbatim as the requirement text (R-15.7) |

The collection renders exactly the three creatures of R-15.7, one card each, from `CHARACTER_DEFS` (content) and the profile's `ownedCreatureIds` (the port, §4.6). The collection is **read-only**: it displays; it does not select or launch a run. It is a 3-column grid of creature chips over a progress line ("2 / 3 characters"), and selecting a chip opens a read-only details window identical to Camp's (UI v2 §5.3). Locked cards show the requirement but have no launch control at all (not a disabled one) — the launch control lives only on `Camp` (§5).

### 4.3 `UpgradeLaboratory` (N5)

**Retired (R-15.15, `DECISIONS.md` D-576).** The owner removed the Lab: no tab, screen, row or purchase exists, and Essence is spent on the Skill Tree (§16.3). The heading is kept so citations of §4.3 resolve.

### 4.4 `Statistics` (N6)

Renders exactly the persisted set of `R-15.1` / `05` §11.1, and nothing else (no per-run history — `05` §11.3 says the durable document holds only totals):

| Row | Field |
|---|---|
| Total runs | `totalRuns` |
| Total kills | `totalKills` |
| Bosses defeated | `bossesDefeated` |
| Stages completed | `stagesCompleted` |
| Creatures unlocked | `creaturesUnlocked` (derived from the unlock-set size, `05` §11.4), shown as `n / N`: `N` is the number of creature records (`CHARACTER_DEFS`) |
| Total playtime | `totalPlaytimeS`, formatted hh:mm:ss |
| Best survival time | `bestSurvivalTimeS` |
| Best run score | `bestRunScore` |
| Total Essence earned | `totalEssenceEarned` |

The nine rows are the whole screen: the local rank and the per-character record (`12` D8) are not shown (`DECISIONS.md` D-304). `totalPlaytimeS` and `bestSurvivalTimeS` format as `hh:mm:ss`; the other integer counters show as integers and `Creatures unlocked` shows `n / N` (owned of total creatures); a fresh profile shows every row as zero (`00:00:00` for the two times, `0 / N` for creatures). The values come from the port's `StatisticsReadModel` (§4.6), which carries the durable `StatisticsDoc` fields and no more.

This screen has no "clear statistics" control: nothing in the rulebook grants one and adding it would be scope creep (`AGENTS.md` §5).

### 4.4a History (D-693)

The finished runs of the play history (`12` §17), newest first, in one window titled "History" / 「戰績」 with the caption "Newest first" / 「最新在前」. Each run is one row button: the hero, the outcome, the end date and time, mode and difficulty, then Time (survived, `mm:ss`), Kills and Level. No runs yet shows one line ("No runs yet. Every run you finish shows up here."). Statistics stays the nine totals of §4.4; the list is its own tab.

Pressing a row opens that run's results screen (§8.3-§8.5) over the tab, rebuilt from the stored summary, picks and defense figures: finished on open (no reveal rail), the grouped picks with the full order folded (D-691), and one Back button in place of Retry and Camp. Back or Esc closes it and returns focus to the row. The rank row is not shown for a past run (the place is not stored). A run modified by the dev overlay, a stress-scene run and a run whose save is unwritable are not listed (`12` §17).

### 4.4b Leaderboard (D-706)

The server-verified boards (`17` §15.6) in one window titled "Leaderboard" / 「排行榜」 with the caption "Verified runs only" / 「只列入通過驗證的成績」. The left column holds the filters, each a segmented choice: Mode (Survival, Classic, Vigil of Solenne), Team (Solo, 2, 3 or 4 players), Difficulty, Map (only with more than one map) and Hero; under them, the player's display name and recent runs, or a line pointing to sign-in under Settings > Progress. The right column names the board in one line (for example "Vigil of Solenne · 2 players · Normal · Maren (Mage)") and lists it: rank, player (or team), time or score, kills and level. Ranks 1 to 3 sit on gold, pale gold and warm badges; the player's own row is tinted. Under 720 px the columns stack. A board the server does not have yet says so in one line.

### 4.5 `SettingsHub` (N7) and `SettingsOverlay` (N11)

A single settings component (`ui/settings/settings-panel.tsx`) rendered in two hosts (full-screen in the hub, `ui/hub/settings-screen.tsx`; modal over `PauseMenu`, `ui/overlays/settings`), backed by one settings store (§11). Closing either returns to its opener (§2.3). The full setting list is §11; nothing here mutates a run except a subset that is explicitly run-start-only (§11.4).

**Layout by the host's width.** The panel lays itself out by its own width (a CSS container query on the panel, `ui/settings/settings-css.ts`), never by the viewport, so one definition serves both hosts: when the panel is narrower than the two-column layout needs, the section list stacks above the rows, each label stacks above its control and a slider fills the row. No label is ever squeezed into a one-character column and no control leaves the panel or scrolls it sideways, in either locale, down to the §13 floor. Inside a run the panel takes the place of the Pause build inspector: while Settings is open, Pause's left window spans the whole area the two Pause windows share (§8.1, UI v2 §5.6), since the inspector is not drawn then.

### 4.6 The hub meta port (P3)

The meta screens read durable state through the one `HubPort` (`core/contracts/hub-port`, `10` §11); they hold no `services` import (IR-5) and read content records (`CHARACTER_DEFS`, `UNLOCK_DEFS`) directly. P3 adds to the port, additively (`DECISIONS.md` D-305):

- `ProfileReadModel` gains `statistics` (a `StatisticsReadModel` with the nine D4 fields of §4.4, the two derived counters included). `essenceBalance` and `ownedCreatureIds` are already there.
- The port has no purchase call and the read model no upgrade levels: the Lab is retired (R-15.15, D-576). The camp's tree and gear operations are refused with `RUN_LIVE` while a run exists (`R-18.15`).
- Each screen's view-model is built by a pure function of `(profile read model, content records)` in its own `ui/hub` subfolder, so the screens test headless.

---

## 5. Camp: creature, mode and launch

`Camp` (N1) follows the design system's CampScreen (`DECISIONS.md` D-608): one band of roster cards, the large preview of the selected creature (with previous and next buttons) and its details window, above one run-setup panel (the launch bar). `←`/`→` switch the creature; every field of init brief §12.2 is present. It reads the durable unlock set (R-15.7) and `CHARACTER_DEFS` (`04`, `R-15.8`); it mutates nothing but the hub store's `selectedCreatureId`, `selectedMode` and `selectedDifficulty`.

### 5.1 Layout and every displayed field

| Panel | Field | Source | Notes |
|---|---|---|---|
| Left (preview) | **preview chip** | a 2D silhouette chip from the creature's palette (§3.2) | still; no canvas, no turntable |
| Left | visual identity | model, silhouette, materials, animation (`R-15.8`) | distinct silhouettes are a design pillar (init brief §1.3) |
| Header | **name** | the played class's hero name, `ClassDef.heroName` / `heroNameZhHant` (`DECISIONS.md` D-562); the creature's own name only when its class has no record | original IP; the class name is the role tag beside it, on the roster chip and on the Results unlock card; the Skill Tree class tabs show the hero name over the class, and the Armory says "Equipped by {hero}" and "{hero} only" (D-562, coordinator ruling for the owner to confirm) |
| Header | **description** | `CHARACTER_DEFS[id].description` | original IP (init brief §1.2) |
| Right (stats) | **stats** | base max health, base move-speed modifier, per-stat modifiers (`R-15.8`) | labelled numbers beside the ability rows; values come from data, not from this doc |
| Right | **attack range** | the played class's `attackRangeMax` (R-20.13), as one line under the stats | "Attack range {m} m" / 「射程 {m} 公尺」; no line when the class has no record; no in-run range ring |
| Right | **starting ability** | `startingAbilityId` → name, element, description (occupies active slot 1, `R-5.1`) | labelled "Starting ability" |
| Right | **passive** | `passiveTraitId` → name + description; when it is null (`R-15.8`'s amendment, `11` §5.1) the row shows the §2.4 label and no description | labelled "Passive"; a null passive reads **`Passive — not in this phase`** |
| Right | **ultimate** | `ultimateId` → name + description + its cooldown (`R-5.15`) | labelled "Ultimate" |
| Right | **unlock status** | `UNLOCK_DEFS` (R-15.7, `05` §10.6) | unlocked → "Unlocked"; locked → the record's `requirementText` |
| Launch bar | **launch action** | "Begin run" button (§5.3) | enabled iff unlocked (§5.4) |

Angle values (none are shown on this screen) would follow `R-2.1` (degrees only in UI text); the only angle shown anywhere in the UI is the mouse-sensitivity note in settings (§11).

### 5.2 Locked-creature presentation

A locked creature is fully **inspectable** — name, description, stats, and all three abilities are shown — because the collection/select screens are how the player learns what they are working toward (init brief §9). The differences, and only these:

- the preview chip is desaturated;
- a single **locked banner** shows the unlock requirement verbatim from `UNLOCK_DEFS` (e.g. `bossDefeat guardian_rootbeast` → "Defeat the Rootbeast Guardian", `stageCompletion classic` → "Complete a Classic run");
- the **Begin run** button is **disabled** and labelled with the requirement, never hidden-but-clickable;
- keyboard/mouse can still move focus to it and read the panel (no trap).

### 5.3 The launch bar → run transition

Camp's launch bar (the run-setup panel) shows, for the highlighted creature:

| Element | Options | Rule |
|---|---|---|
| **Map** | each registered map (`MapDef.displayName`, localized) in registry order, Verdant Wilds first and selected | R-26.1; Verdant Wilds sends no `mapId`; session memory like the mode (UI v2 F1) |
| **Mode** | `Classic`, `Survival` | R-1.3 (co-op absent — out of MVP) |
| **Challenge** | `None`, then each registered challenge (`ChallengeDef.displayName`, localized) in registry order; the chosen challenge's description shows under the control | R-1.17; laid over either mode; `None` sends no `challengeId`; session memory like the mode (UI v2 F1) |
| **Region** (Classic only) | the three region display names of the selected map, in order (`RegionDef.displayName`, `07` §2), **read-only text**: no control, nothing selectable, nothing disabled | `R-13.1`, `R-1.4`; the run always starts at region 1 — the row is a *preview of the route*, not a free pick (`DECISIONS.md` D-94, G10) |
| **Difficulty** | `Easy` / `Normal` / `Hard` | R-11.5 (`DIFFICULTY_SETTING_MULT_EASY` / `_NORMAL` / `_HARD`); a run-start setting (§11.4) |
| Summary | the chosen map, mode, difficulty and, when one is chosen, challenge | read-back beside Begin run; the creature is named by the details window |
| **Begin run** | primary action | builds `SimDeps` and calls `createSim` (`02` §2.1) |

"Begin run" is the only edge from `Camp` (N1) to `Run` (N8), and `Enter` activates it. Survival shows no region row (R-1.12: no regions) — the row is absent, not a disabled control. The last creature, mode, difficulty and challenge are remembered (UI v2 F1, §3.1), so a returning player goes from Play to `Enter` to the run.

### 5.4 Disabled states on this screen

| Control | Disabled when | Reason |
|---|---|---|
| `Begin run` (N1) | the highlighted creature is locked; its label is the record's `requirementText` | R-15.7 — locked creatures cannot start a run |
| `Begin run` (N1) | no creature selected, or no mode chosen | the sim cannot be built without a `creatureId` and a `mode` (`SimDeps`, `02` §2.2) |

These are the only disabled states of the launch control on this screen; each is disabled with a visible label explaining why. The null-passive row of §5.1 is a labelled display row (§2.4), not a control.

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
| H5 | **Current objective** | the objective card: a heading and the objective line | projection `objective` (a `string`, `02` §9.2) rendered verbatim | projection (edge + heartbeat) | top-right, under the minimap and timer | blank string renders nothing (no empty card) |
| H6 | **Ability icons + levels** | one slot per active ability: icon, `level`, and a radial cooldown sweep | projection `activeAbilities[]` = `{slotIndex, abilityId, level, cooldownLeft, cooldownMax}` (`R-5.1`, `R-5.17`) | projection (edge on cooldown-ready change + heartbeat) | bottom-centre | empty slots render as **empty sockets** up to the slot cap (`R-5.1`); never a fake ability |
| H7 | **Ultimate cooldown** | ultimate icon + radial cooldown + "ready" state | projection `ultimate` = `{abilityId, cooldownLeft, cooldownMax, ready}` (`R-5.15`) | projection (edge on ready change + heartbeat) | bottom-right | never hidden; shows the ultimate ready glow when `ready` |
| H8 | **Run currency** | Essence earned **this run**, shown as the whole Essence the settle would bank for it (`R-15.4`'s amendment, `DECISIONS.md` D-586) | projection `essenceRunTotal` | projection (heartbeat) | not on the HUD: the pause menu's "Run so far" (§8.1) | shows `0` at run start |
| H8g | **Run gold** | gold collected **this run** | projection `goldRunTotal` (the loot ledger's gold, `R-23.14`) | projection (heartbeat) | not on the HUD: the pause menu's "Run so far" (§8.1), beside H8 | shows `0` at run start |
| H9 | **Boss health bar** | boss `hp` / `hpMax` | projection `boss` = `{handle, phase, hp, hpMax}` (`R-12.1`) | projection (edge on boss phase change + heartbeat) | top-centre, below the XP bar | **hidden when `boss` is `undefined`** (no boss alive) — present only during a boss encounter |
| H10 | **Boss phase pips** | "Phase n / `BOSS_PHASE_COUNT`" and lit pips | projection `boss.phase`; transitions from `BossPhaseChanged` | projection (edge on `BossPhaseChanged`) | on the boss bar | hidden with H9 |
| H11 | **Region/wave progress** | wave `k` of `WAVES_PER_WAVE_REGION` (wave regions) | projection `waveIndex` with `regionIndex` (`R-1.6`) | projection | top-left, under the objective | hidden in the final-boss region and in Survival (no waves) |
| H12 | **Portal prompt** | "Hold position to activate" + a charge ring | events `PortalSpawned`, `PortalChargeChanged` (`chargeTicks`, `R-1.9`) | event | bottom-centre, above the ability bar | hidden until `PortalSpawned`; charge ring fills with `chargeTicks / (PORTAL_CHARGE_TIME_S × 60)` |
| H13 | **Status/effect chips** | active status kinds on the player with stack counts | events `StatusApplied { kind, stacks }` / `StatusExpired { kind }` (`02` §8.2) feeding a **UI-side status reducer** (see §6.2 note) | event | under the health bar | hidden when the player carries no status instances |
| H14 | **Flash slot** | the dash as the skill bar's last slot: the class's dash icon, its keycap, one pip per charge (`charges` lit of `chargesMax`, a radial recharge on the next pip while `charges < chargesMax`), and while no charge is left a cooldown sweep and the seconds to the next | projection `dash` = `{charges, chargesMax, rechargeLeft, rechargeMax}` (`R-3.8`, `R-3.9`, `R-3.16`) | projection (edge on a charge change + heartbeat) | bottom-centre, last slot of the skill bar | never hidden; shows every pip lit when the dash is ready |

Notes constraining specific rows:

- H1/H2/H8 read the **projection**, so a potion-fast HP change between heartbeats shows at the next edge or heartbeat — the UI is *not* a per-frame truth display, by design. This is a deliberate latency floor; the elements that must feel instantaneous (damage numbers, hit flashes) are event-driven and live in the render layer (§9).
- **H6 is built (P1.5)** in `ui/hud/ability-bar`: one slot per `SLOTS_ACTIVE_MAX` entry, a filled slot showing the ability's icon, resolved through `AbilityDef.iconId` (UI v3 §4.2; an id with no drawn icon falls back to the two-letter monogram of the display name, so it is never a blank or a fake ability), and its level as a badge at the slot's bottom-right; the name is the slot's accessible name, not drawn text (UI v3 §5.4), the cooldown sweep as a conic fill of `cooldownLeft / cooldownMax`, and an empty socket drawn dashed. Each slot carries `data-testid="hud-ability-slot-N"`, `data-state` and, when filled, `data-ability-id` and `data-level`, which the P1.5 gate reads to prove a picked upgrade took effect. The level-up card carries `data-kind` (its upgrade category) for the same gate.
- H2's fill is `xp / xpToNext` using the integer table (`R-9.5`, `R-16.6`); the UI does no `Math.pow`.
- **Arrow attribute badge (`01` R-21.14).** While the Archer holds an arrow attribute, the slot row ends with a round 40px socket (`data-testid="hud-arrow-attribute"`, `data-attribute-id`) showing the attribute's icon; its accessible name is "Arrow attribute: <name>". It reads the projection's `arrowAttribute` (`02` §9.2) and draws nothing while none is active, so no class without attributes ever sees it. An attribute card in the level-up offer (§7.1) reads "Arrow attribute" where an ability card reads its level, and while another attribute is active its compare row reads "Replaces <name>".
- H6's radial sweep uses `cooldownLeft / cooldownMax` for the **interval/cooldown** of that ability (`R-5.3`); cooldowns persist across pause and transitions (`R-5.17`), and the projection carries them, so the sweep is correct on resume.
- H3, H7, H8 use `R-1.15`, `R-5.15`, and the run ledger (`R-15.4`) respectively; the HUD never reads the ledger directly — `essenceRunTotal` is the projection's mirror of it.
- **H13 has no projection field and no cumulative counter to read.** `UiState` declares no status field, and `StatusExpired` (`02` §8.2) carries `kind` but **not** the number of stacks that expired, while `03` §9 (Status effects) permits several live instances of one kind on the same entity. The chip set is therefore a **UI-side status reducer** over `StatusApplied`/`StatusExpired` filtered to `targetHandle === player`, keeping a per-kind instance count rather than summing `stacks` on apply; a chip is removed when its last instance expires. It is seeded empty at `Run` mount and is UI-only Zustand state. The count is a **display** of what the events said, never a recomputation of the stacking rule (`R-8.3`), and the chip is never the source of truth for gameplay — the sim owns statuses. Making the projection carry the live status set would be a `02` §9.2 amendment (see `## Deferred` item 11); this document does not invent one.
- **P2 amendment to H4, H11, H12 (`DECISIONS.md` D-94, G8).** `02` §9.2 now carries `regionNameKey`, `waveIndex` and `portal`. H4 resolves the region's display name from `regionNameKey` (the `RegionDef.id`) through content, replacing its `regionIndex` lookup, and still updates on the projection edge. H11 reads `waveIndex` from the projection and H12 reads `portal` (`chargeTicks` of `chargeTicksMax` is the charge ring's fill), so neither needs an event reducer; their event columns above are superseded, and the events remain the triggers for the banner and the prompt's appearance. H14 reads `dash`. No HUD row reads a per-frame source (§6.3).
- **H8 and H8g moved to the pause menu (design system HUD, owner's call).** The in-run HUD shows only the wave panel, the HP bar with the Lv/EXP row, the skill bar, the minimap with the timer and the objective card; the run's Essence and gold are read in the pause menu's "Run so far" with the same sources and formatting.
- **H14 label (`DECISIONS.md` D-567).** The Flash slot's accessible name is the class's dash style word (`01` R-21.2): Dash, Blink or Leap (衝刺, 閃現, 躍擊); with no style it reads Dash. The hub detail tile is labelled Movement (位移) and its value is the same style word, and the controls row reads "Dash / Blink / Leap".

### 6.3 The 10 Hz heartbeat, restated as a rule

**No HUD element may subscribe to a per-frame source.** The only per-frame path in the interface is the render layer's interpolation of world-space visuals (`09-presentation.md`), which is not the HUD. A HUD widget that re-renders every frame would violate `AGENTS.md` §3 and defeat the projection in `02` §9.2; it is a defect caught by the UI fixture-projection test (`14-testing.md`), which renders a HUD from a **static** `UiState` and asserts render counts do not grow with simulated time.

### 6.4 The run-currency and region persistence nuance

H8 (`essenceRunTotal`) resets to 0 at each new run, not at region transitions (`R-13.5`: build/level/XP/Essence carry over a region transition). H4/H11 reset with the region. H2 (level/XP) carries across transitions (`R-13.5`).

### 6.5 Screen anchors and layout

The HUD is a fixed screen-space overlay on top of the canvas, laid out as the design system's HudScreen, with the same sources as §6.2. Every corner sits the HUD safe margin (UI v2 §3.3) from its edges. Dark pieces are on the plum HUD glass; the wave panel is a cream panel.

- **Top-left, the wave panel:** the region name (H4) over the wave count and the wave strip (H11, §6.7); in Survival the round (§6.8) in place of the strip. At least 260px and at most 320px wide, and never more than half the HUD's width less the safe margin and a gap.
- **Top-right:** the minimap (§6.10) with the timer (H3) as a pill under it, then the objective card (H5) while there is an objective. The column is at most half the HUD's width less the safe margin and a gap, right-aligned.
- **Top-centre:** the boss bar (H9/H10), only while `boss` is defined, with the round banner (§6.8) beneath it. Its head row (name, Enraged tag, phase readout, pips) wraps rather than leave the boss window; the phase readout itself stays on one line (§6.6). It takes one of two placements, chosen from the HUD's own width at its UI scale (a container query on `.hz-hud`), never from the viewport: when the top row holds the 44%-wide boss window between the two corners with the safe margin and a gap on each side, it sits top-centre and the top-right column is capped at its side of it; on a narrower HUD it takes its own row under the taller corner, centred, as wide as 56% of the HUD (at least 620px, at most the row). The threshold is `BOSS_ROW_MIN_PX` (`ui/hud/hud-css.ts`), derived from the 320px wave panel. With no boss, the round banner does not take that row on a HUD at least `BANNER_BESIDE_MIN_PX` wide: it stays on the top row between the two corners, its text wrapping, so it clears the middle of a window at the `R-1.22` floor (`DECISIONS.md` D-623). Nothing is truncated or hidden in either placement (`DECISIONS.md` D-572).
- **Bottom-centre:** the vitals, the HP bar (H1: heart, the health number inside the bar, the shield as a segment after the fill and a tag at the bar's end) over the Lv/EXP row (H2: "Lv. n", the strip, "EXP p%" to one decimal), with the status chips (H13) above them; beside them the skill bar: the ability slots (H6), the ultimate (H7) with its keycap from the binding table (§10.2) over the slot and, while it cools, its whole seconds left (rounded up), and the Flash slot (H14). Slots are 56px element-coloured tiles in dark wells. The row wraps onto two lines when the HUD is too narrow for it; below `HUD_NARROW_PX` of viewport width the vitals take their own line (`R-28.13`).
- **Above the bottom row:** the portal prompt (H12).

The **Screen anchor** column of §6.2 records the earlier corner layout and is superseded by this list. All anchors are CSS regions inside `ui/hud`, using the `--hz-*` tokens of `ui/root/ui-tokens.ts`, scaled by the UI-scale setting (§11); at UI scale ≥ 1.3 the ability slots wrap onto a second row (UI v2 §8). A HUD label or tag wraps only between words, never between two CJK characters, and a numeric readout (health, level, XP, timer, wave) stays on one line (`DECISIONS.md` D-572). Only the ready ultimate glows gold; the Flash slot has a gold frame and no glow. No chat, party, guild or friends control, no MP, and no camp, equipment or skill-tree button appears during a run.

### 6.6 Boss health bar — phased presentation

The boss bar (H9/H10) appears on `BossIntroStarted` and disappears on `BossDefeated`/despawn. Its presentation encodes the boss's phase FSM (`R-12.3`, `R-12.2`) **without the UI computing the FSM**:

- **Phase pips**: `BOSS_PHASE_COUNT` pips; lit pips = `boss.phase` (1..N), from the projection; the pip lights on the `BossPhaseChanged` edge.
- **Phase transition**: during a `PHASE_TRANSITION` (`R-12.5`) the bar does **not** animate a fake refill; it briefly dims and shows "Phase n" as the pip advances. The sim already i-frames and telegraphs this (`R-12.5`); the bar only reflects it.
- **Enrage**: on `BossEnraged` the bar adds a persistent "Enraged" marker (`R-12.7`). No number is shown for the multipliers — they are rulebook values (`R-12.7`).
- **Thresholds**: the bar does **not** draw its own 66 %/33 % notches as separate truth; the pips are the truth. (`R-12.3` fixes the thresholds; the sim owns them.)
- The `damageCapPerHit`/CC-immunity rules (`R-12.10`) are not surfaced as bar UI; they are readable in play via the telegraphs (`09-presentation.md`).

### 6.7 Region/wave progress indicator

H11 is a **strip** in wave regions (region 1 and region 2, `R-1.5`): `WAVES_PER_WAVE_REGION` segments, `k` filled from the projection's `waveIndex` for the current `regionIndex` (¶2). While the current wave is the elite final wave (`R-1.7`) a skull mark sits beside the strip, named "Elite" for assistive tech; it is not shown on any other wave. During the inter-wave pause (`R-11.17`) the strip shows the completed count with no active sweep.

H11 reads `waveIndex` from the projection (`02` §9.2, P2 amendment, §6.2): the segments below `waveIndex` are filled and segment `waveIndex` is marked current, and the strip needs no event reducer and no re-seed across a region transition, because the projection is always current. The projection carries no wave-completed flag, so a finished wave stays marked current until the next wave starts; the `objective` string says which state the stage is in. `## Deferred` item 5 recorded the earlier event-driven design and is closed by this amendment.

### 6.8 Round banner and round indicator (P1.5)

Two HUD pieces read the projection's `round` block (`02` §9.2; `R-19.1`, `R-19.7`). Neither takes focus or the pointer, and both are plain text over the live scene.

- **Round indicator.** In Survival (no waves, `R-1.12`; the projection's `regionIndex` is 0) the wave panel reads "Survival · Round n" (生存 · 第 n 波) while a round exists, and nothing before the first round starts. In Classic a round is a wave (`R-19.1`), so the wave count and strip (§6.7) show it and no separate indicator is drawn. The index is `round.index`, formatted and never computed.
- **Round banner.** When a round's event starts, a centred banner shows the event's name and its one-line description for `PRES_EVENT_BANNER_S` (`09` §10, constants table), then hides. Both strings come from the event record (`11` §5.21: `displayName` and `description`), looked up by `round.event.id`; the UI holds no copy of its own. An event id with no record shows the id, so a content gap is visible rather than hidden (`AGENTS.md` §5). The banner is a status region (`role="status"`), so a screen reader announces it without moving focus.
- **Reduced motion.** With reduced motion on (`§12.3`; the persisted `reduceMotion` setting, §11.1), the banner appears and disappears without its slide-in.

### 6.9 HUD reactions (`R-28.13`)

Four reactions draw over the HUD, each from one field of the reaction view-model in `ui/store` (`HudReactions`, plus the held overlay `hold`); none holds per-frame state, and none takes focus or the pointer. `app/run` builds the view-model (`reactions.ts`, `presentation-hold.ts`) from the events and snapshot rows the run already has (a projection of existing data, no new sim field) and publishes it only when it changes (`02` §9.2's once-per-frame rule stands).

- **Hurt vignette.** `hurtSeq` counts up on each hit the player takes (`DamageDealt` on the player; an evaded hit does not count); the red screen edge, keyed on it, replays for `HUD_HURT_FLASH_S` at `hurtStrength` (`R-28.13`).
- **Low-health pulse.** A projection of the projection's own `hp` and `hpMax` (`selectLowHealth`): alive and at or below `HUD_LOW_HEALTH_FRACTION`, the edge pulses every `HUD_LOW_HEALTH_PULSE_S`. Always on: the disabled F7 settings row in the "not in this phase" table is its off switch, which is not built (D-537).
- **Level flash.** `levelSeq` counts up on each `LevelReached`; a sweep over the level and XP row replays for `HUD_LEVEL_FLASH_S`.
- **Threat arrows.** `threats`: up to `THREAT_ARROW_MAX` boss or elite arrows on the screen's rim, each with the packed handle, its kind and a bearing in steps of `THREAT_ARROW_QUANTUM_DEG` (0 is up, clockwise), refreshed at most every `THREAT_ARROW_PUBLISH_S`. Always on: the disabled F6 settings row is its off switch, which is not built (D-537).
- **Held overlays.** `hold` is `level_up` for `LEVEL_UP_BEAT_S` after the sim enters `LEVEL_UP` and `run_end` for the run-end beat (`R-28.12`) after it enters `RUN_RESULTS`. The overlays (§7, §8.3) open on the phase and a `hold` of `none`; the sim's pause rule is unchanged, and the results data is handed over on the phase as before. The HUD is already hidden at `RUN_RESULTS`.
- **Reduced motion.** The vignette fades without a flash, the low-health edge is still, the level flash is off and the arrows stay (§12.3).

---


### 6.10 Minimap (`R-28.16`)

A round face in a gold rim, top-right above the timer, that turns with the camera (`R-28.16` holds its rules and numbers). It reads a minimap view-model in `ui/store` (`MinimapView`) that `app/run/minimap.ts` builds from the render snapshot the run already draws (player, enemy rows, the live portal), the camera's yaw and the region named by the projection, and publishes only when its snapped picture changes (§6.1's once-per-frame rule stands). The face draws the region's walls as a polygon, a red pin per enemy, a gold-ringed pin per elite, the portal as a gold diamond and a violet pin per boss (the boss and portal held on the rim when out of range), the player's gold arrow at the centre turned to the player's facing, and an "N" disc riding the rim at world north whose letter stays upright. It is a picture (`role="img"`, named "Minimap" / 小地圖): nothing in it takes focus or the pointer. Before the first publish it draws nothing.

### 6.11 HUD states: cooling, low health, hover and focus

- **Cooling (H6, H7, H14).** A slot with time still to run is marked `data-cooling="true"`: the share still to run is swept dark from `cooldownLeft / cooldownMax` and the rest of the tile is lightly veiled; a ready slot carries neither. The ultimate and the spent Flash slot also show their seconds; ability slots sweep only (UI v3 §5.4). Flash is cooling only while no charge is left; with a charge in hand the next pip shows the recharge. With high contrast on, the swept share is hatched and the veil is not drawn (`DECISIONS.md` D-621).
- **Low health (`R-28.13`).** While low, the HP frame carries the danger glow and pulses, with the screen edge (§6.9). Reduced motion keeps the glow and the edge and drops both pulses.
- **Hover and focus.** The run HUD holds no control (§10.7), so no HUD element has a hover or a focus state, and none takes the pointer from the scene. Controls built on the component kit (`.hz-v2`) turn sand on hover (a chosen one brightens instead; a disabled one does not react) and show the 3px `--hz-focus` ring at a 2px offset on keyboard focus, including any control the kit does not name (`DECISIONS.md` D-622).
- **Key prompts (H7, H14, `R-33.11`).** Each prompt sits on its own line over its slot, its foot on the slot's frame, so it covers no part of the icon in either method. A name wider than the slot may reach a few px into the gaps beside it, and past that widens the slot's column: a long name (a locale's word, a rebound key) widens the bar and is never cut or laid over a neighbouring prompt (`DECISIONS.md` D-621).
- **Objective (H5).** The card is drawn only for a non-blank `objective`. The sim holds no objective text and publishes the empty string (`sim/snapshot/ui-projection`), so no run shows the card yet.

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
| **Range** | `UiProjection.choice.rangesM[i]` (`02` §9.2): the ability's range after its track, the tree tunings and the class's reach ceiling (R-20.13) | "Range 14 m" / 「射程 14 公尺」; no line when the value is `NaN` (no ability, or range 0) |
| **Compare row** (UI v2 F3) | `AbilityUpgrade`: the current level's track `effectText` and the new level's (`04` §6); `NewAbility`: the free active slots (`R-5.1`), or "Replaces a skill" / 「取代一項技能」 while every active slot is full (`R-10.9`); evolution: the ability it replaces (`R-10.12`) | answers "what changes?"; drawn as UI v2 C10's dashed row |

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

**The replace step (`R-10.9`'s amendment, D-568).** Picking a `NewAbility` card while every active slot is full does not resolve the offer. The same overlay swaps its card row for a "Choose a skill to replace" / 「選擇要取代的技能」 row: the active slots in slot order from `UiProjection.activeAbilities` (`slotIndex`, `abilityId`, `level`; the name and icon from the ability record), each with a level badge, "Lv n / max" (`n` the projected `level`, `max` the ability record's `levelMax`; the same "Lv" wording in both locales, as on the cards), so the weakest skill is plain at a glance, on one line at a 960px window, and each reading "Lost if replaced" / 「取代後將失去」 (D-587); slot 0 shown locked and disabled with its level badge and "Basic attack cannot be replaced" / 「普通攻擊無法取代」; the line "New skill starts at Lv 1" / 「新技能從 Lv 1 開始」; and a Back button. Picking a slot sends `bridge.selectUpgrade(id, slotIndex)`. Back returns to the cards with that card focused. The Skip button stays visible and enabled in both steps; in the replace step it shows no keycap, because `Esc` and the pad's RIGHT go Back there (§7.4).

Card order is **ascending `drawnIndex`** (`05` §4.2), with the ties the rule fixes (`R-9.9`); the UI does not re-sort. This order must be stable across a reroll only in the sense that a fresh draw yields a fresh order — the UI never reorders what it is given.

### 7.2 Rarity presentation

Rarity (`R-10.2`) is conveyed by **three redundant channels** together: a rarity label word, a border/style treatment, and a small shape glyph. No rarity is distinguishable by colour alone (§12). Rarity does not change the card's layout (a Legendary card is not an unreadable ornament); it changes accent, never legibility.

### 7.3 Reroll / banish / skip affordances

| Affordance | Budget source | Enabled when | Disabled state | Effect (command) |
|---|---|---|---|---|
| **Reroll** | `UiState.choice.rerolls` (`R-9.10`, `REROLLS_BASE`) | `rerolls > 0` | **disabled + "No rerolls"** when 0 — the base loop has none (`R-9.10`) | `bridge.reroll()` → fresh draw (`05` §4.5) |
| **Banish** | `UiState.choice.banishes` (`BANISHES_BASE`) | `banishes > 0` **and** a card is focused/selected as the banish target | disabled + "No banishes" when 0 | `bridge.banish(id)` → permanently removes that offer for the run (`R-9.10`) |
| **Skip** | n/a — always available (`R-9.10`) | always | never disabled | `bridge.skipLevelUp()` → banks `SKIP_ESSENCE` (`R-9.10`) |

`REROLLS_BASE` and `BANISHES_BASE` are both zero in the MVP (`R-9.10`), so the reroll and banish controls render **present but disabled with the "No …" label** — this is the legal partial state (`AGENTS.md` §5): the mechanic exists as a settable count in the rulebook and the control is a labelled, disabled affordance, not a fake button. **The controls are rendered, never hidden** (UI v2 §5.5): a level-up overlay that omits Reroll and Banish while their budget is 0 contradicts this section and is a defect. A reroll used when no eligible upgrade remains is refunded by the sim (`R-18.20`, `05` §4.5), so the UI never needs to model that case — it just reflects the returned budget. **Skip carries its keycap:** `Esc` skips the offer (§7.4), and the button is never disabled (`R-9.10`), so both routes to it are live on every offer.

### 7.4 Keyboard and mouse interaction

| Input | Action |
|---|---|
| Mouse hover / click on a card | focus / select |
| `1` / `2` / `3` | select card by position (same order as displayed) |
| `Tab` / `Shift+Tab`, `←` / `→` | move focus between cards |
| `Enter` / `Space` | select the focused card |
| `R` | reroll (disabled when none) |
| `B` | banish the focused card (disabled when none) |
| `Esc` | skip this level-up — the resolving action of the Skip button, never a "close" (`05` §3.4) |

In the replace step (§7.1) the keys change: `1` / `2` / `3` take slot 1, 2 or 3; `←` / `→` move focus between slots 1–3; `Enter` / `Space` take the slot button that holds focus, and with focus on Skip or Back (reached by `Tab`) they activate that button instead; `Esc` goes **Back** to the cards (the `back` binding, which wins over `skip` in this step). The mouse clicks a slot or the Back button. The pad moves with the d-pad or stick, confirms with BOTTOM and goes Back with RIGHT. Every key is read from the bindings table (R-33.6).

Selecting a card sends `bridge.selectUpgrade(id)` (or `bridge.selectUpgrade(id, slotIndex)` from the replace step); the sim applies it at `LU_APPLY` on the next tick (`05` §3.2) and the overlay closes when the projection reports the level-up resolved. `Space` is safe to reuse for "confirm" here because movement/jump are frozen during `LEVEL_UP` (`R-14.3`, `R-14.4`) and `pressed` bits are cleared on entering `LEVEL_UP` (`R-18.2`) — a jump press cannot leak into the frozen sim.

### 7.5 Disabled states, enumerated

The only disabled controls on this overlay are **Reroll** and **Banish** when their budget is zero (§7.3). Every card is always selectable; Skip is always enabled. No card is ever disabled (a candidate is by construction eligible — `R-10.6`, `05` §4.2). In the replace step (§7.1) the slot-0 button is disabled and labelled with its reason, the basic attack being unreplaceable (`R-5.1`); no other control there is disabled.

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

### 7.8 The round-end choice (P1.5)

After every round clears, the same overlay opens as a round-end choice (`R-19.9`, `R-19.10`). It is the level-up overlay with a different source, not a second screen: the cards, the keys, the reroll, banish and skip rules and the focus behaviour of §7.1–§7.7 all apply unchanged.

- **Source.** `UiState.choice.source` is `"level"` or `"round"`; the overlay exposes it as `data-source` on its root. `choice.roundIndex` is present for `"round"`.
- **Header.** A level-up reads "Level up N" with the prompt "Choose an upgrade". A round-end choice reads **"Round N cleared — choose a reward"**, with `N` from `choice.roundIndex`, and shows no separate prompt line.
- **Composition.** Three cards, in the order the generator drew them (`R-9.9`); the UI never re-sorts.
- **Queueing.** A round-end choice opens after the last pending level-up (`R-19.10`), so a player sees the level-ups first, then the round header.

---

## 8. Pause and run results

### 8.1 `PauseMenu` (N10)

Opened by `Esc` during `RUN_ACTIVE`/`BOSS_INTRO`, which requests `PAUSED` (`R-14.9`). While `PAUSED`, `02` §6 freezes essentially all gameplay systems; the UI is live. Contents, per init brief §12.5:

| Panel | Content | Source | Notes |
|---|---|---|---|
| Header | "Paused", run seed short-id, region name, timer | projection `regionIndex`, `runTimeS` | frozen values |
| Buttons | **Resume**, **Settings**, **Exit run** | — | Resume clears the accumulator (`R-14.9`, `R-18.9`) **and is the fresh user gesture that re-locks the pointer** (§10.3); it is a real activation, never a synthesised click |
| **Current build inspector** | the player's actives (slot, ability, level, evolution state), passives, attributes | projection `activeAbilities[]` (declared, `02` §9.2) **plus a UI-side build reducer** fed by the `UpgradeApplied` and `AbilityEvolved` events (`02` §8.2) | read-only list; no reordering in MVP |
| **In-pause statistics panel** | current run's live counters | projection `level`, `xp`, `runTimeS`, `essenceRunTotal`, `regionIndex`, `waveIndex` (all declared) **plus a UI-side run-stat reducer** fed by `EntityDied` and `DamageDealt` (`02` §8.2) for kills and damage dealt/taken; the wave is the projection's `waveIndex` | the same counters that seed the `RunResult` (`R-15.4`) |

**P2 amendment (`DECISIONS.md` D-94, G9): the build inspector and the in-pause statistics panel ship disabled and labelled "not in this phase" (§2.4).** The two panels render as the labelled disabled rows of §2.4, with no data bound, until the UI-side reducers described below exist. The Resume, Settings and Exit run buttons and the header work as written.

**UI v2 amendment (F2, `DECISIONS.md` D-440): the build inspector and the in-pause statistics ship as UI v2 F2.** They render as the right-hand Pause window with two tabs, **Build** (actives with levels, then attributes and passives in pick order) and **Run so far** (kills, damage dealt, damage taken, wave), fed by the two reducers below (UI v2 §5.6). F2 binds them, so their two §2.4 rows are removed. Results' pick recap (UI v2 F5) reads the build reducer, frozen at `RunEnded`.

The build inspector is a **read-only** view of the current build — the player cannot drop or reorder abilities here (nothing in the rulebook grants it; adding it would be scope creep). It does not read `sim`; it renders the projection's `activeAbilities[]` and a **UI-side build reducer** that accumulates `UpgradeApplied` and `AbilityEvolved` into the passives/attributes/evolution lists. `UiState` carries **no** "build summary" field and this document does not ask `02` for one; the reducer is the legal workaround because those two events carry the category, the new level and the evolution output, which is the whole of what the inspector displays. The reducer is UI-only Zustand state, reset at each run (`Run` mount), so it never duplicates sim truth beyond the events it has seen.

The in-pause counters use the same pattern and for the same reason: `UiState` declares **no** kills or damage field, so the panel's kills / damage dealt / damage taken come from a **UI-side run-stat reducer** subscribed to `EntityDied` and `DamageDealt`. The wave is the projection's declared `waveIndex`: the sim publishes no `WaveStarted`/`WaveCompleted`, so a reducer over them would read nothing. `DamageDealt` is split into dealt and taken on the player's handle (the split `RunResult` uses, `R-6.12`), and an `EntityDied` counts as a kill unless it is the player's. No event names the player's handle or the run seed (`RunStarted` and `EntitySpawned` are not published), so the run owner (`app/run`) hands both to the reducers when it resets them at run start. The projection supplies only the counters it actually declares. Both reducers are UI-only, reset at `Run` mount, and read nothing from `sim`. **If the sim would rather own these counters, the amendment belongs to `02` §9.2** (see `## Deferred` item 11) — this document does not invent a field.

**Exit run** requires a **confirm step** ("Abandon this run? Essence earned is kept.") because it is destructive-ish; on confirm it calls `bridge.abandonRun()` → `RUN_RESULTS` with outcome `abandoned` (`R-1.11`'s abandonment clause (c)). There is no "Quit to desktop" mid-run beyond this path.

### 8.2 Relationship to the pause matrix (`02` §6)

- Only `RUN_ACTIVE` and `BOSS_INTRO` may request `PAUSED` (`02` §6 legal transitions); `Esc` during `LEVEL_UP` skips the offer (§7.4) and cannot reach `PAUSED`, during `RUN_RESULTS` it is Camp (§10.2), and during `PAUSED` it is the **Resume** action.
- The pause never advances the run timer (`R-1.15`), cooldowns (`R-5.17`), or the accumulator (`R-18.9`) — the UI simply stops driving the loop; the frozen projection behind the menu shows the paused values.
- `Services` that are not gameplay (settings persistence, audio) remain live while paused, which is why Settings works inside the pause (§11).

### 8.3 `RunResults` (N12)

Reached when the session enters `RUN_RESULTS` — player death (`R-7.8`) or final-boss victory (`R-1.11`'s victory clause (a)) — or via `PauseMenu → Exit run` (abandoned, `R-1.11`'s abandonment clause (c)). It is a full-screen overlay over the frozen run. Its trigger is the `RunEnded` lane-S event (`02` §8.2), which carries `outcome`, `runTimeS` and `tick` — **no `RunResult`**; the overlay is fed by the `RunResult` payload (`05` §6) that `RunResultSystem` computes and freezes synchronously inside the tick (`05` §6.4) and that `app/run` reads as a frozen in-memory payload alongside the trigger. It is a read of an already-owned payload, not an event field (`12-save.md` §3.5).

Its layout is UI v2 §5.7: three windows (This run, Essence, Unlocked · Recap) over an action bar, with the §8.4 reveal playing left to right. Every field of init brief §12.5 plus the run-result payload:

| Field | Source (`RunResult`, `05` §6) | Notes |
|---|---|---|
| Outcome | `outcome` (`victory` / `failure` / `abandoned`) | drives the headline; `abandoned` is labelled as such |
| Run time / survival time | `runTimeS`, `survivalSeconds` | `survivalSeconds` is the Survival-mode metric (`R-1.13`) |
| Player level | `playerLevel` | |
| Regions cleared | `regionsCleared` | |
| Kills | `totalKills`, with the by-tier breakdown `killsByTier` | breakdown shown as a small table. A `totalKills` below 0 is not a count and renders as "—", never as a number |
| Bosses defeated | `bossesDefeated` (the guardian counts as a boss kill; the unlock it grants is `R-15.7`) | |
| Damage dealt / taken | `damageDealt`, `damageTaken` | |
| Score | `score` (`R-1.13` `score` formula) | Classic vs Survival scores are not compared (they use different formulas, `R-1.13`) |
| Essence earned | `essenceEarned`, plus `essenceBySource` | the ledger split (`R-15.4`) — kills, objectives, bosses, survival bonus; each row is its per-source amount with at most one decimal, and the total is the settled whole Essence (§8.4 step 3) |
| Unlocks earned | `unlocksEarned` | the creature ids unlocked this run (`R-15.7`) |
| Loot (§16.4) | `loot` (the run loot ledger, `R-23.14`) | the Loot window: gold, each item with its rarity word, the materials; after Keep progress also the gold or materials discarded at a cap and each overflow salvage (`R-23.8`, `R-23.17`) |
| Loot | `loot` | the run loot ledger (`R-23.14`): gold, items, material counts; the Loot panel of §16.4 |
| Seed | `runSeed`, `mode`, `contentVersion` | shown for reproducibility (`R-16.8`) |

### 8.4 The reward / unlock reveal sequence

A short, **skippable** sequence (any unmodified key except `Tab`, or a click, skips the sequence to its end — `Tab` stays the browser's own focus navigation (§10.2 states the full skip set); nothing here is a timed gate), in order:

1. **Outcome headline** — e.g. "Defeated" / "Region Cleared" / "Run Abandoned".
2. **Stat roll-up** — the table above, revealed as a whole (no count-up animation for users with reduced motion, §12).
3. **Essence reveal** — `essenceBySource` items tick into a total; the durable balance updates from the settle write. Each row shows its per-source amount, which may be fractional (`R-9.6`), with at most one decimal. The total shown is the settled (floored) amount the balance receives, `settledEssence(essenceEarned)` (`R-15.4`'s amendment, `DECISIONS.md` D-586): while the rows tick in, the running total is the settled amount of the rows shown so far, never above the final total, and it ends exactly at it. `RunResultCommitted` is a **declared lane-D catalogue event** (`02` §8.2; emitted by the L3 `SaveService` after the settle transaction commits, carrying **no `tick`**) and is the correct trigger for the durable-balance update. The *earned* total shown during the reveal is the settled amount of `RunResult.essenceEarned`, which is available before the write resolves; the committed balance is only shown once the event or the settle acknowledgement arrives (`R-18.8`). With reduced motion, the total appears instantly. On the guest path there is no account-side commit for this step to wait for: the committed balance appears only after the player converts (`12` §8.1.2 makes the T6 commit the converted run's only `RunResultCommitted`); the §2.5.5 chip rule governs what may render meanwhile.
4. **Unlock reveal** — one card per id in `unlocksEarned` (`RunResult`, declared), shown with the creature's silhouette resolving into full colour. The cards render from `RunResult.unlocksEarned`, which is authoritative for what the run earned and is available before any write resolves. `CreatureUnlocked` is a **declared lane-D catalogue event** (`02` §8.2; emitted per unlock as part of settle, carrying **no `tick`**) and is the correct signal for the card's "banked" transition once the write has committed — not a substitute for `unlocksEarned` during the reveal itself. With reduced motion, shown static. On the guest path the banked transition arrives only with the conversion's commit (`12` §8.1's T6); an unconverted run's cards stay earned-not-kept beside the §2.5.5 notice.
5. **Actions** — **Retry** and **Camp** (the action formerly labelled "Main Menu"); on the guest path a third action is added: **Keep progress?** (label **C5**, owner-ratified, `## Deferred` item 14). Its rules, each cited to `12` §8.1.2 and restated here only as interface constraints: **one-shot, current run only** — the offer lives on this run's results step and ends when the player leaves it; **no surface may offer the conversion of a run older than the most recent** (`12` §8.1.2's soundness condition on the single `lastSettledRunId` guard — a persistence property the screen must not defeat by keeping an old offer around). Accepted, the conversion is a real durable write (T6) and this screen then behaves as the profile path's steps 3–4 — the committed balance and the banked cards arrive with its commit notification. Declined or ignored, no action on this screen waits on it, and at session end the never-banked account half is discarded as an owner-accepted, bounded loss (`12` §9.4's fourth bullet). The §2.5.5 rank-persisted and unbanked notices render beside this action, not inside a modal (§7.5's class).

The reveal is *presentation of data already in `RunResult`*; it never computes Essence or unlocks itself. If the settle write has not yet been acknowledged, the actions **wait briefly** (a labelled "Saving…" chip) rather than showing an uncommitted balance — the screen never displays a number it cannot stand behind. This holds only on a path where a settle write exists. On the guest path the chip must not render and the actions must not wait on an acknowledgement that will never arrive (§2.5.5); the cards may show what the run earned, and the screen says which lanes were not kept (account) beside the one that was (rank), in §2.5.5's notices.

### 8.5 Retry semantics

**Retry starts a genuinely new run.** Explicitly:

| Retained | Re-rolled / reset |
|---|---|
| the creature (`creatureId`), mode, difficulty (the run's `SimDeps`) | the **`runSeed`** — a new seed (`R-1.2`), so layout, offers and drops differ |
| nothing else from the sim | all run state: player build, level, XP, Essence-this-run, region/wave, RNG streams (`R-1.2`) |
| the durable save (Essence balance, unlocks, meta levels) | — these persist across Retry as across any run (§4.3) On the guest path they persist only if **banked**, and banking requires the player's conversion (`12` §8.1's T6); the **rank lane** persists across Retry regardless (`12` §8.1.2). |

Mechanically Retry calls `bridge.restartRun()`: `app/run` tears down the current sim and canvas, builds a fresh `SimDeps` from the same creature/mode/difficulty, generates a new seed, and calls `createSim` (`02` §2.1). A Retry from an `abandoned` result is identical to a Retry from a `failure` result.

- **A Retry whose fresh run cannot be built is a notice and the menu, not a dead end.** If building the new run fails (no WebGL context, a refused setup), the shell names the failure in the one-line notice class (§7.5's class, a line, not a modal), tears the dead run's route down completely — no results screen, HUD, canvas or game host is left — logs the cause to the console, and returns the player to `Camp`, whose exits stay live (§2.3). `11` §8.3's production rule — fail closed, show the error, do not start a run — holds identically here. The labelled failure panel with Retry of §2.3 and §2.5.3 is `Boot`'s (N0) contract at the pre-hub content-load gate and stays there; below the hub the live hub is itself the exit, so no second failure surface is added and a failed Retry is never a silent no-op.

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
| **Damage-number cap & overflow policy** | **`13-performance.md` (value and policy)**; this doc cites it, `09` implements it | — | `13` §3 row 8 / §5.5 |
| **Toggle to disable damage numbers** | **this doc (§12)** | settings | — |
| Floating **UI** text (e.g. "Level 5", "+200 Essence", unlock toasts) | **this doc** | screen-space, `ui/hud`/`ui/overlays` | projection edges / events |
| Off-screen enemy/objective indicators | this doc (anchor policy), `09` (drawing) | edge-of-screen | event |

The rule of thumb: **if the text must sit at a world position and move with the camera, `09` owns it; if it is pinned to a screen region, this doc owns it.**

### 9.2 The damage-number cap and overflow policy

Damage numbers are the classic screen-flood; the cap exists so they cannot. This document **adopts `13-performance.md`'s tier cap** rather than inventing one:

- **Live cap** = `13-performance.md`'s `PERF_DAMAGE_NUMBERS_LIVE_MAX`, which decreases per degradation tier (§3 row 8 / §5 x of `13`). The render layer must never hold more than the tier's max live number sprites.
- **When the live cap is reached, `13` owns the policy and this document conforms to it: `13` §3 row 8 mandates "newest dropped + counted", and `13` §5.5 gives the damage-number pool "drop newest + count" on exhaustion.** `09-presentation.md` §7.2 implements exactly that ("At the live cap, the *newest* number is dropped and counted"). This document does **not** override it, and the earlier "accumulate, do not drop silently" policy is withdrawn: the overflow policy is owned by `13`, not by the UI. The render layer drops the newest number and increments an eviction counter; existing numbers age out on their own lifetime. No number displayed is a lie — a dropped number is never shown at all, and the counter is the honest record that it happened. A count-up "rising counter" merge is *not* the policy at the cap.
- **Below the cap**, the presentation-side aggregation `09` owns still applies: multi-hit and AoE hits on the same entity inside one window may collapse into one number for that entity, with the count of collapsed hits shown as a small ×n suffix. This is a rendering choice inside the cap, not an overflow policy, and it must not be used to exceed `PERF_DAMAGE_NUMBERS_LIVE_MAX`.
- **Boss hits and the `damageCapPerHit` clamp** (`R-12.10`): `09` owns the sprite behaviour; this document only requires that a clamped hit remain readable, which `09` §7.2's cap behaviour already satisfies by never silently rescaling a shown value.

The tier change is driven by the same degradation controller `13` defines; the UI reads the **effective tier** as a read-only value (it does not choose it) and adjusts nothing but its own scale (§11).

### 9.3 Floating UI text (this doc's own layer)

Floating UI text that is *not* world-anchored (level-up banners, Essence-earned toasts, unlock banners, region-entry title cards, loot toasts (§16.4)) is:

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

1. **`services/input` → `InputFrame`** (sampled, gameplay). Movement, camera look, jump, dash and ultimate are sampled by `services/input` each rendered frame and latched into an `InputFrame` (`02` §3.5) consumed by the sim; the `LOCK_ON` bit is declared and frozen there (`02` §3.5) but produced by nothing, as `services/input` binds no key to it while lock-on is deferred (`01` Deferred item 16). This is the "`commands down`" path for *continuous* gameplay input; it is not a UI event.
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

The rulebook fixes the *ultimate* default key (`R-5.15`: `R`) and the lock-on default key (`R-4.4`: `Q` — ratified but bound to no key in the MVP; lock-on deferred, `01` Deferred item 16); it does not fix the rest, so the remaining bindings are this document's **[DEFAULT — see `## Deferred`]** values:

| Action | Default binding | Consumer | Rule |
|---|---|---|---|
| Move (camera-relative) | `W` `A` `S` `D` | `InputFrame.move` | `R-3.3`, `R-14.6` |
| Camera look (yaw/pitch) | mouse move (pointer-lock) | `InputFrame.aimYaw`/`aimPitch` (derived, `R-14.7`) | `R-4.2`, `R-4.7` |
| Jump | `Space` | `InputFrame` `JUMP` bit | `R-3.8` |
| Dash | `Shift` (left) | `InputFrame` `DASH` bit | `R-3.13` |
| Ultimate | `R` | `InputFrame` `ULTIMATE` bit | `R-5.15` |
| Pause / resume | `Esc` (alias `P`) | **React UI**; live `P` is a `services/input` lock-release alias | `R-14.9` |
| Menu confirm | `Enter` / click | **React UI** | — |
| Menu back / cancel | `Esc` | **React UI** | — |
| Start screen: Play | `Enter` / click | **React UI** (`Start` only) | §2.5.1 |
| Start screen: the two account entries | **unbound** | **none** — disabled controls are not focusable and are not in the tab order, so no key reaches them | §2.4, §2.5.1 |
| Level-up card 1/2/3 | `1` `2` `3` | **React UI** | §7.4 |
| Level-up focus | `Tab` `Shift+Tab` `←` `→` | `←`/`→` **React UI**; `Tab`/`Shift+Tab` the browser's own focus navigation | §7.4 |
| Level-up reroll / banish / skip | `R` / `B` / `Esc` | **React UI** (only while `LEVEL_UP`) | §7.4 |

The controller's layout for every row above is `R-33.6`; the bindings are one table (`services/input/action-bindings.ts`) that the input service, `InputPrompt` (`R-33.11`) and the Controls list all read, so a key or a button shown on screen is the one that acts. The Controls list shows the keyboard and the controller columns together.

The `InputFrame` button bits are fixed by `02` §3.5 — `JUMP=1`, `DASH=2`, `ULTIMATE=4`, `LOCK_ON=8`, `INTERACT=16`. `INTERACT` is declared in the contract but no MVP action consumes it; it is therefore **not bound to any key and not shown in the key list** (§2.4). `LOCK_ON` is treated the same way: declared in the contract, consumed by no MVP code path, bound to no key and not shown in the key list — lock-on deferred (`01` Deferred item 16).

**Hub, Pause and Results keys are UI v2 §6's**, all React UI keys bound only on their own screens: on the hub, `Q`/`E` previous/next tab, `←`/`→` creature and `Enter` Begin run; on Pause, `Esc` resume; on Results, every unmodified key but `Tab` skips the reveal to its end (the skip set, stated once here: the reveal steps itself on a timer; `Tab` stays the browser's own focus navigation; on a focused button `Enter`, `Space` and `NumpadEnter` stay the browser's native activation there; advancing never activates an action), `R` retry, `K` keep progress (guest path) and `Esc` Camp. The hub's `Q` never meets lock-on (`R-4.4`), which no MVP screen binds at all; Results' `R` never meets the ultimate (`R-5.15`), because the run is in `RUN_RESULTS`. Every actionable control shows its keycap, read from this table.

The gameplay rows — the `services/input` key map — and the overlay rows (the level-up card digits and `R`/`B`, the live `P` pause alias, the Results `R`/`K`) are matched on the **physical key position**, `KeyboardEvent.code`, not on the character a press happens to produce; the hub's rows are the exception — the React UI shell matches the `Q`/`E` tab-cycle **and** the `←`/`→` creature cycling on the printed character. The characters in this table, and the keycaps the on-screen controls show, *name* those positions as they print on a US QWERTY layout: a key that prints a table character at some other physical position does not act, and the bound physical position acts whatever it prints on the player's layout. No numpad twin triggers a **named binding** on any code-matched row — the level-up digits are the top-row digits, and `NumpadEnter` is not `Enter` (the level-up overlay's numpad non-binding is pinned by test); on Results the reveal catch-all (§10.2) reads a numpad twin as a skip press while the reveal is unfinished, like any other unmodified key. The UI Events standard ties `key` to a single `code` only for its single-location keys — `Escape`, `Tab` and `Space` each have one code and are unaffected by the distinction — while `Enter` has `NumpadEnter` and the arrows have numpad twins, which are **separate codes** (the arrow twins print the arrow characters with `NumLock` off): on a code-matched row those twins act as nothing, while on the hub's character-matched rows they act exactly as the character they print. On a focused button `Enter` and `Space` keep their native activation behaviour: the physical rule says which key the app reads, not what the browser does with it.

### 10.3 Pointer lock and mouse sensitivity

- Clicking the run canvas requests **Pointer Lock**; mouse deltas then drive aim yaw/pitch (`R-4.2` angles; `R-14.7` aims derived from angles, never the reverse). The request requires **transient activation** (a real user gesture) and returns a **promise that can reject** — the UI's staged resume entry below depends on that.
- `Esc` exits pointer lock (browser behaviour) *and* is mapped to Pause; the input service treats the pointer-lock exit as the pause request, so there is one player-visible action. **The pause trigger is the pointer-lock *state change*, never a `keydown` on `Esc` and never an attempt to swallow it.** This is the design that the platform guarantees: the Pointer Lock standard requires that *"A default unlock gesture **must always** be available that will exit pointer lock with the user agent's pointer-lock target"*, and recommends `Esc` as that gesture — so the exit is **not suppressible by the page** (`08` §10.5.1, §10.5.4). The input service observes the specified `pointerlockchange` event and **edge-detects lock→unlock while the session is `RUN_ACTIVE`/`BOSS_INTRO`**, requesting `PAUSED` through the ordinary write path (§3.4, `R-14.9`). It does **not** add an `Esc` `keydown` handler on the capture path, and it does **not** read `document.pointerLockElement` as the trigger — that read is a *confirming* re-read owned by the reconciliation rule below.
- **The guaranteed exit must be distinguished from an exit the user asked for — otherwise the app fights itself.** Three other paths drop the lock while the session is still live: `Tab`/focus loss (§10.7), `visibilitychange → hidden` (`R-14.5`, §10.5.2), and locking being refused or lost in fullscreen (`R-14.11` promises no fullscreen in MVP; recorded in `## Deferred` item 18). The correct answer follows from the reconciliation rule, not from *which* path dropped the lock — a focus loss that drops a held lock gets the same answer as the `Esc` gesture and the live `P` — and the rule is stated here once and is binding:
  - **Whenever the session leaves `RUN_ACTIVE`/`BOSS_INTRO` — by `R-14.5`'s `visibilitychange → hidden` path or by a user-initiated resume/pause — the input service releases the lock itself with `exitPointerLock()`.** Having the app perform the exit means the resulting state change is unambiguously the app's own action and cannot be misread as a fresh pause request. **That is why the reconciliation rule is an ordering rule rather than a de-duplication rule: an `exitPointerLock()` issued *to leave* the phase, and the subsequent `pointerlockchange`, both occur *after* the session has already left the live phase, so the edge-detect is gated on the phase and that self-issued event is outside the gate by construction. The live-`P` alias of §10.2's pause row is the one app-issued exit *inside* a live phase, and there its edge is the pause itself — the live-`P` rule below owns it.** No once-flag, suppression window, or generation counter is needed, and none is specified.
  - **Resume re-locks only on a fresh user gesture, never automatically.** The Pointer Lock standard's own note requires it: *"Repeated escapes of pointer lock can signal user agent to not re-lock the pointer without more specific user action"*, so an automatic re-lock is not merely unfriendly, it is **not reliable** — the user agent may suppress it. The gate is also normative in the standard's `requestPointerLock` algorithm, which rejects without **transient activation**. In this game the required gesture is **already specified and needs no new control**: `PauseMenu`'s existing **Resume** button (§8.1) and the `Esc` **alias** `P` (§10.2) are both real user activations. **`Esc`-as-resume is deliberately not the re-lock gesture** — per the standard the `Esc` unlock gesture is the user agent's own and is not reclaimable by the page as a re-lock trigger without more specific user action, whereas a click on Resume is exactly that. So: **Resume-by-click re-locks immediately; Resume-by-`P`** (and any programmatic resume) re-locks on the player's **next canvas click**, which is transient activation and cannot be synthesised.
  - **An exit that arrives while the session is still in a live phase is the pause request — except the exits the app itself issues when *leaving* that phase, which the ordering rule above puts outside the gate by construction.** Inside the gate is every exit that arrives while the session is live and is not one the app issued *as it leaves* that phase — the `Esc` browser gesture, the live-`P` release of §10.2's pause row, and the exit the user agent forces when its window or tab loses focus, which the Pointer Lock standard's MUST-exit clause delivers through this same edge (§10.7). The input service's `KeyP` branch calls `exitPointerLock()` only while a live phase holds the lock, so live `P` *causes* the pause on this same pointer-lock state-change edge and never as a direct request from a `keydown` (`R-14.9`) — of app-issued exits it is the one that sits *inside* the live phase by design, because it is the player's own pause request. Outside the live-and-locked pair, `P` acts on nothing: on menus the UI owns the key, and Resume's `P` alias is unchanged.
- **Mouse sensitivity is exposed** as the `camSensitivity` setting (`R-4.2`), applied to the pointer delta before it becomes `aimYaw`/`aimPitch`. Range and default are the rulebook's (`R-14.11` settings list); the UI presents it as a slider with a live preview, in "degrees" units per `R-2.1`.
- **`unadjustedMovement` (raw deltas) is *not* owned here — it is a hand-off to `01` (`R-4.2`/`R-14.7`).** §1's boundary gives this document *"input mapping consumed by UI"* and expressly not the sim's input contract (`R-14.6`, `02` §3.5); whether the pointer delta feeding `R-4.2`'s sensitivity is **raw or accelerated is a property of the delta itself**, which is the rulebook's, not the UI's. The interface consequence this document *does* own is stated so the boundary is not silently crossed: **raw and accelerated deltas are different input** (the standard: *"the event coordinates will not be affected by the underlying platform behaviors such as mouse acceleration"*), and `requestPointerLock({ unadjustedMovement: true })` **can reject with a `NotSupportedError`** — so **no UI code may fire the request without handling its promise**, and the canvas entry path must both `await` it and carry a **fallback to the platform-default (accelerated) delta** when it rejects. **Asked of the `01` owner, not decided here:** which delta mode `R-4.2`'s `camSensitivity` is specified against, whether the default is raw-with-fallback or platform-default, and whether a rejected `unadjustedMovement` request still leaves a usable lock or requires a retry with no options. Tracked in `## Deferred` item 10, and **no sensitivity default is changed by this line**.
- `invertY` (if shipped) and `camSensitivity` are the only camera feel settings in MVP (init brief §12.6); camera distance/FOV that `13` may expose are read-only diagnostics, not player settings.

### 10.4 Gamepad and prompts

Gamepad support is built in phases (`DECISIONS.md` D-555, `research/gamepad-design.md`). **P1 (built):** play with a standard-mapping pad or an unmapped pad in the XInput layout (`R-33.16`, the Steam Deck's Steam Input pad in a browser that leaves it unmapped), automatic detection of the input method, HUD prompts that follow it, and the three in-run overlays (pause, level-up, results) driven by the pad. **P2:** menu navigation by pad outside a run (hub tabs, roster, Begin run, the skill tree, Settings). **P3:** settings, remapping of pad and keyboard bindings, and aim assist only if `R-33.15`'s measurement calls for it. **P4:** haptics.

- `services/input` produces one `InputFrame` (§10.1) from both devices (`R-33.7`); the sim, the UI and the projection are unchanged. Detection and the active method are `R-33.1` and `R-33.2`; the stick maths are `R-33.3` to `R-33.5`; the layout is `R-33.6`.
- The method is `keyboard-mouse` or `gamepad`, last input wins. It sets `data-input-method` on the run root and the hub shell. It changes what prompts show, not what the player can do: both devices always act.
- **Every key or button name on screen is an `InputPrompt`** (`R-33.11`): the ultimate's keycap, the level-up `1 2 3` row with reroll, banish and skip, the pause Resume, the results keep, retry and Camp, the hub tab keys, the Camp roster and Begin run, the Start and Boot buttons, and the skill-tree allocate. Hint strings carry `{key:<actionId>}` tokens. A level-up card draws its pick glyph only while it is focused (the other cards omit it from the markup, so a screen reader hears one). Skill slots 1 to 4 show no key: they fire automatically (`R-5.3`).
- A pad-only player holds no pointer lock: the pad's Start pauses directly, and the active pad disconnecting during a live phase pauses and puts one line above Resume saying so (`R-33.2`). The browser exposes a pad only after a press, so the Controls list says "Press any button on a controller to connect it" until one is active, then names it; a pad with another layout is listed as not supported, and on a page that is not a secure context (the game opened over plain http from another machine) it says controllers need a secure page, since the browser then exposes no pad at all.
- **Controller readout (`R-33.18`).** Below the status line the Controls list shows, for each pad the browser exposes, its id, mapping, axis and button counts, how the game reads it, and the live values of axes 0 to 3 and the pressed buttons, so a player can report what an unfamiliar device or browser exposes; with none exposed it says "No controller detected — press a button on the controller". It is read-only and local: nothing is stored or sent.
- **In-run overlays by pad (P1, `R-33.10`).** **Pause:** Start resumes (so Start toggles), the bottom face button activates the focused control, the right face button goes back one step or resumes, the d-pad and the left stick move focus. **Level-up:** left and right move card focus, the bottom face button picks the focused card, and reroll, banish and skip are the left, top and right face buttons (§7.4). **Results:** while the reveal plays any button advances it; once finished the left face button retries, the top keeps progress (guest path) and the right goes to Camp. A pad button down as a run resumes is swallowed until released (`R-33.8`), so the button that picked a card is not also a jump.
- **Tab strips by pad (`R-33.17`).** The left and right bumpers step the tab strip on screen, wrapping: the hub's top bar on any hub tab (as `Q` and `E`), the pause inspector's Build and Run-so-far tabs, and the Settings sections in the pause's Settings step. Outside a run the shell's pad pump reports the presses (`R-33.10`). The hub tab keys therefore draw the bumper glyphs under the pad.
- **Prompts promise only what works (`R-33.6`).** Each binding carries `padDriven`: `"all"`, `"in-run"` or `"none"`. A prompt draws its glyph under the gamepad method only for `"all"`, or for `"in-run"` inside a run's overlay; otherwise it draws its keycap. `confirm` and `back` are `"in-run"` (the pause menu reads them), the hub tab keys are `"all"` (`R-33.17`), and the roster keys and allocate are `"none"` until P2. The Controls list's Controller column draws a dash for a `"none"` row and, for confirm and back, the glyph followed by the qualifier "in a run · other menus: not in this phase" (zh-Hant-TW "冒險中 · 其他選單：本階段未提供"), which a screen reader reads as the same words. The Start and Boot buttons, Begin run and the skill tree stay keycaps under the pad: a pad player begins a run with a click or `Enter`, as today. In the pause's Settings step, left and right on a focused slider step it by the slider's own step.
- Rebinding and a controller-config screen are **not** shipped until P3. The key map is fixed at §10.2. The read-only "Controls" panel in Settings (§11) lists both columns, the keyboard column drawn through `InputPrompt` from the one bindings table (`R-33.11`); it does not rebind. **It also states, as a plain fact rather than a control, that `Esc`'s pointer-lock unlock is the browser's and cannot be unbound or intercepted (§10.5.1)** — a key list that showed `Esc` as an ordinary rebindable binding would be the same false mechanism §10.5.4 records, restated to the player.

### 10.5 Browser-reserved keys: what this game does not control

§10.1 says the UI "owns the keyboard" while an overlay is open. **That is true of this application's event handlers and false of the browser**, and the difference is stated here rather than assumed away. A web page receives `keydown` for every key, but for some chords the browser acts on the input regardless of what the handler does — `preventDefault()` on these is either ignored or applies only to the page's own default behaviour, not to the browser's chrome-level action. Which chords are reserved is a **browser and OS policy, not a specifiable constant**, so this document does not enumerate an authoritative list; it states the policy that holds for the ones that matter here.

| Class | Examples | Can the app suppress the browser action? | Design consequence |
|---|---|---|---|
| **Page-level — the page's own default action only** | `Enter`, `Space`, `Tab`, letters, `1`–`3`, `Shift`, and all other ordinary keys | **Yes, and only against the page's own default** — `preventDefault()` on the page's own `keydown` handler is honoured | These are the keys §10.2 binds; they behave as the table says, in both gameplay and overlay phases. **A page-side suppression never reaches the browser's own gesture** — see the `Esc` row |
| **User-agent *gesture*, not reservable by any chord** | **`Esc`** — exits pointer lock (Pointer Lock: *"A default unlock gesture **must always** be available"*), and, in fullscreen, the fullscreen exit gesture | **No — `Esc` cannot be pre-empted, and `preventDefault()` on its `keydown` does not reach the gesture** | The app must not try to swallow it and must not depend on intercepting it. It **reads the guaranteed consequence**: the pointer-lock exit event is Pause (§10.3). `Esc` also stays bound as the ordinary Pause key and as menu back/cancel — binding a key is not intercepting the browser's gesture |
| **Browser-reserved (tab/lifecycle)** | `Ctrl+W` (or `Cmd+W`) close tab, `Ctrl+T`, `Ctrl+N`, `Ctrl+Shift+T`, `Ctrl+Tab` | **No** — not reliably, and not uniformly across browsers | A run can be lost mid-flight by a stray chord; §10.5.2 |
| **Browser-reserved (navigation)** | `F5`, `Ctrl+R` (or `Cmd+R`) reload, `Alt+←`/`Alt+→`, `F6`/`F7` (browser UI panes) | **No** | Reload loses the in-progress run; §10.5.2 and §10.5.3 |
| **OS-reserved** | `Alt+F4`, `Cmd+Q`, `Cmd+Tab`, `PrintScreen` | **No** — never reaches the page in the relevant form | Out of scope entirely; the app holds no opinion |
| **Devtools / extension** | `F12`, `Ctrl+Shift+I/J/C` | **No** | A devtools-reserved chord is not a game control and is never bound; it must keep working (§10.8, §10.10) |

**The "page-level, interceptable" class this table used to name no longer exists as written, and the old row is withdrawn.** Its former text read *"**Page-level, interceptable** | `Esc`, `Enter`, `Space`, `Tab`, letters, `1`–`3`, `Shift` | **Yes** — `preventDefault()` on the page's own `keydown` handler is honoured"*. The **example list was wrong, not the mechanism**: `preventDefault()` genuinely is honoured for the page's own default action on `Enter`, `Space`, `Tab` and the letter keys, but `Esc` is different in kind — its relevant behaviour is a **user-agent gesture that must always remain available**, so listing it beside the ordinary keys was the error. The class is therefore re-stated above as *"the page's own default action only"*, with `Esc` given its own row. **No binding in §10.2 changes** as a result: this was a classification defect with no behavioural consequence beyond §10.5.1's mechanism (§10.5.4).

**The honest statement of the limit.** This document does **not** claim the game can capture the keyboard, does not claim `preventDefault()` can stop `Ctrl+W` or `F5`, and must not be implemented as if either were true. The design's answer is not suppression — it is **recovery**, and recovery is already in the rulebook: the browser's own pause-on-hide path (§10.5.2). No new mechanism is added for this, and none is needed.

#### 10.5.1 `Esc` is **not** interceptable — and the design does not need it to be; `Ctrl+W` is not either



§10.3 already fixes the `Esc` design and it is **not re-litigated here**: *"`Esc` exits pointer lock (browser behaviour) and is mapped to Pause; the input service treats the pointer-lock exit as the pause request, so there is one player-visible action."* Two facts make that work, and they are the reason the same trick cannot be reused for `Ctrl+W`:

- **`Esc` is *not* interceptable, and the design does not intercept it.** The Pointer Lock standard requires that *"A default unlock gesture must always be available that will exit pointer lock with the user agent's pointer-lock target"* and recommends `Esc` for that gesture, so a page **cannot** pre-empt the unlock. The app cannot usefully `preventDefault()` the `keydown` either: `preventDefault()` suppresses the **page's** default action, and the unlock is the **user agent's** own gesture, not the page's — and a default gesture must remain available regardless. What §10.3 relies on is the **guaranteed consequence**, delivered as the specified `pointerlockchange` event: the lock exit happens whatever the page does, so reading that state change as the pause request is a **platform guarantee, not a convention the app maintains**. That is why §10.3's design is correct: the platform guarantees it.
- **`Ctrl+W` and `F5` are not interceptable either**, so there is no handler-side hook to piggyback on there. There is no `beforeunload`-style design here: suppressing a deliberate tab close or reload is hostile to the user, is itself unreliable when the page has never been interacted with, and is **not asked for** by any brief (`AGENTS.md` §5). **The design deliberately declines to trap the user in the tab.**

#### 10.5.2 The accepted loss: a run can die to a stray chord, and what bounds it

**Stated plainly: a `Ctrl+W`, `F5` or `Ctrl+R` mid-run destroys the in-progress run, and nothing in this design prevents that.** It is not a bug to be fixed later; it is the platform's contract with the user, and it is bounded by rules that already exist:

- **`12-save.md` §1.1 (`:21`) is the reason the loss is total rather than partial:** *"Run state is not persisted. Ever."* Positions, health, cooldowns, XP, applied upgrades and the reroll/banish budgets are run-scoped and are written nowhere (`12` §1.1), so a reload cannot restore them and MVP has **no** "resume an in-progress run" feature. A reload returns to `Start` (N-1), which is the app root and is UI-only state (§2.5.4). **This document does not add a resume feature, a run checkpoint, or a `beforeunload` guard** — each would be a `12` §8 / §1.1 change and a scope addition, not a UI decision.
- **The bounded, accepted loss is exactly the in-progress run.** `12` §1.3 states the durability goal — *"A crash mid-run loses at most the in-progress run; it never loses previously banked progression"* — and `12` §9.4 draws the acceptable-versus-unacceptable line. A `Ctrl+W` sits inside that goal: banked Essence, unlocks, meta-upgrade levels and the statistics of `R-15.1` were committed at an earlier run's settle (`12` §8.1 T1) and survive. **What is lost is the run that had not ended**, which is precisely the loss `12` §1.3 already accepts for a crash. This is the design's answer, and it is an acceptance, not a mitigation.
- **`F5` is not a save-loss at all if the run already ended**, and a reload re-enters through `Start` → `Boot` → the existing load pipeline (`12` §7.1) with no special path. There is no reload-specific state to reconcile, because nothing run-scoped was ever written.
- **The mitigation that does exist is `PAUSED` on hide, and it covers the *different* case of leaving the tab alive.** `R-14.5` force-enters `PAUSED` on `visibilitychange → hidden` (from `RUN_ACTIVE`/`BOSS_INTRO`), and `R-18.10` keeps `LEVEL_UP` open rather than pausing it. That path covers what actually hides the tab — **an alt-tab or a minimize**: the tab still exists and the run is still there, frozen, on return. A switch that leaves the document visible — **an OS window switch, or a screen lock that leaves the tab visible** — is frozen by nothing in `R-14.5`: while the pointer lock is held it is §10.3's lock edge that takes the session to `PAUSED` (§10.7), and with no lock held the run keeps running — the owner's accepted window, ruled in `## Deferred` item 15 (`DECISIONS.md` D-459). **It does not protect `Ctrl+W`/`F5`**, because those do not merely hide the tab: they tear the document down, and a `visibilitychange` that fires on the way out cannot save state that `12` §1.1 forbids persisting. The distinction is stated so no reader credits the blur path with protection it cannot provide.

#### 10.5.3 What the UI does about it — true copy, and no fake guard

- **No "your run will be lost" dialog, and no unload prompt.** A confirmation on every reload is exactly the fake-looking friction `AGENTS.md` §5 warns about, and it cannot be made reliable.
- **The run does not claim durability it does not have.** `PauseMenu`'s Exit-run confirm already carries the honest line *"Abandon this run? Essence earned is kept."* (§8.1) — and that sentence is **true only because Exit run settles a `RunResult`** (`R-1.11`'s abandonment clause (c), `12` §8.1 T1). A `Ctrl+W` is **not** Exit run: there is no settle, so the run's Essence is **not** kept. The two must not be presented as the same thing, and **no copy anywhere in the UI may suggest that closing or reloading the tab banks the run.** The pause menu's confirm text is scoped to the Exit-run button it belongs to (§8.1) and is not a general promise.
- **The one place the difference is surfaced is the read-only Controls panel (§11.1).** It lists the bindings of §10.2 and adds a single fixed note that browser chords (`Ctrl+W`, `Ctrl+R`/`F5`, `Ctrl+T`, `Ctrl+N`) are outside the game's control and that reloading abandons an in-progress run. That is a statement of fact in a panel that already lists keys — not a new control, not a new screen, and not a settings value.

#### 10.5.4 Defect class: a platform behaviour asserted from memory

**What happened.** §10.5.1 asserted, as a design premise, that *"`Esc` is page-level and interceptable"* and that *"the app's own handler runs and can request `PAUSED`"*. That is a claim about **browser behaviour**, it was written from expectation rather than looked up, and it is **false**: the Pointer Lock standard requires a default unlock gesture that a page cannot suppress (`08` §10.3, §10.5.1). It was caught by a research pass reading the standard, not by review of the design's own logic — because the logic was self-consistent and only the premise was wrong.

**This is a named defect class, and the check that catches it is a lookup, not a proofread.** The class is: **a design statement about platform behaviour, asserted from memory, that no one in the design set can falsify by reading the other design documents.** It is invisible to every existing check this document has — internal consistency, boundary discipline, traceability to `R-*` — because all of those hold. It is caught only by reading the **platform's own specification**, which is what `AGENTS.md` §10 now requires and why.

**The interesting half: the design *outcome* survived while the *stated mechanism* was wrong.** §10.3's contract — *"the input service treats the pointer-lock exit as the pause request"* — is **correct and is what the platform guarantees**. Had the wrong mechanism stayed, the outcome would still have shipped and the contradiction would never have surfaced as a bug. It surfaces in the **implementer**: a worker following §10.5.1 literally writes a capture-phase `keydown` handler on `Esc` and a `preventDefault()`, and then has to explain why the pause fires twice, why `preventDefault()` changed nothing about the unlock, and why an overlay sometimes opens behind another. The design text was the only artifact that could have prevented that, and it caused it. **A correct outcome documented with a false mechanism is a defect, because the document is the contract (`AGENTS.md` §5) and the mechanism is what gets implemented.**

**The rules this defect class now carries, stated so they bind future edits to this document:**

1. **A claim about how a browser, engine or protocol behaves is looked up before it is written, and cited to a primary source** — the specification or the vendor's own documentation (`AGENTS.md` §10). A remembered behaviour is not evidence, and the feeling of certainty is not evidence either; the higher the confidence, the more expensive the miss, because confident wrong claims are not re-checked.
2. **The citation names the document and the section by URL, and is never a bare line number** (`07` §3a). A design document that cannot say where a platform fact came from cannot be reviewed on it.
3. **A platform answer that contradicts this document is an escalation, not an edit** (`AGENTS.md` §8, §10). It is raised with the quoted design line, corrected through the design set's ordinary amendment path, and recorded — which is exactly what §10.5.1's correction block above is.
4. **The mechanism is reviewed, not only the outcome.** A design statement that reaches the right player-visible behaviour by a wrong route is **not** acceptable because the behaviour is right; the mechanism is what an implementer builds, and it is the half that was falsifiable here.
5. **Where the fact belongs to another document, it is a hand-off, not a local edit.** §1's boundary sends `unadjustedMovement` to the `01` owner (§10.3) for the same reason: crossing the boundary to "fix it while here" would put a rulebook fact in a consumer and recreate the divergence `AGENTS.md` §1 exists to prevent.

**Where the corrected mechanism now lives, so this cannot be re-derived from memory:** the pause trigger (pointer-lock *state change*, phase-gated, never a `keydown`) is normative in **§10.3**; the classification of `Esc` as a gesture rather than a reservable chord is normative in **§10.5**'s table; and the raw-delta question is a **hand-off** owned by `01` (`R-4.2`/`R-14.7`), tracked in `## Deferred` item 10. §10.5.1's correction block is a changelog entry and carries no normative weight of its own.

### 10.6 Key repeat: rising edge only, and the layer that enforces it

A held key produces a stream of `keydown` events with `event.repeat === true` (the OS auto-repeat rate is the user's setting; the browser exposes no reliable interval). The two consumers of §10.1 are affected **differently**, and only one of them was already safe:

- **Gameplay keys are already safe, by construction, and nothing is added here.** The `InputFrame` of `R-14.6` (`02` §3.5) carries a `pressed` bitfield that is a **rising edge** — a press is consumed by exactly one tick (`R-18.2`) and is never applied twice. An auto-repeated `keydown` therefore cannot produce a second `JUMP`, `DASH`, `ULTIMATE` or `LOCK_ON` edge. **The sim is not modified for key repeat, and no repeat filter is inserted into `services/input`'s sampling path** — the edge semantics the rulebook already owns are the whole defence.
- **UI hotkeys had no such mechanism, and that is the gap this section closes.** Pause (`Esc`), reroll (`R`) and banish (`B`) are React `onKeyDown` handlers (§10.2); a raw `onKeyDown` fires on every auto-repeat, so holding `Esc` would toggle pause/resume at the repeat rate.

**The policy — rising edge only:**

1. **Every UI key handler ignores `event.repeat`.** A handler whose action is triggered by a key press **returns immediately when `event.repeat === true`**, before any action is taken. Holding a key therefore performs its action **exactly once**, until the key is released and pressed again.
2. **The same applies to the browser's own repeat-free `keydown` aliases:** there is no exception for `Enter` (menu confirm, §10.2), for the level-up digit keys `1`/`2`/`3` (§7.4), or for `Space`-as-confirm on the level-up overlay (§7.4) — a held `Enter` selects one entry, not a burst. The rule binds the keys an app handler actually consumes: `Tab`/`Shift+Tab` focus movement (§7.4) is the browser's own today — no handler consumes it (§10.8) — and a screen that ever consumes `Tab` as a control takes this same rising-edge rule then.
3. **`keyup` is not used as the trigger for anything.** Nothing in the UI acts on key release, so there is no release-path repeat hazard and no state to reconcile if a `keyup` is lost while the window loses focus.
4. **A key held across a phase change does not re-fire.** Because the action fires once per physical press and `pressed` bits are cleared on every state entry (`R-18.2`), holding `Esc` while `LEVEL_UP` opens does not toggle pause behind the overlay: pause is the pointer-lock exit there (§10.3), not a key handler, and the overlay's own `Esc` → skip binding fires once (§7.4).
5. **The rule is uniform rather than per-key.** A single **shared guard in the UI's key-dispatch layer** — one helper that all UI `onKeyDown` handlers route through, which drops `event.repeat` events before dispatch — is what §10.7's "UI owns the keyboard" means in practice. Stating it once at the dispatch layer, rather than as a per-handler convention, is what makes it auditable: a new UI hotkey added later cannot forget it, because it never sees a repeat event.

**Which layer enforces it — and why it is not `services/input`.** §10.1's ownership rule decides this: **UI keys are owned by the React UI**, so the repeat filter belongs to the **UI key-dispatch layer**, not to `services/input`. `services/input` samples gameplay keys only, and its protection is already the `pressed` edge (`R-14.6`, `R-18.2`); pushing a repeat filter into `services/input` would place UI policy in a layer that does not own the UI's keys and would imply — falsely — that the `InputFrame` edge needed help it does not need. Each consumer guards its own path, and neither reaches into the other (§10.1).

**The `R` overload, checked rather than assumed: there is no conflict, and none is invented here.** `R` appears twice in §10.2 — as the **ultimate** (`R-5.15`, `InputFrame` `ULTIMATE` bit) and as **reroll** on the level-up overlay (§7.4). These are **not** two meanings of one binding; they are one key in two *disjoint session phases*, and §10.1's phase gating already separates them without a precedence rule:

| `R` while | Consumer | What happens |
|---|---|---|
| `RUN_ACTIVE` / `BOSS_INTRO` | `services/input` → `InputFrame` `ULTIMATE` bit | the ultimate; `R-5.15` additionally blocks it while `FROZEN`, `STUNNED`, or during `BOSS_INTRO`/`LEVEL_UP`/`PAUSED` |
| `LEVEL_UP` | React UI (§7.4) | reroll; `services/input` has **stopped sampling gameplay keys** (§10.1) and the `pressed` bit was cleared on state entry (`R-18.2`) |
| `PAUSED` / `RUN_RESULTS` | React UI / none | §10.2 binds nothing to `R` there; it is an unbound key (§10.8) |

So the overload is resolved by **ownership, not by the repeat policy**, and the repeat policy is what keeps the reroll from firing N times while `R` is held. **No conflict is claimed where none exists, and no arbitration rule is added** — inventing one would imply a race the phase gate already precludes. The same holds for the other two level-up hotkeys: `B` is single-purpose (banish, §7.4, `LEVEL_UP`-only), and `LEVEL_UP` routes `Esc` to **skip** instead of to pause — in that phase nothing holds the pointer lock (§10.3) and `services/input` is not sampling (§10.1), so pause has no handler to collide with. Both are covered by the same rising-edge rule.

### 10.7 `Tab`, focus, and pointer lock

`Tab` is three things at once — browser focus navigation, a gameplay-adjacent UI role in one phase (§7.4) that the browser's own focus navigation fills (§10.8), and the entry point of a keyboard-only player's route through every menu. The three are separated by the same phase gate as everything else in §10, and the interaction with pointer lock needs to be stated rather than left to Chromium:

| Phase | Pointer lock | `Tab` is | Focusable elements on screen | What the app does |
|---|---|---|---|---|
| **`RUN_ACTIVE` / `BOSS_INTRO`** | typically **held** | **not a game control** | **none** — the run HUD carries no focusable element; it is read-only display (§6) | **`Tab` is not bound and not prevented.** No UI handler consumes it and the canvas must not `preventDefault()` it (§10.8) |
| **`LEVEL_UP`** | released by the overlay | **a UI key** — move focus between the three cards (§7.4) | the three cards, plus Reroll/Banish (§7.3, disabled when their budget is 0) and Skip | the overlay's dispatcher does not consume `Tab` today — focus moves through the browser's own navigation; `preventDefault()` is legal there only for a handler that actually consumes it (§10.8) |
| **`PAUSED`** | released | **browser focus navigation** through the pause menu's controls | Resume, Settings, Exit run, plus the settings controls when the settings panel is open (§8.1, §11) | not prevented; native tab order is the navigation |
| **`RUN_RESULTS`** | not held | **browser focus navigation** through the results actions | the results buttons (§8.3) | not prevented |
| **Any hub screen** | not held | **browser focus navigation** | that screen's controls | not prevented |
| **`Start` (N-1) / `Boot` (N0)** | not held | **browser focus navigation** | Play and the language button (`Start`), and Retry/Back on `Boot`'s failure panel | not prevented; §10.9 fixes the order |

**Does `Tab` move DOM focus out of the canvas during a pointer-locked run? The honest answer: the browser will move focus, and the design accepts that.** While `RUN_ACTIVE` the run HUD has **no focusable element**, so the tab sequence carries focus off the canvas and onto the browser's own chrome (the address bar or the next focusable document). This is **not prevented, and it is not a defect**, for three reasons:

1. **Nothing in the app breaks when focus leaves.** Gameplay input during `RUN_ACTIVE` does not depend on DOM focus: `services/input` listens at the document level and is driven by **pointer lock for look** and by the `InputFrame` edge for buttons (`R-14.6`). A blurred canvas does not stop movement or the sim — the sim is stepped by the clock service, not by focus events.
2. **Preventing it would be the §10.8 defect.** `preventDefault()` on `Tab` is precisely the "swallow all keys" behaviour that, applied to a page with no focus trap, strands keyboard users inside a canvas with no route to the browser's own UI. The only legal place to prevent `Tab` is where a handler actually consumes it as a control — the `LEVEL_UP` overlay is that place **should it ever consume** `Tab`; today its dispatcher does not (§10.8).
3. **The real consequence of `Tab` mid-run is the blur path, and the lock half of it is not "handled".** No `blur`-triggered pause is **added** here: this document adds no `blur` handler and claims no pause from `blur` itself. What a focus loss does depends on the lock. **While a lock is held the loss is not inert:** the Pointer Lock standard (the line quoted under the heading below) forces the lock to exit when the window loses focus, the document's `pointerlockchange` fires, and §10.3's edge takes that exit — it arrives while the session is still live and the app did not issue it — as the pause request, so the session enters `PAUSED` **even though the document is still visible**; it is the same edge the live `P` deliberately uses. The **"run keeps running with the player unable to aim"** window is therefore what remains when **no lock is held**: there is no lock edge for the blur to travel on, and the pause guarantee there is `R-14.5`'s `visibilitychange → hidden`, not a `blur` handler. `R-14.5` names `visibilitychange` and gives no `blur` rule; inventing a second pause trigger here would be an amendment to a rule this document does not own (`01`), and it would pause on benign focus changes (a click on a second monitor, a devtools switch) which is worse than the window it closes. **The owner has ruled exactly that question, and ruled it the other way: `## Deferred` item 15 is RESOLVED as accepted-as-shipped (`DECISIONS.md` D-459) — no `01` `R-14.5` amendment was raised, `blur` stays out of the pause paths, and `R-14.5`'s single `visibilitychange → hidden` trigger is unchanged.**

   **The lock-exit-on-blur rule, verified against the specification and reconciled with the paragraph above — the two are different events and both hold.** The Pointer Lock standard requires: *"Pointer lock **must** be exited if the pointer-lock target becomes disconnected, or the user agent, window, or tab loses focus."* Two distinct things follow, and blur is **not** the app's pause trigger in either:

   - **What the browser forces.** Lock loss on focus loss is the **user agent's** obligation and happens whether or not the app listens. It is *not* a page-suppressible behaviour, and it is not a pause **from a `blur` handler or from `R-14.5`**: nothing in `R-14.5` fires from it, the app adds no `blur` path, and the app provides no `blur` pause guarantee. What the exit then does is settled by the lock, not by `blur`. **While the session is live and the lock is held, this exit reaches `PAUSED`** — through §10.3's lock edge, the same edge the live `P` deliberately uses, *even though the document is still visible*; that pause arrives from the lock state change, not from a blur path. **Where no lock is held** there is no lock edge for the exit to travel on, and the window that survives is **not short and not self-correcting**: the run keeps running with the player unable to aim until `visibilitychange → hidden` or the player clicks back — and that no-lock window is exactly what `## Deferred` item 15 put to the owner and what the owner ruled **accepted as shipped** (`DECISIONS.md` D-459): with no lock held, focus loss does not pause. What the forcing does supply either way is the consequence the design wants anyway: **a player who has tabbed away cannot keep aiming**, because there are no deltas without the lock.
   - **What the app does — and the ordering that keeps this from becoming a second pause path.** A lock loss on blur arrives through the *same* `pointerlockchange` event as the `Esc` unlock, and while the session is live that edge **is** the pause request: §10.3's edge-detect is armed in `RUN_ACTIVE`/`BOSS_INTRO`, and this exit is not one the app issued while leaving the phase, so §10.3's ordering rule does not put it outside the gate — a focus loss while the lock is held enters `PAUSED` even though the document is still visible, the same edge the live `P` deliberately uses. **What the app adds is no separate blur→pause handler, and none is needed.** The focus-loss **key-state clear** listeners — the canvas `blur`, the `window` `blur`, and the hidden-tab `visibilitychange` clear — are input-service state hygiene so no phantom key survives focus loss, and none of them requests a pause; `## Deferred` item 15 keeps exactly that blur-handler pause path out of the app, and the owner's ruling confirms it stays out (`DECISIONS.md` D-459). **Where no lock is held, the blur has no lock edge to travel on**, and the pause guarantee there is `R-14.5`'s `visibilitychange → hidden` alone — with §10.3's own `exitPointerLock()` on a phase exit keeping that resulting state change the app's, not a fresh request. Gameplay keys never depended on this element's focus at all — they are listened at the document, as item 1 states.
   - **The one case the app must handle itself, and it is a hand-off rather than a new design.** *"becomes disconnected"* means the canvas the lock is held on is removed from the document. In this game the run scene is reached only through `Run` and the canvas is never unmounted while a modal is open (§2.1, §3.2), so the removed-target case should be unreachable in MVP — **but "should be unreachable" is an assumption about routing, and the trigger is heavier there than here.** Whether an *unmount* of the canvas can leave a dangling lock (versus the browser releasing it for the app) is a **`10-modules.md` §3.2 lifetime question**, and it is recorded as a hand-off in `## Deferred` item 19 rather than resolved by inventing a canvas-lifetime rule in this document.

**Where focus goes when an overlay opens over a pointer-locked canvas — an explicit focus-move, not automatic.** Moving focus between elements of the same document does not exit pointer lock (Pointer Lock standard: *"Moving focus between elements of [the] active document, including between browsing contexts, does not exit pointer lock."*); the app releases the lock explicitly through §10.3's reconciliation rule when the session leaves the live phase. The overlay's focus behaviour below stands on its own accessibility grounds. The design requires one thing of each overlay that opens over a live canvas: **on open, it moves focus to a defined element inside itself** — `PauseMenu` to its first control (Resume), `LevelUpOverlay` to card 1 (the `drawnIndex`-first card, §7.1), `RunResults` to its primary action — and **on close, it returns focus to what held it before** (in practice the run canvas's container). Moving focus on open is what makes a keyboard-only player able to continue without touching the mouse, and it is the same mechanism as §7.4's `Tab` focus, not a second one.

**Focus is *not* trapped, and §5.2's "no trap" is the rule everywhere — reconciled explicitly.** §5.2 already states, of a locked creature in the collection, *"keyboard/mouse can still move focus to it and read the panel (no trap)."* That is the document's standing position and these overlays obey it:

- **No overlay in this game implements a focus trap.** Once focus is inside the overlay, `Tab` and `Shift+Tab` continue past its last control into the browser's own UI, exactly as on a plain page. The overlay is modal to the **sim** (`R-14.3`/`R-14.4` freeze gameplay), not to the **keyboard**.
- **Why not trapping is the correct choice, not a gap:** a trap on a full-screen overlay over a canvas is the classic way to make a page where a keyboard-only user cannot reach the address bar, cannot leave, and cannot use their browser. Since this game is a webpage in a tab the user did not ask to be locked into (§10.5), the trap would trade a cosmetic nicety for a real stranding. The `LEVEL_UP` overlay has **no cancel** by design (§2.3, §7.4), which is a further reason not to trap: the player's only exits are the overlay's own controls, and the browser must remain reachable.
- **Modality is not weakened by this.** Outside the overlay, `services/input` has stopped sampling (§10.1) and `R-18.2` cleared the `pressed` bits, so a focus that wanders out of the overlay cannot leak a gameplay press into the frozen sim. Focus containment and input containment are separate mechanisms here, and only the second one is a correctness requirement.

### 10.8 The unbound-key policy

**A key with no binding in the current phase does nothing.** The app's key handling is a **lookup, not a trap**: a `keydown` whose key is not in the current phase's binding set falls through the dispatcher with no action, no `preventDefault()`, and no `stopPropagation()`. Three consequences are the policy, and the third is the one that matters:

1. **No action, no swallow.** An unbound key is not intercepted, so the browser's default behaviour proceeds untouched. `F6`/`F7` move between browser UI panes, screen-reader and assistive-technology keys (`Insert` modes, browse-mode navigation), `F12`/`Ctrl+Shift+I` open devtools, and `Ctrl+R`/`F5` reload — **all of them keep working, in every phase, including `RUN_ACTIVE` with pointer lock held.** This is deliberate: those keys are how a user operates their browser *and* how a keyboard-only or assistive-technology user reaches the page at all, and severing them to protect a run would trade accessibility for the one thing §10.5 has already established the design cannot reliably protect anyway.
2. **The unbound-key rule is what makes §10.5 honest.** Because the app never swallows what it does not own, the browser-reserved class in §10.5 needs no special handling at the handler layer — the chords are simply not intercepted, on top of being uninterceptable.
3. **The canvas `preventDefault()`s only the keys it actually binds — never "all keys".** This is stated as a defect-class rule because the opposite is the classic implementation error at this boundary:

> **Defect class — the blanket canvas swallow.** A canvas-mounted `keydown` handler that calls `preventDefault()` (or `stopPropagation()`) **before checking whether the key is bound** breaks `Ctrl+R`, devtools chords, `F5` reload and assistive-technology navigation, and it does so silently: the game appears to work while the user's browser stops responding to its own shortcuts. **This is forbidden here.** A `preventDefault()` call site must be **immediately preceded by** the branch that matched a bound key in the current phase; a `preventDefault()` that runs for an unmatched key is a defect regardless of which key it is. A reviewer's check is mechanical: every `preventDefault()` in the run-canvas input path is inside a matched-binding branch (§10.2's table plus §10.9's classification), and there is no unconditional call.

The `Tab` question of §10.7 falls under the same rule rather than beside it: a `preventDefault()` on `Tab` is legal **only where a handler actually consumes `Tab` as a control**. **No screen's handler consumes `Tab` today** — the `LEVEL_UP` dispatcher has no `Tab` branch and never prevents it; there the cards move focus through the browser's own `Tab` focus navigation (§7.4). Should a screen ever consume `Tab` as a control, its `preventDefault()` is the ordinary **matched binding in that phase** — never a blanket swallow, and it stops applying the moment focus leaves the handler's scope or the phase leaves the screen.

Nothing in this section is a shipped behaviour yet (`AGENTS.md` §5): it is the contract the implementation is held to, and the blanket-swallow check above is the test that holds it.

### 10.9 Focus order for `Start` (N-1) — the keyboard-only route

§2.4 and §2.5.1 require that the two account entries are **not focusable and not in the tab order**, and §2.4 (`:122`) is strict that their label is visible text *"because ... a hover-only tooltip ... is invisible to a keyboard-only or touch user."* A document that reasons about keyboard-only users must then state the tab order of the screen they enter first — this section does, and it fixes the reachability question §2.5 left implicit.

**The screen has these elements, in this order:**

| # | Element | `Tab` order | Notes |
|---|---|---|---|
| 1 | **Play** | first, and the initial focus | a real `<button>`, always enabled, the only live edge (§2.5.1) |
| 1a | **Language button** (UI v2 C17) | after Play | a real `<button>`; opens the language menu, which reads only the settings store |
| 2 | *(disabled)* `Sign in — not in this phase` | **skipped** — a disabled button is not focusable and does not participate in the tab order | §2.4, §10.2's **unbound** row |
| 3 | *(disabled)* `Create account — not in this phase` | **skipped** | §2.4 |
| 4 | **(end of `Start`)** | focus leaves the document into the browser's own UI | normal browser behaviour; §10.7's "no trap" applies here too |

**Finding: a keyboard-only user can reach and start the game, and no defect is present — verified against the text as written, not assumed.** §2.5.1's table binds **Play** to `Enter` **and click** and types it in the key map (§10.2's *"Start screen: Play | `Enter` / click"*), while §2.4's `<button disabled>` is specified **only for the two account entries** — Play is not among them, is *"always enabled"* (§2.3, `:100`), and is the screen's primary action (§2.5.1). A live `<button>` is focusable by default, so `Tab` reaches it and `Enter`/`Space` activates it exactly as the click does. Had Play been an inert `<div>` with only a global `Enter` listener, that would have been an **accessibility defect** under §2.4's own standard — a control reachable by one modality only — and this section would have raised it. It is not that, and the design is explicit enough to say so.

Two binding constraints follow, and they are what keep the finding true rather than incidental:

- **The rendered focus order is the declaration order of §2.5.1** — Play, then the two disabled entries — because §2.4 requires the disabled entries to remain **visible** rather than hidden, and a visible-but-unfocusable element is exactly what the browser's tab order already skips. No `tabindex` juggling is needed and none is specified; the default order is the required order.
- **The initial focus is Play, set on mount.** Without it, a keyboard-only player arriving at the app root must discover that `Tab` is the way in. Setting it is a one-line consequence of having a single live control, and it makes `Enter` work on arrival — the behaviour §2.5.1's binding already promises.
- **`Enter` is not a global shortcut on `Start`.** §2.5.1's "Enter / click" is the **button's own activation**, not a document-level key handler that fires whether or not anything is focused. A global `Enter` handler would double-fire with the focused button's activation and would also make `Enter` do something on a screen where nothing is focused — the kind of hidden binding §10.8 exists to prevent. Bound to the control, it is one action, from one press (§10.6).
- **`Boot`'s failure panel is reachable and ordered too:** Retry, then Back to `Start` (§2.3, §2.5.3), both real buttons, with Retry focused on open. §2.5.3 makes `Boot` a two-exit node; this keeps both exits keyboard-reachable so the pair stays a no-dead-end for a keyboard-only player.

### 10.10 The full key inventory, classified

§10.2 is the binding table and is **not restated or rewritten here**; this section **classifies its rows** so that the two axes §10.2 does not separate — *who can suppress the browser action* and *which consumer owns the key* — are auditable in one place. Every row below cites a §10.2 row by its action name.

| §10.2 action | Binding | Consumer (§10.2) | Class | Interceptable? | Repeat-safe by | Prevented by the app? |
|---|---|---|---|---|---|---|
| Move | `W` `A` `S` `D` | `InputFrame.move` | gameplay | yes | `pressed` edge (`R-14.6`, `R-18.2`); `move` is level, not edge | yes, matched binding only |
| Camera look | mouse move | `InputFrame` derived (`R-14.7`) | gameplay | yes | n/a — not a key | **no** — pointer lock delivers deltas; the app never prevents mouse default |
| Jump | `Space` | `InputFrame` `JUMP` | gameplay | yes | `pressed` edge (`R-18.2`) | yes, matched binding only |
| Dash | `Shift` (left) | `InputFrame` `DASH` | gameplay | yes | `pressed` edge | yes, matched binding only |
| Ultimate | `R` | `InputFrame` `ULTIMATE` (`R-5.15`) | gameplay | yes | `pressed` edge | yes, matched binding only |
| Lock-on / cycle | **unbound in MVP** — `R-4.4` ratifies the default `Q`; lock-on deferred (`01` Deferred item 16), so no §10.2 row | none — `InputFrame` `LOCK_ON` bit declared and frozen (`02` §3.5), no consumer | not bound | n/a — no binding exists | n/a — no key for the app to read | **no** — nothing is bound to prevent |
| Pause / resume | `Esc` (alias `P`) | **React UI** (`R-14.9`); `services/input` lock-release alias for live `P` | system → UI | **`Esc`: NO on the pointer-lock path** — the unlock gesture cannot be pre-empted; **yes** for the same key as an ordinary UI key once no lock is held | UI rising-edge rule (§10.6) | **the pointer-lock path is never `preventDefault()`ed** — the app reads the guaranteed lock-exit event (§10.3); the ordinary UI binding is prevented only in its matched phase; live `P` is prevented only in its acting branch (§10.8); otherwise unbound |
| Menu confirm | `Enter` / click | **React UI** | system → UI | yes | UI rising-edge rule (§10.6) | only by the focused control's own activation (§10.9) |
| Menu back / cancel | `Esc` | **React UI** | system → UI | yes, as an ordinary UI key (no pointer-lock path is involved on a hub/menu screen) | UI rising-edge rule | yes where a menu consumes it; in `LEVEL_UP` the overlay consumes it as skip (§7.4) |
| Start screen: Play | `Enter` / click | **React UI** (`Start` only) | system → UI | yes | UI rising-edge rule; one press, one activation (§10.9) | no — it is the button's own activation, not a bound chord |
| Start screen: the two account entries | **unbound** | **none** | neither — not focusable (§2.4) | n/a | n/a | **no** — nothing to match |
| Level-up card 1/2/3 | `1` `2` `3` | **React UI** (`LEVEL_UP` only) | UI hotkey | yes | UI rising-edge rule (§10.6) | yes, matched binding only |
| Level-up focus | `Tab` `Shift+Tab` `←` `→` | `←`/`→` **React UI** (`LEVEL_UP` only); `Tab`/`Shift+Tab` the browser's own focus navigation (§7.4) | UI hotkey (arrows); browser focus navigation carrying the §7.4 card-row role (`Tab`) | yes | UI rising-edge rule; one step per press (arrows); the browser's own focus order (`Tab`) | `←`/`→`: yes, matched binding only; `Tab`: **no** — no handler consumes or prevents it (§10.8) |
| Level-up reroll / banish / skip | `R` / `B` / `Esc` | **React UI** (`LEVEL_UP` only) | UI hotkey | yes | UI rising-edge rule (§10.6) | yes, matched binding only |

**Keys that are in the browser's hands, and are therefore *never* bound, prevented or listed as game controls** — the §10.5 class, restated here so the inventory is complete and so no implementer adds one as a "convenience" binding:

| Chord | Owner | App's stance |
|---|---|---|
| `Ctrl+W` / `Cmd+W`, `Ctrl+T`, `Ctrl+N`, `Ctrl+Shift+T`, `Ctrl+Tab` | browser | never bound; not interceptable; §10.5.2's accepted loss |
| `F5`, `Ctrl+R` / `Cmd+R`, `Alt+←` / `Alt+→` | browser | never bound; not interceptable; §10.5.2 |
| `F6`, `F7` | browser UI panes | never bound; **must keep working** (§10.8 item 1) |
| `F12`, `Ctrl+Shift+I` / `J` / `C` | browser / devtools | never bound; **must keep working** |
| `Alt+F4`, `Cmd+Q`, `Cmd+Tab`, `PrintScreen` | operating system | never bound; never reaches the page |
| any key not in the tables above | — | **unbound by definition, and not swallowed** (§10.8) |

**One carve-out to that catch-all row:** the Results catch-all while its reveal is unfinished (§10.2) reads any unmodified key but `Tab` as a skip press and calls `preventDefault()` on it — except `Enter`, `Space` and `NumpadEnter` landing on a focused button, which stay the browser's native activation there (§10.2); the browser's own class is unaffected, because a page-level `preventDefault()` cannot suppress what §10.5 already classes unsuppressible.

**What the classification settles, in one line each:** no gameplay key is browser-reserved and no browser-reserved chord is a game key, so §10.2's map needs no change; `Tab` is a browser key in every phase today — the §7.4 card-row role it carries in `LEVEL_UP` is delivered by the browser's own focus navigation (§10.8); **`Esc`'s pointer-lock behaviour is a user-agent gesture and not an interceptable key, so the app reads the guaranteed lock-exit event rather than swallowing the key (§10.3, §10.5.1)**; and the only keys the app may ever `preventDefault()` are the ones its current phase has matched (§10.8 item 3). Rebindability is unchanged and stays out of MVP (§10.4, §12.4).

---

## 11. Settings

One settings store, `ui/store/settings-store.ts`, backed by `services/settings`, persisted through `services/save` where §11.1 marks a field durable (`R-18.8`: a change to a persisted setting is written once, debounced). The persisted shape is owned by `12-save.md` and is exactly its five-field `SettingsDoc` (`12` §5.2 A5: the original three plus `locale` and `highContrastHud`); this document owns the **control set**, the **live-vs-restart** classification, and **which controls are durable** (§11.1).

### 11.1 The setting list (MVP)

| Setting | Control | Values / range | Owner of the value | Durability |
|---|---|---|---|---|
| **Graphics quality tier** | dropdown | `Auto`, `High`, `Medium`, `Low` — **exactly `13-performance.md`'s tiers**, no new ones | `13` | **session-only (MVP)** |
| **Master volume** | slider | 0–100 % (position `[0, 1]`, decibel scaling, `R-31.2`) | `services/audio` | **persisted** (`SettingsDoc.masterVolume`) |
| **Music volume** | slider | 0–100 % | `services/audio` | **persisted** (`SettingsDoc.musicVolume`) |
| **SFX volume** | slider | 0–100 %; the UI bus follows it (`R-31.3`) | `services/audio` | **persisted** (`SettingsDoc.sfxVolume`) |
| **Mute all sound** | toggle | on/off | `services/audio` | **persisted** (`SettingsDoc.audioMuted`) |
| **Mouse sensitivity** | slider | `camSensitivity` range (`R-4.2`) | `services/input` | **persisted** (`SettingsDoc.camSensitivity`) |
| **Invert Y** | toggle | on/off | `services/input` | **session-only (MVP)** |
| **UI scale** | segmented | `0.8`, `1.0`, `1.25`, `1.5` **`[DEFAULT]`**; the applied scale is the largest step at most the setting whose minimum window height the viewport meets (below) | `services/settings` (value), `ui/root` (applied) | **session-only (MVP)** |
| **Screen shake** | three choices (Look and feel section) | Off, Low, Normal (`R-28.15`; default Normal) | `09` (effect), this doc (control) | **persisted** as `SettingsDoc.shakeIntensity` (`DECISIONS.md` D-551) |
| **Damage numbers** | toggle (Look and feel section) | on/off (`R-24.16`; default on) | `09` (effect), this doc (control) | **persisted** as `SettingsDoc.damageNumbers` (D-551) |
| **Bloom** | toggle (Look and feel section) | on/off (`R-29.14`; default on; does nothing with post off, `R-29.7`, and says so) | `09` (effect), this doc (control) | **persisted** as `SettingsDoc.bloom` (D-551) |
| **Camera distance** | three choices (Look and feel section) | Close, Normal, Far (`R-4.14`; default Normal) | `09` (effect), this doc (control) | **persisted** as `SettingsDoc.cameraDistance` (D-551) |
| **Reduced motion** | toggle | on/off (`reduceMotion`, `R-14.11`) | render + sim-at-run-start | **persisted** (`SettingsDoc.reduceMotion`) |
| **Difficulty** | segmented | `Easy` / `Normal` / `Hard` (`R-11.5`) | sim (`RunConfig`) | **persisted** (`SettingsDoc.difficulty`) |
| **Controls (read-only)** | panel | the §10.2 bindings | this doc | not persisted (static) |

**This column is the conformance change, and it is deliberate.** `12-save.md` owns the persisted save schema and its `SettingsDoc` (§5.2) declares five fields; three of them — `camSensitivity`, `difficulty`, `reduceMotion` — back this table (the other two, `locale` and `highContrastHud`, back the UI v2 rows below, `12` §5.2 A5). `08` had marked eleven settings "Persisted: yes", which would have required `12` to grow by eight fields. Per `AGENTS.md` §1 the owner wins and the consumer conforms, so **only those three fields are persisted for this table in the MVP**: **seven** settings drop to **session-only** (graphics tier, master/music/SFX volume, invert-Y, UI scale, damage numbers), and **Screen shake** persists only *lossily*, through `reduceMotion` (see the lossy-case note below). A session-only setting is in-memory for the session, re-defaulted on the next load, and never written to the durable record. This is legal and honest rather than a concession: every session-only setting here has a harmless default, so losing it on reload is a non-event — the same reasoning `12` §10.1 uses to justify isolating settings in the first place. Nothing ships disabled or fake: each control works, it simply does not survive a reload, and **because a player would reasonably expect volume and UI scale to persist, each session-only control carries the helper text "not saved between sessions (not in this phase)"** (`AGENTS.md` §5). The three persisted settings are exactly the three the sim and render actually read across a run boundary: the sim consumes `difficulty` and `reduceMotion` at `createSim`, and the camera reads `camSensitivity` at input sampling. *Amended by `DECISIONS.md` D-551: damage numbers and screen shake (now `shakeIntensity`) are persisted fields with bloom and camera distance, and the lossy mapping is retired; the counts above are the state before that change.*

**The applied UI scale (`DECISIONS.md` D-572, owner to confirm).** The run UI applies the largest step of the list that is at most the player's setting and whose minimum window height the viewport meets: ×1.25 needs a window at least 520px tall, ×1.5 at least 680px; ×1 and the 0.8 floor need none. The thresholds are the shortest heights at which the run HUD measured whole (top windows, boss row and dock apart, nothing off screen) at widths 960, 1000 and 1280 in both locales, plus a 30px margin. The setting itself is unchanged; the applied value follows window resizes, and while it is lower the UI scale row reads "Limited to 1.25 by window size" (with the applied value).

If a later phase wants a session-only setting to persist, **that is a `12-save.md` `SettingsDoc` amendment** (an additive field with a harmless default needs no `saveVersion` bump, `12` §5.2 A5; a change to an existing field's meaning or shape does, on its own migration line, `12` §10.1 item 3) — this document does not add the field, and no implementer may write it to the durable record in the meantime (see `## Deferred` item 12).

**The lossy case is gone (`DECISIONS.md` D-551).** Screen shake used to share the single `reduceMotion` bit with Reduced motion (the bit was `reducedMotion || !screenShake`). Shake is now its own saved field, `shakeIntensity` (Off, Low or Normal, `R-28.15`), so `reduceMotion` means reduced motion and nothing else; a record saved by the old rule that holds `reduceMotion: true` and has no `shakeIntensity` loads with Reduced motion on and shake **Off** (what that build showed), so a player who later turns Reduced motion off does not get shake back; a record that has a `shakeIntensity` keeps it. A saved shake or camera distance that is between two choices is snapped to the nearest one, a midpoint to the larger (`R-28.15`, `R-4.14`), so the choice control always has one selected. The Look and feel section (UI v2 §5.3's sections gain it) holds the four look options: shake, bloom, camera distance and damage numbers (`R-28.15`, `R-29.14`, `R-4.14`, `R-24.16`).

**Audio amendment (`DECISIONS.md` D-540): the three volume sliders are live, and a mute toggle joins them.** They sit in their own **Audio** section of the settings panel (after Controls, Display and Accessibility), apply as they move (`R-31.2`) and are saved (`12` §5.2). The text below is the P2 state before that: with the volume sliders removed from it, four of the controls are shelved.

**P2 amendment (`DECISIONS.md` D-94, G9): five of the controls above are disabled and labelled "not in this phase" (§2.4).** The graphics quality tier has no degradation controller behind it, the three volume sliders have no audio module (`10` §3.2: `services/audio` is built when presentation needs it), and the damage-numbers toggle had no render path (it is live since D-551). Each renders as a disabled control with the §2.4 label and no handler, in `SettingsHub` and in `SettingsOverlay`. This supersedes this section's "Nothing ships disabled or fake: each control works" for those five; their "session-only (MVP)" rows and the helper text "not saved between sessions (not in this phase)" apply once the controls are enabled. The remaining controls work as written: mouse sensitivity, invert Y, UI scale, screen shake, reduced motion, difficulty and the read-only controls panel.

**UI v2 rows (`DECISIONS.md` D-440).** UI v2 §10 adds two controls to the list above:

| Setting | Control | Values / range | Owner of the value | Durability |
|---|---|---|---|---|
| **Language** | C17 menu, the first row of Display; also on `Start` and the hub top bar | `en-US` (default), `zh-Hant-TW` | `ui` (string catalogs) | **persisted** (`SettingsDoc.locale`, `12` §5.2 A5) |
| **High-contrast HUD** | toggle | on/off: dock windows 100% opaque cream with a 4px outline, and hatching on the cooldown sweep (UI v2 §8) | `ui/hud` | **persisted** (`SettingsDoc.highContrastHud`, `12` §5.2 A5) |

Both are live and both are durable: `12` §5.2 A5 adds them to `SettingsDoc` with no `saveVersion` bump, so neither carries the "not saved between sessions" helper text. The counts in this section's other paragraphs and in §11.2 refer to the twelve rows of the first table. The locale is read before `Start` renders, applies with no reload and is not folded into the run hash.

No FOV slider, no resolution picker, no fullscreen toggle, and no key rebinding are shipped — none is asked for by init brief §12.6, and the browser owns fullscreen/resolution. `qualityTier` maps 1:1 onto `13-performance.md`'s tiers; this document **does not invent a tier** (`13` §3).

### 11.2 Where settings live

- **UI store**: in-memory current values, the single source the screens read. It holds **all twelve** settings, persisted or not.
- **Persistence**: `services/settings` serialises the store and hands it to `services/save`, which writes it in the durable `settings` record (`R-18.8`). **Only the fields §11.1 marks "persisted" are written** — `camSensitivity`, `difficulty`, `reduceMotion`, and the two UI v2 rows `locale` and `highContrastHud`: exactly `12-save.md` §5.2's `SettingsDoc` (A5). The settings shape and version are owned by `12-save.md`; this document names which of its controls map onto that shape. A session-only setting is never serialised, so no durable record can carry an undeclared key.
- **Defaults**: applied on first boot when no durable document exists (the defaults themselves are rulebook values where the rulebook gives them, e.g. `camSensitivity`; UI-scale and the key map are this doc's `[DEFAULT]`s). Session-only settings take their default every boot; persisted settings take `12` §7.2's defaults.
- A settings change is a **hub-level or pause-level** action; it is always allowed in the hub, and allowed from `PauseMenu` because settings are a non-gameplay service (§8.2). For a session-only setting the change is applied in memory and triggers **no** durable write — only a change to one of the five persisted fields is a `12` §8.1 T3 (debounced) write.
- **Corrupt-settings notice (the copy is `08`'s; the behaviour stays `12`'s).** What `12` §10.2 guarantees is cited, not restated: a corrupt settings record **falls back to defaults, cannot touch progression, and never blocks play**. The player-visible line for that fallback is drafted here, in §7.5's class (a one-line notice, not a modal), and must stay true to those facts — it may not imply blocked play and may not mention what the fallback cannot affect as if at risk: **C6** `Your settings could not be read on this device, so they were reset to defaults. Your progress is unaffected.` C6 is owner-ratified and binds like C1–C5 (`## Deferred` item 14 holds only the arrangement call). A refused character record, if it ever gets a player-visible surface at all, belongs to this same notice class; no line for it is drafted here, because whether it surfaces is `12` §9's diagnostic question, not `08`'s copy question.

### 11.3 Live vs restart

| Setting | Takes effect | Note |
|---|---|---|
| Graphics quality tier | **live** | `13` §9.1 pins that a tier change is applied without a reload; the UI just sets the tier and the degradation controller reacts |
| Master / Music / SFX volume, Mute | **live** | the mixer ramps to the new gain within `AUDIO_PARAM_RAMP_S` (`R-31.2`) |
| Mouse sensitivity, Invert Y | **live** | applied to the next pointer sample |
| UI scale | **live** | CSS-variable change (`--hz-ui-scale`) on the run UI root, consumed by the HUD; no reload |
| Screen shake / Bloom / Camera distance / Damage numbers | **live** | render options (§9.2, `R-28.15`, `R-29.14`, `R-4.14`, `R-24.16`) |
| Reduced motion | **live for rendering; run-start for simulation** | the render shadow is live, but the boss-intro duration it feeds is read once at run construction and passed into the sim (`R-14.11`: "never read from the DOM mid-run"), halving it (`R-12.9`) and framing (`R-4.6`) at the next boss intro. The control is labelled so this is not surprising |
| Difficulty | **run-start only** | baked into the sim's `RunConfig` at `createSim`; changing it mid-run does **not** apply (the control is on Camp's launch bar, §5.3, and is not offered inside a run) |

The `Reduced motion` and `Difficulty` rows are the only two that are not fully live; both carry their timing in the control's helper text so the player is not misled.

**This table is about *when a change takes effect*, not about durability.** §11.1's column is the durability axis; the two are independent. A setting can be live and session-only (UI scale), live and persisted (mouse sensitivity), or run-start-only and persisted (difficulty). The eight session-only settings take effect exactly as this table says for the current session and are re-defaulted on the next load.

### 11.4 The run-start-only controls, restated

`Difficulty` is chosen on Camp's launch bar (§5.3) and is fixed for the run. It is shown read-only in the pause settings so the player can see the current run's difficulty, but its control is disabled inside a run with the label "set at run start". No other setting is run-start-only.

### 11.5 Reset progress

The panel's last section, **Progress**, holds one control: **Reset progress** (`R-15.14`, `DECISIONS.md` D-561). It is live only on the hub's Settings tab; in the pause settings (inside a run) the button is disabled and its helper text says why and where to reset. Activating it opens the C14 confirm (`ui/root/kit` `Confirm`): the message names what is erased (Essence and gold, unlocked heroes, items, skill trees, upgrades, statistics, records), says the settings are kept and that it cannot be undone. **Cancel** is the safe option, holds focus when the dialog opens and is bound to `Esc`; **Erase progress** is the danger variant and is never the default. A committed reset returns the shell to Start with the hub's profile figures and the session's loadout dropped, so Play boots into a first-launch profile; a refused or failed reset keeps the screen and shows a warning that nothing was erased. While the profile is unwritable (a newer-build or unreadable save, `12` §7.3) the button is disabled and its helper text says why; a reset the save refuses shows that same reason. The button is disabled while a reset is in flight.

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
| **Reduced motion** | disables screen shake entirely (`R-4.5`); halves the boss-intro duration (`R-12.9`), which the run reads at construction (`R-14.11`); the boss framing follows (`R-4.6`); makes UI reveals/title-cards fade instead of slide/spring; no turntable exists (§3.2), so there is nothing to stop | `R-14.11` |
| **Screen shake** | Off, Low or Normal; scales every impulse (`R-28.15`); Reduced motion turns it off whatever it says | `R-4.5`, `R-28.15` |
| **Damage numbers** | hides the world-space numbers (owned by `09`), leaving only the HP bar motion | §9.2 |
| **UI scale** | `0.8`–`1.5` (§11.1) — scales the run HUD (`.hz-hud` zoom), clamped by the window's height (§11.1); menus and overlays are not scaled (`## Deferred` item 22) | this doc |
| **High-contrast HUD** | opaque dock windows, a 4px outline and a hatched cooldown sweep (§11.1, UI v2 §8) | this doc |

### 12.3 Reduced-motion behaviour, stated concretely

With `reduceMotion` on:

- no camera shake (`R-4.5`) and the boss-intro duration is halved (`R-12.9`) with framing following (`R-4.6`);
- the run-results reveal (§8.4) shows final values directly — no counting, no cards flying in;
- toasts and the region-entry title card cross-fade in place (§9.3);
- the level-up overlay opens/closes by fade, with no card-flip; this also covers the queued-reopen path (§7.6);
- the creature preview is a still chip and never animates (§3.2);
- every UI v2 motion takes the reduced-motion fallback in UI v2 §7's table.

The **sim-side** half of `reduceMotion` (the boss-intro duration handed to the sim) is read at run construction and is not live mid-run (`R-14.11`, §11.3) — the control's helper text says so.

### 12.4 Explicitly out of MVP

Screen-reader narration of gameplay, full key **rebinding**, colour-blind **palette** selection, subtitle/caption systems, and a full high-contrast mode (beyond the dock-only High-contrast HUD toggle of §11.1) are **not in this phase** and are not rendered as disabled controls (they would be unimplemented menus). They are recorded in `## Deferred` as future work so the intent is not lost. Where a simple property already satisfies a concern (the colour redundancy in §12.1 satisfies the common colour-vision cases without a palette picker), that is preferred over adding a setting.

---

## 13. Responsive and platform policy

**Desktop-first, single supported class.** The game targets mouse+keyboard on a desktop browser.

| Concern | Policy |
|---|---|
| **Minimum supported viewport** | `1280 × 720` CSS px **`[DEFAULT]`** — the HUD's Dock layout (§6.5) and the three-card level-up row are laid out to fit here without overlap |
| **Below minimum** | between the `R-1.22` run-start floor and the minimum, the app runs and the HUD stays legible via the **UI-scale floor** (`0.8`) plus a single non-blocking banner ("Best played at 1280×720 or larger"); a window shorter than a UI scale step's minimum height applies the largest step that fits, and the settings row says so (§11.1); no feature is disabled |
| **Unsupported floor** | below the `R-1.22` floor the run route refuses to start a run and shows a labelled notice with the required minimum; the hub screens remain navigable. Built as: Camp's Begin run and the results screen's Retry read the window first; a refused Begin run leaves the player on Camp, a refused Retry ends the run and returns to Camp, and the notices strip shows the minimum and the measured window in the player's locale. What is guarded and what is exempt is `R-1.22`'s |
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
| `R-1.1` | time base (n/a here — cited so the start screen is not read as a timed gate; it has none) | §2.5 | `ui/start` |
| `R-1.3` | mode selection (Classic/Survival) | §5.3 | `ui/hub` |
| `R-1.6` | waves per region (progress strip) | §6.2 H11, §6.7 | `ui/hud` |
| `R-1.7` | elite final wave marker | §6.7 | `ui/hud` |
| `R-1.9` | portal charge prompt | §6.2 H12 | `ui/hud` |
| `R-1.11` | run end conditions (results) | §8.3 | `ui/overlays` |
| `R-1.13` | score & survival scoreboard | §8.3 | `ui/overlays` |
| `R-1.14` | session phases / lifecycle (the start screen is **pre-session** — no `Run` exists until `Camp` → `Run`, so no session phase is entered, read, or published by `N-1` or `N0`) | §2, §7.7, §8.2 | `ui/store`, `ui/overlays` |
| `R-1.15` | run timer semantics | §6.2 H3 | `ui/hud` |
| `R-1.22` | run-start floor: Begin run and Retry refused below it, with the notice | §13 | `app/shell` (the check), `ui/root` (the floor and its copy) |
| `R-2.1` | angles in degrees only in UI text | §10.3 | `ui/hub` |
| `R-3.3` | camera-relative movement | §10.1, §10.2, §10.10 | `services/input` |
| `R-3.8` | jump | §10.2 | `services/input` |
| `R-3.13` | dash | §10.2 | `services/input` |
| `R-4.2` | camera sensitivity (mouse deltas, never pointer-locked keys) | §10.3, §10.10, §11.1 | `services/input` |
| `R-4.4` | lock-on / target cycle — deferred: the default `Q` is bound to no key (`01` Deferred item 16) | §10.2, §10.10 | `services/input` (bit declared, no consumer) |
| `R-4.5` | screen shake / reduce-motion | §11.3, §12.2 | `render`/`13` (control: `ui/hub`) |
| `R-4.6` | boss-intro framing under reduce-motion | §11.3, §12.3 | `render` (control: `ui/hub`) |
| `R-4.7` | aim derived from angles | §10.3 | `services/input` |
| `R-5.1` | ability slots (icon bar, empty sockets) | §6.2 H6 | `ui/hud` |
| `R-5.3` | cooldown radial (interval source) | §6.2 H6 | `ui/hud` |
| `R-5.15` | ultimate cooldown + default key; the `R` overload is phase-separated, not arbitrated (§10.6) | §6.2 H7, §10.2, §10.6, §10.10 | `ui/hud`, `services/input` |
| `R-5.17` | cooldowns persist across pause | §6.2 H6, §8.2 | `ui/hud` |
| `R-7.8` | player death → results | §8.3 | `ui/overlays` |
| `R-8.3` | status/effect chips | §6.2 H13, §12.1 | `ui/hud` |
| `R-9.5` | XP curve (bar fill) | §6.2 H2 | `ui/hud` |
| `R-9.6` | level cap ("MAX") | §6.2 H2 | `ui/hud` |
| `R-9.8` | level-up FSM / `CHOICE_COUNT` | §7.1 | `ui/overlays` |
| `R-9.9` | candidate ordering (stable `drawnIndex`) | §7.1 | `ui/overlays` |
| `R-9.10` | reroll/banish/skip budgets; the `R`/`B`/`Esc` hotkeys are rising-edge only (§10.6) | §7.3, §10.6 | `ui/overlays` |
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
| `R-12.10` | damage cap (clamped hit stays readable) | §9.2 | `09` (sprite behaviour); `ui` cites only |
| `R-13.1` | region names | §6.2 H4 | `ui/hud` |
| `R-13.5` | what carries across a region transition | §6.4 | `ui/hud` |
| `R-14.3` | movement gating during overlays | §7.4, §10.1, §10.7 | (sim-owned; UI respects) |
| `R-14.4` | level-up grace (frozen systems) | §7.7 | (sim-owned; UI respects) |
| `R-14.5` | tab blur / suspension — the pause-on-hide path that bounds a lost tab, and the trigger this document deliberately does **not** extend to `blur` (§10.7) | §10.5.2, §10.7 | (services/clock; UI respects) |
| `R-14.6` | `InputFrame` contract (the `pressed` rising edge is the gameplay half of §10.6's repeat policy) | §10.1, §10.2, §10.6, §10.10 | `services/input` |
| `R-14.7` | aim derivation | §10.3 | `services/input` |
| `R-14.9` | pause state | §8.1, §8.2, §10.5.1 | `ui/overlays` |
| `R-14.11` | accessibility flags / settings | §11.1, §12 | `ui/hub` |
| `R-15.1` | statistics set | §4.4 | `ui/hub` |
| `R-15.4` | run essence ledger (`essenceBySource`) | §6.2 H8, §8.3 | `ui/hud`, `ui/overlays` |
| `R-15.5` | retired (R-15.15) | §4.3 | — |
| `R-15.7` | unlocks / creature roster (guardian-defeat unlock shown in results) | §4.2, §5.2, §8.3 | `ui/hub`, `ui/overlays` |
| `R-15.8` | creature record fields | §4.2, §5.1 | `ui/hub` |
| `R-15.9` | retired (R-15.15) | §4.3 | — |
| `R-15.11` | no pay-to-win | §16.3 | `ui/hub` |
| `R-16.6` | integer XP table | §6.2 H2 | (data; `ui/hud` consumes) |
| `R-16.8` | content version string (build footer, results seed row; content load happens in `Boot`, **after** Play — `N-1` reads no content) | §4.1, §8.3, §2.5.3 | `ui/hub`, `ui/overlays` |
| `R-18.2` | input edge clearing on state entry (also the cleanup that stops a held key re-firing across a phase change, §10.6 item 4) | §7.4, §10.1, §10.6, §10.10 | `services/input` |
| `R-18.7` | death discards a queued level-up | §7.7 | (sim-owned; UI follows) |
| `R-18.8` | durable write cadence (settings, settle) — the start screen adds **no** trigger and touches no durable record | §11.2, §8.4, §2.5.4 | `services/save` |
| `R-18.9` | accumulator cleared on state entry | §8.1, §8.2 | (sim-owned; UI respects) |
| `R-18.15` | hub-only purchases | §16.1 | `ui/hub` |
| `R-18.20` | reroll refund | §7.3 | `ui/overlays` |

**Coverage count: 65 distinct rule IDs in the table above; 84 distinct rule IDs cited across the whole document** (the extra nineteen appear in prose only: `R-1.2`, `R-1.4`, `R-1.5`, `R-1.10`, `R-1.12`, `R-1.17`, `R-3.9`, `R-3.16`, `R-6.12`, `R-12.2`, `R-12.6`, `R-12.9`, `R-15.10`, `R-15.13`, `R-18.10`, `R-19.1`, `R-19.7`, `R-19.9`, `R-19.10`). Every cited ID was checked to exist in `01-core-rules.md`; none was invented. Re-derive with `grep -o 'R-[0-9]\+\.[0-9]\+' docs/design/08-ui-ux.md | sort -u | wc -l` and the same command restricted to the table's line range. Section §9.2's damage-number cap is `13-performance.md`'s `PERF_DAMAGE_NUMBERS_LIVE_MAX` (cited by name, not an `R-` ID, because it is a performance budget, not a rulebook rule), and the layer/architecture rules above are cited from `AGENTS.md` §3 and `10-modules.md` (IR-5, IR-12).

**The system-hotkey and focus contract (§10.5–§10.10) adds no `R-*` ID and restates no rulebook number.** It is built entirely out of rules that already existed — `R-14.5`, `R-14.6`, `R-14.9`, `R-18.2`, `R-18.10`, `R-5.15` — plus this document's own §10.2 key map and the §2.4 / §5.2 / §7.4 structure. That is why the counts above are unchanged and why no rule was appended to `01`: the section's subject matter is **the browser's input contract and the UI's focus contract**, neither of which the rulebook governs — the rulebook governs the sim's `InputFrame`, already covered by `R-14.6`. The one place the section touched rulebook territory it does not own is now ruled and recorded rather than left open: `blur`-versus-`visibilitychange` is `## Deferred` item 15, **RESOLVED** — the shipped shape stands, focus loss pausing only through §10.3's lock exit edge (`DECISIONS.md` D-459) — and no `01` `R-14.5` amendment was made.

**The start screen (`N-1`) is traced outside the rulebook, because the rulebook does not mention it.** It is a direct owner instruction, so its provenance is not an `R-*` ID and no `R-*` ID was invented for it. The rows below are that provenance, in the same shape as the two `10-modules.md` citations `12-save.md` §14 already uses, and they are the only rows in this table that are **not** rule IDs:

| Source (not a rule ID) | What it constrains here | Section | Module |
|---|---|---|---|
| `AGENTS.md` §5 (preamble override) | the scope-override line, and the legal partial state for the two disabled entries | §1.3, §2.4 | `ui/start` |
| owner instruction | three start options; Play live, the two account options visibly disabled and labelled | §2.5 | `ui/start` |
| owner decision (guest mode) |  the rank lane persists unconverted; the results-step **Keep progress?** conversion is `12` §8.1's **T6** into the one local profile; the unconverted account half's discard is owner-accepted against `12` §9.4 | §2.5, §2.5.1, §2.5.2, §2.5.4, §2.5.5, §8.4, §8.5, `## Deferred` 13–14, 20 | `ui/start`, `ui/overlays` (copy and messaging); persistence **cited** from `12` — none of it owned here |
| `12-save.md` §3.2, §8.1, §8.1.2, §12.3, §9.4 | why Play under **(b)** needed a `12` §8 amendment and a discard policy — the single local profile, the complete trigger list, `12`'s "no accounts" stance, and the accepted-loss line the discard policy must be measured against — the persistence side is in `12` §8.1 (T1 suppression, T6), §8.1.2 and §9.4's fourth acceptable-loss bullet | §2.5.2, §2.5.5 | (cited, not owned — `12` owns persistence) |
| `11-content-schemas.md` §8.3 | the fail-closed content-load behaviour `Boot` keeps after the reordering | §2.5.3 | `app/shell` |
| `10-modules.md` §3.1, §11 (`SaveBoundary`) | why `N-1`/`N0` are `ShellScreen` members rather than a third route, and why (b) is a `12`/L6 change | §3.1a, §2.5.2, §2.5.5 | `app`, `ui/start` |

**No `R-*` number is restated from `01`.** The start screen needs no new rule, and none was added to `01`: the node/edge graph (§2), the disabled-surface mechanism (§2.4) and the no-dead-ends check (§2.3) are all this document's own structures, which is why the feature lands here and not in the rulebook. Guest mode likewise added no ID: it changes copy and points into `12` §8.1/§8.1.2/§9.4.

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
- **Which chords the browser reserves.** §10.5 — the reserved set is browser and OS policy, not a value this or any design document can fix, and it changes between browsers and versions. §10.5 states the classes that matter and the policy that holds for them; it does **not** publish an authoritative chord list, and an implementer must not treat its examples as a closed set.
- **When the browser may pause or suspend the page.** `R-14.5` / `R-18.10` and `02-simulation.md` §3.3 own the `visibilitychange` policy. §10.7 states only that this document does **not** extend it to `blur`; adding a second trigger would be an `01` amendment, and `## Deferred` item 15 is **RESOLVED** with the owner's ruling that none is made — the shipped shape stands (`DECISIONS.md` D-459).
- **The sim's input contract.** `R-14.6` and `02-simulation.md` §3.5 own the `InputFrame`, including the `pressed` rising edge that makes gameplay keys repeat-safe. §10.6 cites it and adds nothing to it; no repeat filter belongs in `services/input`.
- **The sensitivity model applied to the pointer delta — which is what `unadjustedMovement` changes.** Whether `camSensitivity` (`R-4.2`) is specified against **raw** (`unadjustedMovement: true`) or platform-**accelerated** deltas is a rulebook property of the delta, not a UI decision, and this document **does not** decide it — the hand-off is stated in §10.3 and tracked in `## Deferred` item 10. What §10.3 *does* bind, because it is the interface's own behavior and not a number, is that the promise returned by `requestPointerLock({ unadjustedMovement: true })` **can reject** and every UI call site must handle that without breaking the entry path. **No `01` value is restated or changed here** (`AGENTS.md` §1), and `01`/`02` remain the owners of the delta's definition.
- **Durability of an in-progress run.** `12-save.md` §1.1 owns the "run state is not persisted" rule and §1.3/§9.4 own the accepted-loss line. §10.5.2 cites them to bound what a `Ctrl+W` can cost; it adds no checkpoint, no resume feature, and no unload guard.
- **Whether the interface can be rebound.** §10.4 declares rebinding out of MVP and §12.4 lists it as deferred. §10.5–§10.10 classify and constrain the **fixed** §10.2 map; they do not introduce a rebinding surface, a binding store, or a second binding source.

---

## 16. Classes, the Armory and the Skill Tree (P4)

**Status:** the Armory (§16.2) and the HUD, results and camp read-outs (§16.4) are built in branch B4
(`15-roadmap.md` §13); the Skill Tree (§16.3) is built (`ui/hub/tree`, branch B5). Every displayed
number comes from a rule ID or from the save; this section fixes layout, flow and states.

### 16.1 Hub tabs

The hub gains two tabs after **Characters**: **Armory** (§16.2) and **Skill Tree** (§16.3), making
six (Camp, Characters, Armory, Skill Tree, Statistics, Settings; the Laboratory is retired, R-15.15, D-576); History (§4.4a, D-693) later makes seven, and Leaderboard (§4.4b, D-706) eight, and `Q`/`E` and the pad bumpers cycle them all (§4.1). Both are full-screen hub screens in `ui/hub`, read durable
state through `services/save`, and never touch a sim. Each is added in the branch that builds its
data (B4, B5); until then it does not appear (no disabled placeholder tab, `AGENTS.md` §5). The Armory is built (`ui/hub/armory`, branch B4): the class switcher opens on the highlighted creature's class, the slot grid is the class's slots, and every control of §16.2 works: Equip, Unequip, Upgrade, Reroll on a selected affix, Salvage (Epic and Ultimate behind the confirm dialog) and the slot and rarity filters. A control the profile cannot afford is a native disabled button with its reason beside it ("Need 4 more Ember Shards", "Max level", "Select an affix to reroll", "Warrior only", "Inventory full", "Unequip to salvage"). Every action is one profile write through `HubPort` and is refused while a run is live (`R-18.15`). Stat values are `itemStatEntries` formatted as a percentage, except Max HP (points) and HP Regen (per second); the card's cost lines are derived from the item's level and reroll count with the `content/gear` formulas, and its refund from the item's saved `spent` (a failed attempt costs as much as a success, R-23.24).

### 16.2 Armory

| Region | Content | Interaction | Source |
|---|---|---|---|
| Class switcher | the three classes, the highlighted creature's class selected | `←`/`→` | `08` §5 creature highlight |
| Paper doll | the class's slots (R-23.1): seven, or six for the Mage | select a slot | inventory domain |
| Inventory grid | unequipped items, filterable by slot and rarity, sorted by rarity then drop order; count `n / INVENTORY_CAPACITY` | select an item | inventory domain |
| Item card | name in rarity colour (R-24.7), slot, class, weapon type, `+level`, the implicit and each affix with its current value, and the next level's values greyed; the next attempt's odds ("Always succeeds" below R-23.24's risk level, else success / no change / back to +0 / break); a broken item carries a "Broken" tag and the line "Broken: gives no stats until repaired" (R-23.26) | — | R-23.4, R-23.24, R-23.26 |
| Actions | **Equip** / **Unequip**; **Upgrade** with its full cost in gold and materials (R-23.6); **Repair** with its Mending Sigil cost and the count held, shown only for a broken item (R-23.27); **Reroll** on a selected affix with its cost (R-23.20); **Salvage** with its yield (R-23.7) | each one profile write | `12` §16 |
| Materials bar | Gold, Ember Shards, Aether Cores, Mending Sigils | read-only | D1 `goldBalance`, inventory domain |

States: **Upgrade** is disabled with the shortfall named ("Need 4 more Ember Shards") when a cost is
not met, reads "Max level" at R-23.6's cap, and is disabled on a broken item ("Repair it before
upgrading"). **Repair** is disabled with no sigil ("Need a Mending Sigil"). After an attempt the
toast names its result: the new level, "stays +N", "fell back to +0" or "broke at +N", a result
that is not a success (fail, reset or break) marked with a cross instead of a tick; the view-model decides the mark. **Salvage** is disabled for an equipped item and
asks for confirmation for Epic and Ultimate items. **Reroll** names the affix it replaces, shows the
cost of the next reroll on that item, and reveals the result in place; there is no undo. An item of another class can be inspected but
not equipped ("Warrior only").

### 16.3 Skill Tree

Redesigned in D-545; the rules are R-22.10 and R-22.11 (the screen) and R-22.12 to R-22.17 (the tree it shows), the design `21` §8.

| Region | Content | Interaction | Source |
|---|---|---|---|
| Header | class tabs for every class; points used `n / TREE_POINTS_MAX` and points left; **Reset tree** with the refund named (R-22.4), behind a confirm dialog; "Saved automatically" | `←`/`→` on the tabs; one profile write per action | R-22.13, R-22.4 |
| Lane strip | one chip per core growth direction: name, its one-line fantasy, points held `n / max` and a ★ when its signature is among the guaranteed offers (R-22.17: signature skill held and among the first `TREE_GUARANTEE_MAX` directions by points) | select the lane's first node; the view follows; on a phone, also switch the lane shown | `21` §3.2, R-22.11, R-22.17 |
| Graph | the class tree as three lanes, each forking after its trunk into two branches that rejoin at the keystone, with crossings between the facing branches and one at the far end closing the ring; keystone and start (core), skill and crossing (medium) and passive (small) nodes, each with its own icon and a rank `n/max` (a tuning skill draws the icon of the ability it changes with its field as a badge); held, available and locked differ by fill, ring and mark (tick when maxed, dashed ring, padlock), not colour alone | wheel or pinch zoom about the pointer, drag to pan, `+` `-` `0` `Home`, Shift+arrows pan, arrow keys move to the linked node in that direction and Enter or Space selects (§10), the zoom buttons and level; the view cannot be lost (R-22.11) | R-22.10, R-22.11 |
| Detail panel | icon, name, kind, state, rank, direction, what the node is, effect lines (per rank) with a keystone's drawback, the ability a signature skill guarantees, a keystone's gate, the linked nodes and which are held, the price of the next point (R-22.14) | **Allocate** (Enter on the selected node); **Refund node**, disabled with R-22.4's reason; below 900 px wide the panel sits under the graph | R-22.14, R-22.4, R-22.7 |

Allocation states: **Allocate** (**Rank up** on a held node) is disabled with the reason ("Not connected", "Need N Essence", "Needs N points in this direction", N being `TREE_KEYSTONE_GATE` (R-22.13) for a keystone or the rank's `TREE_RANK_GATE` (R-22.21) for a rank 3 or 4, "Maxed", "All points spent"). Landscape views run each lane across the screen, portrait views down it. A window at most `TREE_PHONE_MAX_WIDTH` wide (R-22.11, R-22.20) shows one lane at a time, with the start node and the crossings linked to it: the lane of the selected node, or the last lane chip picked when the selected node has no direction (at first the first lane). On a phone the lane chips are toggles that switch the lane shown and select its first node; the view opens at the lane's start-node end and the player pans along it (`21` §8). There is no legend: the detail panel names the state of the selected node. The hub has no gamepad support, so none is added here.

### 16.4 HUD, results and camp read-outs

- **Top bar (§4.1)** (built in branch B4). A gold chip sits beside the Essence chip on every hub tab: coin icon, `goldBalance`
  with thousands separators, gold colour (R-24.7). Essence keeps its chip and its place.
- **Camp creature panel (§5.1)** shows the class name and its role line under the creature name.
- **HUD.** Dash charges show the class's dash style icon (branch B6, `15` §13.1): `DashPipsView` draws a distinct icon for each dash style (chevrons, diamond, arc) from its `dashStyle` prop. The connected pips read the style from the run UI store's `dashStyle`, which the run driver sets from the run's class at the start of each run. A run-gold counter (coin icon, gold collected
  this run, from the projection's `goldRunTotal`) sits beside the run-Essence counter as its own element and ticks up
  with the projection (built in branch B4). Loot collection
  shows a screen-space toast (§9.3): the rarity colour and the rarity word; materials collapse into one
  "+n Ember Shards" toast per round (built in branch B4). **Gap:** `LootCollected` carries only the pickup's index and
  `LootDropped` carries the rarity but no base id, so the toast reads "<Rarity> gear" and cannot name the item or its
  slot until the event catalogue (`02` §8.2) carries the base id; the results Loot panel names each item. At most
  `LOOT_TOASTS_SHOWN` toasts show at once, each for the C13 toast time (the §9.3 cap, `## Deferred` item 8).
- **Results (§8.3)** gain a **Loot** panel (built in branch B4, shown from the Essence step on): gold collected, items collected (rarity-coloured), material counts, any
  gold discarded at `GOLD_BALANCE_MAX` (R-23.17), and
  any overflow salvage (R-23.8) listed as "Inventory full — salvaged into …". On an unconverted
  guest run the panel carries the existing unbanked notice (§2.5). The collected figures come from the run's
  `RunResultSummary.loot`; the discard and overflow-salvage lines come from the settle report and appear once
  Keep progress has banked the loot. A settle that paid seals (R-23.37, D-696) lists them first, as
  "Seals earned: 3 Warden Seals, 1 Hardened Seals" (獲得印記：…), naming only the kinds it paid.
- **Settings (§11).** No new setting: damage numbers keep their existing toggle (§12); crit and
  drop visuals follow it and reduced motion (R-24.2's pop is a fade under reduced motion).

---

## Deferred (needs a decision)

Each line names the gap, the minimal default this document uses inline, and — where relevant — the exact event or field name that could not be found in `02-simulation.md`'s frozen catalogue and therefore must **not** be invented by an implementer.

1. **RESOLVED — the durable-outcome events are catalogue events, and the UI's rendered behaviour is unchanged.** `RunResultCommitted` and `CreatureUnlocked` are declared lane-D events in `02` §8.2 (`MetaUpgradePurchased` is a retired row there, D-576).
   - **The UI's rendered behaviour does not change, ** `02` §8.2's `RunEnded` row carries no `RunResult` (`RunResult` is a `sim` payload type owned by `05` §6; `12-save.md` §3.5 states this). The path is: `RunResultSystem` computes and freezes the `RunResult` synchronously inside the tick (`05` §6.4); `app/run` reads it as a frozen in-memory payload and renders the results screen from it with no round-trip. The UI's display values — `essenceEarned`, `unlocksEarned`, the stat roll-up — are all in that payload. **So the rendered behaviour is genuinely unchanged, but because the UI reads a frozen in-memory payload rather than an event field, not because `RunEnded` carries it.** **Corrected 2026-10-31 (§8.3):** this note was first written while §8.3's own `RunResults` description still made the withdrawn claim — *"fed by the `RunEnded` event's `RunResult` payload"* — so for one revision this document argued against itself, correcting the reasoning in this note while asserting it in the body. §8.3 now states the trigger/payload separation in the same terms as this note, and the two agree. Any future edit that re-links `RunEnded` to a `RunResult` payload is a regression of this item.
   - **Where a lane-D subscription is still the right trigger, the events are now the trigger it waits for.** §8.4 step 3's durable-balance update is a *commit* observation, not a display value, and `RunResultCommitted` is exactly the notification for it — now declared, so they may be used. The UI continues to wait on the settle acknowledgement before showing a committed balance (`R-18.8`), and the "Saving…" discipline of §8.4 is unchanged. Subscribing does not license optimistic display: a lane-D event reports a commit that has already happened, so it may move a balance, never predict one.
   - **`CreatureUnlocked` vs `unlocksEarned`.** The unlock cards continue to render from `RunResult.unlocksEarned`, which is authoritative for *what this run earned* and is available before any write completes. `CreatureUnlocked` (lane D) reports *what the settle actually wrote*, per unlock, after commit — it is the correct signal for the "banked" transition on the guest-vs-saved path of §2.5.5, and the UI may use it there. It is not a substitute for `unlocksEarned` during the reveal, because the reveal begins before the write resolves.
2. **RESOLVED — UI→sim command intake.** `RunUiBridge` (§3.4) sends pause/resume/abandon/restart/level-up/resolve/reroll/banish/skip down. The bridge (`app/run/run-ui-bridge.ts`) calls `deliverLevelUpSelection` (`sim/progression`), `endRunManually` (`sim/session`) and the session FSM transitions directly from `app/run`; there is no `ApplyRunCommand`.
3. **`objective` string ownership.** `UiState` carries `objective: string` (`02` §9.2, sim-composed) while `07-world-stages.md` describes the objective text as UI-composed. **Default used inline:** the sim publishes `objective` and the HUD renders it verbatim (§6.2 H5). **Decision needed:** confirm the sim is the composer.
4. **`ChoiceCandidate` field set.** `02` §9.2 references `ChoiceCandidate[]`; `05` §4.2 defines `UpgradeChoice { upgradeDefId, rarity, drawnIndex }`. **Default used inline:** a candidate carries exactly those three fields plus the def lookup.
5. **`waveIndex` is not in the projection.** The wave progress strip (§6.7) needs the current wave; the projection carries only `regionIndex` and `objective`. **Default used inline:** H11 reads `waveIndex` from the projection. **Decision needed:** if per-frame-ish accuracy is wanted, add `waveIndex`/`waveTotal` to `UiState`. *Resolved for P2 (`DECISIONS.md` D-94, G8): `UiProjection` gains `waveIndex`, and §6.7 reads it.*
6. **Default key bindings.** The rulebook fixes only ultimate (`R-5.15`) and lock-on (`R-4.4`). **Default used inline:** WASD / Space / Shift / R / Esc per §10.2; the lock-on default (`R-4.4`: `Q`) stays ratified but bound to no key pending the `01` Deferred item 16 decision. **Decision needed:** ratify or move to the control settings source.
7. **UI scale values and minimum viewport.** **Default used inline:** UI scale `{0.8, 1.0, 1.25, 1.5}`; minimum viewport `1280×720`. **Decision needed:** ratify (they are design constants with no rulebook ID).
8. **Toast concurrency cap (damage-number overflow is *not* open).** The damage-number overflow policy is **settled and owned by `13`** — §3 row 8's "newest dropped + counted" / §5.5's "drop newest + count" — and is implementable in `09` as written; there is no merge window or merge radius to ratify, because the merge-at-cap policy was withdrawn (§9.2). What remains open is only the **floating-toast concurrency cap** of §9.3 (a screen-space UI constant `08` owns). **Default used inline:** a small fixed toast cap. **Decision needed:** ratify the toast cap value.
9. **Icon resolution.** `04-abilities-upgrades.md` §3 assigns `iconId` resolution to `render`; the level-up card is `ui`. **Default used inline:** the render layer's icon table resolves `iconId`; the UI composes the flat card chrome. **Decision needed:** confirm the UI does not need its own icon table.
10. **Raw vs accelerated pointer deltas (`unadjustedMovement`) — a hand-off to the `01` owner, not a UI decision.** §10.3 cites `camSensitivity` (`R-4.2`) as *"applied to the pointer delta"*, and the Pointer Lock standard makes that delta two different inputs: `requestPointerLock({ unadjustedMovement: true })` yields raw, unaccelerated coordinates (*"the event coordinates will not be affected by the underlying platform behaviors such as mouse acceleration"*), while the default relies on the platform's acceleration. The two produce **different `aimYaw`/`aimPitch` from the same physical hand movement**, so which one `R-4.2` is specified against is a **rulebook** property, and §1 sends the sim's input contract (`R-14.6`, `02` §3.5) to `01`/`02` rather than here. **Same standard, and the reason the UI half is binding even though the number is not:** the request **can reject with a `NotSupportedError`** where the platform lacks support, so it must be `await`ed with a **fallback**, never fired and forgotten — a rejected call that is unhandled breaks the canvas entry path, which is an interface defect and therefore §10.3's to forbid. **Default used inline:** the UI exposes no raw/accelerated toggle and states no preference; §10.3's canvas entry `await`s the request and falls back to the platform default delta on rejection. **Decision needed (`01` owner):** (a) which delta mode `R-4.2`'s `camSensitivity` is specified against; (b) whether the default is raw-with-fallback or platform-default; (c) whether a rejected `unadjustedMovement` request leaves the lock usable or requires a retry with no options. Until then **no implementer may treat raw deltas as the guaranteed input**, and no sensitivity constant changes.
11. **Three `UiState` fields `02` §9.2 does not declare.** `08` conforms to the projection owner (`AGENTS.md` §1: `02` owns the projection; `08` conforms). All three are now handled **UI-side, with no sim change required**, so nothing here blocks the MVP: (a) a **build summary** (passives/attributes/evolution) — §8.1's inspector instead reduces `UpgradeApplied` + `AbilityEvolved`; (b) **live run counters** (kills, damage dealt/taken, wave) — §8.1's statistics panel instead reduces `EntityDied` + `DamageDealt`, and reads the wave from the projection's `waveIndex`; (c) the **player's live status set and per-kind stack counts** — §6.2 H13 instead reduces `StatusApplied`/`StatusExpired`, noting that `StatusExpired` carries no expired-stack count. **Decision needed:** if `02` would rather own any of these as projection fields (reducing replay/reducer divergence risk), that is a `02` §9.2 amendment and this document adopts it; the owner decides, and **no implementer may invent the field** in the meantime.
12. **Seven settings that are session-only in the MVP, plus one lossy mapping.** `12-save.md`'s `SettingsDoc` (§5.2) declares **five** (`camSensitivity`, `difficulty`, `reduceMotion`, plus the UI v2 `locale` and `highContrastHud`, A5), and `12` owns the schema, so §11.1 now marks **seven** of them **session-only** — graphics tier, master/music/SFX volume, invert-Y, UI scale, damage numbers — and records **Screen shake** as persisted only *lossily* through the single `reduceMotion` bit. **Default used inline:** the seven are in-memory only, each with a harmless default, each labelled "not saved between sessions (not in this phase)" so no control looks like it persists when it does not; the Screen shake toggle additionally says its setting cannot survive a reload independently of Reduced motion. **Decision needed:** if persistence is wanted for any of the seven, or if Screen shake needs its own durable bit, that is a `12` `SettingsDoc` amendment + save-version bump, and this table flips those rows; the owner decides, not this document. The five persisted fields need **no** amendment. *Amended by `DECISIONS.md` D-551: damage numbers and screen shake (now `shakeIntensity`) are persisted fields with bloom and camera distance, and the lossy mapping is retired; the counts above are the state before that change.*
13. **RESOLVED — Guest play's save path.** Guest play is the session-only mode of §2.5.2; §2.5.5 states its interface consequences. The persistence side is settled in `12` (§8.1 T1 suppression and T6, §8.1.2, §9.4's fourth acceptable-loss bullet). The guest settle is `SaveService.settleCharacterRank`, a concrete method reached through `app/run/run-settlement.ts`'s `RunSaveSeam`; `SaveBoundary` did not grow. No implementer may add a second profile, a session-scoped save cache, or any account/session/auth path from this document.
14. **Play's helper-text arrangement and `ui/start`'s visual treatment.** §2.5.1 fixes the node, the three options and the two exact disabled label strings; §2.5.5 fixes the meaning of Play's helper text. **Strings ratified by the owner, verbatim:** **C1** `No account needed — a run is kept only if you choose "Keep progress?" at its end; your character's rank is always kept on this device` (start-screen helper), **C2** `No account needed — runs are kept only if you keep them. Rank is always kept.` (short variant), **C3** `Your character's rank was kept on this device.` (results rank-persisted notice), **C4** `Unlocks and Essence from this run are kept only if you choose Keep progress.` (results unbanked notice), **C5** `Keep progress?` (§8.4 step 5 action label), **C6** `Your settings could not be read on this device, so they were reset to defaults. Your progress is unaffected.` (§11.2 corrupt-settings notice). Bare "saves nothing" / "nothing is saved" claims remain barred. **Open (a later UI pass):** the layout, ordering and visual weight of the three entries, and which rendering carries C1 versus C2. **Default used inline:** the entries render in the order Play, Sign in, Create account, Play as the primary-weight control and the two disabled entries in one visually de-emphasised group carrying their labels as visible text. *Resolved by UI v2 §5.1 (`DECISIONS.md` D-440): C2 is the tagline under the wordmark; C1 is the helper text under Play in the `BEGIN` window; the two account entries sit on that window's C16 shelf.*
15. **RESOLVED — accepted as shipped (owner ruling, `DECISIONS.md` D-459): focus loss pauses a live session only through §10.3's pointer-lock exit edge — which fires even while the tab stays visible — and focus loss with no lock held does not pause; `R-14.5` is unchanged.** The question this item raised — an `01` `R-14.5` amendment this document does not make — is decided in **neither** of its two directions: `R-14.5` keeps exactly one trigger, owned by `01` and handled by the clock service (`02` §3.3), never by a `blur` handler, and the clarification that `blur` alone does not pause lives in this document and D-459 rather than in the rulebook. The original problem statement stands as context. `R-14.5` names exactly one trigger: *"On `visibilitychange → hidden` the session force-enters `PAUSED`"* (`01-core-rules.md` §14, R-14.5). A `Tab` press mid-run moves DOM focus off the canvas (§10.7) while the document is still **visible**, so, **while no lock is held**, no pause occurs until the browser hides the tab; in that window the run continues with the player unable to aim. (When a lock *is* held, the standard forces the lock to exit on focus loss and §10.3's pause edge takes it, so that case reaches `PAUSED` without any `blur` handler — §10.7.) §10.7 deliberately does **not** close this by adding a `blur`-triggered pause: the rule is owned by `01`, and a `blur` trigger fires on benign focus changes (a click on a second monitor, a devtools switch) where pausing would be worse than the window it closes. **Default used inline — now the ruled, shipped behaviour:** the `visibilitychange` trigger only, exactly as `R-14.5` states; the unfocused-but-visible window that survives **when no lock is held** is **accepted**, and focus loss itself never tears the run down because the tab is still alive — only document teardown (`12` §1.1) or the run's own death path does (or the run's own settled ending); **when a lock is held**, focus loss pauses through §10.3's lock exit edge even though the tab stays visible. **Decision (`01` owner, ruled):** `R-14.5` is **not** extended to `blur` and is **not** amended to state the no-pause rule explicitly — no `01` change accompanies this closure. The prohibitions stand under the ruling: no implementer may add a `blur` pause handler, and no implementer may cite `blur` as a pause guarantee the app provides — in this item's own locked case the `PAUSED` arrives through §10.3's lock edge, not from a blur path.
16. **"Which chords are browser-reserved" has no owner and should not get one.** §10.5 classifies the classes that matter (`Ctrl+W`/`Ctrl+T`/`Ctrl+N`, `F5`/`Ctrl+R`, `F6`/`F7`, `F12`, OS chords) and states the policy that holds for them, but the membership of that set is **browser and OS policy** and differs by browser, version, platform and user configuration. **Default used inline:** the §10.5 classes, with §10.8's unbound-key rule making the app's behaviour correct regardless of where a particular chord falls — an unbound key is never swallowed, so a chord this document failed to list behaves exactly like one it listed. **Decision needed:** none, unless the owner wants a browser-support matrix; **no implementer may hard-code a reserved-chord list as a gate**, because a list that is wrong in either direction (swallowing a chord the browser does not reserve, or assuming interception of one it does) is worse than the policy §10.5 states. This line exists so the absence of a list is a recorded decision rather than an oversight.
17. **`ui` needs a named home for the shared UI key dispatcher and the focus moves of §10.7/§10.9.** §10.6 fixes the rising-edge rule at *one* shared dispatch layer and §10.7/§10.9 require explicit focus-on-open and initial-focus-on-mount behaviour, but `10-modules.md`'s module map does not name a module that owns them — the closest are `ui/store` and the per-screen folders (`ui/hub`, `ui/overlays`, `ui/start`). **Default used inline:** a single UI-side key-dispatch helper plus per-overlay focus effects, colocated with the screens that own the keys, so that no new module is invented here (`10-modules.md` owns the map). **Decision needed (`10-modules.md` owner):** whether that helper deserves a named module entry, since a shared dispatcher used by `ui/start`, `ui/hub` and `ui/overlays` is arguably cross-screen infrastructure rather than screen-local code. This document does not name a new module.
18. **The fullscreen `Esc` gesture and `R-14.11`'s promise it will not arise.** §10.3 and §10.5 classify `Esc` by what the **Pointer Lock** standard guarantees, and the Fullscreen API has a separate `Esc` gesture of its own — historically including Chrome's *"press and hold `Esc` to exit fullscreen"* delay, an **unspecified user-agent affordance** rather than a specified behaviour. `R-14.11` (`01`) states that MVP does **not** enter fullscreen (*"no fullscreen in MVP"* in §10.3's reconciliation list), which is exactly what makes the lock/`Esc` contract tractable: with one immersive mode there is no gesture collision to arbitrate. **Default used inline:** no fullscreen entry is implemented or offered in MVP, so this document depends on neither the presence nor the absence of a hold-to-exit delay. **Decision needed (`01` owner):** confirm `R-14.11`'s no-fullscreen promise is intended to be **binding on the shipped build** rather than merely an MVP-availability statement — if a later phase adds fullscreen, the single-`Esc`-means-pause contract of §10.3 must be re-examined against two overlapping gestures, and that re-examination belongs to that phase, not to this one.
19. **Can an unmount of the run canvas leave a dangling pointer lock? — a hand-off to `10-modules.md`.** The Pointer Lock standard requires that *"Pointer lock **must** be exited if the pointer-lock target becomes disconnected"*. §2.1 and §3.2 state that the 3D canvas is reached only through `Run` and is **never unmounted while a modal is open**, which should make the removed-target case unreachable in MVP — but that is a claim about **canvas lifetime**, and `10-modules.md` §3.2 owns the module/lifetime map, not this document. §10.3's reconciliation rule already releases the lock with `exitPointerLock()` whenever the session leaves the live phase, which covers every exit this document defines; what is *not* verified here is whether an unexpected unmount (an error boundary, a screen change driven by `app/shell`) can leave the browser holding a lock on a detached element, and whether the app must listen for the disconnect case rather than assume the browser's exit is sufficient. **Default used inline:** the app relies on the browser's specified exit and on §10.3's own `exitPointerLock()` on phase exit; **no disconnect listener is specified here.** **Decision needed (`10-modules.md` owner):** whether the canvas's unmount path is constrained enough that this is unreachable, or whether a release-on-unmount belongs in the module's lifetime rules. **No implementer may add a disconnect handler on the strength of this item alone**, because the release discipline belongs with the module that owns the canvas's lifetime.
20. **The rank board's presentation — a personal-record display.** The rank lane now survives even unconverted guest sessions (`12` §8.1.2), so the surfaces that show it — the results-screen rank readout and any **rank-board** screen — are `08`'s presentation territory (`12`'s `## Deferred` #14 records the same boundary from its side). What binds before any of it is designed: the display is a **personal-record** display under `05` §17.7's rule for the local rank (cited there, **not restated**), and no `08` surface is, or may imply, a leaderboard (`17` §3 lists leaderboards as post-MVP — cited, not designed). **Default used inline:** no rank-board screen exists, none is designed here, and the results screen shows only the run's own rank result with the plain kept-rank notice (**C3**, item 14). **Build:** deferred to the milestone whose `15-roadmap.md` §3.1 row owns the run/results surface — that table names the milestone; it is not restated here. **Decision needed (that milestone's design pass):** the board's layout and copy; the personal-record constraint above is not open, and no implementer may stand up a rank board before that milestone owns it.
21. **Live-`P` reachability before the first canvas click.** The live `P` pause alias of §10.2's pause row (§10.2, §10.3) is useful only while a lock is held, and the first lock needs the canvas click (§10.3): before the first click there is no lock for `P` to release and nothing it can pause, so the first pause is the click→`P` or click→`Esc` route. **Default used inline:** pre-lock `P` does nothing and pauses nothing — `services/input` acts on a live-phase `P` only while the lock is held — which is exactly the live-`P` shape this document describes, and no pre-lock pause surface is added. **Decision needed:** only if the owner later wants a pre-lock pause key bound to `P` on the menu screens, which would be a new UI binding this document does not specify.
22. **UI scale beyond the HUD.** §12.2's UI scale zooms only the run HUD (`.hz-hud`, `ui/hud/hud-css.ts`); the hub, `Start`, the level-up overlay, pause and results are not scaled. **Default used inline:** HUD-only scaling, as shipped. **Decision needed:** whether menus, overlays and card text should scale too; that would be a `ui` change plus a §12.2 amendment.
