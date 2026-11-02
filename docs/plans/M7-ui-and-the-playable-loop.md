# M7 — UI and the playable loop — implementation plan

**Derives from:** `15-roadmap.md` §5 M7 (Goal / Read / Deliverables / Exit gate / Non-goals /
Blocks), §3.1.
**Status:** not started. **Owner doc(s):** `08-ui-ux.md` (**M7's owner doc** — the 15 screen nodes,
the navigation graph, the HUD data channel, the key/focus contract, the settings list),
`05-progression-meta.md` §1–§8, `02-simulation.md` §9.2 (the UI projection).

> `15` §5 M7 says *what* and *when*. This document says **how**. **Where it would repeat `15`, it
> cites `15` by section**; every rule number is an `R-*` ID, never restated (`AGENTS.md` §1).
> **On UI/UX this plan follows `08` — it is the acceptance criterion, not this plan's opinion.**

## 1. What this milestone is (citing `15`)

**M7 is "first playable"** (`15` §3.1). A human plays a **complete Classic run and a complete
Survival run** in a browser, and both flows are evidenced (`15` §5 M7). It ships every screen in
`08` §2, the **mode selector with both modes live**, the HUD fed **only** by the throttled
projection, the level-up overlay, pause, results and settings (`15` §5 M7 Deliverables). **`15`
§3.1: *"This is the first milestone a human can play end to end."***

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes — the game** (`15` §3.1's M7 row). The real thing is on screen: menus, character select, HUD, level-up overlay, pause, results. | **Yes — first playable** (`15` §3.1's M7 row). ***"This is the first milestone a human can play end to end."*** | M7 **creates no new dev system**; it consumes the surfaces earlier milestones built. Two dev affordances matter here: (i) `13` §11.3's perf overlay (`F3` / `?perf=1`) — already M6's, still dev-gated and off by default; (ii) `14` §8's **`window.__horden` test API**, which the M7 Playwright row asserts on. **M7 must keep both dev-gated and compiled out of production** (`14` §13 item 2; `13` §11.3). |

> **M7 is the milestone where the dev-mode question becomes a product question.** `15` Deferred
> item 8's remaining open choices — **(b) whether a production build ships any dev surface at all**
> and **(c) whether the team wants a separate `dev` entry point** — are *"deferred to the first
> milestone that ships a build to a non-developer"*. **M7 is plausibly that milestone**, since it is
> the first build a stakeholder can actually play. `15` says these are *"product and build-config
> choices that change no M1 deliverable"*. **This plan flags them as due here rather than deciding
> them** — they are the owner's call (`AGENTS.md` §5's fake-functionality rule is about *broken*
> controls, not debug ones, but a visible dev panel in a shipped build is still a product decision).

## 3. Exit gate — exactly how it is checked

M7 has **two gate halves and they are governed differently**. Getting this boundary right is the
substance of this section.

```
<pm> run dev
<pm> run test:browser -- --grep "@M7"
```

| Half | What | Acceptance |
|---|---|---|
| **Mechanical** | `14` §15.5's M7 row: the §8 scenario set runs, **six PNGs exist**, a Playwright trace exists, **zero console errors**. | **Machine-verified** — `14` §15.5 governs |
| **User-facing evidence** | `AGENTS.md` §6's named artifact: a screenshot or short capture of **each** named flow — one Classic run and one Survival run, start to results — with the exact command that produced it. | `15` §5 M7 |
| **Subjective** | `15` §11.5's M7 row: `artifacts/playtest/M7-run.webm` **and** `artifacts/playtest/M7-verdict.md`. | **Owner-accepted, not machine-verified** |

### 3.1 The "five vs six" count — DEFECT, now fully RESOLVED in `15` (all three sites)

**M7's instruction is unchanged and remains: implement SIX §8 scenarios and SIX PNGs, and cite
`14` §8 as the definition site.** What follows records the defect, the correction, and the one
occurrence that was **not** swept.

**The defect as it stood.** `15` said *"five §8 scenarios, five PNGs"* for M7 at **two**
occurrences — `docs/design/15-roadmap.md:1005` (§5 M7's playtest-row paragraph) and
`docs/design/15-roadmap.md:1624` (§11.5's M7 table row, which also read *"`14` §15.5's five
`artifacts/browser/M7-<scenario>.png`"*). **`14` §8 declares six scenarios** and `14` §15.5's M7
row requires **six** PNGs. `14` §15.5's own correction note explains why the count matters:

> *"[corrected 2026-10-30] The M7 artifact cell said "5 named PNGs, one per §8 row" and its gate said
> "all five PNGs exist". Measured against the table it cites, §8 declares **six** scenarios —
> `start a run`, `move and attack`, `select an upgrade`, `pause and resume`, `complete a basic
> encounter`, and `reload and verify persistence` — so the count was wrong by one **from the moment
> §8's persistence scenario was added**, and the gate would have passed on a run that had produced no
> screenshot for persistence at all."*

`14` §15.5's gate condition reads: ***"PASS** iff every §8 scenario's assertions hold **and** all
six PNGs exist. **FAIL** on any scenario assertion, any console error, or a missing artifact — a
scenario with no screenshot is not evidenced (`AGENTS.md` §6)."* `14:1017` had recorded the
mismatch as a hand-off to `15`'s owner (tracked as `14` §Deferred item 15).

**Resolution — verified in this session, not assumed.** *[recorded 2026-10-31]* `15`'s owner
corrected both textual sites. Re-measured:

- `docs/design/15-roadmap.md:1005` now reads *"(`six` §8 scenarios, six PNGs, a trace, zero console
  errors)"*.
- `docs/design/15-roadmap.md:1625` (the §11.5 M7 row) now reads *"the **six** §8 scenarios, six
  PNGs, a trace"*, and carries a **correction note** immediately below the table:
  *"[corrected 2026-10-31] Both M7 sites in this document said 'five §8 scenarios, five PNGs' …
  Re-derived from `14` §8's row count, not adjusted by one."*
- `grep -n 'five §8\|five PNGs' docs/design/15-roadmap.md` now returns **only that correction note
  itself** — no live claim.

**✅ The residue is now CLOSED — re-verified 2026-10-31 by a later pass.**
In `15` §11.5's M7 row, the **Artifact cell** had been missed by the first correction and still read
***"`14` §15.5's five `artifacts/browser/M7-<scenario>.png`"*** while the same row's *observation*
cell and the §5 M7 paragraph both said six. **That cell has since been corrected to six.**
Re-measured after the fix: `grep -n 'five' docs/design/15-roadmap.md` returns **only** the correction
note (a tombstone, which is correct) and the phrase *"the five questions"* — the observer's playtest
questions, of which the row genuinely lists five. **No live count claim in `15` says "five" any
more.**

The sequence is worth keeping, because it is the lesson: the first correction swept the two sites a
report had named, and the miss was a **cell inside one of those very sites**. A targeted fix has to
re-measure the whole row, not just the strings a report pointed at.

**Why the instruction is unchanged even though `15` now agrees.** A worker implementing the gate
must count scenarios from **`14` §8's row list**, which is the definition site — not from a prose
count in a milestone narrative, which is what decayed here. `14` §15.5's note states the standing
lesson: *"Two stale copies of one count in two documents is the same defect class §15.6's note
records."* A gate that **passes with the persistence screenshot missing** is precisely the failure
`14` predicted, and it is the most likely way M7's gate goes green while asserting less than it
reads.

**Playwright DOES apply to M7** — this is a real browser gate, the second of three (`14` §15.5's
M6/M7/M8 rows). **Contrast with M2–M5, which must NOT ship a Playwright assertion.**

### 3.2 The six scenarios, named from `14` §8

| # | Scenario | What it asserts (`14` §15.5's M7 row) |
|---|---|---|
| 1 | `start a run` | phase is `RUN_ACTIVE`; HUD present |
| 2 | `move and attack` | position moved by the expected distance; ≥1 `DamageDealt`; run timer advanced (`R-1.15`) |
| 3 | `select an upgrade` | overlay closed; phase back to `RUN_ACTIVE`; chosen upgrade present in `uiState()` |
| 4 | `pause and resume` | phase `PAUSED`; `runTimeS` frozen across a tick loop; resumes (`R-14.9`) |
| 5 | `complete a basic encounter` | waves advance; region-clear reward fires (`R-1.6`, `R-1.10`) |
| 6 | `reload and verify persistence` | (`14` §8's sixth row; the full assertion set is `14` §15.5's **M8** row) |

**Every scenario also attaches `page.on('console')` / `page.on('pageerror')` collectors and asserts
the set of `error`-level messages is empty** (`14` §8's console-error gate) — *"A single console
error fails the scenario."*

**Artifacts:** `artifacts/browser/M7-<scenario>.png` per scenario — **6 named PNGs, one per §8 row**
— plus `artifacts/browser/M7-trace.zip`. **Count them from `14` §8's rows, not from `15`'s prose.**
`15`'s two narrative sites now say "six"; **one artifact cell still says "five"** — see §3.1.

### 3.3 The `window.__horden` surface the specs assert on

`14` §8 declares the test API: `window.__horden` with `uiState()`, `phase()`,
`dispatchSelection(idx)`, `isRunning()`, `saved()` — and `14` §15.3 adds a **sixth** member,
`renderStats()`, for the render counters. **The surface is dev/test-guarded so it is absent in
production** (`14` §13 item 2). **A browser test that asserts on a member the surface does not
declare is a vacuous contract** (`AGENTS.md` §4) — which is why `saved()` was promoted from
undeclared to declared.

## 4. Work breakdown — ordered tasks

**Scopes are `15` §5 M7's, and this is the one scope `15` §4.1 verifies clean** — *"unchanged — all
four are real `10` paths"* — with the single carve-out that **`src/app/**` is partitioned, not
owned**: `15` §6 assigns `src/app/main.tsx`/`index.html` to **M0** (frozen), `src/app/dev/**` to
**M1**, and `src/app/App.tsx`, `src/app/routes/**`, `src/app/run/**` to **M7**.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | **The app shell and routing.** The composition root, routes, the run composition root. | `src/app/App.tsx`, `src/app/routes/**`, `src/app/run/**` (**M7's partition**) | **M6's gate landed** (`15` §6: M7 ∥ M6 NOT SAFE) | `08` §3.1's routing decision is followed; `08` §3.1a places the pre-route `Start` (N-1) and `Boot` (N0) screens; M7 **edits `main.tsx` only to add a mount, never to restructure** (`15` §6) | M |
| **T2** | **The navigation graph and the no-dead-ends rule.** | `src/ui/**`, `src/app/routes/**` | T1 | `08` §2.1's **15 nodes** and §2.2's edges are all present; **`08` §2.3's no-dead-ends rule holds** — every screen has a way out | L |
| **T3** | **The `Start` (N-1) screen.** The three-option entry screen. | `src/ui/**` | T2 | `08` §2.5's three options; `08` §1.3 records the scope override that admits this screen | M |
| **T4** | **Disabled-and-labelled surfaces.** Every unfinished control, shipped visibly disabled and labelled. | `src/ui/**` | T2 | `08` §2.4's rule and `AGENTS.md` §5's legal partial state. **Concretely: Reroll/Banish ship visibly disabled because `REROLLS_BASE` is 0** (`15` §5 M7 non-goals) | S |
| **T5** | **The mode selector, both modes live.** | `src/ui/**` | T2, **M5's Survival** | **Both modes are live** — `15` §5 M7 requires it, and M5 was added specifically so this control is not fake (`15` §5 M5's Survival note) | S |
| **T6** | **Character selection.** Every displayed field, locked-creature presentation, the transition to a run. | `src/ui/**` | T2 | `08` §5.1's **every displayed field**; `08` §5.2's locked presentation; `08` §5.4's disabled states | M |
| **T7** | **The HUD, fed only by the throttled projection.** | `src/ui/**` | T1, T2 | **`08` §6.1's data channel, stated once**: *"UI reads a render-layer view-model published at most once per frame — never the sim directly"* (`AGENTS.md` §3). `08` §6.3's **10 Hz heartbeat** is a rule, not an implementation detail | L |
| **T8** | **The boss health bar (phased) and the region/wave indicator.** | `src/ui/**` | T7 | `08` §6.6/§6.7 | M |
| **T9** | **The level-up overlay.** Candidate cards, rarity presentation, reroll/banish/skip affordances, keyboard/mouse interaction, disabled states, the queued multi-level case. | `src/ui/**` | T7 | `08` §7.1–§7.7; `08` §7.7's relationship to the **pause matrix** (`02` §6) is respected; `08` §7.6's queued multi-level case works | L |
| **T10** | **The two UI-side build reducers (A6).** Each reset at `Run` mount. | `src/ui/**` | T9 | `15` §5 M7: *"the two UI-side reducers A6 requires, each reset at `Run` mount"*. **`UiState` carries no 'build summary' field and this milestone does not ask `02` for one** (`08` §4's A6 closure) | M |
| **T11** | **Pause and resume.** | `src/ui/**` | T7 | `08` §8.1/§8.2; **`R-14.9`** — `PAUSED` freezes all gameplay systems, the pause UI is React/Zustand state and **does not mutate sim**; resuming clears the accumulator. **`R-18.9`** — entering and leaving a non-`RUN_ACTIVE` state does not advance gameplay streams and leaves no partial tick | M |
| **T12** | **Run results.** The results screen, the reward/unlock reveal sequence, retry semantics. | `src/ui/**` | T11 | `08` §8.3–§8.5; the payload is **M5's `RunResult`**, consumed not re-derived (`12` §1.1) | M |
| **T13** | **Settings (N7) + the settings overlay (N11).** | `src/ui/**`; `src/services/settings/**` | T2 | **`08` §11.1's setting list**; `08` §11.2's where settings live; `08` §11.3's live-vs-restart. **A5's boundary:** `12` §5.2's `SettingsDoc` declares **three** fields; the other **seven are session-only** and carry the **"not saved between sessions (not in this phase)"** helper text (`15` §5 M7; `AGENTS.md` §5's legal partial state) | M |
| **T14** | **The input model.** OS capture → `InputFrame`; the default key map; pointer lock; the rising-edge rule; focus order; the unbound-key policy. | `src/services/input/**` | T7 | `08` §10 owns all of it: §10.2's key map, §10.3's pointer lock, §10.5's **browser-reserved keys the game does not control**, §10.6's **rising edge only**, §10.7's `Tab`/focus/pointer lock, §10.8's unbound-key policy, §10.9's focus order for `Start`, §10.10's full key inventory. **`R-14.6`** binds: exactly one `InputFrame` per rendered frame. **`R-14.8`** binds: the same `InputFrame` sequence and `runSeed` produce the same hash | L |
| **T15** | **The damage-number eviction counter (A4).** | `src/ui/**` | T7 | `15` §5 M7: *"the damage-number eviction counter A4 requires"*. **The overflow policy is `13`'s, not the UI's** — `08` §4's A4 closure withdrew "accumulate, do not drop silently" and keeps `09`'s below-the-cap aggregation | S |
| **T16** | **The `window.__horden` test API.** Five members plus `renderStats()`. | `src/app/dev/**` (**M1's partition**) or `src/ui/**` — see the note below | T7 | **Six members**, dev/test-guarded, **absent in production**. `14` §8 declares the surface; §15.3 adds `renderStats()` | M |
| **T17** | **The browser specs.** The six §8 scenarios. | `tests/browser/**` | T16, T5, T9, T11, T12 | **Six** PNGs, one per scenario, plus the trace; **zero console errors** across all of them | L |
| **T18** | **The two user-facing flow captures.** One Classic run and one Survival run, start to results. | `artifacts/browser/**`, `artifacts/playtest/**` | T17 | `15` §5 M7: *"a screenshot or short capture of **each** named flow"* with the exact command | M |
| **T19** | **The §11.5 M7 playtest row.** `M7-run.webm` + `M7-verdict.md`. | `artifacts/playtest/**` | T18 | The verdict answers the **five** questions in the observer's own words, **written before discussing it with anyone** (`15` §11.5) | S |

**Est.** is relative size only — `15` §3 makes a milestone a repo state, not a time box.

> **Scope note on T16 — flagged, not invented.** `14` §8 declares the `window.__horden` surface and
> `14` §13 item 2 records it as *"dev/test-guarded"*, but **no document assigns the surface a
> writing path**. `15` §5 M7's scope is `src/ui/**`, `src/app/**`, `src/services/input/**`,
> `src/services/settings/**`, `tests/browser/**`; `src/app/dev/**` is **M1's partition** (`15` §6)
> and M1's fixture loader is dev-gated *"and absent from production"*. **The design is silent on
> whether the test API extends M1's `src/app/dev/**` or lives in `src/ui/**`.** This plan does not
> choose. **The dispatch must name the file**, because per `15` §6's `src/app` partition, a worker
> who edits `src/app/dev/**` is editing M1's frozen prefix.

## 5. Order and dependencies (why this order)

```
M6 gate landed (hard precondition — M7 ∥ M6 is NOT SAFE)
   └─► T1 shell/routes ─► T2 nav graph ─┬─► T3 Start ─► T5 mode selector
                                        ├─► T4 disabled surfaces
                                        ├─► T6 character select
                                        ├─► T7 HUD ─┬─► T8 boss bar/region
                                        │           ├─► T9 level-up ─► T10 reducers
                                        │           ├─► T11 pause ─► T12 results
                                        │           └─► T15 damage-number counter
                                        └─► T13 settings
   T14 input ◄── T7
   T16 test API ◄── T7        T17 specs ◄── T5,T9,T11,T12,T16
   T18 flow captures ◄── T17  T19 playtest row ◄── T18
```

Three ordering claims, each with its reason:

1. **M6's gate first, and this is a `15` §6 serialization, not a preference.** *"M6 ∥ M7 — **NOT
   SAFE — serialized**. M6 ships damage numbers; M7 must render them through `13`'s overflow policy
   (A4, now closed in `08` — the *artifact* is still shared). Both also write the projection
   consumer. **M7 waits for M6.**"*
2. **T7 precedes T9/T11/T12/T15, because the HUD data channel is a rule, not a preference.** `08`
   §6.1 states the channel once and `AGENTS.md` §3 makes it binding: **UI reads a render-layer
   view-model published at most once per frame — never the sim directly.** A HUD built against live
   sim objects would have to be rewritten to pass M7's own gate, and `AGENTS.md` §4's **no per-frame
   React state** rule makes the shortcut a defect rather than a shortcut.
3. **T17 comes after T5, T9, T11, T12, T16 — every scenario needs its surface.** The `select an
   upgrade` scenario asserts the overlay closed and the chosen upgrade present in `uiState()`;
   without T9 and T16 there is nothing to assert, and a spec written early would assert something
   vacuous (`AGENTS.md` §4).

**What M7 blocks.** `15` §5 M7: **nothing.** *"M7 is the last **content** milestone before
persistence."* ***[revised 2026-11-02]* `15` §M7's line now reads "content", because **M7.5 was
inserted between M7 and M8** (`docs/plans/M7.5-KICKOFF.md`). M7.5 is an inserted enabler that
makes M7's gate reachable; it does not close M7 and does not change M7's deliverables.***

**Concurrency.** `AGENTS.md` §2 caps workers at **4 in flight**. M7 is serialized against M6
(`15` §6). Within M7, T3 ∥ T6 ∥ T13 ∥ T14 are disjoint prefixes and are the widest safe fan-out.
**`src/app/**` is the one prefix three milestones touch** and `15` §6 partitions it explicitly:
M0 → M1 → M7 is a total order, so no two writers ever hold it at once.

## 6. Interfaces this milestone freezes or consumes

**Freezes (new).**

- **The routes and the run composition root** (`src/app/routes/**`, `src/app/run/**`) — M7's
  partition, per `15` §6.
- **The UI's settings surface** (`src/services/settings/**`) — M7's prefix; **M8 consumes the three
  persisted fields and does not re-own the service.**

**Consumes (does not own).**

- **`08` in full** — **M7's owner doc and its acceptance criterion.** 15 screen nodes (§2.1), the
  navigation graph (§2.2), the no-dead-ends rule (§2.3), disabled-and-labelled surfaces (§2.4),
  routing (§3), the HUD channel (§6.1) and 10 Hz heartbeat (§6.3), the level-up overlay (§7), pause
  and results (§8), the damage-number cap and overflow policy (§9.2), the **input model (§10)** and
  **settings (§11)**. **This plan cites `08`'s sections and does not restate them.**
- **`02` §9.2's `UiState` projection** — the HUD's only legal channel. `08` §4's A6 closure is
  binding: **`UiState` carries no "build summary" field** and the UI builds it from
  `UpgradeApplied`/`AbilityEvolved` in **its own reducer**, reset at `Run` mount.
- **`R-14.9`** (pause) and **`R-18.9`** (determinism preserved under pause) — M7's pause
  implementation is the first place these can be broken.
- **`R-14.6`** and **`R-14.8`** — the input contract and determinism of control. **M7 owns the OS
  capture side**; the sim side is M1's.
- **`R-1.3`/`R-1.12`** — both modes are a rulebook obligation.
- **M5's `RunResult`** — consumed by T12, never re-derived (`12` §1.1).
- **M6's damage numbers and the projection consumer** — M7 renders them through `13`'s overflow
  policy; **it does not re-own either**.
- **M1's dev fixture loader** (`src/app/dev/**`) — **frozen at M1**; M7 does not touch it (`15` §6).

**Multiplayer seam (`10` §16).** M7 is where S2 and S6 are most exposed:

- **S2 — `InputFrame` carries no player id**, and `R-14.6` latches exactly one frame per rendered
  frame. `10` §16.2 calls this **`cheap-now`**: *"one field's absence is currently **load-bearing**
  and documented as such — keep it that way."* **M7 must not add an owner field to `InputFrame`**,
  even though a co-op input model would want one.
- **S6 — no player dimension in `UiState` or `RenderSnapshot`.** *"Do not add a player dimension to
  snapshot or projection."*
- Per `10` §16.4, a change that would make S1–S8 false must **say so in the same change**. M7
  intends none.

## 7. Tests this milestone adds (mapped to `14` §2's taxonomy)

| Kind (`14` §2) | What M7 adds | Home |
|---|---|---|
| **1 — Unit** | UI reducers (A6's two, A4's eviction counter); settings validation; the input adapter's `InputFrame` synthesis; the rising-edge rule. | `tests/unit/**` |
| **3 — Integration** | The flow through the real registry: **select → run → level-up → apply → results → settle postconditions** (the settle itself is M8's). | `tests/integration/**` |
| **5 — Browser end-to-end** | **The six §8 scenarios**, six PNGs, a trace, zero console errors. **A real gate** (`14` §15.5's M7 row). | `tests/browser/**` |
| **7 — Architecture** | The `src/render/harness/**` deletion assertion must **still pass** (it is M6's addition); no `ui` → `sim` import; no deep imports. | `tests/architecture/**` (M0's) |

**Non-vacuity, and this row's specific risk.** `14` §15.4's controls require every browser row to
**fail on a blank page**; `14` §15.6: *"the M6/M7/M8 rows must keep failing at zero load."* The
specific failure mode this section was written to prevent is a row *"that asserts something
vacuously true — e.g. 'the canvas is present' asserted by a test that passes against `about:blank`"*
(`14` §15.3). **Every M7 scenario therefore names a positive assertion that fails on a blank page.**

## 8. The feel criterion (what the player should feel, how it is checked)

**M7 is the first milestone judged on the real build.** `15` §5 M7: *"Every §11.5 row before it is
judged in the §11.3 harness; M7's is judged on the game, with real content and real caps. That is
why the harness is deleted at M6 and why this row cannot be substituted by an earlier one."*

**What a human should feel at M7.** *"I am playing a game, I understand what killed me, and I want
another run."* `15` §11.3.4: M7 asks **everything**, for the first time.

**How it is checked — the `15` §11.5 M7 row, quoted by its own criteria:**

| Field | Value |
|---|---|
| Command | `pnpm dev`, then `pnpm test:browser -- --grep "@M7"` (per `14` §15.5) |
| The mechanical half | `14` §15.5's M7 row unchanged — **the six §8 scenarios, six PNGs, a trace** (`14` §8; **not "five"** — see §3.1) |
| The five subjective observations, **each failable** | (1) a full Classic run completes; (2) **the player can name the ability that killed them**; (3) the level-up choice is understandable **without reading the docs**; (4) **each of the three playable creatures feels mechanically distinct in its first 30 seconds** (brief §1.3 pillar 4); (5) **the observer wants a second run** |
| The specific **failure** | The observer cannot name the ability that killed them, **or** does not want a second run |
| Artifacts | `artifacts/playtest/M7-run.webm` (one continuous full Classic run) + `artifacts/playtest/M7-verdict.md` (the observer's answers to the five questions, **in their own words, written before discussing it with anyone**) |
| Acceptance | **Owner-accepted, not machine-verified** — and **a capture without a verdict does not satisfy this row** (`15` §11.5; `15` Deferred item 10) |

**Three rules `15` §11.5 attaches, all binding here** (they are stated for the table and M7 is its
sharpest case):

1. **The observation is written before the build, not after the playtest.** A row whose criterion is
   chosen after watching the capture is not a gate — it is a description.
2. **A failed row blocks the milestone; it does not "carry a note."** `AGENTS.md` §9's disposition
   rule applies: a finding is **fixed or rejected in writing with the quoted line**. *"'It's
   subjective' is not a rejection."*
3. **The verdict is recorded in the observer's words, before discussion.** *"That is the one
   procedural defence against a group converging on 'it felt fine'."*

**What cannot be gated, restated so M7 does not try.** `15` §11.6: *"The game is fun"* is
unverifiable and therefore unfailable — *"precisely the defect `AGENTS.md` §5 calls fake
functionality."* Taste, difficulty feel, pacing, *"the camera reads well"* — `14` §11 excludes them
from the taxonomy with §11.5 as the compensating control, and §11.5 is an **observation**, not an
assertion.

**The residual risk peaks at M7.** `15` §11.6: *"a milestone passes its playtest row against greybox
capsules at low load and the *shipped* feel is never re-judged once the world scales up."* M7's row
**is the defence** — it is judged on the real build with real content and real caps, and it is
*"the only row whose failure is about the game rather than a lab."*

## 9. Scalability property that must not break

**The module pair is `src/ui` + `src/app`; the property is that UI cost is bounded by *screen*, not
by *entity count*, and that UI never becomes a second simulation.**

- **The HUD is throttled by design, and that is the scalability mechanism.** `08` §6.3's **10 Hz
  heartbeat** means HUD cost does not scale with entity count or frame rate. A worker who pushes
  per-frame entity data into React re-introduces the cost the heartbeat exists to avoid, and breaks
  `AGENTS.md` §4's **no per-frame React state** rule at the same time.
- **UI never reads the sim.** `AGENTS.md` §3: the HUD's legal channel is the view-model. At the
  stress scene's load, a UI that read live sim objects would be a per-frame O(n) traversal on the
  main thread — the exact shape of cost `13` §2.1's decomposition has no line for.
- **React owns menus, HUD and screens; it does not own entities or positions** (`AGENTS.md` §4).
  This is what keeps the UI's cost independent of the population.
- **The input path is O(1) per frame.** `R-14.6` latches exactly one `InputFrame` per rendered
  frame; `08` §10.6's rising-edge rule means a held key does not rescan. `10` §16.2 S2 notes this
  seam is *"nearly free"* precisely because the frame is a small POD.
- **Content scaling:** adding a screen is `10` §7.10's *"Add a new UI screen"* recipe — **it must not
  require editing an existing screen** (`AGENTS.md` §3's behaviour-is-data-driven goal, applied to
  UI).
- **The multiplayer axis.** S2's `cheap-now` status is *"load-bearing and documented as such — keep
  it that way."* Spending it (adding a player id to `InputFrame`) to make a UI feature easier
  converts the design's cheapest seam into an expensive one.
- **Nothing in M7 raises a cap.** `15` §5 M7 non-goals: Reroll/Banish ship **visibly disabled**
  because `REROLLS_BASE` is 0 — the legal partial state (`AGENTS.md` §5), not a cap to raise.

## 10. Traps and known risks

**Trap: the "five vs six" count.** See §3.1. **Implement SIX; cite `14` §8.** `15`'s owner corrected
both narrative sites on 2026-10-31, but **one artifact cell in `15` §11.5's M7 row still says
"five"** — the residue is at `docs/design/15-roadmap.md:1625`. **This is the single most likely way
M7's gate passes vacuously**, because a worker who counts from that cell ships a gate that passes
with the persistence screenshot missing.

**Trap: A4, A5 and A6 are all CLOSED — they are deliverables, not defects.** `15` §5 M7's table
verifies each against its owner document and finds each conformed. **M7's job is to consume the
conformed behaviour, not to re-adjudicate it:**

| ID | What M7 implements | The conformed decision M7 consumes |
|---|---|---|
| **A4** | the damage-number **eviction counter** | `08` withdrew "accumulate, do not drop silently": **the overflow policy is owned by `13`, not the UI**, and `09`'s below-the-cap aggregation is kept |
| **A5** | the **seven session-only** settings with their helper text | `12` §5.2's `SettingsDoc` declares **exactly three** fields; the rest are session-only and must say so |
| **A6** | the **two UI-side reducers**, each reset at `Run` mount | `UiState` carries **no** "build summary" field and **M7 does not ask `02` for one** |

**`15` §5 M7 is explicit:** *"If M7 finds any of these three still contradictory at implementation
time, that is a **new finding** with a new line number, not a re-opening of A4/A5/A6."*

**Trap: `08` is the acceptance criterion, not a suggestion.** The owner's instruction is that
UI/UX is critical and *"everything follows it"*. **Where M7's convenience and `08` disagree, `08`
wins.** Three specific places a worker is most likely to shortcut: the HUD channel (`08` §6.1), the
10 Hz heartbeat (`08` §6.3, *"restated as a rule"*), and the key/focus contract (`08` §10.7/§10.9 —
`Tab`, focus, pointer lock). `08` §10.5's list of **browser-reserved keys the game does not
control** is a hard boundary, not advice.

**Trap: `08` §2.4's disabled-and-labelled rule is `AGENTS.md` §5's legal partial state.** A control
that renders but does nothing is **fake functionality**; a control that is **visibly disabled and
labelled** is not. Reroll and Banish are the concrete instances.

**Trap: pause is a determinism surface.** `R-14.9` and `R-18.9` together: pause must freeze
gameplay systems, the pause UI must **not mutate sim**, and resuming must **clear the accumulator,
never bank paused time**. A pause that leaves a partial tick breaks the replay guarantee, and the
M7 `pause and resume` scenario is written to catch exactly that (`runTimeS` frozen across a tick
loop).

**Trap: `Tab` and pointer lock.** `08` §10.7 owns it; the browser's own focus behaviour is a real
constraint and `08` §10.5 enumerates what the game cannot bind.

**Trap: the `window.__horden` surface must be absent in production.** `14` §13 item 2 and `08`'s own
posture: a dev/test guard that merely hides rather than compiles out leaves a test-only back door in
a shipped build.

**Trap: the six-member count.** `14` §8 declares **five** members and `14` §15.3 amends the surface
to **six** by adding `renderStats()`; `14` §Deferred item 12 records the amendment and notes §8's
prose and item 5's count *"are corrected by this item, not by editing §8 in place"*. **A spec
asserting on a member the surface does not declare is a vacuous contract** — the same class of
defect as the five-vs-six count.

**Trap: `src/app/**` has three owners.** `15` §6 partitions it **M0 → M1 → M7**; M7 writes
`App.tsx`, `routes/**`, `run/**` and **edits `main.tsx` only to add a mount, never to
restructure**. And **T16's test API has no declared home** — see §4's scope note.

**Trap: the harness is already deleted.** `15` §11.3.5's existence assertion is M6's; if M7 finds
`src/render/harness/**` present, that is an M6 finding, not an M7 cleanup.

**Trap: M7's gate needs a running app, and the command surface is a declared TODO.** `<pm> run dev`
comes from `15` §5 M0 / `14` §15.5; the package manager is pinned at M0 (`15` §9). **Until M0
lands, nothing in this plan is runnable** — `AGENTS.md` §10 calls that a known, dated gap.
`AGENTS.md` §6's honest fallback applies: if the flow cannot be produced in a headless session, M7
is reported **"complete-sim / unverified-render"** in those words and left to the owner — **never
called done**.

## 11. Out of scope for this milestone

- **Achievements, accounts, monetisation, social** — *"all are defects if they appear"*
  (`AGENTS.md` §5; `15` §5 M7 non-goals).
- **No reroll or banish functionality** — they ship **visibly disabled** because `REROLLS_BASE` is 0
  (`15` §5 M7 non-goals).
- **No persistence.** M8 adds Essence, permanent upgrades, unlocks and statistics that survive a
  reload. M7's settings service touches `src/services/settings/**`; the **durable** save is M8's
  (`src/services/save/**`).
- **No new sim behaviour.** M5 closed the simulation; **M7 is a consumer** (`15` §5 M5: *"After M5,
  the simulation is complete and every remaining milestone is a consumer."*).
- **No new rendering behaviour.** M6 owns the renderer; M7 renders what M6 draws.
- **No new dev system.** M7 consumes M1's overlay, M6's perf overlay and the test API; it invents
  none.
- **No Playwright spec for M2–M5** — those rows are capture-only by design. M7's Playwright row is
  its own (`14` §15.5).
- **No co-op, no split-screen** (`10` §16.2 S2/S6).
- **No new command invented for `AGENTS.md` §10**, and **no scope beyond the MVP ceiling**
  (`AGENTS.md` §5).