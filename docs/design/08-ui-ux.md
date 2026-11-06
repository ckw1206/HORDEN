# 08 — UI and UX

**Status:** authoritative for the interface; complete for MVP.
**Owner layer(s):** L5 `ui` (owner: screens, HUD, overlays, input mapping consumed by UI, settings surfaces, accessibility), with L6 `app` (`app/routes`, `app/run` — composition and routing) and L3 `services` (`services/input`, `services/settings`) as the named seams it depends on. The projection push is **`ui/sim-bridge` (L5)** — `services/sim-bridge` never exists (`10-modules.md` §3.2 LAY-1 / rule IR-5a).
**Depends on:** `DESIGN-CHARTER.md` §2 (binding: layer model, the "UI reads a view-model, never per-frame sim state" rule, §3 house style); `01-core-rules.md` (all numbers, cited by `R-*` and never restated — this document states no game values); `02-simulation.md` (§3.5 `InputFrame`, §6 pause matrix, §8.2 the frozen event catalogue, §9.2 the throttled UI-state projection); `05-progression-meta.md` (the level-up FSM §3, the run-result payload §6, the laboratory §9, unlocks §10, statistics §11); `07-world-stages.md` (region names, portal prompt, the events the HUD consumes); `10-modules.md` (§3 module map — every screen named here lives in a module that document already defines); `13-performance.md` (§9 degradation tiers, §3 row 8 damage-number cap); `docs/horden_spec_and_development_plan_init.md` §12 (UI subject matter) and §20 (the MVP ceiling); `AGENTS.md` §3 (§ no per-frame React state) and §5 (no fake functionality).
**Referenced by:** `14-testing.md` (UI fixture-projection tests, browser-flow tests), `15-roadmap.md` (Phase 2 UI tasks, Phase 6 accessibility and settings), `11-content-schemas.md` (the `iconId`/`name`/`description` copy fields the cards render), `12-save.md` (the persisted settings shape).
**Rule IDs owned:** none. Every number lives in `01-core-rules.md`; this document implements and cites `R-*`. Where it must fix a value the rulebook leaves open (default key bindings, UI scale bounds, minimum viewport), that value is marked `[DEFAULT — see OPEN-QUESTIONS]` and recorded in the trailing `## Deferred` section.
**Scope provenance (not a rule ID):** §2.5's `Start` (N-1) screen is a **direct owner instruction of 2026-10-30**, and §1.3 records the one line `AGENTS.md`'s preamble requires when an instruction overrides a rule there — it overrides `AGENTS.md` §5's scope ceiling for this one screen. No `R-*` ID exists for it and none was invented.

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

1. **Read path.** The UI subscribes to the **throttled UI-state projection** (`UiState`, `02-simulation.md` §9.2) — published on transition edges plus a low-frequency heartbeat while `RUN_ACTIVE`, **never per tick**. The projection is pushed into a Zustand store by **`ui/sim-bridge` (L5)**; React components subscribe to slices of that store. `ui/sim-bridge` is the one module sanctioned by **IR-5a** to reach `sim` — and only as a **type-only** import of `UiProjection` from `sim/index`, never a sim runtime value; every other `ui/**` module is bound by IR-5 and may not import `sim/**` at all, so the boundary is enforced by dependency-cruiser, not by discipline (`10-modules.md` §3.2 LAY-1, §5 IR-5a). Discrete moments (a level-up offered, a boss intro, the run ending) arrive as **events** (`02-simulation.md` §8.2) and are the trigger for opening overlays; the projection carries the steady-state numbers an open overlay reads.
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
| N-1 | `Start` | `ui/start` (mounted by `app/App.tsx`) | full-screen | app start / reload | none needed — it is the root; it has two live exits (§2.5) |
| N0 | `Boot` | `app/App.tsx` (route shell) | full-screen | `Start` → **Play** | none — self-transitions to `MainMenu` when content load resolves; on load error, shows a labelled failure panel with a retry control (no dead end) |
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
| `Start` → `Boot` | **Play** | always — the only live edge out of `Start`; the two account entries are disabled and emit no edge (§2.5) |
| `Boot` → `Start` | Back | always — including from the content-load failure panel, so the failure state still has two exits (§2.3, §2.5.3) |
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
| `PauseMenu` → `RunResults` | Exit run, **after a confirm** | outcome `abandoned` (`R-1.11`'s abandonment clause (c), `05-progression-meta.md` §6.1) |
| `Run` → `RunResults` | session enters `RUN_RESULTS` | player death (R-7.8) or final-boss victory (`R-1.11`'s victory clause (a)) |
| `RunResults` → `Run` | Retry | a **new** run: new `runSeed` (R-1.2), new `createSim` (§8.4) |
| `RunResults` → `MainMenu` | Main Menu | after the settle write is acknowledged |
| any hub node → `MainMenu` | `Esc` / Back | always |

### 2.3 The no-dead-ends rule

**Every node has at least one exit that does not require completing gameplay, and no exit depends on an action the player cannot take.** Concretely:

- `Boot` on content-load failure shows the failure and a Retry control (a labelled, working control — not a dead spinner).
- `Start` is the app root and has **no back action, and needs none**: its Play entry is always enabled and always reaches `Boot` (§2.5), so the root is never a trap. Its two account entries are disabled by construction, and **a disabled control is not an exit** — the rule is satisfied by Play alone, not by three working options.
- `LevelUpOverlay` is the single node with no cancel, and this is deliberate and safe: **Skip is always available** (`R-9.10`) and the overlay can always be left by selecting a card or skipping (`05-progression-meta.md` §3.4). `Esc` is deliberately **inert** here so a reflex cancel cannot strand the run; it is never routed to a "close".
- `PauseMenu` always reaches `Run` (Resume) and always reaches `MainMenu` (Exit run → `RunResults` → Main Menu).
- `RunResults` → Main Menu is unconditional and does not wait on a network or a save beyond the single settle transaction (`R-18.8`).
- Settings and hub screens never gate progression: closing them returns to the node they were opened from.

### 2.4 Disabled-and-labelled surfaces

Per `AGENTS.md` §5, the only legal partial state is visible-and-disabled. In this MVP these are:

| Surface | Where | State | Label |
|---|---|---|---|
| **Sign in** | `Start` (N-1) | rendered, **disabled**, no handler bound | **`Sign in — not in this phase`** (exact string, §2.5) |
| **Create account** | `Start` (N-1) | rendered, **disabled**, no handler bound | **`Create account — not in this phase`** (exact string, §2.5) |
| Locked creatures in the collection and character select | `CreatureCollection`, `CharacterSelect` | rendered, Select disabled | the unlock requirement text (R-15.7) |
| Mode "Challenge" | `ModeRegionSelect` | not shipped at all — Challenge is declared out of MVP (R-1.3) | — (absent, not a disabled button) |
| `INTERACT` binding | input config | declared in the `InputFrame` contract (`R-14.6`) but no MVP action consumes it; **not surfaced in any key-binding list** so it is not a fake control | — |

No other control is disabled. A control that appears to work but does nothing is a defect (`AGENTS.md` §5).

Two constraints apply to the two account rows and to nothing else in this table:

- **The label is carried by the control, not only by a tooltip.** Each of the two entries renders its full label string as visible text next to the disabled control. A hover-only tooltip is **not** sufficient: it is invisible to a keyboard-only or touch user and it disappears the moment focus moves, which would leave a control that renders and does nothing — the exact defect `AGENTS.md` §5 names.
- **"Disabled" means no handler, and this is checkable.** The two entries are `<button disabled>` (or equivalent) with **no `onClick` bound at all** — not a handler that returns early, and not a route that exists but is unreachable. Neither writes to `ui`, `app`, `services` or storage, and neither is a `HubScreen` in §3.1's union. Disabled-by-convention ("the handler does nothing") is the fake functionality this table exists to prevent.

### 2.5 `Start` (N-1) — the three-option entry screen

The screen the owner asked for: **three options to start gaming — login, create account, guest play (no saved)**. Of the three, **two are live** — Play, and `Boot`'s existing failure-panel Back — and **two are the labelled account entries** of §2.4. One of the owner's three, guest play, becomes the Play path. Under the owner's revised decision (b) — recorded in §2.5.2 with its interface consequences in §2.5.5 — it banks **no account-side progress**, now made concrete by owner decision **O-2** (2026-11-05): an unconverted guest run credits no Essence, unlocks, meta-upgrade levels, statistics or stage completions (`12` §8.1.2); each run's results step offers a **"Keep progress?"** conversion into the one local profile (`12` §8.1's **T6**); and the one thing a guest run persists unprompted is the **personal rank** (`12` §2.9's D8 lane — the `05` §17 local rank, cited there, not restated here). (b)'s 2026-10-30 shorthand *"guest play saves nothing"* stands **in essence** under O-2 and is over-broad in its letter; the narrowing carries its dated revision note in §2.5.2.

**The node is new, and `Boot` keeps its job.** The three options are *not* merged into `N0`, for four reasons:

1. **`N0`'s job is a load gate, and a chooser is not a load gate.** `N0` exists to wait on content validation and to hold the labelled failure panel with Retry when that fails. Merging the chooser into it would put three unrelated buttons in front of a player whose content set failed to parse — the failure panel and the chooser would compete for the same full-screen node.
2. **The loading/error semantics stay exactly where §2.3 puts them.** Keeping `N-1` upstream of `N0` means `Boot` is entered **only** on Play, so the failure panel always appears *after* the player's deliberate entry, with Retry beside it. That is what makes "load error" mean the same thing it meant before this change (§2.5.3).
3. **Composition is unchanged.** §3.1 fixes a **two-route** shell (hub route, run route) at `app/routes`. `Start` is not a route: it lives in `ui/start`, is mounted by `app/App.tsx` **outside** `RouterProvider` and before any route element renders, and `N0` is already such a pre-route screen. §3.1's decision is therefore still literally true — this adds a screen, not a route (§3.1a).
4. **`ui` owns screen state.** The screen is a set of UI-only screens with no sim and no storage, which `ui/start` owns under §15; changing `app/App.tsx`'s route count instead would touch a module this document does not own.

#### 2.5.1 The three options, exactly

| Option | State | Behaviour | Module |
|---|---|---|---|
| **Play** | **live** | enters the single-profile flow `Start` → `Boot` → `N1 MainMenu`; under decision **(b)**, concretised by owner decision O-2 (2026-11-05), the session it opens is **session-only: it credits the local profile only when the player answers "Keep progress?" at a run's results step (`12` §8.1's T6), and its one unprompted persistence is the personal rank (`12` §8.1.2)** (§2.5.2, §2.5.5) | `ui/start` → `app/App.tsx` |
| **Sign in** | **disabled + labelled** | none. No handler, no route, no write. Label: **`Sign in — not in this phase`** | `ui/start` (inert) |
| **Create account** | **disabled + labelled** | none. No handler, no route, no write. Label: **`Create account — not in this phase`** | `ui/start` (inert) |

The three rows are correct under (b) as they stand: (b) changes **what the Play path persists**, not which option is live or what the two disabled entries may do. Play therefore keeps the one live edge §2.2 records (`Start` → `Boot`), its copy states the persistence truth — **revised 2026-11-05: pure "the session is not saved" is over-broad under O-2, because the rank *is* saved; the binding meaning is §2.5.5's and the final string is `## Deferred` item 14's** (§2.5.5) — and the account rows are untouched — (b) is not an account path (`AGENTS.md` §5, §1.3).

In code terms the live half is one screen change and one store field, and the disabled half is contractually inert:

```ts
// ui/start/start-store.ts — UI-only state; no sim, no storage, no services
type StartScreen = 'start' | 'boot';       // N-1 and N0, nothing else
interface StartStore {
  screen: StartScreen;                     // seeded 'start'
  history: StartScreen[];                  // a stack, so Back is always defined (§2.3)
  play(): void;                            // 'start' → 'boot'; the ONLY live edge
  back(): void;                            // 'boot' → 'start'; 'start' has no back (§2.3)
}
```

There is deliberately **no `signIn()` and no `createAccount()`** on this store, and no `'signIn' | 'createAccount'` member in `StartScreen`. The absence is the enforcement: an implementer cannot wire a disabled entry without first adding a type member, which is a design change rather than an oversight. A disabled `<button>` raises no click event, so nothing routes even if a stray handler were somehow attached.

#### 2.5.2 The "guest play (no saved)" wording, resolved — decision **(b)**, revised 2026-10-30, concretised 2026-11-05 (O-2)

**This section was revised on 2026-10-30 and its decision reversed. The reversal is recorded here in full because a reader who learned the earlier position must be able to see that it changed and why.**

**The owner's instruction, verbatim:** *"Actually (b): guest saves nothing — design the session-only mode."*

**The later owner decision, quoted verbatim for provenance (2026-11-05).** Owner decision **O-2** (coordinator-clarified, owner-ratified): *"guest data are only keep when it converts to an account after it ends the session"* and *"the rank can be keep, the rank board"*. **"Account" here is the one local profile** — `12` §3.2's `"local"` key — **not an account system**: `12` §12.3's no-accounts position and the init brief §20 ceiling stand untouched, and nothing below re-opens decision (a).

**What the earlier revision of this section said, quoted so the change is auditable.** This section previously carried the heading *"The "guest play (no saved)" wording, resolved — decision (a), not (b)"*, and its decision paragraph read: *"**Decision: (a). Play is the existing local profile, persisted, and the owner's "guest play" is satisfied in the sense of "no account needed" — not in the sense of "nothing is saved".**"* It then argued against (b) under the sub-heading *"**Why not (b), and what (b) would cost.**"* **The heading and the decision sentence were the opposite of the owner's instruction, and this document was the only place in the design set that recorded a guest-play decision at all** — so a reader had no way to see the instruction, and a worker implementing `N-1` from `08` built (a) while *conforming to the spec*. That is the staleness class `07-ARCHITECTURE-REVIEW.md` §3a calls **T-e** — a voided statement with no tombstone — and this note is the tombstone.

**Decision: (b). Play is a session-only mode that saves nothing.** Concretely, and scoped to what this document owns:

> **Revision note (2026-11-05, owner decision O-2).** Decision (b) **stands in essence** — the owner's own words on 2026-11-05 reaffirm the guest shape (*"guest data are only keep when it converts to an account after it ends the session"*). The decision sentence's *"saves nothing"* is, **in its letter, over-broad as of that date, and O-2 itself narrows it**: a guest run **does** persist one thing unprompted — the **personal rank** (`12` §2.9's D8 lane, the `05` §17 local rank, cited there not restated) — and it **can** persist its account half **on the player's request**, through the results-step conversion `12` §8.1 now carries as **T6**. The **binding meaning** every guest-surface claim in this document must carry, from this date: **an unconverted guest run credits no Essence, unlocks, meta-upgrade levels, statistics or stage completions; its rank is kept; and its account half is kept only if the player says so at that run's results step** (`12` §8.1.2). The scope discipline below is untouched: (b) is still not an account system, and this document still alters no `12` rule — `12`'s side of this hand-off landed on `12`'s side, and 08 only points at it.

- **Play enters the same flow it entered before, but the run is not persisted.** `Start` → `Boot` → `N1 MainMenu`, one local profile, no account, no second profile — the entry path is unchanged, and §2.5.1's table still describes it correctly. What changes is the **persistence outcome**, and it is not this document's to design: under (b) a durable write that `12-save.md` §8.1 owns must be suppressed, and that is a `12` amendment (§2.5.5). *(Revision note, 2026-11-05, O-2: that amendment has landed — `12` §8.1's T1 row now carries the account-half suppression and §8.1.2 states the semantics. "The run is not persisted" stands for the **account** lanes exactly as this bullet lists them; the rank lane is the named exception (§2.5.2's revision note above), the conversion (T6) is the player-triggered path back, and "never resumable" is untouched — `12` §8.1.2 restates that a conversion folds the frozen in-memory `RunResult` and never restores a saved run.)*
- **"Guest" therefore means "nothing is saved", and the UI must say so.** The start screen **does** tell the player that guest play saves nothing. This is the exact inversion of the earlier revision's rule: the old text required Play's helper text to be true *under (a)*; under (b) the same sentence — `No account needed — progress is saved on this device` — would be **false**, so it is withdrawn (§2.5.5).
  - *Revision note (2026-11-05, O-2): the shape of this rule stands — **the UI must state the persistence truth** — but its content moved: **"nothing is saved" is now itself false**, because the rank lane is. The binding meaning the UI must carry is O-2's triad in §2.5.2's revision note above (account half: only on conversion; rank: always kept; run: never resumable). The withdrawn sentence remains withdrawn — under O-2 it is still false, since conversion is opt-in per run, not the default — and the rule it enforced, that no implementer may ship a sentence that overstates what a guest session keeps, now binds in **both** directions: no sentence may claim progress is saved by default, and no sentence may claim the rank is not kept.*
- **This document alters no `12` rule and adds no persistence rule of its own** (§15). It states the interface half — what the player is told and what the results screen may claim — and names the hand-off that makes it true. *(2026-11-05: the hand-off's `12` half landed — §8.1/§8.1.2/§9.4 — and this document's half is this revision; the rule itself is unchanged and still true: `08` cites `12`, it does not edit it.)*

**The analysis that argued against (b) is kept, because it is still correct — it is now the *cost* of the decision, not a reason to reject it.** The earlier revision reasoned that (b) *"is a **new feature, not a UI decision**"*. That remains true, and it is precisely why (b) needs work in documents this one does not own:

- It requires suppressing or branching a **save trigger** that `12` owns. `12` §8.1 states the trigger list is complete and says "and no others", so a save-skipping mode is an amendment to `12-save.md` §8, not something `08` can express by omitting a call. `12` §2.4 (D4) and §2.3 record the consequence: statistics, unlocks and Essence are precisely what T1 writes.[^u1-t5]
- It touches `SaveBoundary` (`10-modules.md` §11, `12` §12.1) and the L6 composition root, which are outside this document's ownership.
- It needs an answer to a question this document does **not** answer: **may a guest session's unlocks and Essence be discarded at exit, and is that acceptable to a player who just beat the Guardian?** `12` §9.4 draws an explicit acceptable-versus-unacceptable-loss line, and "the whole run's progress" sits on the unacceptable side of it. **That question is the discard policy, it is `12`'s to answer, and it is unanswered today** — it is tracked as **`Q-9` in `docs/design/OPEN-QUESTIONS.md`** (§2.5.5). *(**Answered 2026-11-05** — the bolded "unanswered today" is voided by the owner's answer: **Q-9 is CLOSED**, the owner accepted the discard against `12` §9.4's loss line, and `12` §9.4 now carries it as its **fourth acceptable-loss bullet**, narrowed by O-2: the discard covers the **never-banked account half only** — the rank lane is written at every guest settle and survives (`12` §8.1.2). The acceptability argument this bullet made is exactly what the owner weighed and accepted.)*

[^u1-t5]: Measured 2026-10-30: `12` §8.1's trigger table then listed **five** triggers (T1–T5), where the earlier revision of this section cited four. *(Corrected 2026-11-05: `12` §8.1 now lists **six** (T1–**T6**) — owner decision O-2 added T6, convert-at-run-end; `12` carries its own dated revision note for the count change, and this footnote keeps the five-trigger reading as history only. The count remains irrelevant to the argument, which stands and now reads sharper: (b) never had a per-table-row expression — the suppression is `12` §8.1's T1 account-half rule, the guest settle's rank-only write is §8.1.1's T5-alone case, and the conversion call site is the T6 row. A sixth trigger existing does not make the table editable from `08`.)* It is recorded here because this document previously cited the count and could drift silently.

**Scope discipline — what (b) is not.** Per `AGENTS.md` §5, the owner's words are a licence for exactly what was asked and no more. (b) is **not** an account system, **not** an authentication path, **not** a second profile, and **not** a session-scoped save cache; §1.3's four prohibitions stand unchanged and the two account entries stay visibly disabled and labelled (§2.4). Read with §2.5.5, (b) is **a UI messaging change plus a hand-off to `12`**, and no worker may build more than that from this document. *(2026-11-05, O-2: the hand-off has landed from `12`'s side — §8.1, §8.1.2, §9.4 — and this document's half is this revision. The prohibitions stand **verbatim**: **O-2 adds no account concept** — its "account" is the one local profile, `12` §3.2's `"local"` key, and `12` §12.3's no-accounts position and brief §20 are untouched — and the conversion is one results-step action on the existing single profile, not a capability nobody asked for.)*

#### 2.5.3 What "load error" now means, and why the ordering is safe

`N-1` runs **before content load**, and this change makes the ordering deliberate rather than incidental. The consequence, stated explicitly:

- **Content load is still exactly as late as it was.** Entering `Boot` is what starts (or resumes waiting on) the content registry build; the start screen itself reads **no** content — no creature record, no icon, no upgrade def, no region name. Its three options are static copy. There is nothing on `N-1` that could fail validation, so nothing on `N-1` can be blocked by a content failure — which is what makes it safe to render *before* the thing that can fail.
- **A load failure is still a labelled failure panel with Retry, not a dead end.** `Boot`'s existing behaviour is unchanged: on failure it stays on screen, names the failure, and offers Retry (§2.3). The only new fact is that the player has already pressed Play to get there, so the panel reads as *"the game could not start"* rather than as a silent hang on launch. That is a strictly better error experience, not a changed contract: `11-content-schemas.md` §8.3's production rule — fail closed, show the error, do not start a run — is satisfied identically in both orderings.
- **The window in which a failure can occur is unchanged.** Because `N-1` loads nothing, the set of inputs that can make content validation fail is the same set as before. The start screen adds no new failure mode and no new loader.
- **Back is defined from the failure panel.** `Boot` → `Start` is an edge (§2.2), so a player who lands on the failure panel can return to the start screen and read the options again. This is what keeps §2.3's no-dead-ends rule true for the pair: `Boot` always has two exits (Retry, and Back to `Start`), and `Start` always has Play.

#### 2.5.4 What the start screen explicitly does not do

- **It does not create, choose, or name a profile.** There is one local profile (`12` §3.2) and the screen has no concept of which one to load.
- **It does not gate, delay, or replace `Boot`'s content wait.** Play is a transition, not a load; the registry work begins on entry to `Boot` exactly as it does today.
- **It does not touch `services/save` directly.** It neither reads nor writes the durable record, and it adds no `12` §8.1 trigger — a screen that appears before any run cannot; **T6 hangs off the results screen (`N12`, §8.4), never off `Start`** (`12` §8.1.2). What (b) does to persistence happens on the **run path below this screen** (the account-half suppression and the results-step conversion call `12` §8.1/§8.1.2 now specify — landed 2026-11-05, §2.5.5); the start screen itself still writes nothing, and its only (b)-related job is to say so truthfully — truthfully, under O-2, means carrying the rank exception (§2.5.5's meaning).
- **It does not persist the choice, and it does not need the hub's stack.** Which `StartScreen` is showing is UI-only Zustand state in `ui/start/start-store.ts` (§3.1a), discarded on reload; a reload returns to `Start`, which is the root. (§3.1's `history` stack is the **hub's** Back chain, not this one.)

#### 2.5.5 What (b) requires of the UI, and the hand-off it depends on

**This subsection is the *only* place this document states (b)'s interface consequences, and it deliberately stops at the interface boundary.** The persistence design is `12`'s; what follows is what the player sees.

**The one claim the start screen makes, under (b) as concretised by O-2.** Play's helper text is **withdrawn and replaced**: the sentence `No account needed — progress is saved on this device` was true under (a) and is **false** under (b) — and remains false under (b)+O-2, since the rank is kept but progress is not — so it must not ship.

> **Revision note (2026-11-05, owner decision O-2).** This paragraph previously bound the replacement's meaning to *"a guest session, and everything earned in it, is **not saved**"* — **voided as over-broad by O-2: everything except the rank**. The **binding meaning** now, in the order the player needs it: **(i)** no account needed; **(ii)** nothing a guest run earns is added to the profile **unless the player keeps that run at its results step** (`12` §8.1's T6); **(iii)** the character's **rank is kept on this device regardless** (`12` §8.1.2; the rank's nature is `05` §17, cited not restated). **RATIFIED by the owner, 2026-11-05 — verbatim as drafted** (`## Deferred` item 14 records the ratification; final-string authority was exercised there): **C1** `No account needed — a run is kept only if you choose "Keep progress?" at its end; your character's rank is always kept on this device` — the start-screen helper text — and its short variant **C2** `No account needed — runs are kept only if you keep them. Rank is always kept.` (which rendering carries C1 and which C2 is a layout call; the arrangement stays open at item 14). *(Voided 2026-11-05, quoted for the audit trail: "Drafted for owner ratification — these strings bind nothing until ratified … Until a string is ratified … the wording awaits the owner.")* The **prohibitions are not lifted by ratification and still bind**: **no implementer may reuse the withdrawn sentence, and no implementer may ship a bare "saves nothing"/"nothing is saved" claim** — both are false under O-2, and either would be `AGENTS.md` §5 fake functionality in the honesty sense §2.4 defines. The constraint that binds remains the *meaning*, not the wording; the wording is now the owner's answer, and the meaning still governs it.

**§8.4's persistence messaging differs on the results screen, and this is the second interface consequence.** §8.4 step 3 currently reads: *"the durable balance updates from the settle write … the actions **wait briefly** (a labelled "Saving…" chip) rather than showing an uncommitted balance — the screen never displays a number it cannot stand behind."* Under (b) the account half is not written on a guest run, so on that path:

> **Revision note (2026-11-05, owner decision O-2).** This paragraph previously read *"Under (b) there is **no settle write for a guest session**"* — that sentence is **voided as written and narrowed, not reversed, by O-2**: a guest run **does** settle, and its settle writes the **rank lane only** (`12` §8.1.2, riding §8.1.1's T5-alone case). What does not exist on the **unconverted** path is the **account-half** write — and every rule below is an **account-lane** rule, so each survives, re-anchored to the account half. A conversion the player accepts is the one case where a guest run produces a real account write, and its acknowledgement does arrive — `12` §8.1.2 makes the T6 commit a converted run's only `RunResultCommitted` — so the chip and balance-update machinery is *legal* while a conversion is in flight. The line for all rules: **account-side claims follow the conversion; rank-side truth is that it was written.**

- the **"Saving…" chip must not appear against any account-side lane** — waiting on an acknowledgement that will never arrive is `AGENTS.md` §5's fake functionality, and a chip that renders while nothing is written is the precise defect that rule names; *(O-2 addition: the chip **may** render while a conversion the player accepted is in flight — that acknowledgement arrives, on the T6 commit — and must then clear to the committed balance exactly as §8.4 step 3 describes on the profile path;)*
- the **Unlock reveal (§8.4 step 4) must not present an unlock as banked unless and until the player converts the run** — bankedness for a guest run arrives only with the conversion's commit (`12` §8.1's T6; the `CreatureUnlocked` reading of `## Deferred` item 1 — "what the settle actually wrote" — then resolves at that commit, not at the guest settle). The card may still be shown — the `RunResult` carries `unlocksEarned` regardless — but the screen **must** carry the guest-not-kept message beside it, and must not render the durable-balance update §8.4 step 3 describes on the unconverted path;
- §2.3's no-dead-ends rule is **unaffected**: `RunResults` → Main Menu still waits on nothing, and the *shorter* path is strictly simpler. The **Keep progress?** action adds no dead end either — declining or ignoring it leaves both original exits live (`12` §8.1.2: declining ends that run's convertibility; nothing waits on it).

**The two claims the results screen makes on the guest path (added 2026-11-05, owner decision O-2).** (1) A **rank-persisted notice**: the screen must **not** carry a bare "nothing was saved" line — that claim is now false — and instead states, beside the run's own result readout, that the rank was kept; **draft C3, RATIFIED verbatim by the owner 2026-11-05** (`## Deferred` item 14 records the ratification): `Your character's rank was kept on this device.` (2) An **unbanked notice beside the reveal**, replacing the pre-O-2 blanket not-saved message: **draft C4, RATIFIED 2026-11-05** `Unlocks and Essence from this run are kept only if you choose Keep progress.` Both are plain one-line notices in §7.5's class (a line, not a modal). *(Revised 2026-11-05: this paragraph previously closed "and both await the owner" — voided by the same ratification; the §7.5-class shape requirement is unchanged.)* The **convert action itself** — one-shot, current run only — is §8.4 step 5.

**What this document does not decide, and handed off.** The discard policy, the suppressed trigger, and the `SaveBoundary` change are `12`'s — **and as of 2026-11-05 the `12`-owned half of this hand-off has landed** (owner decision O-2; `12` §8.1, §8.1.2, §9.4; `12` records it on its side as hand-off **H-12.d**). The hand-off, precisely, with its closing state:

| # | Depends on | Owning document | Status |
|---|---|---|---|
| H1 | A `12-save.md` **§8 amendment** that suppresses the settle trigger for a guest session | `12-save.md` (owner) | **ANSWERED 2026-11-05** — `12` §8.1: the T1 row carries the account-half suppression and the trigger table gained **T6**; §8.1.2 states the guest settle's rank-only write as §8.1.1's T5-alone case. Prior state, kept verbatim: *"**Not dispatched**"* |
| H2 | A **`SaveBoundary` change** (`10-modules.md` §11, `12` §12.1) so the L6 composition root can select the non-persisting path | `12` + `10` | **ANSWERED from `12`'s side 2026-11-05; open on `10`'s** — `12` §8.1.2 settles the persistence half (T6 rides the same account-half write shape, same store, same single-writer queue — `12` §8.4, R-18.8); **the boundary method's name and signature remain `10` §11's to declare** (`12` §12.1's ownership rule: `10` wins, consumers conform — 08 states this, decides nothing). Prior state, kept verbatim: *"**Not dispatched**"* |
| H3 | The **discard policy**: may a guest session's Essence, unlocks (`R-15.7`) and statistics be discarded at exit, against `12` §9.4's loss line? | `12` | **ANSWERED 2026-11-05** — **Q-9 CLOSED**; the owner accepted the discard against the loss line and `12` §9.4 carries it as its **fourth acceptable-loss bullet**, narrowed by O-2 to the never-banked **account half** (the rank lane is written at settle and survives, `12` §8.1.2). Prior state, kept verbatim: *"**Unanswered**"* |

**The two `08` statements that depended on this hand-off, so they could be found and corrected in one pass:** *(2026-11-05: the pass is this revision — the `12` amendment landed, and both statements are corrected in place.)*

- **§2.5.5 (this subsection)** — Play's helper text and §8.4's "Saving…" chip / durable-balance behaviour, i.e. the interface half. The promised correction is made: the **actual trigger** is now named — **T6, convert at run end (`12` §8.1's table), plus the guest settle's T5-only rank write (`12` §8.1.2)** — and the `SaveBoundary` "actual shape" is recorded as **not yet declared, and `10` §11's to declare** (H2 above).
- **`## Deferred` item 13** — the deferred entry that records (b) and the H1–H3 hand-off. It is the second dependent statement, and it carries its own dated closing note.

**Tracked as `Q-9` in `docs/design/OPEN-QUESTIONS.md` — CLOSED 2026-11-05.** The quoted dependency sentence (*"`08:1170` states the seam precisely … **Not yet dispatched.**"*) and the status *"OPEN — owner's answer (b) received, not yet dispatched."* are preserved **verbatim in Q-9's tombstone**; the `08:1170` bare line number inside that quotation is Q-9's own stale positional cite, quoted as written — this document's surviving cites are by section, per the standing lesson. *(Two honest corrections: this paragraph's claim that Q-9's `[DEFAULT — …]` field "still carries the older (a) default" was itself stale when made — (b) was the default in force there — and Q-9's tombstone now declares the recorded default **no longer in force** either way, because the owner's answer supersedes it.)* **What still gates a build, restated 2026-11-05:** the guest path is now fully specified on the persistence side and may be **designed against** `12` §8.1/§8.1.2; what remains before it can be **wired** is `10` §11's declaration of the `SaveBoundary` method (H2's remaining half) — inventing a boundary method is not open to an implementer (`12` §12.1) — and until the owning milestone implements it, the shipped behaviour is still the single persisted profile §2.5.4 describes (`AGENTS.md` §5: no phase early).

---

## 3. Application shell and routing

### 3.1 Composition and the routing decision

**Decision: a two-route shell at `app/routes` (hub route, run route) with a Zustand-driven screen stack for the hub's sub-screens.** One-line justification: the module map already fixes exactly two top-level routes (`10-modules.md` §3.1 `app/routes/` — "hub route, run route"; §7.10 adds a screen by a single line in `app/routes/index.tsx`), and a full router dependency is not needed for a linear hub — so the *route* granularity is fixed by the module map and the *sub-screen* navigation is plain Zustand state, which keeps the hub testable without a router and adds no dependency the MVP scope did not ask for.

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

### 3.1a Pre-route screens: where `Start` (N-1) and `Boot` (N0) live

`Start` and `Boot` both sit **outside the router**, and this is what keeps §3.1's decision literally unchanged by §2.5's feature. The tree:

```
app/App.tsx                 providers
  └─ ui/start  (N-1)        screen === 'start'  → the three-option entry screen (§2.5)
  └─ App shell (N0)         screen === 'boot'   → content-load gate; on success mounts RouterProvider
       └─ app/routes/       hub route  |  run route      ← still exactly two routes (§3.1)
            └─ ui/hub (N1…N7)         the hub screen stack (§3.1)
```

- **`app/routes` gains no route.** The route granularity is still the two-route shell `10-modules.md` §3.1 fixes; `N-1` and `N0` are pre-route screens, and the hub screen stack is unchanged. Adding the start screen does **not** violate the decision §3.1 records, because the decision is about route granularity, not about how many full-screen components exist.
- **`ui/start` is a sibling of `ui/hub`, not a `HubScreen`.** §3.1's store union (`screen: 'mainMenu' | … | 'settings'`) is the **hub's** stack and is left exactly as it is; the start/store boundary is `ui/start/start-store.ts` (§2.5.1). A `'signIn'` or `'createAccount'` member must never be added to either union — neither screen exists.
- **`ui/start` sits at L5 `ui` and imports nothing below `services`.** It reads no sim, no save, no content: its three options are static copy plus one screen transition (§2.5.3). The composition is `app/App.tsx` (L6) reading `ui/start`'s screen state to decide whether to mount the route shell — the same downward direction as any other `app` → `ui` render, not an upward import.

### 3.2 Where the 3D canvas lives, and its lifetime

- **The run canvas is mounted once per run**, inside `app/run` (`RunRoute`), and **stays mounted for the whole run**. `LevelUpOverlay`, `PauseMenu`, `SettingsOverlay`, `RunResults` and `PerfOverlay` all render as React overlays **over the live canvas**; none of them unmounts it. Unmounting the canvas on every level-up would destroy and rebuild the WebGL context and the pooled `InstancedMesh` buffers — a hitch the perf budget does not have room for (`13-performance.md` §4.3 rebuilds the *sim* grid per tick, but the render instance buffers are preallocated once, §5.4).
- **The canvas unmounts exactly once per run**: when the run route is left for the hub (from `RunResults` → Main Menu, or `PauseMenu` → Exit → `RunResults` → Main Menu). Pools and the GL context are disposed at that point; the next run builds a fresh sim and a fresh canvas.
- **Character preview is a separate, hub-scoped canvas.** `CharacterSelect` renders its model preview in its own small R3F `<Canvas>` scoped to that screen; it uses the shared actor renderer but reads no sim (there is no sim in the hub). It does not share the run canvas.
- **No WebGL context is created before the player has chosen.** `Start` (N-1) and `Boot` (N0) both render **without a `<Canvas>`**: the start screen is HTML only (§2.5.1), and `Boot`'s load gate is a status/failure panel, not a scene — a canvas mounted solely to show a spinner would allocate a GL context the safe-start window may never use, and on a load failure it would be allocated and torn down for nothing. **The first WebGL context in the app's life is created by the screen the player actually asked for** — the hub's `CharacterSelect` preview canvas on the first visit, or the run canvas on `Run` mount — and it is created **after** a deliberate player action (Play, then a selection), never on launch. The `PerfOverlay` (`N13`) is dev-gated and likewise does not create one.
- **The run route is the only place the sim exists.** The hub has no `Sim`, no `SimLoop`, and holds no run state. This is why navigating to a menu is safe (§3.3).

### 3.3 What happens to an in-progress run when the player navigates to a menu

Three distinct cases, all explicit:

| Navigation | Run state | Mechanism |
|---|---|---|
| `Run` → `PauseMenu` → `SettingsOverlay` → Back | **preserved, frozen** | session stays `PAUSED` (R-14.9); the panel is a modal over the same canvas; nothing is torn down |
| `Run` → `PauseMenu` → Resume | **preserved, resumes** | accumulator cleared to 0 (`R-14.9`, `R-18.9`), so paused time is never banked |
| `Run` → (`Esc`) → `PauseMenu` → **Exit run** → `RunResults` → Main Menu | **settled and discarded** | outcome `abandoned` (`R-1.11`'s abandonment clause (c)) → the single settle transaction (`R-18.8`) banks the run Essence and stats — killed-essence already banked is kept (`R-15.10`) and only the unearned completion bonus is forfeited (`05-progression-meta.md` §6.1); then the canvas unmounts |

**There is no "navigate to a hub menu mid-run" path other than Exit.** From inside a run the only hub-facing exit is `PauseMenu → Exit run`, and it always goes through `RunResults` (so the settle happens and the player sees what they earned). The run timer only advances in `RUN_ACTIVE`/`BOSS_INTRO` (R-1.15), so a paused run loses no run time.

### 3.4 The write path: `RunUiBridge` (commands down)

Since `ui/**` may not import `sim/**` (IR-5), the UI cannot call the sim. The assembly layer (`app/run`) constructs a bridge and injects it into the UI store; the UI holds only this interface:

```ts
// app/run/run-ui-bridge.ts — designed here; the sink is provided by app/run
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
}
```

`RunUiBridge` is the only UI→sim channel and it is a **command** surface (no reads, no state exposure). The read channel is the projection (§1.1). The bridge is what makes pause/resume and level-up selection possible without the UI touching sim state — `commands down, events up` (`10-modules.md` IR-12). The sim-side intake that receives these commands is **not** part of `02-simulation.md` §2.1's public surface (`createSim`, `stepSimulation`); that absence is flagged in `## Deferred`.

---

## 4. Main menu and the meta screens

All five hub screens are full-screen, live in `ui/hub`, read durable state through `services/save`, and never touch a sim.

### 4.1 `MainMenu` (N1)

**Entry condition changed by §2.5:** `MainMenu` is now reached only from `Boot` (N0), which is itself reached only by choosing **Play** on `Start` (N-1). The three-option entry screen therefore sits *upstream* of this screen, not inside it. `MainMenu` is **not** the app root any more — `Start` is — and it does not restate the account entries: those belong to `N-1` alone and appear nowhere else (§2.5.4). Everything below is otherwise unchanged.

| Region | Content | Interaction | Source |
|---|---|---|---|
| Title / identity | game name, original-IP wordmark | none | static |
| Primary action | **Play** | → `CharacterSelect` | — |
| Meta row | **Creature Collection**, **Upgrade Laboratory**, **Statistics**, **Settings** | one button each → its screen | — |
| Currency chip | current **Essence** balance | read-only | durable balance (`R-15.1` tracks `totalEssenceEarned`; the balance is the save's Essence field, `05` §8) |
| Build footer | `CONTENT_VERSION` string | read-only | `R-16.8` |

No **Achievements** entry: achievements are out of MVP (`05-progression-meta.md` §12). No account or "store" affordance (init brief §9: no pay-to-win; `R-15.11`) — and no sign-in or create-account entry either: the two disabled account controls live on `N-1` and are **not duplicated here**, because a second copy would be a second surface to keep labelled and would misleadingly suggest the main menu is where accounts belong. Init brief §12.1's main-menu list is unchanged by §2.5.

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
| Effect capped *(orthogonal to the three)* | the level is buyable but this stat's meta contribution would exceed `META_STAT_MULT_CAP` (R-15.9) | **enabled** | "Effect capped" badge (`05-progression-meta.md` `§Deferred` `Q-5.F` default) |
| Locked | *(no prerequisites exist in MVP — `05` §9.4)* | never occurs | — |

No prerequisites exist between the five upgrades in MVP (`05` §9.4), so there is no locked state. A purchase is **hub-only** (`R-18.15`): the Purchases button refuses to appear mid-run because the laboratory screen is unreachable from `Run`. On a valid purchase `services/save/meta` deducts the cost, increments the level, persists once (`R-18.8`), and the row re-renders from the new durable state. `MetaUpgradePurchased` is a **declared lane-D catalogue event** (`02` §8.2; emitted by the L3 `SaveService` on commit completion, carrying **no `tick`** — `02` §8.1.1), so the UI may subscribe to it to re-render the row on commit. It reads the new level and balance from the durable state, never from the event's own payload, which is a commit notification rather than a source of truth for display (`02` §8.1.1).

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
| **Difficulty** | `Easy` / `Normal` / `Hard` | R-11.5 (`DIFFICULTY_SETTING_MULT_EASY` / `_NORMAL` / `_HARD`); a run-start setting (§11.4) |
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
| H13 | **Status/effect chips** | active status kinds on the player with stack counts | events `StatusApplied { kind, stacks }` / `StatusExpired { kind }` (`02` §8.2) feeding a **UI-side status reducer** (see §6.2 note) | event | under the health bar | hidden when the player carries no status instances |

Notes constraining specific rows:

- H1/H2/H8 read the **projection**, so a potion-fast HP change between heartbeats shows at the next edge or heartbeat — the UI is *not* a per-frame truth display, by design. This is a deliberate latency floor; the elements that must feel instantaneous (damage numbers, hit flashes) are event-driven and live in the render layer (§9).
- H2's fill is `xp / xpToNext` using the integer table (`R-9.5`, `R-16.6`); the UI does no `Math.pow`.
- H6's radial sweep uses `cooldownLeft / cooldownMax` for the **interval/cooldown** of that ability (`R-5.3`); cooldowns persist across pause and transitions (`R-5.17`), and the projection carries them, so the sweep is correct on resume.
- H3, H7, H8 use `R-1.15`, `R-5.15`, and the run ledger (`R-15.4`) respectively; the HUD never reads the ledger directly — `essenceRunTotal` is the projection's mirror of it.
- **H13 has no projection field and no cumulative counter to read.** `UiState` declares no status field, and `StatusExpired` (`02` §8.2) carries `kind` but **not** the number of stacks that expired, while `03` §9 (Status effects) permits several live instances of one kind on the same entity. The chip set is therefore a **UI-side status reducer** over `StatusApplied`/`StatusExpired` filtered to `targetHandle === player`, keeping a per-kind instance count rather than summing `stacks` on apply; a chip is removed when its last instance expires. It is seeded empty at `Run` mount and is UI-only Zustand state. The count is a **display** of what the events said, never a recomputation of the stacking rule (`R-8.3`), and the chip is never the source of truth for gameplay — the sim owns statuses. Making the projection carry the live status set would be a `02` §9.2 amendment (see `## Deferred` item 11); this document does not invent one.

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
| Buttons | **Resume**, **Settings**, **Exit run** | — | Resume clears the accumulator (`R-14.9`, `R-18.9`) **and is the fresh user gesture that re-locks the pointer** (§10.3); it is a real activation, never a synthesised click |
| **Current build inspector** | the player's actives (slot, ability, level, evolution state), passives, attributes | projection `activeAbilities[]` (declared, `02` §9.2) **plus a UI-side build reducer** fed by the `UpgradeApplied` and `AbilityEvolved` events (`02` §8.2) | read-only list; no reordering in MVP |
| **In-pause statistics panel** | current run's live counters | projection `level`, `xp`, `runTimeS`, `essenceRunTotal`, `regionIndex` (all declared) **plus a UI-side run-stat reducer** fed by `EntityDied`, `DamageDealt` and `WaveStarted`/`WaveCompleted` (`02` §8.2) for kills, damage dealt/taken and wave | the same counters that seed the `RunResult` (`R-15.4`) |

The build inspector is a **read-only** view of the current build — the player cannot drop or reorder abilities here (nothing in the rulebook grants it; adding it would be scope creep). It does not read `sim`; it renders the projection's `activeAbilities[]` and a **UI-side build reducer** that accumulates `UpgradeApplied` and `AbilityEvolved` into the passives/attributes/evolution lists. `UiState` carries **no** "build summary" field and this document does not ask `02` for one; the reducer is the legal workaround because those two events carry the category, the new level and the evolution output, which is the whole of what the inspector displays. The reducer is UI-only Zustand state, reset at each run (`Run` mount), so it never duplicates sim truth beyond the events it has seen.

The in-pause counters use the same pattern and for the same reason: `UiState` declares **no** kills, damage, or wave field, so the panel's kills / damage dealt / damage taken / wave values come from a **UI-side run-stat reducer** subscribed to `EntityDied`, `DamageDealt` and the wave events. The projection supplies only the counters it actually declares. Both reducers are UI-only, reset at `Run` mount, and read nothing from `sim`. **If the sim would rather own these counters, the amendment belongs to `02` §9.2** (see `## Deferred` item 11) — this document does not invent a field.

**Exit run** requires a **confirm step** ("Abandon this run? Essence earned is kept.") because it is destructive-ish; on confirm it calls `bridge.abandonRun()` → `RUN_RESULTS` with outcome `abandoned` (`R-1.11`'s abandonment clause (c)). There is no "Quit to desktop" mid-run beyond this path.

### 8.2 Relationship to the pause matrix (`02` §6)

- Only `RUN_ACTIVE` and `BOSS_INTRO` may request `PAUSED` (`02` §6 legal transitions); `Esc` during `LEVEL_UP` is inert (§7.4), during `RUN_RESULTS` is inert, and during `PAUSED` it is the **Resume** action.
- The pause never advances the run timer (`R-1.15`), cooldowns (`R-5.17`), or the accumulator (`R-18.9`) — the UI simply stops driving the loop; the frozen projection behind the menu shows the paused values.
- `Services` that are not gameplay (settings persistence, audio) remain live while paused, which is why Settings works inside the pause (§11).

### 8.3 `RunResults` (N12)

Reached when the session enters `RUN_RESULTS` — player death (`R-7.8`) or final-boss victory (`R-1.11`'s victory clause (a)) — or via `PauseMenu → Exit run` (abandoned, `R-1.11`'s abandonment clause (c)). It is a full-screen overlay over the frozen run. Its trigger is the `RunEnded` lane-S event (`02` §8.2), which carries `outcome`, `runTimeS` and `tick` — **no `RunResult`**; the overlay is fed by the `RunResult` payload (`05` §6) that `RunResultSystem` computes and freezes synchronously inside the tick (`05` §6.4) and that `app/run` reads as a frozen in-memory payload alongside the trigger. It is a read of an already-owned payload, not an event field (`12-save.md` §3.5).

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
3. **Essence reveal** — `essenceBySource` items tick into a total; the durable balance updates from the settle write. `RunResultCommitted` is a **declared lane-D catalogue event** (`02` §8.2; emitted by the L3 `SaveService` after the settle transaction commits, carrying **no `tick`**) and is the correct trigger for the durable-balance update. The *earned* total shown during the reveal is taken from `RunResult.essenceEarned`, which is available before the write resolves; the committed balance is only shown once the event or the settle acknowledgement arrives (`R-18.8`). With reduced motion, the total appears instantly. *(2026-11-05, O-2: on the guest path there is no account-side commit for this step to wait for — the committed balance appears only after the player converts, because `12` §8.1.2 makes the T6 commit the converted run's only `RunResultCommitted`; the §2.5.5 chip rule governs what may render meanwhile.)*
4. **Unlock reveal** — one card per id in `unlocksEarned` (`RunResult`, declared), shown with the creature's silhouette resolving into full colour. The cards render from `RunResult.unlocksEarned`, which is authoritative for what the run earned and is available before any write resolves. `CreatureUnlocked` is a **declared lane-D catalogue event** (`02` §8.2; emitted per unlock as part of settle, carrying **no `tick`**) and is the correct signal for the card's "banked" transition once the write has committed — not a substitute for `unlocksEarned` during the reveal itself. With reduced motion, shown static. *(2026-11-05, O-2: on the guest path the banked transition arrives only with the conversion's commit — `12` §8.1's T6, read with `## Deferred` item 1's rule that `CreatureUnlocked` reports what the settle actually wrote; an unconverted run's cards stay earned-not-kept beside the §2.5.5 notice.)*
5. **Actions** — **Retry** and **Main Menu**; on the guest path a third action is added: **Keep progress?** *(added 2026-11-05, owner decision O-2; label **C5** — `Keep progress?` — **RATIFIED verbatim by the owner 2026-11-05**, recorded at `## Deferred` item 14; it previously read "item 14 keeps final-string authority" — that authority has now been exercised).* Its rules, each cited to `12` §8.1.2 and restated here only as interface constraints: **one-shot, current run only** — the offer lives on this run's results step and ends when the player leaves it; **no surface may offer the conversion of a run older than the most recent** (`12` §8.1.2's soundness condition on the single `lastSettledRunId` guard — a persistence property the screen must not defeat by keeping an old offer around). Accepted, the conversion is a real durable write (T6) and this screen then behaves as the profile path's steps 3–4 — the committed balance and the banked cards arrive with its commit notification. Declined or ignored, no action on this screen waits on it, and at session end the never-banked account half is discarded as an owner-accepted, bounded loss (`12` §9.4's fourth bullet). The §2.5.5 rank-persisted and unbanked notices render beside this action, not inside a modal (§7.5's class).

The reveal is *presentation of data already in `RunResult`*; it never computes Essence or unlocks itself. If the settle write has not yet been acknowledged, the actions **wait briefly** (a labelled "Saving…" chip) rather than showing an uncommitted balance — the screen never displays a number it cannot stand behind. **Under decision (b) — guest play saves nothing — this closing paragraph holds only on a path where a settle write exists**; where it does not, the chip must not render and the actions must not wait on an acknowledgement that will never arrive (§2.5.5). The same applies to step 3's *"the durable balance updates from the settle write"* and to step 4's unlock cards being presented as banked: on the guest path the cards may show what the run earned, but the screen must say it was not saved. *(Revision note, 2026-11-05, O-2: **"guest play saves nothing"** is (b)'s 2026-10-30 shorthand, narrowed by O-2 — see §2.5.2's dated note — and the closing sentence's blanket *"must say it was not saved"* is **voided as over-broad**: the rank **was** written (`12` §8.1.2). What this paragraph now binds is the **account-side line**: no chip and no waiting against an unconverted account lane; chip and waiting legal while an accepted conversion is in flight; the cards' bankedness follows the conversion. The screen says precisely which lanes were not kept (account) beside the one that was (rank) — in §2.5.5's notices, final strings item 14's.)*

### 8.5 Retry semantics

**Retry starts a genuinely new run.** Explicitly:

| Retained | Re-rolled / reset |
|---|---|
| the creature (`creatureId`), mode, difficulty (the run's `SimDeps`) | the **`runSeed`** — a new seed (`R-1.2`), so layout, offers and drops differ |
| nothing else from the sim | all run state: player build, level, XP, Essence-this-run, region/wave, RNG streams (`R-1.2`) |
| the durable save (Essence balance, unlocks, meta levels) | — these persist across Retry as across any run (§4.3) *(2026-11-05, O-2 — guest path: on that path they persist only if **banked**, and banking requires the player's conversion (`12` §8.1's T6); nothing converts silently, so an unconverted guest Retry continues from a profile these lanes never touched. The **rank lane** persists across Retry regardless — written at every guest settle, `12` §8.1.2)* |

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
| Start screen: Play | `Enter` / click | **React UI** (`Start` only) | §2.5.1 |
| Start screen: the two account entries | **unbound** | **none** — disabled controls are not focusable and are not in the tab order, so no key reaches them | §2.4, §2.5.1 |
| Level-up card 1/2/3 | `1` `2` `3` | **React UI** | §7.4 |
| Level-up focus | `Tab` `Shift+Tab` `←` `→` | **React UI** | §7.4 |
| Level-up reroll / banish / skip | `R` / `B` / `S` | **React UI** (only while `LEVEL_UP`) | §7.4 |

The `InputFrame` button bits are fixed by `02` §3.5 — `JUMP=1`, `DASH=2`, `ULTIMATE=4`, `LOCK_ON=8`, `INTERACT=16`. `INTERACT` is declared in the contract but no MVP action consumes it; it is therefore **not bound to any key and not shown in the key list** (§2.4).

### 10.3 Pointer lock and mouse sensitivity

- Clicking the run canvas requests **Pointer Lock**; mouse deltas then drive aim yaw/pitch (`R-4.2` angles; `R-14.7` aims derived from angles, never the reverse). The request requires **transient activation** (a real user gesture) and returns a **promise that can reject** — the UI's staged resume entry below depends on that.
- `Esc` exits pointer lock (browser behaviour) *and* is mapped to Pause; the input service treats the pointer-lock exit as the pause request, so there is one player-visible action. **The pause trigger is the pointer-lock *state change*, never a `keydown` on `Esc` and never an attempt to swallow it.** This is the design that the platform guarantees: the Pointer Lock standard requires that *"A default unlock gesture **must always** be available that will exit pointer lock with the user agent's pointer-lock target"*, and recommends `Esc` as that gesture — so the exit is **not suppressible by the page** (`08` §10.5.1, §10.5.4). The input service observes the specified `pointerlockchange` event and **edge-detects lock→unlock while the session is `RUN_ACTIVE`/`BOSS_INTRO`**, requesting `PAUSED` through the ordinary write path (§3.4, `R-14.9`). It does **not** add an `Esc` `keydown` handler on the capture path, and it does **not** read `document.pointerLockElement` as the trigger — that read is a *confirming* re-read owned by the reconciliation rule below.
- **The guaranteed exit must be distinguished from an exit the user asked for — otherwise the app fights itself.** Three other paths drop the lock while the session is still live: `Tab`/focus loss (§10.7), `visibilitychange → hidden` (`R-14.5`, §10.5.2), and locking being refused or lost in fullscreen (`R-14.11` promises no fullscreen in MVP; recorded in `## Deferred` item 18). Each has a different correct answer, so the reconciliation rule is stated here once and is binding:
  - **Whenever the session leaves `RUN_ACTIVE`/`BOSS_INTRO` — by `R-14.5`'s `visibilitychange → hidden` path or by a user-initiated resume/pause — the input service releases the lock itself with `exitPointerLock()`.** Having the app perform the exit means the resulting state change is unambiguously the app's own action and cannot be misread as a fresh pause request. **That is why the reconciliation rule is an ordering rule rather than a de-duplication rule: a self-issued `exitPointerLock()` and the subsequent `pointerlockchange` both occur *after* the session has already left the live phase, so the edge-detect is gated on the phase and the self-issued event is outside the gate by construction.** No once-flag, suppression window, or generation counter is needed, and none is specified.
  - **Resume re-locks only on a fresh user gesture, never automatically.** The Pointer Lock standard's own note requires it: *"Repeated escapes of pointer lock can signal user agent to not re-lock the pointer without more specific user action"*, so an automatic re-lock is not merely unfriendly, it is **not reliable** — the user agent may suppress it. The gate is also normative in the standard's `requestPointerLock` algorithm, which rejects without **transient activation**. In this game the required gesture is **already specified and needs no new control**: `PauseMenu`'s existing **Resume** button (§8.1) and the `Esc` **alias** `P` (§10.2) are both real user activations. **`Esc`-as-resume is deliberately not the re-lock gesture** — per the standard the `Esc` unlock gesture is the user agent's own and is not reclaimable by the page as a re-lock trigger without more specific user action, whereas a click on Resume is exactly that. So: **Resume-by-click re-locks immediately; Resume-by-`P`** (and any programmatic resume) re-locks on the player's **next canvas click**, which is transient activation and cannot be synthesised.
  - **Any exit that the app did not itself request, while the session is still in a live phase, is the pause request.** That is the `Esc` path, and it is the only one left inside the gate.
- **Mouse sensitivity is exposed** as the `camSensitivity` setting (`R-4.2`), applied to the pointer delta before it becomes `aimYaw`/`aimPitch`. Range and default are the rulebook's (`R-14.11` settings list); the UI presents it as a slider with a live preview, in "degrees" units per `R-2.1`.
- **`unadjustedMovement` (raw deltas) is *not* owned here — it is a hand-off to `01` (`R-4.2`/`R-14.7`).** §1's boundary gives this document *"input mapping consumed by UI"* and expressly not the sim's input contract (`R-14.6`, `02` §3.5); whether the pointer delta feeding `R-4.2`'s sensitivity is **raw or accelerated is a property of the delta itself**, which is the rulebook's, not the UI's. The interface consequence this document *does* own is stated so the boundary is not silently crossed: **raw and accelerated deltas are different input** (the standard: *"the event coordinates will not be affected by the underlying platform behaviors such as mouse acceleration"*), and `requestPointerLock({ unadjustedMovement: true })` **can reject with a `NotSupportedError`** — so **no UI code may fire the request without handling its promise**, and the canvas entry path must both `await` it and carry a **fallback to the platform-default (accelerated) delta** when it rejects. **Asked of the `01` owner, not decided here:** which delta mode `R-4.2`'s `camSensitivity` is specified against, whether the default is raw-with-fallback or platform-default, and whether a rejected `unadjustedMovement` request still leaves a usable lock or requires a retry with no options. Tracked in `## Deferred` item 10, and **no sensitivity default is changed by this line**.
- `invertY` (if shipped) and `camSensitivity` are the only camera feel settings in MVP (init brief §12.6); camera distance/FOV that `13` may expose are read-only diagnostics, not player settings.

### 10.4 Gamepad stance

Per init brief §3.3, gamepad support is **optional and post-desktop**; this document **declares gamepad out of MVP**. The seam is named so it is cheap later:

- `services/input` already produces an `InputFrame` (§10.1); a gamepad backend is a **second producer of the same `InputFrame`** (sample pad → latch), needing **no** change to the sim, the UI, or the projection. That is the whole seam: `InputFrame` is the abstraction, and it already exists (`02` §3.5).
- Rebinding and a controller-config screen are **not** shipped (they would be scope the brief did not ask for). The key map is fixed at the defaults in §10.2. A read-only "Controls" panel in Settings (§11) lists the bindings; it does not rebind. **It also states, as a plain fact rather than a control, that `Esc`'s pointer-lock unlock is the browser's and cannot be unbound or intercepted (§10.5.1)** — a key list that showed `Esc` as an ordinary rebindable binding would be the same false mechanism §10.5.4 records, restated to the player.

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

> **Correction, 2026-10-31 — this subsection previously claimed the opposite.** The heading read *"`Esc` is interceptable; `Ctrl+W` is not — and the design leans on that difference"*, and its first bullet read *"**`Esc` is page-level and interceptable**, so the app's own handler runs and can request `PAUSED` (`R-14.9`). The browser *also* does something (it drops pointer lock), but that something is benign and is itself read as the same player action — which is exactly why §10.3's design is correct."* **That stated mechanism was false**; the Pointer Lock standard requires a default unlock gesture that a page cannot suppress. §10.3's *outcome* was never wrong — the input service keys Pause off the **pointer-lock exit event**, which the standard **guarantees** — so §10.3 is **strengthened, not changed**, and only this subsection's mechanism claim is corrected. The defect class is recorded in §10.5.4.

§10.3 already fixes the `Esc` design and it is **not re-litigated here**: *"`Esc` exits pointer lock (browser behaviour) and is mapped to Pause; the input service treats the pointer-lock exit as the pause request, so there is one player-visible action."* Two facts make that work, and they are the reason the same trick cannot be reused for `Ctrl+W`:

- **`Esc` is *not* interceptable, and the design does not intercept it.** The Pointer Lock standard requires that *"A default unlock gesture must always be available that will exit pointer lock with the user agent's pointer-lock target"* and recommends `Esc` for that gesture, so a page **cannot** pre-empt the unlock. The app cannot usefully `preventDefault()` the `keydown` either: `preventDefault()` suppresses the **page's** default action, and the unlock is the **user agent's** own gesture, not the page's — and a default gesture must remain available regardless. What §10.3 relies on is the **guaranteed consequence**, delivered as the specified `pointerlockchange` event: the lock exit happens whatever the page does, so reading that state change as the pause request is a **platform guarantee, not a convention the app maintains**. That is *why* §10.3's design is correct, and it is **more** robust than the mechanism previously stated here, which had the app's own handler doing the work.
- **`Ctrl+W` and `F5` are not interceptable either**, so there is no handler-side hook to piggyback on there. There is no `beforeunload`-style design here: suppressing a deliberate tab close or reload is hostile to the user, is itself unreliable when the page has never been interacted with, and is **not asked for** by any brief (`AGENTS.md` §5). **The design deliberately declines to trap the user in the tab.**

#### 10.5.2 The accepted loss: a run can die to a stray chord, and what bounds it

**Stated plainly: a `Ctrl+W`, `F5` or `Ctrl+R` mid-run destroys the in-progress run, and nothing in this design prevents that.** It is not a bug to be fixed later; it is the platform's contract with the user, and it is bounded by rules that already exist:

- **`12-save.md` §1.1 (`:21`) is the reason the loss is total rather than partial:** *"Run state is not persisted. Ever."* Positions, health, cooldowns, XP, applied upgrades and the reroll/banish budgets are run-scoped and are written nowhere (`12` §1.1), so a reload cannot restore them and MVP has **no** "resume an in-progress run" feature. A reload returns to `Start` (N-1), which is the app root and is UI-only state (§2.5.4). **This document does not add a resume feature, a run checkpoint, or a `beforeunload` guard** — each would be a `12` §8 / §1.1 change and a scope addition, not a UI decision.
- **The bounded, accepted loss is exactly the in-progress run.** `12` §1.3 states the durability goal — *"A crash mid-run loses at most the in-progress run; it never loses previously banked progression"* — and `12` §9.4 draws the acceptable-versus-unacceptable line. A `Ctrl+W` sits inside that goal: banked Essence, unlocks, meta-upgrade levels and the statistics of `R-15.1` were committed at an earlier run's settle (`12` §8.1 T1) and survive. **What is lost is the run that had not ended**, which is precisely the loss `12` §1.3 already accepts for a crash. This is the design's answer, and it is an acceptance, not a mitigation.
- **`F5` is not a save-loss at all if the run already ended**, and a reload re-enters through `Start` → `Boot` → the existing load pipeline (`12` §7.1) with no special path. There is no reload-specific state to reconcile, because nothing run-scoped was ever written.
- **The mitigation that does exist is `PAUSED` on hide, and it covers the *different* case of leaving the tab alive.** `R-14.5` force-enters `PAUSED` on `visibilitychange → hidden` (from `RUN_ACTIVE`/`BOSS_INTRO`), and `R-18.10` keeps `LEVEL_UP` open rather than pausing it. That path protects an **alt-tab, an OS window switch, or a screen lock** — the tab still exists and the run is still there, frozen, on return. **It does not protect `Ctrl+W`/`F5`**, because those do not merely hide the tab: they tear the document down, and a `visibilitychange` that fires on the way out cannot save state that `12` §1.1 forbids persisting. The distinction is stated so no reader credits the blur path with protection it cannot provide.

#### 10.5.3 What the UI does about it — true copy, and no fake guard

- **No "your run will be lost" dialog, and no unload prompt.** A confirmation on every reload is exactly the fake-looking friction `AGENTS.md` §5 warns about, and it cannot be made reliable.
- **The run does not claim durability it does not have.** `PauseMenu`'s Exit-run confirm already carries the honest line *"Abandon this run? Essence earned is kept."* (§8.1) — and that sentence is **true only because Exit run settles a `RunResult`** (`R-1.11`'s abandonment clause (c), `12` §8.1 T1). A `Ctrl+W` is **not** Exit run: there is no settle, so the run's Essence is **not** kept. The two must not be presented as the same thing, and **no copy anywhere in the UI may suggest that closing or reloading the tab banks the run.** The pause menu's confirm text is scoped to the Exit-run button it belongs to (§8.1) and is not a general promise.
- **The one place the difference is surfaced is the read-only Controls panel (§11.1).** It lists the bindings of §10.2 and adds a single fixed note that browser chords (`Ctrl+W`, `Ctrl+R`/`F5`, `Ctrl+T`, `Ctrl+N`) are outside the game's control and that reloading abandons an in-progress run. That is a statement of fact in a panel that already lists keys — not a new control, not a new screen, and not a settings value.

#### 10.5.4 Defect class: a platform behaviour asserted from memory

**What happened.** §10.5.1 asserted, as a design premise, that *"`Esc` is page-level and interceptable"* and that *"the app's own handler runs and can request `PAUSED`"*. That is a claim about **browser behaviour**, it was written from expectation rather than looked up, and it is **false**: the Pointer Lock standard requires a default unlock gesture that a page cannot suppress (`08` §10.3, §10.5.1). It was caught by a research pass reading the standard, not by review of the design's own logic — because the logic was self-consistent and only the premise was wrong.

**This is a named defect class, and the check that catches it is a lookup, not a proofread.** The class is: **a design statement about platform behaviour, asserted from memory, that no one in the design set can falsify by reading the other design documents.** It is invisible to every existing check this document has — internal consistency, boundary discipline, traceability to `R-*` — because all of those hold. It is caught only by reading the **platform's own specification**, which is what `AGENTS.md` §10.1 now requires and why.

**The interesting half: the design *outcome* survived while the *stated mechanism* was wrong.** §10.3's contract — *"the input service treats the pointer-lock exit as the pause request"* — is **correct and is what the platform guarantees**. Had the wrong mechanism stayed, the outcome would still have shipped and the contradiction would never have surfaced as a bug. It surfaces in the **implementer**: a worker following §10.5.1 literally writes a capture-phase `keydown` handler on `Esc` and a `preventDefault()`, and then has to explain why the pause fires twice, why `preventDefault()` changed nothing about the unlock, and why an overlay sometimes opens behind another. The design text was the only artifact that could have prevented that, and it caused it. **A correct outcome documented with a false mechanism is a defect, because the document is the contract (`AGENTS.md` §5) and the mechanism is what gets implemented.**

**The rules this defect class now carries, stated so they bind future edits to this document:**

1. **A claim about how a browser, engine or protocol behaves is looked up before it is written, and cited to a primary source** — the specification or the vendor's own documentation (`AGENTS.md` §10.1). A remembered behaviour is not evidence, and the feeling of certainty is not evidence either; the higher the confidence, the more expensive the miss, because confident wrong claims are not re-checked.
2. **The citation names the document and the section by URL, and is never a bare line number** (`07` §3a). A design document that cannot say where a platform fact came from cannot be reviewed on it.
3. **A platform answer that contradicts this document is an escalation, not an edit** (`AGENTS.md` §8, §10.1). It is raised with the quoted design line, corrected through the design set's ordinary amendment path, and recorded — which is exactly what §10.5.1's correction block above is.
4. **The mechanism is reviewed, not only the outcome.** A design statement that reaches the right player-visible behaviour by a wrong route is **not** acceptable because the behaviour is right; the mechanism is what an implementer builds, and it is the half that was falsifiable here.
5. **Where the fact belongs to another document, it is a hand-off, not a local edit.** §1's boundary sends `unadjustedMovement` to the `01` owner (§10.3) for the same reason: crossing the boundary to "fix it while here" would put a rulebook fact in a consumer and recreate the divergence `AGENTS.md` §1 exists to prevent.

**Where the corrected mechanism now lives, so this cannot be re-derived from memory:** the pause trigger (pointer-lock *state change*, phase-gated, never a `keydown`) is normative in **§10.3**; the classification of `Esc` as a gesture rather than a reservable chord is normative in **§10.5**'s table; and the raw-delta question is a **hand-off** owned by `01` (`R-4.2`/`R-14.7`), tracked in `## Deferred` item 10. §10.5.1's correction block is a changelog entry and carries no normative weight of its own.

### 10.6 Key repeat: rising edge only, and the layer that enforces it

A held key produces a stream of `keydown` events with `event.repeat === true` (the OS auto-repeat rate is the user's setting; the browser exposes no reliable interval). The two consumers of §10.1 are affected **differently**, and only one of them was already safe:

- **Gameplay keys are already safe, by construction, and nothing is added here.** The `InputFrame` of `R-14.6` (`02` §3.5) carries a `pressed` bitfield that is a **rising edge** — a press is consumed by exactly one tick (`R-18.2`) and is never applied twice. An auto-repeated `keydown` therefore cannot produce a second `JUMP`, `DASH`, `ULTIMATE` or `LOCK_ON` edge. **The sim is not modified for key repeat, and no repeat filter is inserted into `services/input`'s sampling path** — the edge semantics the rulebook already owns are the whole defence.
- **UI hotkeys had no such mechanism, and that is the gap this section closes.** Pause (`Esc`), reroll (`R`), banish (`B`) and skip (`S`) are React `onKeyDown` handlers (§10.2); a raw `onKeyDown` fires on every auto-repeat, so holding `Esc` would toggle pause/resume at the repeat rate, and holding `S` would fire `bridge.skipLevelUp()` repeatedly.

**The policy — rising edge only:**

1. **Every UI key handler ignores `event.repeat`.** A handler whose action is triggered by a key press **returns immediately when `event.repeat === true`**, before any action is taken. Holding a key therefore performs its action **exactly once**, until the key is released and pressed again.
2. **The same applies to the browser's own repeat-free `keydown` aliases:** there is no exception for `Enter` (menu confirm, §10.2), for the level-up digit keys `1`/`2`/`3` (§7.4), or for `Space`-as-confirm on the level-up overlay (§7.4) — a held `Enter` selects one entry, not a burst. `Tab`/`Shift+Tab` focus movement (§7.4) is likewise one step per press: focus must not race through a card row at the auto-repeat rate.
3. **`keyup` is not used as the trigger for anything.** Nothing in the UI acts on key release, so there is no release-path repeat hazard and no state to reconcile if a `keyup` is lost while the window loses focus.
4. **A key held across a phase change does not re-fire.** Because the action fires once per physical press and `pressed` bits are cleared on every state entry (`R-18.2`), holding `Esc` while `LEVEL_UP` opens does not toggle pause behind the overlay: `Esc` is inert there by §7.4's rule and is not a second consumer's handler.
5. **The rule is uniform rather than per-key.** A single **shared guard in the UI's key-dispatch layer** — one helper that all UI `onKeyDown` handlers route through, which drops `event.repeat` events before dispatch — is what §10.7's "UI owns the keyboard" means in practice. Stating it once at the dispatch layer, rather than as a per-handler convention, is what makes it auditable: a new UI hotkey added later cannot forget it, because it never sees a repeat event.

**Which layer enforces it — and why it is not `services/input`.** §10.1's ownership rule decides this: **UI keys are owned by the React UI**, so the repeat filter belongs to the **UI key-dispatch layer**, not to `services/input`. `services/input` samples gameplay keys only, and its protection is already the `pressed` edge (`R-14.6`, `R-18.2`); pushing a repeat filter into `services/input` would place UI policy in a layer that does not own the UI's keys and would imply — falsely — that the `InputFrame` edge needed help it does not need. Each consumer guards its own path, and neither reaches into the other (§10.1).

**The `R` overload, checked rather than assumed: there is no conflict, and none is invented here.** `R` appears twice in §10.2 — as the **ultimate** (`R-5.15`, `InputFrame` `ULTIMATE` bit) and as **reroll** on the level-up overlay (§7.4). These are **not** two meanings of one binding; they are one key in two *disjoint session phases*, and §10.1's phase gating already separates them without a precedence rule:

| `R` while | Consumer | What happens |
|---|---|---|
| `RUN_ACTIVE` / `BOSS_INTRO` | `services/input` → `InputFrame` `ULTIMATE` bit | the ultimate; `R-5.15` additionally blocks it while `FROZEN`, `STUNNED`, or during `BOSS_INTRO`/`LEVEL_UP`/`PAUSED` |
| `LEVEL_UP` | React UI (§7.4) | reroll; `services/input` has **stopped sampling gameplay keys** (§10.1) and the `pressed` bit was cleared on state entry (`R-18.2`) |
| `PAUSED` / `RUN_RESULTS` | React UI / none | §10.2 binds nothing to `R` there; it is an unbound key (§10.8) |

So the overload is resolved by **ownership, not by the repeat policy**, and the repeat policy is what keeps the reroll from firing N times while `R` is held. **No conflict is claimed where none exists, and no arbitration rule is added** — inventing one would imply a race the phase gate already precludes. `B` and `S` are single-purpose (`B` banish, `S` skip, both §7.4, both `LEVEL_UP`-only) and are covered by the same rising-edge rule.

### 10.7 `Tab`, focus, and pointer lock

`Tab` is three things at once — browser focus navigation, a bound gameplay-adjacent UI key in one phase (§7.4), and the entry point of a keyboard-only player's route through every menu. The three are separated by the same phase gate as everything else in §10, and the interaction with pointer lock needs to be stated rather than left to Chromium:

| Phase | Pointer lock | `Tab` is | Focusable elements on screen | What the app does |
|---|---|---|---|---|
| **`RUN_ACTIVE` / `BOSS_INTRO`** | typically **held** | **not a game control** | **none** — the run HUD carries no focusable element; it is read-only display (§6) | **`Tab` is not bound and not prevented.** No UI handler consumes it and the canvas must not `preventDefault()` it (§10.8) |
| **`LEVEL_UP`** | released by the overlay | **a UI key** — move focus between the three cards (§7.4) | the three cards, plus Reroll/Banish (§7.3, disabled when their budget is 0) and Skip | handled by the overlay's own dispatcher; `preventDefault()` **only** when the overlay owns `Tab` (§10.8) |
| **`PAUSED`** | released | **browser focus navigation** through the pause menu's controls | Resume, Settings, Exit run, plus the settings controls when the settings panel is open (§8.1, §11) | not prevented; native tab order is the navigation |
| **`RUN_RESULTS`** | not held | **browser focus navigation** through the results actions | the results buttons (§8.3) | not prevented |
| **Any hub screen** | not held | **browser focus navigation** | that screen's controls | not prevented |
| **`Start` (N-1) / `Boot` (N0)** | not held | **browser focus navigation** | Play (`Start`), and Retry/Back on `Boot`'s failure panel | not prevented; §10.9 fixes the order |

**Does `Tab` move DOM focus out of the canvas during a pointer-locked run? The honest answer: the browser will move focus, and the design accepts that.** While `RUN_ACTIVE` the run HUD has **no focusable element**, so the tab sequence carries focus off the canvas and onto the browser's own chrome (the address bar or the next focusable document). This is **not prevented, and it is not a defect**, for three reasons:

1. **Nothing in the app breaks when focus leaves.** Gameplay input during `RUN_ACTIVE` does not depend on DOM focus: `services/input` listens at the document level and is driven by **pointer lock for look** and by the `InputFrame` edge for buttons (`R-14.6`). A blurred canvas does not stop movement or the sim — the sim is stepped by the clock service, not by focus events.
2. **Preventing it would be the §10.8 defect.** `preventDefault()` on `Tab` is precisely the "swallow all keys" behaviour that, applied to a page with no focus trap, strands keyboard users inside a canvas with no route to the browser's own UI. The only legal place to prevent `Tab` is where a handler actually consumes it as a control (the `LEVEL_UP` overlay).
3. **The real consequence of `Tab` mid-run is the blur path, and the lock half of it is not "handled" — it is the platform's, and this document previously mis-described it.** Moving focus out of the canvas does not itself pause the run, and the pause guarantee is `R-14.5`'s `visibilitychange → hidden`, not a `blur` handler. Between the tab-out and the browser actually hiding the document, the run keeps running with the player unable to aim; that window is short, and this document does **not** add a `blur`-triggered pause to close it. `R-14.5` names `visibilitychange` and gives no `blur` rule; inventing a second pause trigger here would be an amendment to a rule this document does not own (`01`), and it would pause on benign focus changes (a click on a second monitor, a devtools switch) which is worse than the window it closes. **If the owner wants blur-as-pause it is a `01` `R-14.5` amendment, raised in `## Deferred` item 15, not a change made here.** **Withdrawn by the correction below:** the sentence that previously stood here, *"pointer lock is released on the player's `Esc`"*, which stated `Esc` as the **only** release path and thereby implied the run is normally left un-paused in the blur window. It is not: the standard requires the lock to be released on focus loss too, so the blur window does not leave the player armed.

   **The lock-exit-on-blur rule, verified against the specification and reconciled with the paragraph above — the two are different events and both hold.** The Pointer Lock standard requires: *"Pointer lock **must** be exited if the pointer-lock target becomes disconnected, or the user agent, window, or tab loses focus."* Two distinct things follow, and blur is **not** the app's pause trigger in either:

   - **What the browser forces.** Lock loss on focus loss is the **user agent's** obligation and happens whether or not the app listens. It is *not* a page-suppressible behaviour and is *not* a pause: nothing in `R-14.5` fires from it. The consequence is the one the design wants anyway — **a player who has tabbed away cannot keep aiming**, because there are no deltas without the lock. That is what makes the unfocused-but-visible window **short and self-correcting** rather than a window in which the player is aiming blind at a live run.
   - **What the app does — and the ordering that keeps this from becoming a second pause path.** Because a lock loss on blur arrives through the *same* `pointerlockchange` event as the `Esc` unlock, the app must not treat it as a pause request. **It cannot, by §10.3's gate:** the pause edge-detect is armed only while the session is in `RUN_ACTIVE`/`BOSS_INTRO` **and** the app itself is what calls `exitPointerLock()` whenever the session leaves that phase (§10.3). A `Tab`-out that the browser has not yet escalated to `hidden` leaves the session live and the lock dropped — a state the design **reads as "not aiming", never as "pause"** — and the moment the browser hides the document, `R-14.5` pauses and §10.3's own `exitPointerLock()` makes the resulting state change the app's, not a fresh request. **No `blur` listener is added, and none is needed:** the rule the app relies on is the pause on `visibilitychange` (`R-14.5`) plus the lock loss the browser owes it regardless.
   - **The one case the app must handle itself, and it is a hand-off rather than a new design.** *"becomes disconnected"* means the canvas the lock is held on is removed from the document. In this game the run scene is reached only through `Run` and the canvas is never unmounted while a modal is open (§2.1, §3.2), so the removed-target case should be unreachable in MVP — **but "should be unreachable" is an assumption about routing, and the trigger is heavier there than here.** Whether an *unmount* of the canvas can leave a dangling lock (versus the browser releasing it for the app) is a **`10-modules.md` §3.2 lifetime question**, and it is recorded as a hand-off in `## Deferred` item 19 rather than resolved by inventing a canvas-lifetime rule in this document.

**Where focus goes when an overlay opens over a pointer-locked canvas — an explicit focus-move, not automatic.** **Corrected 2026-10-31:** this paragraph previously read *"Pointer lock releases when the overlay's own DOM takes focus (§10.3's `Esc` path is the pointer-lock release; …)"*, which was wrong twice over — **the app releases the lock explicitly through §10.3's reconciliation rule** when the session leaves the live phase, and **moving focus between elements of the same document does not release pointer lock at all**, as the standard states: *"Moving focus between elements of [the] active document, including between browsing contexts, does not exit pointer lock."* The mechanism is therefore **not** focus-driven, and the overlay's focus behaviour below stands on its own accessibility grounds rather than on a lock-release effect it never had. The design requires one thing of each overlay that opens over a live canvas: **on open, it moves focus to a defined element inside itself** — `PauseMenu` to its first control (Resume), `LevelUpOverlay` to card 1 (the `drawnIndex`-first card, §7.1), `RunResults` to its primary action — and **on close, it returns focus to what held it before** (in practice the run canvas's container). Moving focus on open is what makes a keyboard-only player able to continue without touching the mouse, and it is the same mechanism as §7.4's `Tab` focus, not a second one.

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

The one current exception is `Tab` inside the `LEVEL_UP` overlay (§10.7): there the overlay genuinely consumes `Tab` as a control, so it is a **matched binding in that phase** and the branch is the ordinary one — it is not a blanket swallow, and it stops applying the moment focus leaves the overlay's handler scope or the phase leaves `LEVEL_UP`.

Nothing in this section is a shipped behaviour yet (`AGENTS.md` §5): it is the contract the implementation is held to, and the blanket-swallow check above is the test that holds it.

### 10.9 Focus order for `Start` (N-1) — the keyboard-only route

§2.4 and §2.5.1 require that the two account entries are **not focusable and not in the tab order**, and §2.4 (`:122`) is strict that their label is visible text *"because ... a hover-only tooltip ... is invisible to a keyboard-only or touch user."* A document that reasons about keyboard-only users must then state the tab order of the screen they enter first — this section does, and it fixes the reachability question §2.5 left implicit.

**The screen has exactly three focusable elements, in this order:**

| # | Element | `Tab` order | Notes |
|---|---|---|---|
| 1 | **Play** | first, and the initial focus | a real `<button>`, always enabled, the only live edge (§2.5.1) |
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
| Lock-on / cycle | `Q` | `InputFrame` `LOCK_ON` (`R-4.4`) | gameplay | yes | `pressed` edge | yes, matched binding only |
| Pause / resume | `Esc` (alias `P`) | **React UI** (`R-14.9`) | system → UI | **`Esc`: NO on the pointer-lock path** — the unlock gesture cannot be pre-empted; **yes** for the same key as an ordinary UI key once no lock is held | UI rising-edge rule (§10.6) | **the pointer-lock path is never `preventDefault()`ed** — the app reads the guaranteed lock-exit event (§10.3); the ordinary UI binding is prevented only in its matched phase; otherwise unbound |
| Menu confirm | `Enter` / click | **React UI** | system → UI | yes | UI rising-edge rule (§10.6) | only by the focused control's own activation (§10.9) |
| Menu back / cancel | `Esc` | **React UI** | system → UI | yes, as an ordinary UI key (no pointer-lock path is involved on a hub/menu screen) | UI rising-edge rule | yes where a menu consumes it; **inert in `LEVEL_UP`** (§7.4) |
| Start screen: Play | `Enter` / click | **React UI** (`Start` only) | system → UI | yes | UI rising-edge rule; one press, one activation (§10.9) | no — it is the button's own activation, not a bound chord |
| Start screen: the two account entries | **unbound** | **none** | neither — not focusable (§2.4) | n/a | n/a | **no** — nothing to match |
| Level-up card 1/2/3 | `1` `2` `3` | **React UI** (`LEVEL_UP` only) | UI hotkey | yes | UI rising-edge rule (§10.6) | yes, matched binding only |
| Level-up focus | `Tab` `Shift+Tab` `←` `→` | **React UI** (`LEVEL_UP` only) | UI hotkey | yes | UI rising-edge rule; one step per press | **yes, and only in `LEVEL_UP`** (§10.7) |
| Level-up reroll / banish / skip | `R` / `B` / `S` | **React UI** (`LEVEL_UP` only) | UI hotkey | yes | UI rising-edge rule (§10.6) | yes, matched binding only |

**Keys that are in the browser's hands, and are therefore *never* bound, prevented or listed as game controls** — the §10.5 class, restated here so the inventory is complete and so no implementer adds one as a "convenience" binding:

| Chord | Owner | App's stance |
|---|---|---|
| `Ctrl+W` / `Cmd+W`, `Ctrl+T`, `Ctrl+N`, `Ctrl+Shift+T`, `Ctrl+Tab` | browser | never bound; not interceptable; §10.5.2's accepted loss |
| `F5`, `Ctrl+R` / `Cmd+R`, `Alt+←` / `Alt+→` | browser | never bound; not interceptable; §10.5.2 |
| `F6`, `F7` | browser UI panes | never bound; **must keep working** (§10.8 item 1) |
| `F12`, `Ctrl+Shift+I` / `J` / `C` | browser / devtools | never bound; **must keep working** |
| `Alt+F4`, `Cmd+Q`, `Cmd+Tab`, `PrintScreen` | operating system | never bound; never reaches the page |
| any key not in the tables above | — | **unbound by definition, and not swallowed** (§10.8) |

**What the classification settles, in one line each:** no gameplay key is browser-reserved and no browser-reserved chord is a game key, so §10.2's map needs no change; `Tab` is a game key in exactly one phase and a browser key in every other; **`Esc`'s pointer-lock behaviour is a user-agent gesture and not an interceptable key, so the app reads the guaranteed lock-exit event rather than swallowing the key (§10.3, §10.5.1)**; and the only keys the app may ever `preventDefault()` are the ones its current phase has matched (§10.8 item 3). Rebindability is unchanged and stays out of MVP (§10.4, §12.4).

---

## 11. Settings

One settings store, `ui/store/settings-store.ts`, backed by `services/settings`, persisted through `services/save` where §11.1 marks a field durable (`R-18.8`: a change to a persisted setting is written once, debounced). The persisted shape is owned by `12-save.md` and is exactly its three-field `SettingsDoc`; this document owns the **control set**, the **live-vs-restart** classification, and **which controls are durable** (§11.1).

### 11.1 The setting list (MVP)

| Setting | Control | Values / range | Owner of the value | Durability |
|---|---|---|---|---|
| **Graphics quality tier** | dropdown | `Auto`, `High`, `Medium`, `Low` — **exactly `13-performance.md`'s tiers**, no new ones | `13` | **session-only (MVP)** |
| **Master volume** | slider | 0–100 % | `services/audio` | **session-only (MVP)** |
| **Music volume** | slider | 0–100 % | `services/audio` | **session-only (MVP)** |
| **SFX volume** | slider | 0–100 % | `services/audio` | **session-only (MVP)** |
| **Mouse sensitivity** | slider | `camSensitivity` range (`R-4.2`) | `services/input` | **persisted** (`SettingsDoc.camSensitivity`) |
| **Invert Y** | toggle | on/off | `services/input` | **session-only (MVP)** |
| **UI scale** | segmented | `0.8`, `1.0`, `1.25`, `1.5` **`[DEFAULT]`** | `ui/theme` | **session-only (MVP)** |
| **Screen shake** | toggle | on/off (feeds `reduceMotion`, `R-4.5`) | `13`/`09` (effect), this doc (control) | **persisted, lossily, via `SettingsDoc.reduceMotion`** (see note) |
| **Damage numbers** | toggle | on/off | `09` (effect), this doc (control) | **session-only (MVP)** |
| **Reduced motion** | toggle | on/off (`reduceMotion`, `R-14.11`) | render + sim-at-run-start | **persisted** (`SettingsDoc.reduceMotion`) |
| **Difficulty** | segmented | `Easy` / `Normal` / `Hard` (`R-11.5`) | sim (`RunConfig`) | **persisted** (`SettingsDoc.difficulty`) |
| **Controls (read-only)** | panel | the §10.2 bindings | this doc | not persisted (static) |

**This column is the conformance change, and it is deliberate.** `12-save.md` owns the persisted save schema and its `SettingsDoc` (§5.2) declares exactly **three** fields — `camSensitivity`, `difficulty`, `reduceMotion` — as do `10-modules.md`:251 and `:435`. `08` had marked eleven settings "Persisted: yes", which would have required `12` to grow by eight fields. Per `AGENTS.md` §1 the owner wins and the consumer conforms, so **only the three fields `12` declares are persisted in the MVP**: **seven** settings drop to **session-only** (graphics tier, master/music/SFX volume, invert-Y, UI scale, damage numbers), and **Screen shake** persists only *lossily*, through `reduceMotion` (see the lossy-case note below). A session-only setting is in-memory for the session, re-defaulted on the next load, and never written to the durable record. This is legal and honest rather than a concession: every session-only setting here has a harmless default, so losing it on reload is a non-event — the same reasoning `12` §10.1 uses to justify isolating settings in the first place. Nothing ships disabled or fake: each control works, it simply does not survive a reload, and **because a player would reasonably expect volume and UI scale to persist, each session-only control carries the helper text "not saved between sessions (not in this phase)"** (`AGENTS.md` §5). The three persisted settings are exactly the three the sim and render actually read across a run boundary: the sim consumes `difficulty` and `reduceMotion` at `createSim`, and the camera reads `camSensitivity` at input sampling.

If a later phase wants any of the eight to persist, **that is a `12-save.md` `SettingsDoc` amendment plus a save-version bump** (its own migration line, `12` §10.1 item 3) — this document does not add the field, and no implementer may write it to the durable record in the meantime (see `## Deferred` item 12).

**The one lossy case, stated rather than hidden.** `SettingsDoc.reduceMotion` is a **single boolean** (`12` §5.2), while this document exposes two independent controls — **Reduced motion** and **Screen shake** — and §12.2 has Screen shake "also set the rotation part of `reduceMotion`" (`R-4.5`). Two controls cannot round-trip through one persisted bit without a rule, so the rule is: on load, `reduceMotion: true` turns **both** toggles on; `reduceMotion: false` turns **both** off. On save, the persisted bit is `true` when **either** control is on. That mapping is total, deterministic and never invents a field — but it is lossy in one direction: a player who wants reduced motion *and* screen shake on cannot express that across a reload, and the Screen shake toggle's helper text says so. Removing the loss requires `12` to carry either two booleans or a `shakeEnabled` field, which is a `12` amendment, not a `08` decision.

No FOV slider, no resolution picker, no fullscreen toggle, and no key rebinding are shipped — none is asked for by init brief §12.6, and the browser owns fullscreen/resolution. `qualityTier` maps 1:1 onto `13-performance.md`'s tiers; this document **does not invent a tier** (`13` §3).

### 11.2 Where settings live

- **UI store**: in-memory current values, the single source the screens read. It holds **all twelve** settings, persisted or not.
- **Persistence**: `services/settings` serialises the store and hands it to `services/save`, which writes it in the durable `settings` record (`R-18.8`). **Only the three fields §11.1 marks "persisted" are written** — `camSensitivity`, `difficulty`, `reduceMotion`, exactly `12-save.md` §5.2's `SettingsDoc`. The settings shape and version are owned by `12-save.md`; this document names which of its controls map onto that shape. A session-only setting is never serialised, so no durable record can carry an undeclared key.
- **Defaults**: applied on first boot when no durable document exists (the defaults themselves are rulebook values where the rulebook gives them, e.g. `camSensitivity`; UI-scale and the key map are this doc's `[DEFAULT]`s). Session-only settings take their default every boot; persisted settings take `12` §7.2's defaults.
- A settings change is a **hub-level or pause-level** action; it is always allowed in the hub, and allowed from `PauseMenu` because settings are a non-gameplay service (§8.2). For a session-only setting the change is applied in memory and triggers **no** durable write — only a change to one of the three persisted fields is a `12` §8.1 T3 (debounced) write.
- **Corrupt-settings notice (added 2026-11-05, owner-approved batch line O-8 — the copy is `08`'s; the behaviour stays `12`'s).** What `12` §10.2 guarantees is cited, not restated: a corrupt settings record **falls back to defaults, cannot touch progression, and never blocks play**. The player-visible line for that fallback is drafted here, in §7.5's class (a one-line notice, not a modal), and must stay true to those facts — it may not imply blocked play and may not mention what the fallback cannot affect as if at risk: **draft C6** `Your settings could not be read on this device, so they were reset to defaults. Your progress is unaffected.` **C6 is RATIFIED verbatim by the owner, 2026-11-05** — the string now binds, on the same footing as C1–C5 (owner decision recorded in `docs/evidence/M8.1/OWNER-DECISIONS.md`, C6 row, closure round; `## Deferred` item 14 records the ratification and now holds **only** the arrangement call). *(Voided 2026-11-05, quoted for the audit trail: "C6 is UNRATIFIED — it binds nothing until `## Deferred` item 14 ratifies it (item 14 registers it; the ratified-C1–C5 state does not extend to it).")* A refused character record, if it ever gets a player-visible surface at all, belongs to this same notice class; no line for it is drafted here, because whether it surfaces is `12` §9's diagnostic question, not `08`'s copy question.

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

**This table is about *when a change takes effect*, not about durability.** §11.1's column is the durability axis; the two are independent. A setting can be live and session-only (UI scale), live and persisted (mouse sensitivity), or run-start-only and persisted (difficulty). The eight session-only settings take effect exactly as this table says for the current session and are re-defaulted on the next load.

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
| `R-1.1` | time base (n/a here — cited so the start screen is not read as a timed gate; it has none) | §2.5 | `ui/start` |
| `R-1.3` | mode selection (Classic/Survival) | §5.3 | `ui/hub` |
| `R-1.6` | waves per region (progress strip) | §6.2 H11, §6.7 | `ui/hud` |
| `R-1.7` | elite final wave marker | §6.7 | `ui/hud` |
| `R-1.9` | portal charge prompt | §6.2 H12 | `ui/hud` |
| `R-1.11` | run end conditions (results) | §8.3 | `ui/overlays` |
| `R-1.13` | score & survival scoreboard | §8.3 | `ui/overlays` |
| `R-1.14` | session phases / lifecycle (the start screen is **pre-session** — no `Run` exists until `ModeRegionSelect` → `Run`, so no session phase is entered, read, or published by `N-1` or `N0`) | §2, §7.7, §8.2 | `ui/store`, `ui/overlays` |
| `R-1.15` | run timer semantics | §6.2 H3 | `ui/hud` |
| `R-2.1` | angles in degrees only in UI text | §10.3 | `ui/hub` |
| `R-3.3` | camera-relative movement | §10.1, §10.2, §10.10 | `services/input` |
| `R-3.8` | jump | §10.2 | `services/input` |
| `R-3.13` | dash | §10.2 | `services/input` |
| `R-4.2` | camera sensitivity (mouse deltas, never pointer-locked keys) | §10.3, §10.10, §11.1 | `services/input` |
| `R-4.4` | lock-on / target cycle | §10.2, §10.10 | `services/input` |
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
| `R-9.10` | reroll/banish/skip budgets; the `R`/`B`/`S` hotkeys are rising-edge only (§10.6) | §7.3, §10.6 | `ui/overlays` |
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
| `R-15.5` | meta upgrade list / max level | §4.3 | `ui/hub` |
| `R-15.7` | unlocks / creature roster (guardian-defeat unlock shown in results) | §4.2, §5.2, §8.3 | `ui/hub`, `ui/overlays` |
| `R-15.8` | creature record fields | §4.2, §5.1 | `ui/hub` |
| `R-15.9` | meta cap ("Effect capped") | §4.3 | `ui/hub` |
| `R-15.11` | purchase cost / no pay-to-win | §4.3 | `ui/hub` |
| `R-16.6` | integer XP table | §6.2 H2 | (data; `ui/hud` consumes) |
| `R-16.8` | content version string (build footer, results seed row; content load happens in `Boot`, **after** Play — `N-1` reads no content) | §4.1, §8.3, §2.5.3 | `ui/hub`, `ui/overlays` |
| `R-18.2` | input edge clearing on state entry (also the cleanup that stops a held key re-firing across a phase change, §10.6 item 4) | §7.4, §10.1, §10.6, §10.10 | `services/input` |
| `R-18.7` | death discards a queued level-up | §7.7 | (sim-owned; UI follows) |
| `R-18.8` | durable write cadence (settings, settle) — the start screen adds **no** trigger and touches no durable record | §11.2, §8.4, §2.5.4 | `services/save` |
| `R-18.9` | accumulator cleared on state entry | §8.1, §8.2 | (sim-owned; UI respects) |
| `R-18.15` | hub-only purchases | §4.3 | `ui/hub` |
| `R-18.20` | reroll refund | §7.3 | `ui/overlays` |

**Coverage count: 65 distinct rule IDs in the table above; 75 distinct rule IDs cited across the whole document** (the extra ten appear in prose only: `R-1.2`, `R-1.4`, `R-1.5`, `R-1.10`, `R-1.12`, `R-12.2`, `R-12.6`, `R-12.9`, `R-15.10`, `R-18.10`). Every cited ID was checked to exist in `01-core-rules.md`; none was invented. *(Counts re-derived 2026-10-30 — the previous figure read "63 … 72 … the extra nine", and the prose-only list omitted `R-18.10`; the discrepancy was a count defect, not a coverage defect, and all 75 resolve. Re-derive with `grep -o 'R-[0-9]\+\.[0-9]\+' docs/design/08-ui-ux.md | sort -u | wc -l` and the same command restricted to the table's line range.)* Section §9.2's damage-number cap is `13-performance.md`'s `PERF_DAMAGE_NUMBERS_LIVE_MAX` (cited by name, not an `R-` ID, because it is a performance budget, not a rulebook rule), and the layer/architecture rules above are cited from `AGENTS.md` §3 and `10-modules.md` (IR-5, IR-12).

**The system-hotkey and focus contract (§10.5–§10.10) adds no `R-*` ID and restates no rulebook number.** It is built entirely out of rules that already existed — `R-14.5`, `R-14.6`, `R-14.9`, `R-18.2`, `R-18.10`, `R-5.15` — plus this document's own §10.2 key map and the §2.4 / §5.2 / §7.4 structure. That is why the counts above are unchanged and why no rule was appended to `01`: the section's subject matter is **the browser's input contract and the UI's focus contract**, neither of which the rulebook governs — the rulebook governs the sim's `InputFrame`, already covered by `R-14.6`. The one place the section touches rulebook territory it does not own is recorded rather than decided: `blur`-versus-`visibilitychange` is `## Deferred` item 15, and it is a `01` `R-14.5` amendment if the owner wants it.

**The start screen (`N-1`) is traced outside the rulebook, because the rulebook does not mention it.** It is a direct owner instruction, so its provenance is not an `R-*` ID and no `R-*` ID was invented for it. The rows below are that provenance, in the same shape as the two `10-modules.md` citations `12-save.md` §14 already uses, and they are the only rows in this table that are **not** rule IDs:

| Source (not a rule ID) | What it constrains here | Section | Module |
|---|---|---|---|
| `AGENTS.md` §5 (preamble override) | the scope-override line, and the legal partial state for the two disabled entries | §1.3, §2.4 | `ui/start` |
| owner instruction (2026-10-30) | three start options; Play live, the two account options visibly disabled and labelled | §2.5 | `ui/start` |
| owner decision **O-2** (2026-11-05, coordinator-clarified, owner-ratified) | the concretisation of (b): the rank lane persists unconverted; the results-step **Keep progress?** conversion is `12` §8.1's **T6** into the one local profile; the unconverted account half's discard is owner-accepted against `12` §9.4 | §2.5, §2.5.1, §2.5.2, §2.5.4, §2.5.5, §8.4, §8.5, `## Deferred` 13–14, 20 | `ui/start`, `ui/overlays` (copy and messaging); persistence **cited** from `12` — none of it owned here |
| `12-save.md` §3.2, §8.1 (cited **T1–T5** when written — the list is **T1–T6** since owner decision O-2, 2026-11-05, per `12`'s own dated revision note), §8.1.2, §12.3, §9.4 | why Play under **(b)** needed a `12` §8 amendment and a discard policy — the single local profile, the complete trigger list, `12`'s "no accounts" stance, and the accepted-loss line the discard policy must be measured against — **both landed 2026-11-05**: §8.1 (T1 suppression, T6) + §8.1.2, and §9.4's fourth acceptable-loss bullet; Q-9 CLOSED | §2.5.2, §2.5.5 | (cited, not owned — `12` owns persistence) |
| `11-content-schemas.md` §8.3 | the fail-closed content-load behaviour `Boot` keeps after the reordering | §2.5.3 | `app/App.tsx` |
| `10-modules.md` §3.1 (`app/routes`), §11 (`SaveBoundary`) | why `N-1`/`N0` are pre-route rather than a third route, and why (b) is a `12`/L6 change | §3.1a, §2.5.2, §2.5.5 | `app`, `ui/start` |

**Counted rule IDs are 65 table rows / 75 cited, and no `R-*` number was restated from `01`.** The start screen needs no new rule, and none was added to `01`: the node/edge graph (§2), the disabled-surface mechanism (§2.4) and the no-dead-ends check (§2.3) are all this document's own structures, which is why the feature lands here and not in the rulebook. The **(b)** revision likewise added no ID: it changes copy and records a hand-off, and the persistence rule it depends on is `12`'s. *The O-2 concretisation follows the same rule — no ID added, no number restated: copy, a narrowed meaning, and pointers into `12` §8.1/§8.1.2/§9.4 and `OPEN-QUESTIONS.md` Q-9.*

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
- **When the browser may pause or suspend the page.** `R-14.5` / `R-18.10` and `02-simulation.md` §3.3 own the `visibilitychange` policy. §10.7 states only that this document does **not** extend it to `blur`; adding a second trigger would be an `01` amendment, recorded in `## Deferred` item 15.
- **The sim's input contract.** `R-14.6` and `02-simulation.md` §3.5 own the `InputFrame`, including the `pressed` rising edge that makes gameplay keys repeat-safe. §10.6 cites it and adds nothing to it; no repeat filter belongs in `services/input`.
- **The sensitivity model applied to the pointer delta — which is what `unadjustedMovement` changes.** Whether `camSensitivity` (`R-4.2`) is specified against **raw** (`unadjustedMovement: true`) or platform-**accelerated** deltas is a rulebook property of the delta, not a UI decision, and this document **does not** decide it — the hand-off is stated in §10.3 and tracked in `## Deferred` item 10. What §10.3 *does* bind, because it is the interface's own behavior and not a number, is that the promise returned by `requestPointerLock({ unadjustedMovement: true })` **can reject** and every UI call site must handle that without breaking the entry path. **No `01` value is restated or changed here** (`AGENTS.md` §1), and `01`/`02` remain the owners of the delta's definition.
- **Durability of an in-progress run.** `12-save.md` §1.1 owns the "run state is not persisted" rule and §1.3/§9.4 own the accepted-loss line. §10.5.2 cites them to bound what a `Ctrl+W` can cost; it adds no checkpoint, no resume feature, and no unload guard.
- **Whether the interface can be rebound.** §10.4 declares rebinding out of MVP and §12.4 lists it as deferred. §10.5–§10.10 classify and constrain the **fixed** §10.2 map; they do not introduce a rebinding surface, a binding store, or a second binding source.

---

## Deferred (needs a decision)

Each line names the gap, the minimal default this document uses inline, and — where relevant — the exact event or field name that could not be found in `02-simulation.md`'s frozen catalogue and therefore must **not** be invented by an implementer.

1. **RESOLVED 2026-10-31 — the durable-outcome events are catalogue events, and the UI's rendered behaviour is unchanged.** *Tombstone: this item was previously open. It read "Non-catalogue events the results/reveal flow needs", asserted the three events were "absent from `02-simulation.md` §8.2's frozen catalogue, which holds exactly 35 events and none of these", instructed implementers that "**No implementer may define, emit, subscribe to, or add any of these three to `02`'s catalogue or to any bus in their own change**", and closed with a "**Decision needed**" for the `02` owner. The "35" figure was correct when written — it corroborated the pre-fix catalogue count — and is preserved here as history only; it is **not** a current count. The instruction and the open decision are both withdrawn, because the owner has since decided.*
   - **The owner's ruling.** `02-simulation.md` §8.2 now holds **40** events, and all three are in it under **"Durable outcomes (lane D, §8.1.1)"**: `RunResultCommitted { runId: u32, essenceAdded: f64, newBalance: f64 }`, `MetaUpgradePurchased { upgradeDefId, newLevel: u8, cost: f64, newBalance: f64 }`, `CreatureUnlocked { creatureId, runId: u32 }`. `02` §8.1.1 declares them **lane D**: produced by exactly one L3 producer, the `SaveService` of `services/save`; consumable by L4/L5/L6; **never** by L1/L2; emitted on commit completion, outside the per-tick buffer, and **carrying no `tick`**. `08` conforms (`AGENTS.md` §1 — the owner wins and consumers conform); it does not restate the payload shapes, which are the owner's.
   - **What implementers may now do.** The three are real catalogue events and the UI **may** subscribe to them — that is the whole point of lane D. The UI **must not** read a `tick` from them: the payloads carry none, because a commit has no tick order. The UI **must not** infer gameplay state from them either; `02` §8.1.1 requires a consumer to treat a lane-D event as an "asynchronous notification about durable state" and read the authoritative value from the durable document or the UI projection. The earlier prohibition is therefore replaced by this one, which is narrower and comes from the owner rather than from this document.
   - **The UI's rendered behaviour does not change, and the reason is not the one the old text gave.** The old text justified "the UI needs none of the three" by saying it "reads `RunEnded`'s `RunResult` payload (declared)". **That reasoning was wrong**, and it is worth naming so it is not reintroduced: `02` §8.2's `RunEnded` row is `outcome: 'victory'|'failure'|'abandoned', runTimeS, tick` — it carries **no `RunResult`**, and no catalogue row does, because `RunResult` is a `sim` payload *type* owned by `05` §6, never an event field. `12-save.md` §3.5 states this explicitly. The correct path, which this document already assumed in §8.2's table and §8.4, is: `RunResultSystem` computes and freezes the `RunResult` **synchronously inside the tick** (`05` §6.4); `app/run` reads it as a frozen in-memory payload and renders the results screen from it immediately, with no round-trip. The UI's *display* values — `essenceEarned`, `unlocksEarned`, the stat roll-up — are all in that payload. **So the rendered behaviour is genuinely unchanged, but because the UI reads a frozen in-memory payload rather than an event field, not because `RunEnded` carries it.** **Corrected 2026-10-31 (§8.3):** this note was first written while §8.3's own `RunResults` description still made the withdrawn claim — *"fed by the `RunEnded` event's `RunResult` payload"* — so for one revision this document argued against itself, correcting the reasoning in this note while asserting it in the body. §8.3 now states the trigger/payload separation in the same terms as this note, and the two agree. Any future edit that re-links `RunEnded` to a `RunResult` payload is a regression of this item.
   - **Where a lane-D subscription is still the right trigger, the events are now the trigger it waits for.** §8.4 step 3's durable-balance update and the lab row refresh of §4.3 are *commit* observations, not display values, and `RunResultCommitted` / `MetaUpgradePurchased` are exactly the notifications for them — now declared, so they may be used. The UI continues to wait on the settle acknowledgement before showing a committed balance (`R-18.8`), and the "Saving…" discipline of §8.4 is unchanged. Subscribing does not license optimistic display: a lane-D event reports a commit that has already happened, so it may move a balance, never predict one.
   - **`CreatureUnlocked` vs `unlocksEarned`.** The unlock cards continue to render from `RunResult.unlocksEarned`, which is authoritative for *what this run earned* and is available before any write completes. `CreatureUnlocked` (lane D) reports *what the settle actually wrote*, per unlock, after commit — it is the correct signal for the "banked" transition on the guest-vs-saved path of §2.5.5, and the UI may use it there. It is not a substitute for `unlocksEarned` during the reveal, because the reveal begins before the write resolves.
2. **UI→sim command intake.** `RunUiBridge` (§3.4) sends pause/resume/abandon/restart/level-up/resolve/reroll/banish/skip down, but `02-simulation.md` §2.1's public surface exposes only `createSim` / `stepSimulation`; the **command sink** the bridge targets is unspecified. **Default used inline:** `app/run` injects a sink; the sim exposes one `ApplyRunCommand(sim, cmd)` entrypoint. **Decision needed:** name the command API in `02`.
3. **`objective` string ownership.** `UiState` carries `objective: string` (`02` §9.2, sim-composed) while `07-world-stages.md` describes the objective text as UI-composed. **Default used inline:** the sim publishes `objective` and the HUD renders it verbatim (§6.2 H5). **Decision needed:** confirm the sim is the composer.
4. **`ChoiceCandidate` field set.** `02` §9.2 references `ChoiceCandidate[]`; `05` §4.2 defines `UpgradeChoice { upgradeDefId, rarity, drawnIndex }`. **Default used inline:** a candidate carries exactly those three fields plus the def lookup.
5. **`waveIndex` is not in the projection.** The wave progress strip (§6.7) needs the current wave; the projection carries only `regionIndex` and `objective`. **Default used inline:** H11 is event-driven off `WaveStarted`/`WaveCompleted`, re-seeded on `RegionTransitionCompleted`. **Decision needed:** if per-frame-ish accuracy is wanted, add `waveIndex`/`waveTotal` to `UiState`.
6. **Default key bindings.** The rulebook fixes only ultimate (`R-5.15`) and lock-on (`R-4.4`). **Default used inline:** WASD / Space / Shift / R / Q / Esc per §10.2. **Decision needed:** ratify or move to the control settings source.
7. **UI scale values and minimum viewport.** **Default used inline:** UI scale `{0.8, 1.0, 1.25, 1.5}`; minimum viewport `1280×720`. **Decision needed:** ratify (they are design constants with no rulebook ID).
8. **Toast concurrency cap (damage-number overflow is *not* open).** The damage-number overflow policy is **settled and owned by `13`** — §3 row 8's "newest dropped + counted" / §5.5's "drop newest + count" — and is implementable in `09` as written; there is no merge window or merge radius to ratify, because the merge-at-cap policy was withdrawn (§9.2). What remains open is only the **floating-toast concurrency cap** of §9.3 (a screen-space UI constant `08` owns). **Default used inline:** a small fixed toast cap. **Decision needed:** ratify the toast cap value.
9. **Icon resolution.** `04-abilities-upgrades.md` §3 assigns `iconId` resolution to `render`; the level-up card is `ui`. **Default used inline:** the render layer's icon table resolves `iconId`; the UI composes the flat card chrome. **Decision needed:** confirm the UI does not need its own icon table.
10. **Raw vs accelerated pointer deltas (`unadjustedMovement`) — a hand-off to the `01` owner, not a UI decision. [ADDED 2026-10-31.]** §10.3 cites `camSensitivity` (`R-4.2`) as *"applied to the pointer delta"*, and the Pointer Lock standard makes that delta two different inputs: `requestPointerLock({ unadjustedMovement: true })` yields raw, unaccelerated coordinates (*"the event coordinates will not be affected by the underlying platform behaviors such as mouse acceleration"*), while the default relies on the platform's acceleration. The two produce **different `aimYaw`/`aimPitch` from the same physical hand movement**, so which one `R-4.2` is specified against is a **rulebook** property, and §1 sends the sim's input contract (`R-14.6`, `02` §3.5) to `01`/`02` rather than here. **Same standard, and the reason the UI half is binding even though the number is not:** the request **can reject with a `NotSupportedError`** where the platform lacks support, so it must be `await`ed with a **fallback**, never fired and forgotten — a rejected call that is unhandled breaks the canvas entry path, which is an interface defect and therefore §10.3's to forbid. **Default used inline:** the UI exposes no raw/accelerated toggle and states no preference; §10.3's canvas entry `await`s the request and falls back to the platform default delta on rejection. **Decision needed (`01` owner):** (a) which delta mode `R-4.2`'s `camSensitivity` is specified against; (b) whether the default is raw-with-fallback or platform-default; (c) whether a rejected `unadjustedMovement` request leaves the lock usable or requires a retry with no options. Until then **no implementer may treat raw deltas as the guaranteed input**, and no sensitivity constant changes.
18. **The fullscreen `Esc` gesture and `R-14.11`'s promise it will not arise. [ADDED 2026-10-31.]** §10.3 and §10.5 classify `Esc` by what the **Pointer Lock** standard guarantees, and the Fullscreen API has a separate `Esc` gesture of its own — historically including Chrome's *"press and hold `Esc` to exit fullscreen"* delay, an **unspecified user-agent affordance** rather than a specified behaviour. `R-14.11` (`01`) states that MVP does **not** enter fullscreen (*"no fullscreen in MVP"* in §10.3's reconciliation list), which is exactly what makes the lock/`Esc` contract tractable: with one immersive mode there is no gesture collision to arbitrate. **Default used inline:** no fullscreen entry is implemented or offered in MVP, so this document depends on neither the presence nor the absence of a hold-to-exit delay. **Decision needed (`01` owner):** confirm `R-14.11`'s no-fullscreen promise is intended to be **binding on the shipped build** rather than merely an MVP-availability statement — if a later phase adds fullscreen, the single-`Esc`-means-pause contract of §10.3 must be re-examined against two overlapping gestures, and that re-examination belongs to that phase, not to this one.
19. **Can an unmount of the run canvas leave a dangling pointer lock? — a hand-off to `10-modules.md`. [ADDED 2026-10-31.]** The Pointer Lock standard requires that *"Pointer lock **must** be exited if the pointer-lock target becomes disconnected"*. §2.1 and §3.2 state that the 3D canvas is reached only through `Run` and is **never unmounted while a modal is open**, which should make the removed-target case unreachable in MVP — but that is a claim about **canvas lifetime**, and `10-modules.md` §3.2 owns the module/lifetime map, not this document. §10.3's reconciliation rule already releases the lock with `exitPointerLock()` whenever the session leaves the live phase, which covers every exit this document defines; what is *not* verified here is whether an unexpected unmount (an error boundary, a route change driven by `app/routes`) can leave the browser holding a lock on a detached element, and whether the app must listen for the disconnect case rather than assume the browser's exit is sufficient. **Default used inline:** the app relies on the browser's specified exit and on §10.3's own `exitPointerLock()` on phase exit; **no disconnect listener is specified here.** **Decision needed (`10-modules.md` owner):** whether the canvas's unmount path is constrained enough that this is unreachable, or whether a release-on-unmount belongs in the module's lifetime rules. **No implementer may add a disconnect handler on the strength of this item alone**, because the release discipline belongs with the module that owns the canvas's lifetime.
11. **Three `UiState` fields this document previously assumed but `02` §9.2 does not declare.** Found while conforming `08` to the projection owner (`AGENTS.md` §1: `02` owns the projection; `08` conforms). All three are now handled **UI-side, with no sim change required**, so nothing here blocks the MVP: (a) a **build summary** (passives/attributes/evolution) — §8.1's inspector instead reduces `UpgradeApplied` + `AbilityEvolved`; (b) **live run counters** (kills, damage dealt/taken, wave) — §8.1's statistics panel instead reduces `EntityDied` + `DamageDealt` + the wave events; (c) the **player's live status set and per-kind stack counts** — §6.2 H13 instead reduces `StatusApplied`/`StatusExpired`, noting that `StatusExpired` carries no expired-stack count. **Decision needed:** if `02` would rather own any of these as projection fields (reducing replay/reducer divergence risk), that is a `02` §9.2 amendment and this document adopts it; the owner decides, and **no implementer may invent the field** in the meantime.
12. **Seven settings that are session-only in the MVP, plus one lossy mapping.** `08` previously marked eleven settings "Persisted: yes"; `12-save.md`'s `SettingsDoc` (§5.2) declares **three** (`camSensitivity`, `difficulty`, `reduceMotion`), and `12` owns the schema, so §11.1 now marks **seven** of them **session-only** — graphics tier, master/music/SFX volume, invert-Y, UI scale, damage numbers — and records **Screen shake** as persisted only *lossily* through the single `reduceMotion` bit. **Default used inline:** the seven are in-memory only, each with a harmless default, each labelled "not saved between sessions (not in this phase)" so no control looks like it persists when it does not; the Screen shake toggle additionally says its setting cannot survive a reload independently of Reduced motion. **Decision needed:** if persistence is wanted for any of the seven, or if Screen shake needs its own durable bit, that is a `12` `SettingsDoc` amendment + save-version bump, and this table flips those rows; the owner decides, not this document. The three persisted fields need **no** amendment.
13. **"Guest play (no saved)" — the owner's answer is (b), and what it now blocks. [REVISED 2026-10-30 — this item previously recorded a request for a decision that has since been given.]** The owner's instruction, verbatim: *"Actually (b): guest saves nothing — design the session-only mode."* §2.5.2 therefore ships **decision (b)**: guest play is a session-only mode that **saves nothing**, and §2.5.5 states its interface consequences. **This item is no longer a question for the owner; it is a hand-off.** The superseded earlier text of this item read: *"§2.5.2 ships **decision (a)**: Play is the existing single local profile (`12` §3.2) and is persisted exactly as it is today… **Decision needed (owner):** if the owner in fact meant **(b)**…"* — that is quoted only so a reader who saw it can tell it changed. **Not designed here, and not buildable from this document alone:** (b) requires suppressing a `12` §8.1 save trigger (`12` §8.1's list is stated as complete and says "and no others"), so H1 is a **`12-save.md` §8 amendment**; H2 is a `SaveBoundary` / L6 composition-root change (`10-modules.md` §11, `12` §12.1); H3 is the **discard policy** — **may a guest session's Essence, unlocks (`R-15.7`) and statistics be discarded at exit**, given `12` §9.4's acceptable-versus-unacceptable-loss line? All three are `12`'s and are **not yet dispatched**; they are tabulated in §2.5.5 and tracked as **`Q-9`** in `docs/design/OPEN-QUESTIONS.md` (*"OPEN — owner's answer (b) received, not yet dispatched"*). **Default used inline until H1–H3 land:** the single persisted profile §2.5.4 describes — because the guest path cannot ship before the trigger it depends on exists, and a UI that claims "nothing is saved" while `12` still writes would be `AGENTS.md` §5's fake functionality. **Withdrawn by this revision:** the sentence *"Play's helper text is the single true sentence `No account needed — progress is saved on this device`"* — under (b) that sentence is **false** and must not ship (§2.5.5). **No implementer may add a second profile, a session-scoped save cache, or any account/session/auth path from this document** — (b) is one suppressed trigger plus honest copy, not an account system. *(**Closing note, 2026-11-05, owner decision O-2 — this hand-off item has landed and is retained as the record.** **H1 ANSWERED**: `12` §8.1's T1 row carries the account-half suppression and the table gained **T6**; §8.1.2 states the guest settle's rank-only write (via `12` §8.1.1's T5-alone case). **H2 answered from `12`'s side** (`12` §8.1.2 — same account-half write shape, same single-writer queue, R-18.8); the `SaveBoundary` method's name and signature remain **`10` §11's** to declare — that half stays open on `10`, and inventing a method is not open to an implementer (`12` §12.1). **H3 ANSWERED**: **Q-9 CLOSED 2026-11-05** — the owner accepted the discard against `12` §9.4's loss line (§9.4's fourth acceptable bullet), narrowed by O-2 to the never-banked account half. The quoted Q-9 status *"OPEN — owner's answer (b) received, not yet dispatched"* is preserved verbatim in Q-9's tombstone and is now historical. Two readings this landing corrects: the shipped-behaviour default below stands **until the owning milestone implements** (design landing is not shipping, `AGENTS.md` §5), and the fake-functionality hazard this item named **inverted**: with `12` §8.1.2 writing the rank lane at every guest settle, it is now a UI that claims *"nothing is saved"* that would be false — §2.5.5's meaning and item 14's copy carry the true statement, **and that copy is now wholly ratified: C6, the last string pending under item 14, was RATIFIED verbatim by the owner, 2026-11-05** (closure round — see item 14). *(Dated conform, 2026-11-05, closure round; voided fragment, quoted: "item 14's pending copy" — stale from the moment C6 was ratified, nothing else in this closing note moved.)* The final sentence's prohibitions stand **verbatim**: O-2's "account" is `12` §3.2's one local profile, and it adds no account concept of any kind.)*
14. **Play's helper-text wording under (b), and `ui/start`'s exact visual treatment.** §2.5.1 fixes the node, the three options and the two exact disabled label strings; §2.5.5 fixes the **meaning** Play's helper text must carry under (b) — *(revised 2026-11-05, owner decision O-2: the pre-O-2 reading — *"that a guest session is not saved"* — is **now false as written**, because the rank **is** kept; the binding meaning is §2.5.5's O-2 triad: **no account needed; nothing a run earns reaches the profile unless the player keeps it at the results step; the character's rank is always kept on this device**)* — but **neither fixes the replacement string itself**, nor the layout, ordering treatment or visual weight of the three entries (e.g. whether the two disabled entries are grouped under a "Sign in" heading). **Withdrawn by this revision:** the earlier default text `No account needed — progress is saved on this device`, which was true under (a) and is false under (b); it must not be reused (§2.5.5). **Default used inline:** the three entries render in the order Play, Sign in, Create account, with Play as the primary-weight control and the two disabled entries in one visually de-emphasised group carrying their labels as visible text; Play's helper text carries §2.5.5's binding meaning *(2026-11-05, O-2: this replaces the pre-O-2 default "states plainly that a guest session is not saved" — that sentence is now itself false; bare "saves nothing"/"nothing is saved" claims are equally barred — and the ratification below lifts none of those bars)*. **Strings RATIFIED by the owner, 2026-11-05 — verbatim as drafted, all five**: **C1** `No account needed — a run is kept only if you choose "Keep progress?" at its end; your character's rank is always kept on this device` (start-screen helper), **C2** `No account needed — runs are kept only if you keep them. Rank is always kept.` (its short variant), **C3** `Your character's rank was kept on this device.` (results rank-persisted notice), **C4** `Unlocks and Essence from this run are kept only if you choose Keep progress.` (results unbanked notice), **C5** `Keep progress?` (§8.4 step 5 action label). *(Voided 2026-11-05, quoted: "**Decision needed (owner or a later UI pass):** ratify the replacement string and the arrangement; the **candidates on the table** are … all drafted under O-2 for exactly this ratification — **this item keeps final-string authority: no draft binds until ratified here.**" — the **string half** of that decision is now made, in these five strings, through this item; §2.5.5 and §8.4 step 5 carry the dated ratification notes.)* **Decision needed (a later UI pass), narrowed from "string and arrangement" to arrangement only:** the layout, ordering treatment and visual weight of the three entries, and which rendering carries C1 versus C2; the strings themselves are no longer open. **Registered under this item's standing authority on 2026-11-05 (owner-approved batch line O-8): draft C6**, §11.2's corrupt-settings notice — `Your settings could not be read on this device, so they were reset to defaults. Your progress is unaffected.` — **RATIFIED by the owner, 2026-11-05 — verbatim as drafted** (closure round; owner decision recorded in `docs/evidence/M8.1/OWNER-DECISIONS.md`, C6 row — the same pattern as the five ratifications above, and the string binds through this item). *(Voided 2026-11-05, quoted: "**UNRATIFIED**: unlike C1–C5 it binds nothing until ratified here, and no implementer may ship it before that.")* With C6 — the last pending string — ratified, **item 14 now holds only the arrangement call above**, not a single string. The label *strings* of the two disabled entries and the live/disabled split are not open — they are the owner's requirement and `AGENTS.md` §5's constraint respectively. *(Formatting repair, 2026-11-05, owner-approved doc batch: item 15 was fused onto the end of this line with no newline between them. Coordinator-measured provenance, stated as measured and not re-derived here: the fusion is **pre-existing**, verified present in committed HEAD text at `08-ui-ux.md:1241` by the coordinator via `git show HEAD`; it was introduced by the 2026-10-30 item-14 revision, **not** by this round's amendment, which the coordinator review adjudicated and accepted. The repair is one newline; no words of either item changed.)*
15. **`blur` as a pause trigger — an `01` `R-14.5` amendment this document does not make.** `R-14.5` names exactly one trigger: *"On `visibilitychange → hidden` the session force-enters `PAUSED`"* (`01-core-rules.md` §14, R-14.5). *(Dated conform, 2026-11-05; voided, quoted: "(`01-core-rules.md`:687)" — the positional cite pointed at a blank line (measured 2026-11-05: `01`:687 is empty; `R-14.5` is at `01`:751, inside §14, the section this cite now names). A line-number cite rots the moment the rulebook gains a line, and this one already had; the cite is re-anchored to the section and the rule ID, which is what `AGENTS.md` §1 tells a reader to look up. No other positional cite appears in this item.)* A `Tab` press mid-run moves DOM focus off the canvas (§10.7) while the document is still **visible**, so no pause occurs until the browser hides the tab; in that window the run continues with the player unable to aim. §10.7 deliberately does **not** close this by adding a `blur`-triggered pause: the rule is owned by `01`, and a `blur` trigger fires on benign focus changes (a click on a second monitor, a devtools switch) where pausing would be worse than the window it closes. **Default used inline:** the `visibilitychange` trigger only, exactly as `R-14.5` states; the short unfocused-but-visible window is accepted, and the run is never *lost* by it because the tab is still alive. **Decision needed (`01` owner):** whether `R-14.5` should be extended to `blur`, or whether `R-14.5` should state explicitly that `blur` alone does not pause. Until then no implementer may add a `blur` pause handler, and no implementer may cite `blur` as a pause guarantee.
16. **"Which chords are browser-reserved" has no owner and should not get one.** §10.5 classifies the classes that matter (`Ctrl+W`/`Ctrl+T`/`Ctrl+N`, `F5`/`Ctrl+R`, `F6`/`F7`, `F12`, OS chords) and states the policy that holds for them, but the membership of that set is **browser and OS policy** and differs by browser, version, platform and user configuration. **Default used inline:** the §10.5 classes, with §10.8's unbound-key rule making the app's behaviour correct regardless of where a particular chord falls — an unbound key is never swallowed, so a chord this document failed to list behaves exactly like one it listed. **Decision needed:** none, unless the owner wants a browser-support matrix; **no implementer may hard-code a reserved-chord list as a gate**, because a list that is wrong in either direction (swallowing a chord the browser does not reserve, or assuming interception of one it does) is worse than the policy §10.5 states. This line exists so the absence of a list is a recorded decision rather than an oversight.
17. **`ui` needs a named home for the shared UI key dispatcher and the focus moves of §10.7/§10.9.** §10.6 fixes the rising-edge rule at *one* shared dispatch layer and §10.7/§10.9 require explicit focus-on-open and initial-focus-on-mount behaviour, but `10-modules.md`'s module map does not name a module that owns them — the closest are `ui/store` and the per-screen folders (`ui/hub`, `ui/overlays`, `ui/start`). **Default used inline:** a single UI-side key-dispatch helper plus per-overlay focus effects, colocated with the screens that own the keys, so that no new module is invented here (`10-modules.md` owns the map). **Decision needed (`10-modules.md` owner):** whether that helper deserves a named module entry, since a shared dispatcher used by `ui/start`, `ui/hub` and `ui/overlays` is arguably cross-screen infrastructure rather than screen-local code. This document does not name a new module.
20. **The rank board's presentation — a personal-record display, and its build is not this revision's. [ADDED 2026-11-05, owner decision O-2.]** The rank lane now survives even unconverted guest sessions (`12` §8.1.2), so the surfaces that show it — the results-screen rank readout and any **rank-board** screen — are `08`'s presentation territory (`12`'s `## Deferred` #14 records the same boundary from its side, bounded the same date). What binds before any of it is designed: the display is a **personal-record** display under `05` §17.7's rule for the local rank (cited there, **not restated**), and no `08` surface is, or may imply, a leaderboard (`17` §7 owns the server board, post-MVP — cited, not designed). **Default used inline:** no rank-board screen exists, none is designed here, and the results screen shows only the run's own rank result with the plain kept-rank notice (**C3**, **RATIFIED 2026-11-05** — item 14's record; voided here, quoted: "draft **C3**, item 14's to ratify"). **Build:** deferred to the milestone whose `15-roadmap.md` §3.1 row owns the run/results surface — that table names the milestone; it is not restated here. **Decision needed (that milestone's design pass):** the board's layout and copy; the personal-record constraint above is not open, and no implementer may stand up a rank board before that milestone owns it. *(Numbered 20: items 18–19 already exist, added out of order 2026-10-31 — the numbers are labels, and AGENTS §1's no-renumber rule applies to cited ids.)*
