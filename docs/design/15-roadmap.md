# 15 — Roadmap, milestones, and the agent-coworkable build

**Status:** authoritative for sequencing. Draft for owner approval.
**Owner layer(s):** all (L0 `core` … L6 `app`). This document sequences work; it owns no module internals.
**Depends on:** `DESIGN-CHARTER.md` (§1 ownership table, §2.5 stack, §4 authoring waves), `01-core-rules.md` (all numbers, cited by `R-*`, never restated), `AGENTS.md` (§2 delegation, §3 modularity, §4 engineering, §5 scope, §6 evidence, §9 done), `docs/horden_spec_and_development_plan_init.md` §20 (MVP ceiling), §21 (phases), §24 (first-dispatch scope), `14-testing.md` (the gates each phase points at), `REVIEW-FINDINGS.md` (the open defects that gate M0).
**Referenced by:** `README.md`, `00-overview.md`, `OPEN-QUESTIONS.md`, every implementation phase.
**Rule IDs owned:** none. Every number belongs to `01-core-rules.md` and is cited by ID.

Contents: §1 the core/payload split · §2 why this shape · §3 the milestone ladder · §4 the
per-milestone contract format · §5 M0–M8 · §6 dependency map and parallelism · §7 what a
sub-agent must be handed · §8 the concurrency and write-scope rules · §9 version pinning ·
§10 what this document does not own · **§11 fun-permitting conditions — the feel-check, the
tuning loop, and the per-milestone playtest gates** · `## Deferred (needs a decision)`.

*[revised 2026-10-30]* **§11 is appended; §1–§10 are unchanged by its addition.** Sections 1–10
are cited by other documents (`14` §15 cites `15` §3.1 and §5; `04`, `07`, `08`, `09`, `11`,
`12`, `13` and `16` cite this document's phases and its §3.3), so nothing above §11 is
renumbered, reordered or reworded — the same append-only discipline `AGENTS.md` §1 imposes on
rule IDs, applied to section numbers for the reason recorded in `14` Deferred item 9.

---

## 1. The core/payload split

**The design set is 17,307 lines. Less than a third of it is core.** *[revised]* The "less than a
third" claim is the **ceiling** (31.3%, §1.1); the measured core is **24.5%**. The single most
important decision in this roadmap is which documents a milestone *cannot* start without, and
which are **payload** — read at the moment a specific behavior is implemented, never a gate on
anything.

> **Measurement, and how to re-take it.** *[revised]* Every figure in this section was previously
> a stale transcription — the predecessor text claimed "13,470 lines across 16 docs plus
> `AGENTS.md`", a number *smaller than the set without* `16-object-specs.md`, which the same
> sentence counted. Reverse-solving it implied a **negative-length `AGENTS.md`**, so the figure
> was impossible as defined, not merely out of date. All figures below are re-measured from disk
> on **2026-10-30 21:26 MDT**, and the command is stated so the measurement can be repeated
> rather than trusted:
>
> ```
> wc -l docs/design/*.md AGENTS.md          # → 17,420 total
> wc -l docs/design/*.md                    # → 17,132 (20 docs)
> ls docs/design/*.md | wc -l               # → 20 documents
> ```
> **The count is 20 documents, not 19** — `HANDOFF-16-to-11.md` was added after the first
> measurement, and `16-object-specs.md` was counted in the 19. Re-run the command; do not trust
> the number below.
>
> **This total moved four times inside one session** — 16,251 → 17,187 → 17,307 → 17,420 — because
> sibling documents were being edited concurrently throughout. That volatility is the point: a
> line total over a *live* set is a photograph, not a constant, and a reader six weeks from now
> must re-take it rather than trust it. **Any figure in this section without its command and its
> timestamp beside it is stale on sight.** The *ratios* — core ≈25%, ceiling ≈31% — are the
> durable claim; the absolute counts are not. (The core and ceiling counts below are likewise a
> snapshot: they moved 4,147→4,234 and 5,134→5,414 across the same session for the same reason.)

### 1.1 Core — small, frozen, and load-bearing

| Doc | Why it is core | Frozen by |
|---|---|---|
| `AGENTS.md` | The constitution. Binds every session. | Read-only, amended only by owner |
| `DESIGN-CHARTER.md` §2 | Units, timestep, entity handles, the layer model, the extensibility contract, the determinism seams | M0 |
| `01-core-rules.md` | The rulebook. Every number and formula. | M0 for *shape*; values stay tunable forever |
| `02-simulation.md` §1–§7, §9–§12 | The engine: loop, ECS, IDs, RNG streams, determinism contract, snapshot/projection boundary | M1 |
| `10-modules.md` | The separability spine. Where every file goes and what may import it. | M0 |
| `13-performance.md` §3, §5–§6 | Caps and the pooling contract, which constrain the engine's data layout from the first commit | M1 |
| `14-testing.md` §1–§5, §12–§13 | The harness and the gates. A milestone with no gate is not a milestone | M0 |

**Measured 2026-10-30 21:26 MDT.** The set is **17,307 lines across 19 documents including
`AGENTS.md`** (`wc -l docs/design/*.md AGENTS.md`). The core *sections* named in the table above
total **4,234 lines — 24.5% of the set**. The counting method matters, so it is stated:
`AGENTS.md` and `01` and `10` count in full (they are core whole); `charter` counts only §2 (77
lines); `02` only §1–§7 and §9–§12 (670); `13` only §3, §5–§6 (127); `14` only §1–§5 and
§12–§13 (559).

The **ceiling** — counting all seven core documents at 100% (`288 + 150 + 1089 + 897 + 1424 +
567 + 999` at the moment of measurement), which overstates it because `02`, `13` and `14` are
core only in part — is **5,414 lines, 31.3%**. Everything left over is payload.

*[revised]* The predecessor figures were core 3,924 (29%) / ceiling 4,994 (37%). Both were
wrong in the same direction and for the same reason: the denominator was stale by one document,
so a *sharper* core fraction was reported as a larger one. The corrected split is core **4,234
(24.5%)** / ceiling **5,414 (31.3%)** — core is **under a quarter** of the set, and the
conclusion this section draws is unaffected: the payload set is larger than either stale figure
implied.

### 1.2 Payload — loadable, swappable, never a gate

`03` (combat), `04` (abilities), `05` (progression), `06` (enemies), `07` (world), `08` (UI),
`09` (presentation), `11` (content schemas), `12` (save) are **loaded when the milestone that
needs them is dispatched, and never before**. A worker on M3 reads `03` and nothing else from
the payload set. The detailed SKILL-level specs — the standard-ability and passive counts of
`01` **R-10.15**, the elite modifiers, the hazard records, the screen-by-screen UI — are
**content authoring**, and they belong to the milestone that ships them, not to the architecture
that carries them. *[revised]* The counts were previously written out here as "8 abilities / 5
passives"; `AGENTS.md` §1 forbids design prose restating a number the rulebook owns, so they are
now cited by ID.

**The test for whether a doc is core:** *if this doc changed tomorrow, how many already-written
files would break?* If the answer is "the ones in one subsystem", it is payload.

### 1.3 The consequence for delegation

Because core is small, **a milestone's dispatch is mostly a pointer, not a spec dump.** The
dispatch for M3 says: read `AGENTS.md`, `01` §5–§8, `03`, `10` §3. That is four documents and
~1,900 lines — inside one worker's comfortable context. The failure mode this avoids is the
one that produced the current defect set: seven authors each holding the whole ~16,000-line
brief, each inventing where a sibling was silent.

---

## 2. Why this shape — three rules the current design already earns

### 2.1 The layer model is what makes parallel work safe

`AGENTS.md` §3's downward-only imports are not tidiness; they are the **concurrency
mechanism**. Two workers can edit `sim/combat` and `services/save` simultaneously without
coordination because neither can import the other. Every milestone below is scoped to a layer
or a small set of adjacent layers precisely so that its write scope is *provably* disjoint
from its neighbours' — enforced by lint, not by trust.

This is why **M0 must land the boundary lint before any gameplay work.** Without it, every
parallel milestone is an unenforced promise. `AGENTS.md` §3: "if a check does not exist yet,
writing it is part of the change that needs it."

### 2.2 Determinism is the seam that lets sim and render work in parallel

`02` §9's `RenderSnapshot` + `UiProjection` contract means the entire sim can be built and
tested **headless** while `09` builds rendering against a fixture snapshot, and neither waits
for the other. The replay state hash is the integration test between them. This is the single
highest-leverage property in the design, and the roadmap protects it by making the snapshot
type an M1 deliverable, not an M5 discovery.

### 2.3 Content-as-data is what makes later milestones cheap

Because abilities, enemies, upgrades and evolutions are records rather than code branches
(`charter` §2.4), the milestone that adds the second elite is a **content file plus a registry
line** — not a code change. The roadmap therefore schedules content authoring *late and in
bulk*, after the systems that consume it are proven.

---

## 3. The milestone ladder

**Eleven milestones** *(count corrected 2026-11-05, owner-approved doc batch: this line read* "Nine milestones," *stale since `M7.5`'s insertion; `15` §11.1's own measured self-count states* **"eleven milestones, eight table rows in §3.1"** *(scope restored in this citation, closure round 2026-11-05; voided fragment, quoted: "eight table rows" — unscoped it reads against §3's own ten-row ladder table (`M⁻¹`, `M0` … `M8` — no `M7.5` row there), while the §11.1 sentence that makes the count scopes it: "The ladder in §3.1 covers eleven milestones … in eight table rows")* — `M⁻¹`, `M0` … `M8` with `M2–M5` one combined row *)*. Each is a **mergeable, testable state of the repo**, not a time box. The
ordering is strict: no milestone starts until its predecessor's exit gate has been **run and
evidenced** in the session that claims it (`AGENTS.md` §6, §9).

> **Post-verification revision.** This document was verified by an independent session that
> authored none of it. Three faults were found that made the ladder **unworkable as first
> sequenced**, and all three are fixed below: **M0's entry condition was unsatisfiable inside
> M0** (F1 — now M⁻¹, a separate fix round ahead of M0); **M1 could not compile at the layers
> it declared** (F3 — `content` was in nobody's layer list); and **two of three claimed parallel
> pairs were not disjoint** (F4/F5 — layer-level disjointness does not imply file-level
> disjointness). The verifier also caught a **missing MVP requirement** (F2 — Survival mode was
> in no milestone) and **six citations to finding IDs that do not exist** (F6). Corrections are
> marked *[revised]* in place.

| M | Name | Layers | Primary docs | Exit gate (one line) |
|---|---|---|---|---|
| **M⁻¹** | Defect fix round | n/a (docs) | `REVIEW-FINDINGS` | All **7** blockers closed ~~6~~; each fix reviewed by a session that authored neither it nor the register. *[Corrected 2026-10-31: this gate read "All 6 blockers", inheriting a stale count from `REVIEW-FINDINGS` §10, whose summary row said 6 while §2 carried 7 subsections with 7 distinct IDs. `REVIEW-FINDINGS` §16 rules the authoritative count is **7**, and §14.1 dispositions all 7 as FIXED. See §16 and §17 before reading the gate as met. §17 records that the independence half of this condition is **not** satisfied. And the independent reviews that *did* run (`task-23`, `task-24`) each returned HIGH findings against the fixes — F1/F2 in `01`/`03`, and R-01 in `08` — so **`AGENTS.md` §9's closure test is not met either**: a round that produces a high finding has not closed, and these are findings *about this round's own fixes*. The gate is therefore open on three counts, not one. M0 stays gated.]* |
| **M0** | Boundary and contract freeze | L0, L1, **L4, L6**, tooling | `AGENTS.md`, `charter` §2, `10` | Lint + arch test enforce the layer model; `core` **and** `content` compile; negative import test fails the build; **the canvas shell boots in a browser** — `<pm> run dev` + captured empty canvas |
| **M1** | Headless deterministic engine | L0, L1, L2, **L3, L5, L6** | `02` §1–§7, `13` §3/§5–6, `01` R-1/R-2/R-16/R-18 | A seeded headless run replays to an identical state hash, twice, in CI; **dev overlay works and is absent from the production build** |
| **M2** | Combat core | L2, **L4** | `03`, `01` R-5–R-8, **`16` §5, `13` §11.1, `02` §9.1** | Damage/status/targeting rules pass headless unit tests; pools round-trip; **plus the §11.3 feel-check harness and its §11.5 playtest rows** |
| **M3** | Build system | L1, L2 | `04`, `11`, `01` R-9–R-10 | An upgrade offer is generated, applied, persisted in-run, and replayed to the same hash |
| **M4** | Enemies and spawning | L1, L2 | `06`, `01` R-11 | The director holds the caps under the stress scene; boss FSM steps deterministically |
| **M5** | World, stages and Survival | L1, L2 | `07`, `01` R-1/R-13 | A Classic run advances region 1→2→3 **and a Survival run reaches its first boss**, headlessly — **as amended 2026-11-01: the terminal-run half of this row is M6's first deliverable, not M5's; see §5 M5's SPLIT note.** *[Corrected 2026-11-01, M6 review round finding D4: this one-line gate still assigned the terminal-run requirement to M5 after §5 M5's gate was split, which is the inter-document staleness class `14` §957 records this project getting burned by.]* |
| **M6** | Render and presentation | L4, L2, L3, L5 | `09`, `13` §7/§9, `02` §9.1 | The M1 replay renders; budgets measured on the stress scene at all three tiers |
| **M7** | UI and the playable loop | L5, L6, L3 | `08`, `05`, `02` §9.2 | A human plays a full Classic run **and a Survival run** in the browser; flow evidenced per §6 |
| **M8** | Persistence and meta | L3, **L1** | `12`, `05`, `01` R-15 | Essence survives reload; a v1 fixture migrates forward to the current version |

### 3.1 When it runs in a browser, and when it is playable

The ladder is ordered *sim first, browser last*, which is deliberate (`AGENTS.md` §4: the sim
must run with no WebGL context and no browser). The consequence is worth stating plainly,
because "the design is progressing" and "there is something to open" are different claims:

| Milestone | Opens in a browser? | Playable by a human? | What a visitor actually sees |
|---|---|---|---|
| **M⁻¹** | No | No | Nothing. Docs only — no source tree exists. |
| **M0** | **Yes — a blank canvas** | No | A page that boots and paints an empty `<canvas>`, proving the shell and the build work. **No game, no HUD, no input.** |
| **M1** | No (M0's shell still opens, but shows the empty canvas) | No | Nothing new. The engine runs headlessly in CI; the browser build does not mount it. M1 has a **dev overlay**, which is a debug surface, not a game surface — a human reads numbers in it, not a world. |
| **M2–M5** | **Yes — the feel-check harness (§11.3)** | **No — a lab, not a game** | The **§11.3 harness**: the milestone's own behaviour, drawn through `16` §5's placeholders, with damage numbers and hit flashes from `02` §8.2's `DamageDealt`. M2 shows the damage lab, M3 adds a real level-up offer, M4 the real archetypes and spawn director, M5 the run. **There is no menu, no HUD, no results screen and no win condition** — those are `08`'s and land at M7. A visitor is not shown it: it is dev-gated. |
| **M6** | **Yes — moving 3D** | **Almost** | The M5 replay *renders*: rooms, enemies, VFX, damage numbers, camera. It is a **replay, not a game** — input is not wired to a controllable character yet. |
| **M7** | **Yes — the game** | **Yes — first playable** | The real thing: menus, character select, HUD, level-up overlay, pause, results. **This is the first milestone a human can play end to end.** |
| **M7.5** | **No change** | **No change — still not playable** | **Nothing new for a visitor.** M7.5 changes no surface: it makes a run reach a **terminal `RunResult`** (the fixture's self-diagnosis names three blockers — B1 portal charge, B2 boss encounter, B3 Survival termination — **B2 is stale; B1's mechanism exists but does not fire under the fixture's zero-input tape; B3 is unverified. See the §M7.5 deliverables — do NOT read this as "all three stale".** ***[corrected 2026-11-02]* This cell said "all three are stale", which was true of the round-2 draft and became FALSE when round 3 measured B1: `portalChargeTicks` stays 0 not because no writer exists but because the fixture's tape is identically zero. A blanket "stale" over three blockers with three different statuses is the same over-claim the §M7.5 text corrects in detail.*** and closes one defect class, so that **M7's gate becomes reachable**. **It is the milestone that makes M7 possible, not the one that delivers it.** ***[corrected 2026-11-02]* An earlier draft of this cell said "a visitor sees exactly what they saw before, **which is nothing**" — which contradicts the **M6 row immediately above**, where a visitor sees the M5 replay render: rooms, enemies, VFX, damage numbers, camera. The honest statement is that **M7.5 adds no surface on top of M6's**: a visitor sees exactly what they saw at M6 — the replay — and nothing more.*** |
| **M8** | Yes | Yes + persistence | Adds Essence, permanent upgrades, unlocks, statistics that survive a reload. |

*[revised 2026-10-30]* **The table above is amended from M2 onward by §11.3's feel-check
harness** — the first version's rows read "**M1–M2** | No" and "**M3–M5** | No | Nothing new",
which was accurate for the ladder as it stood and is the gap §11.1 measures. The rows are
corrected here because §3.1 is the table the rest of the document and `14` §15.5 read from; the
reasoning, the §5 analysis and the artifact are §11.3's and are not restated here.

**The honest summary, revised: M0 gives you something to open, M2 gives you something to test
the feel of, M6 gives you something to watch, M7 gives you something to play.** Between M0 and
M6 the app is still a shell around a headless engine: a **stakeholder** opening the site sees an
empty canvas from M0 to M6, and the harness does not change that — it is dev-gated, it is
labelled prototype art, and it is not a game. What changes is what a **developer or designer**
can feel, and when: from M2 rather than M7. That distinction is the whole amendment, and it is
stated here so no reader mistakes the harness for a product surface.

**The expectation-management cost of the sim-first ordering is unchanged and is not a defect** —
it is the price of `AGENTS.md` §4's determinism requirement, which cannot be verified through a
renderer. What §11.3 changes is that the *tuning* input is no longer deferred to the same
milestone as the *stakeholder* demo. **Two different audiences, two different dates, and until
this revision the ladder conflated them.**

> **M0's browser claim was unsupported and is now made true.** *[revised]* The first version of
> this table asserted "M0 — **Yes — a blank canvas**", justified in `M0`'s own deliverable text by
> "M0's exit gate runs a dev server". **That justification was false**: M0's exit gate was
> `<pm> install && <pm> run lint && <pm> run typecheck && <pm> run test` — no browser step at all
> — and M0's write scope contained **no `src/app/**`, no `src/render/**` and no `index.html`**, so
> no page could have been served. `AGENTS.md` §6 requires a phase's user-facing flow to be
> evidenced **with the exact command**; a canvas claim with no command behind it is exactly the
> "described-but-not-run verification" that rule forbids. The claim and the gate are now changed
> **together** — see M0's `Deliverables`, `Write scope` and `Exit gate` — so the table above is
> backed by a runnable step rather than an inference.

### 3.2 Development mode

**No milestone currently owns a development mode, and that is a gap in this ladder** — raised
by the owner and now assigned. The need is concrete and has three distinct uses:

1. **Troubleshooting a determinism failure.** When a replay hash diverges, the worker needs to
   see *where*: tick number, which system, which entity, and the two differing values. Reading
   a hash mismatch out of CI output is not tractable.
2. **Testing during M1–M5, when nothing is on screen.** For five milestones the only way to
   observe the sim is a test assertion. Without a debug surface, every intermediate check is a
   bespoke throwaway script.
3. **Exercising states that are slow or lucky to reach by playing** — a specific elite, a
   specific evolution, a specific boss phase, full enemy caps. Reaching these by normal play
   makes M3–M5 verification take minutes per attempt.

| | Decision |
|---|---|
| **Milestone** | **M1 — the first milestone with a running sim.** It must not wait for the renderer; uses 1–2 are needed *before* M6 exists. |
| **Scope** | A debug overlay + a scripting hook, **gated behind an explicit dev flag** and **absent from a production build** (tree-shaken, not merely hidden). |
| **Deliverables** | Tick counter and current state-hash; per-system timing against `13` §3's budget; the five RNG stream states (`01` R-16.1); entity and pool counts vs their caps; a **hash-diff view** naming the first diverging field between two tapes; headless scene setup by fixture name; step/pause/advance-tick controls. |
| **Layer** | The overlay is **`ui` (L5)**, the fixture loader is **`app/dev` (L6)**, and both are named in M1's scope. *[revised]* The first version said "`tests`/tooling" while M1's scope put the loader at `src/app/dev/**` — a third instance of the layer/scope mismatch this round is fixing. |
| **Exit gate** | The overlay renders in dev, is **absent from the production bundle** (assert by grepping the built output), and the hash-diff view localises a deliberately corrupted tick to the right field and system. |
| **Gating mechanism** | **`[DEFAULT — see OPEN-QUESTIONS Q-17]`** build-time flag for the heavy instrumentation, plus a narrow read-only overlay behind a URL parameter. *[revised 2026-10-31]* The marker was the bare `[DEFAULT — OPEN-QUESTIONS]`; it now cites `Q-17`, and Deferred 8's two remaining halves are dispositioned in `DECISIONS-REGISTER.md` **`D-11`**: **(c) a separate `dev` entry point — answered for M0's config as "no, single Vite input"** (the shipped `vite.config.ts` embodies it); **(b) whether a shipped build carries dev surface — deferred to the owner** as `Q-17`, trigger "the first build that ships to a non-developer". Recorded as a **default, not a commitment**: see FIX 8 in M1. The deliverable's *shape* and the exit gate are mechanism-independent, so M1 is **not gated on Deferred 8**. |

> **FIX 8 — M1 is no longer gated on an open decision.** *[revised]* This section assigned the dev
> mode to M1 while its own **Deferred item 8** said the gate mechanism was undecided and
> "changes M1's write scope and its exit gate". A milestone may not be gated on an undecided
> question (`AGENTS.md` §5; this document's own rule). **Resolution: M1 keeps the dev mode in a
> narrow, mechanism-independent shape; the mechanism is a documented default; Deferred 8's
> remaining items (a separate `dev` entry point; whether a shipped build carries any dev surface)
> are product/build-config questions that change no deliverable below and are off M1's critical
> path.** What M1 builds is exactly what M1's own verification needs — nothing scaffolded for a
> milestone that has not arrived (§5), and the parts aimed at M2/M4/M6 stay with those
> milestones. Reasoning: the three uses below are all *determinism debugging* needs that exist the
> moment a sim runs, so moving the dev mode to M6 would leave four milestones with no way to
> observe the sim except bespoke throwaway scripts — and the narrow shape is the smallest
> reversible option (`AGENTS.md` §8).

**The hard constraint — this is the whole reason it needs stating.** A dev overlay is the most
tempting place in the codebase to break the architecture:

- It must **not** be a back door into `sim`. Debug reads go through the same L5 view-model every
  other UI surface uses (`AGENTS.md` §3: "UI reads a render-layer view-model … never the sim
  directly"). If the overlay imports sim internals, it becomes the exact upward import that
  LAY-1 was, and the architecture test would be enforcing a rule the dev mode ignores.
- It must **not** feed state back into the sim. Debug stepping is a *driver* of
  `stepSimulation(sim, dtTicks, input)`, not a mutation of sim state — otherwise the dev mode
  becomes a second, untested path to the same gameplay outcome, and the replay guarantee stops
  meaning anything.
- Every debug affordance is **manufactured input or observation**, never a gameplay shortcut
  that skips a rule. Spawning a specific elite by fixture is legal (it is a seeded setup); giving
  the player permanent i-frames is not.
- Following `AGENTS.md` §5, an unfinished dev affordance ships **visibly disabled and labelled**,
  or it does not ship. A dev button that does nothing is fake functionality in a debug costume.

**The dev mode is a deliverable like any other: it is built when a milestone needs it, not
scaffolded ahead of use** (`AGENTS.md` §5). M1 builds the hash/tick/stream core; each later
milestone extends it with the view its own verification requires — M2 the damage breakdown, M4
the spawn-director cap view, M6 the frame-time breakdown per `13` §7.

### 3.3 Objects and the model pipeline

The owner's requirement: *"solid object design — characters, monsters — not beautiful models,
just workable for testing, plus importing common 3D model formats so we can replace the model
afterward. Keep it lightweight."* Three parts, and it is worth separating them because two are
mostly already designed and one was genuinely missing.

| Part | Where it lives | Status |
|---|---|---|
| The GLB **authoring contract** (units, Y-up, +Z forward, feet-centre pivot, clip names, material/texture/bone caps) | `09` §11.3 | **Already specified.** Cites only; not re-authored. |
| Per-**class** tri budgets and the failure fallback (capsule/sphere/box sized to the collision shape) | `09` §11.3, §11.6 | **Already specified.** |
| Per-**object** spec — one authoritative record per object with its real dimensions, budget, clips, collision volume, placeholder and `glbPath` | `16-object-specs.md` (**new**) | **The gap.** Class budgets existed; per-object values did not, so "swap the model later" had no contract and a placeholder's size was invented per implementer. |
| **Import** of common formats (glTF/GLB, FBX, OBJ) | `09` §11 (new intake section) | **The gap** — *in the design*, now closed: `09` §11.4–§11.6 specify the intake path. **The implementation is an M6 deliverable**, owned at `src/services/assets/**`. |

> **Reconciliation — "Already specified" vs "an M6 deliverable".** *[revised]* The first version
> of this table said the import pipeline was "**The gap**" while M6 listed it as a deliverable
> with **no owning path in scope** — and a neighbouring row's "Already specified" could be read
> as covering it. The distinction that resolves it: **`09` owns the contract the intake step
> enforces** (§11.3's authoring rules, §11.4's accepted formats, §11.6.1's manifest), and
> **M6 owns the converter and loader that implement it** at `src/services/assets/**`. "Already
> specified" describes the *specification*, not the *artifact* — a specified thing still needs a
> milestone to build it, and that milestone needs a path. Both halves now say the same thing
> (`AGENTS.md` §1: `09` owns, M6 conforms and implements).
| The object record **schema** | `11` §5 (new record) | **The gap.** `modelId` was an opaque string (`11:149`) with no schema record behind it, so the thing an artist replaces had no definition site. |

**Sequencing.** Objects and intake land at **M6**, not earlier: M1–M5 are headless and need no
mesh at all, and building an asset pipeline before anything renders would be scaffolding ahead
of use (`AGENTS.md` §5). M6 is also where the `13` §7 draw-call and triangle budgets first bite,
which is what makes the budgets in the spec checkable rather than aspirational.

**What is deliberately NOT being built** — stated so it does not creep in later (§5):

- **No runtime importer.** FBX/OBJ parsing happens at **build time**. Shipping format parsers
  the game never uses would bloat the bundle against `13`'s budget posture and put a
  non-deterministic parse path in the app. The artifact that ships is always a conforming GLB.
- **No in-game asset browser, no modelling tools, no DCC plugin.** Those are a separate product.
- **No claim that any asset exists.** Per §5, every object ships either as a real conforming
  GLB or as a **visibly labelled placeholder** — `status: placeholder` in the spec, the loading
  screen saying "prototype art" (`09` §11.10). "Workable for testing" means *provably sized and
  swappable*, not *finished*. *(Corrected: this cited `09` §11.7, which is "Texture compression
  and mipmaps"; the placeholder-labelling obligation is §11.10, "Placeholder strategy for the
  MVP". A citation that resolves to a real but wrong section is the dangerous kind — an
  implementer lands in a texture section and ships unlabelled prototype art, which `AGENTS.md`
  §5 forbids.)*

**The property this buys.** A model is replaceable with **no code change**: `modelId` resolves
through the registry, the spec fixes pivot/forward-axis/clips/scale/bounds, and the intake step
enforces the contract against an incoming file. That is the owner's stated goal made mechanical
rather than aspirational.

**M8 is last, not because persistence is unimportant, but because it is the one subsystem that
depends on the *shape* of everything above it** — `RunResult` is its only input, and `RunResult`
is not final until M5. Building it earlier would mean building it twice. This is also why
`12`'s own contract (`12` §1.1 "a run is never saved — only the run RESULT is") is the right
boundary.

**M⁻¹ exists because a gate cannot be met before the work that satisfies it.** *[revised]* The
first version of this ladder required M0 to close all blockers before it began — but four of
the six blockers are schema and interface defects in `04`, `05` and `11`, which are M3's and
M4's documents. M0 would either have been permanently blocked or would have had to absorb M3's
design work, violating its own non-goal. The register already assumes a separate fix round;
this makes it explicit and puts it *before* the architecture freeze, which is the only ordering
that works.

---

## 4. The per-milestone contract format

Every milestone below is written to the same eight-field shape. A dispatch that cannot fill
all eight fields is not ready.

```
1. Goal          — one sentence, observable.
2. Read          — the exact document sections, and nothing else.
3. Write scope   — workspace-relative prefixes; disjoint from every parallel milestone.
4. Deliverables  — named files/artifacts.
5. Exit gate     — the command(s) that must pass, and the evidence to paste.
6. Non-goals     — what this milestone must NOT build (§5 scope creep is a defect).
7. Blocks        — milestones that cannot start until this one's gate passes.
8. Owner         — the coordinator assigns; the worker is fresh and read-only to all else.
```

**Write scope discipline.** Scopes are directory prefixes, and **two concurrent milestones
never share one**. Where work must cross a boundary — as M2 and M4 share `01` — the rule is:
**the rulebook is edited by exactly one worker at a time**, and any rule addition is appended
to the end of its section (`AGENTS.md` §1: IDs are never inserted).

**Every milestone below states its write scope explicitly.** *[revised]* The first version of
this document set an eight-field readiness bar and then filled only six of the fields in all
nine milestones — omitting `Write scope`, the field the whole parallelism argument in §6 rests
on. The verifier's point was exact: **layer-level disjointness does not imply file-level
disjointness**, and without a stated scope the two unsafe pairs (M3∥M4, M6∥M7) were
undiscoverable from the document alone. Scopes are now given as concrete path prefixes derived
from `10-modules.md` §3, not from layer names.

### 4.1 The scope derivation, verified against `10` §3.1

*[revised]* The sentence above was **false when it was written**. The scopes were *presented* as
derived from `10` §3.1 but **six prefixes across four milestones** named directories that appear
nowhere in `10`:

```
grep -cE 'sim/status|sim/build|sim/choices|content/combat' docs/design/10-modules.md   → 0
grep -c 'content/regions\|content/elites\|content/schemas/save' docs/design/10-modules.md → 0
```

The earlier verifier checked that the **cited sections existed** and demanded a `Write scope`
field — then never validated that field against the module map it claimed to derive from. That is
how an invented path survives a review: each half is checked alone, and the relation between them
is not. **All ten scopes are re-derived below, and the derivation is the table, not the claim.**

| M | Current scope (before) | Per `10` §3.1 (after) | Verdict |
|---|---|---|---|
| **M⁻¹** | `docs/design/**` | unchanged — no source tree exists | **OK** |
| **M0** | `package.json`, `tsconfig*.json`, `.eslintrc*`, `dependency-cruiser.config.*`, `src/core/**`, `src/content/registry/**`, `tests/architecture/**` | + `src/app/**` (entry), + `src/render/**` (canvas host), + `index.html` | **AMENDED (FIX 3)** — exit gate claimed a browser step the scope could not serve |
| **M1** | `src/sim/**`, `src/core/**`, `src/content/registry/**`, `src/ui/debug/**`, `src/app/dev/**`, `tests/determinism/**`, `tests/fixtures/replays/**` | + **`src/services/clock/**`** | **AMENDED (FIX 2)** — the accumulator its own gate needs had no owner; layers amended to L0/L1/L2/**L3/L5/L6** (FIX 6) |
| **M2** | `src/sim/combat/**`, **`src/sim/status/**`**, **`src/content/combat/**`**, `tests/unit/combat/**` | `src/sim/combat/**` (incl. `status-effects/`, `collision/`), **`src/sim/systems/**`** (the SystemDef files for the six systems M2 delivers — see PW-2 below), **`src/content/keys/**`**, `tests/unit/combat/**`, + **`src/render/harness/**`** (the §11.3 feel-check harness) | **FIXED (FIX 1)** — both bolded invented paths replaced. **AMENDED (§11)** — `src/render/harness/**` added for M2's own evidence; a child of `10` §3.1's existing L4 `src/render/`, deleted at M6 per §11.3.5. **AMENDED (PW-2)** — `src/sim/systems/**` added for M2's own SystemDef files (`targeting`, `ability`, `projectile`, `collision`, `damage`, `status-effect`): `10` §3.1/§3.2 (the path-list owner) places them there; this consumer's scope was missing them |
| **M3** | `src/content/abilities/**`, `src/content/upgrades/**`, `src/content/evolutions/**`, **`src/sim/build/**`**, **`src/sim/choices/**`**, `tests/unit/build/**` | + **`src/sim/abilities/**`**, **`src/sim/upgrades/**`**, **`src/sim/progression/**`** (level-up/choice path only), `src/content/keys/**`, `src/content/registry/**` | **FIXED (FIX 1)** — `sim/build` and `sim/choices` **invented**; offers are `sim/upgrades/offer-generator.ts`, the wrapper `sim/progression/choice-gen.ts` |
| **M4** | `src/sim/spawn/**`, `src/sim/ai/**`, `src/content/enemies/**`, **`src/content/elites/**`**, `tests/unit/spawn/**` | + **`src/sim/boss/**`** (the FSMs it delivers), `src/sim/combat/drops.ts`, `src/content/keys/**`; elite records at `content/enemies/elites/**` per `10` §7.3's worked example | **AMENDED (FIX 1)** — boss FSMs had no path; `content/elites/**` conflicts with `10`'s own worked example, **escalated** |
| **M5** | `src/sim/world/**`, `src/sim/session/**`, `src/sim/spawn/**`, **`src/content/regions/**`**, `src/content/hazards/**`, `tests/headless/**` | + **`src/sim/stage/**`** (portal/transition/FSM), `src/content/maps/verdant_wilds/**` replaces `content/regions` | **FIXED (FIX 1)** — `content/regions` **invented**; region data is `content/maps/verdant_wilds/`; the portal machine had no path |
| **M6** | `src/render/**`, `src/ui/sim-bridge/**`, `src/sim/snapshot/**`, `tests/perf/**` | + **`src/services/assets/**`**, **`src/services/audio/**`** | **AMENDED (FIX 2)** — declared **L3** with no L3 path; the model import pipeline lives in `services/assets` (`09` §11.6). Layers now L4/L3/L5/L2 |
| **M7** | `src/ui/**`, `src/app/**`, `src/services/input/**`, `src/services/settings/**`, `tests/browser/**` | unchanged — all four are real `10` paths | **OK** — but `src/app/**` overlaps M0/M1 and is **partitioned** in §6 (FIX 6) |
| **M8** | `src/services/save/**`, **`src/content/schemas/save/**`**, `tests/save/**` | `src/services/save/**`, **`src/content/schemas/**`** narrowed to save validators, `tests/save/**` | **AMENDED (FIX 9)** — `content/schemas/save/**` is non-canonical; `10` has a flat `content/schemas/`. Flagged for `10`'s owner |

**Total, counting all ten rows: 3 scopes FIXED (M2, M3, M5 — all invented paths replaced),
5 AMENDED (M0/FIX 3, M1/FIX 2, M4/FIX 1, M6/FIX 2, M8/FIX 9), 2 verified clean (M⁻¹, M7 — though
M7's `src/app/**` is partitioned in §6), plus 1 further amendment by §11 (M2 gains
`src/render/harness/**` for its own feel-check evidence), plus 1 further correction by PW-2 (M2
gains `src/sim/systems/**` — its six SystemDef files, which `10` §3.1/§3.2 place there).** Every row was checked against `10` §3.1; none was
accepted on the strength of the claim alone. The claim above is now backed by this table; if a
future edit changes a scope without changing its row, the claim is false again and this table is
the thing to check.

---

## 5. Milestones

Each milestone states its **write scope** as concrete path prefixes. Two concurrent milestones
must have disjoint prefixes; where they cannot, they are serialized (see §6).

### M⁻¹ — Defect fix round

**Goal.** The design set stops contradicting itself before any code is written against it.

**Read.** `REVIEW-FINDINGS.md` in full, plus the owner doc of each finding being fixed.

**Write scope.** `docs/design/**` (documents only — no source tree exists yet).

**Deliverables.** The 6 blockers and the High findings, **grouped by owner document** — never
one worker editing ten files (`AGENTS.md` §2). Per §1's rule: the owner wins and the *consumer*
conforms; where the owner is genuinely incomplete (`04`'s evolution shape, the missing
`EliteDef` schema, the absent second-elite rule), the **owner is amended**, and each such
amendment is a recorded decision, not a mechanical edit.

**Exit gate.** Each fix carries a before/after quote. Each fix is reviewed by a session that
authored neither the fix nor the register. **Zero outstanding findings** — every finding is
either fixed or rejected in writing with the quoted line and the counter-argument
(`AGENTS.md` §9).

**Non-goals.** No new design. No scope changes. No implementation of anything.

**Blocks.** M0 and everything after it.

**Note on `06-enemies-bosses.md` and `01`.** Several fixes touch the rulebook. Per `AGENTS.md`
§1, **new rules append to the end of their section** — never inserted, because insertion
renumbers every citation after it.

---

### M0 — Boundary and contract freeze

**Goal.** The repo can hold code, and the build mechanically forbids the imports that would
break separability.

**Read.** `AGENTS.md` §3, `DESIGN-CHARTER.md` §2, `10-modules.md` §2/§3/§5.

**Write scope.** `package.json`, `tsconfig*.json`, `.eslintrc*`, `dependency-cruiser.config.*`,
`src/core/**`, `src/content/registry/**`, **`src/app/**`** (the composition root and entry only —
see the partition in §6), **`src/render/**`** (the canvas host only — see below),
`index.html`, `tests/architecture/**`.

> **Scope amended to match the exit gate.** *[revised]* §3.1 claims M0 opens a browser; the first
> version of this scope contained no path that could serve a page, so the claim was
> unbackable. Serving one needs a Vite entry (`index.html`, `src/app/**`) and a canvas host
> (`src/render/scene/**`). Both are **minimal and singular-purpose** — a page that mounts and
> paints — and neither is a placeholder for later work (`AGENTS.md` §5): `src/app/main.tsx` is
> the permanent entry point and `render/scene` the permanent canvas owner, so neither is deleted
> or rewritten by a later milestone. M6 **fills** `render/scene`; it does not create it.

**Deliverables.**
- Project scaffold: Vite + TypeScript strict + the seven layer directories from `10` §3.
- **A bootable browser shell, with the step that proves it.** M0 is the first milestone with
  anything to open: a page that mounts, paints an empty `<canvas>`, and nothing else — **no
  game, no HUD, no input**. It exists to prove the build, the bundler and the layer boundaries
  work end to end, and to give the dev mode a host. The evidence is `AGENTS.md` §6's named
  artifact, not an inference:
  - **Command:** `<pm> run dev` (Vite dev server; the exact script is recorded in §9's pinning
    table at M0, since §10 of `AGENTS.md` is still a TODO placeholder).
  - **URL:** the dev server's own printed origin — `http://localhost:5173/` under Vite's
    default, and **whatever the server prints** if the port is taken. The URL is pasted from the
    run, never assumed.
  - **What "a blank canvas" is observed as:** the page loads with no console error, the DOM
    contains exactly one `<canvas>` element with non-zero `width`/`height`, and its rendered
    output is a single flat background colour. Captured as a screenshot or short clip with the
    command above (`AGENTS.md` §6).
  - **What must *not* be observed:** any HUD, any menu, any entity, any input handling. If a
    visitor sees more than an empty canvas, M0 has built ahead of its milestone and the excess is
    removed whole (`AGENTS.md` §5).
- `dependency-cruiser` rules + `eslint-plugin-boundaries`, generated from `10` §5's IR-1…IR-12,
  **including the `sim-bridge` correction** (`REVIEW-FINDINGS` §2.5 — as written, `10` §3.2
  contradicts its own config).
- The vitest architecture test that parses the import graph.
- `core/` contracts: entity handle, `Rng`, `Clock`, `EventSink`/`EventSource`, `InputFrame`,
  and the snapshot/projection **type declarations** — declared at L0 per `AGENTS.md` §3's
  "types shared across a layer boundary are declared at or below the lowest layer that
  produces them".
- Empty-but-real test harness per `14` §3.
- **`content/registry` (L1) — the minimal `ContentRegistry` interface the M1 signature needs.**
  *[revised]* The first version declared M0 as L0-only and M1 as L0+L2, which left
  `ContentRegistry` (an L1 module per `10` §3) owned by nobody while `createSim(deps)` required
  it (`02` §2). M1 could not have compiled. `content/registry` is scaffolded here — the
  **interface and its lookup**, not the content. Each milestone's `content/*` substore is
  created by the milestone that first needs it.

**Exit gate.**
```
<pm> install && <pm> run lint && <pm> run typecheck && <pm> run test
```
plus a **negative test**: a deliberately added `sim → render` import must fail the build.
Paste the failing output. A boundary rule whose violation does not fail is not enforcing.

**And the browser step, because §3.1 claims one.** *[revised]* The gate above — the whole of the
first version's gate — has **no browser step**, so M0's "Yes — a blank canvas" row rested on
nothing. Per `AGENTS.md` §6 a user-facing flow is evidenced with the exact command, so:

```
<pm> run dev          # paste the URL the server prints
```
Then open that URL and capture the empty canvas per the deliverable above. `AGENTS.md` §6's
honest fallback applies: if this cannot be produced in a headless session, M0 is reported
**"complete-sim / unverified-render"** in those words and left to the owner — never called done,
and §3.1's row is *not* claimed as evidenced.

**Non-goals.** No game logic. No `three` scene beyond the blank canvas that proves the shell
boots. No content records. **Do not scaffold modules for later milestones** (`AGENTS.md` §5) —
the `content/registry` scaffold above is the single declared exception, and it is an *interface*,
not a placeholder implementation; `src/app/**` and `src/render/scene/**` are permanent
single-purpose owners, not scaffolds.

**Blocks.** M1–M8.

---

### M1 — Headless deterministic engine

**Goal.** A seeded world steps 3,600 ticks with no browser, no WebGL and no wall clock, and
replays to a byte-identical state hash.

**Read.** `02` §1–§7 and §9–§12, `13` §3/§5–§6, `01` R-1/R-2/R-14/R-16/R-18, `charter` §2.1/§2.2/§2.6.

**Write scope.** `src/sim/**`, `src/core/**`, `src/content/registry/**`,
**`src/services/clock/**`** (the accumulator's home — see FIX 2 below), `src/ui/debug/**`,
`src/app/dev/**`, `tests/determinism/**`, `tests/fixtures/replays/**`.

> **Layers: L0, L1, L2, L3, L5, L6** — amended to match the scope above. *[revised]* The first
> version declared "L0, L1, L2" while its scope contained `src/ui/debug/**` (L5) and
> `src/app/dev/**` (L6): the list and the scope contradicted each other, and the document had
> already amended **M6**'s layer list for exactly this class of error without amending M1's. A
> milestone that declares a layer must contain a path in it, and one that writes a path must
> declare its layer; both directions now hold. `src/app/**` is also **M7's** prefix — the
> partition that makes that legal is stated in §6.

**Deliverables.**
- The fixed-timestep accumulator with `MAX_SUB_STEPS` and discard-never-carry (`01` R-14.2),
  **at `src/services/clock/sim-loop.ts`** per `10` §3.1 — see the ownership note below.
- ECS: SoA/AoS stores per `02` §4.4, generation-checked handles, defer-free-list allocation.
- `createSim(deps)` and `stepSimulation(sim, dtTicks, input)` with the exact charter §2.6 signatures.
- `SystemRegistry` with 100-spaced ordering keys.
- The five named RNG streams with per-stream state (`01` R-16.1).
- `stateHash()` over **every** `=hashed` field.
- `PoolRegistry` with the reset-on-acquire contract (`13` §5.2).
- The replay harness: tape load, replay, hash compare.
- **Development mode, core half** (§3.2), in the **narrow** shape chosen below. The dev-gated
  overlay at `src/ui/debug/**`: tick counter, current state hash, the five RNG stream states,
  per-system timing vs `13` §3, entity and pool counts vs caps, **and the hash-diff view that
  names the first diverging field between two tapes** — that last one is the whole reason this
  lands here rather than at M6. Plus the fixture loader at `src/app/dev/**` for headless scene
  setup by name, and step/pause/advance controls driving `stepSimulation`.

> **FIX 2 — the accumulator M1 is gated on now has an author, and it is M1.** *[revised]* M1's
> gate is the fixed-timestep accumulator, and `10` §3.1 places that at
> `services/clock/sim-loop.ts` — **L3**. The first version of this milestone declared L0/L1/L2 and
> scoped `src/sim/**` and `src/core/**` only, so **the accumulator its own gate depends on was in
> nobody's write scope**: M1 could not have built the thing it was gated on, and no milestone
> claimed `src/services/**` at all. `src/services/clock/**` is now M1's. `src/services/**` as a
> whole is **partitioned, never owned wholesale**, because its subtrees have different
> first-needers — and `grep -c 'src/services' docs/design/15-roadmap.md` previously returned 3,
> of which **one was a scope prefix** (`services/save`, M8) and two were prose about
> `services/input`; the layer had no coherent owner. The partition:
>
> | `services` subtree | Owner | Why it is theirs |
> |---|---|---|
> | `services/clock/**` | **M1** | The accumulator *is* M1's gate (`01` R-14.2); it drives `stepSimulation`. |
> | `services/input/**` | **M7** | OS capture → `InputFrame` needs a browser and real input (`01` R-14.6). Already M7's prefix. |
> | `services/settings/**` | **M7** | Settings are UI-facing; already M7's prefix. |
> | `services/save/**` | **M8** | `SaveService`, the only IndexedDB writer (`01` R-18.8). Already M8's scope. |
> | `services/audio/**`, `services/assets/**` | **M6** | Audio bus and the GLB/asset loader are presentation-side; M6 is the first milestone needing either (`09` §11.6). |
>
> No two owners overlap, and the two later milestones that consume `clock` (`M6`, `M7`) **import**
> it rather than write it (`10` §5 IR-3: services are injected into sim).

> **FIX 8 — the dev mode is no longer gated on an undecided question.** *[revised]* §3.2 assigned
> the dev mode to M1 on the grounds it is needed "before M6", and M1's non-goals embraced building
> it "five milestones before the renderer does" — while §3.2's own **Deferred item 8** said the
> gate mechanism was undecided and "changes M1's write scope and its exit gate". That made M1
> **gated on an open decision**, which `AGENTS.md` §5 forbids ("a milestone may not be gated on an
> undecided question" is this document's own restatement; §5's rule is *do not create placeholder
> modules for the future*). **Resolution: M1 keeps the dev mode, in a narrow shape whose
> deliverable does not depend on the open choice.** What M1 builds is a **dev-flagged overlay and
> hash-diff view whose gating mechanism is a documented default, not a commitment**:
>
> - The **shape** is fixed and decision-independent: a DOM/HTML panel reading the L5 view-model,
>   a hash-diff that names the first diverging field between two tapes, a fixture loader, and
>   step/pause/advance controls driving `stepSimulation`.
> - The **mechanism** is recorded as the minimal default already in Deferred 8 — *build-time flag
>   for the heavy instrumentation, plus a narrow read-only overlay behind a URL parameter* — and
>   is explicitly marked **`[DEFAULT — OPEN-QUESTIONS]`**. Changing it later changes how the
>   overlay is *reached*, not what it is; no deliverable, scope or gate below depends on which
>   mechanism wins.
> - The **exit gate is mechanism-neutral**: it asserts the overlay renders under *whatever* dev
>   flag is configured and is absent from the production bundle. Both hold for a build-time flag
>   and for a URL parameter with a build-time guard.
> - **What is deliberately deferred:** Deferred 8's item (c), a separate `dev` entry point, and
>   any question of whether a shipped build carries a dev surface at all. Those are product
>   decisions that change *build config*, not this milestone's deliverable, and they are **not**
>   on M1's critical path.
>
> This is the smallest reversible option (`AGENTS.md` §8) and it satisfies §5: M1 builds the dev
> affordances M1's *own* verification needs — nothing is scaffolded for a milestone that has not
> arrived, and the parts aimed at M2/M4/M6 (damage breakdown, spawn-director view, frame-time
> breakdown) stay with those milestones, as §3.2 already says.

**Exit gate.**
```
<p> run test -- determinism
```
Two runs, same seed, same tape, **identical hash**; a third run with a mutated tick must
produce a *different* hash (proving the hash is not vacuous). Then a **pool-invariant test**:
allocate, release everything, assert pool length and zero live objects (`AGENTS.md` §4).

Plus, for the dev mode: the overlay renders under the dev flag, the hash-diff view localises a
deliberately corrupted tick to the right field and system, and **the production build contains
no dev overlay** — assert by grepping the built output for the flag, not by inspection.

**Non-goals.** No combat, no enemies, no content. The world holds a player capsule and
nothing else. **No renderer** — the dev overlay is DOM/HTML, not R3F, precisely so it can exist
five milestones before the renderer does.

**Blocks.** M2–M5.

**Known defect to close here.** `REVIEW-FINDINGS` S8 — `02` §7.4's `=hashed` list omits five
live component stores, so the hash this milestone ships is **blind to portal charge, hazard
cadence, i-frames and knockback immunity**. Fix before M5, or the M5 gate is weaker than it reads.

---

### M2 — Combat core

**Goal.** Damage, statuses, targeting, projectiles and death obey the rulebook, headlessly —
**and are visible to a human in the §11.3 feel-check harness, which is this milestone's own
evidence that they read on screen.**

**Read.** `03` in full, `01` R-3/R-5/R-6/R-7/R-8/R-18, `13` §5, **`13` §11.1 (the counters the
harness shows), `16` §5 (the placeholder build sheet it draws), `02` §9.1 (the snapshot it
reads), `09` §7.2/§7.3 (the only two feedback channels it renders)**.

**Write scope.** `src/sim/combat/**` (includes `combat/status-effects/**`, the effect dispatch
table, and `combat/collision/**`), **`src/sim/systems/**`** (only the SystemDef files for the six
systems M2 delivers — `targeting-system.ts`, `ability-system.ts`, `projectile-system.ts`,
`collision-system.ts`, `damage-system.ts`, `status-effect-system.ts` — per `10` §3.1/§3.2; PW-2
below), **`src/content/keys/**`** (the status/effect key unions this milestone's dispatch table
keys on), `tests/unit/combat/**`, **`src/render/harness/**`** (the minimal-render feel-check
harness, §11.3 — scoped here and deleted at M6 per §11.3.5).

> **PW-2 — why `src/sim/systems/**` is in this scope.** `10` §3.1 is the document that owns the
> project's path list (`AGENTS.md` §1: a shared artifact has exactly one owner), and its tree and
> §3.2 table place **one file per registered system** at `sim/systems/`, with the combat *logic*
> beside it at `sim/combat/` (`targeting.ts`, `collision.ts`, `projectiles.ts`, `damage-pipeline.ts`,
> …). M2 delivers the targeting, ability, projectile, collision, damage and status-effect systems,
> so it must write their six SystemDef files at `sim/systems/` and list them in
> `sim/systems/registry.ts`'s `REGISTRY_DEFS` (`10` §3.1: "the only place systems are listed").
> **This document's M2 scope was the side that was wrong** — it named `src/sim/combat/**` only —
> so the consumer conforms to the owner: `src/sim/systems/**` is added here and to §5's summary
> row. Nothing about `sim/combat/**`'s role changes: the split is *logic in `sim/combat/`*,
> *one registered-system file per system in `sim/systems/`*, exactly as `10` §2.3's L2 row states
> ("`sim/systems/` (one file per system + `registry.ts`), `sim/combat/` (damage pipeline, health,
> status, targeting, collision, projectiles, zones, triggers)"). The scope is the *files* M2
> writes, not the whole of `sim/systems/**`: the systems other milestones own (`spawn`, `boss`,
> `stage`, `experience`, `upgrade`, `cleanup`, …) stay with those milestones.

> **Layers: L2, L4.** *[revised 2026-10-30]* M2 previously declared **L2** only, and the
> feel-check harness of §11.3 is an **L4** artifact. A milestone that writes a path must declare
> its layer — this document has corrected that in both directions three times already (M0/FIX 3,
> M1/FIX 6, M6/FIX 2), so it is corrected here rather than left as the fourth instance.
> `src/render/harness/**` is a **child of the existing `src/render/`** directory that `10` §3.1
> already assigns to L4; it introduces no new layer and no new top-level directory. M2's L4 work
> is the **only** L4 work it does: it is a renderer with a small scene and two event-driven
> feedback channels, not an instancing strategy, not a tier system and not an asset pipeline —
> all three of which stay M6's (§11.3.2 point 1).

> **Scope re-derived against `10` §3.1.** *[revised]* The first version claimed
> `src/sim/status/**` and `src/content/combat/**`. **Neither path exists in `10`**:
> `grep -cE 'sim/status|sim/build|sim/choices|content/combat' docs/design/10-modules.md` → **0**.
> `10` §3.1 places statuses at **`sim/combat/status-effects/`** (per-effect modules +
> `registry.ts`) with the container at `sim/combat/status.ts`, and keys the table on
> `content/keys`. Both invented prefixes are replaced by the paths `10` actually specifies.
> `content/keys` is shared with M3/M4, so per §6 M2's write of it is **serialized** against
> theirs — the key union is appended to, never restructured mid-flight.

**Deliverables.** The damage pipeline with its fixed stage order; stat/modifier recompute;
targeting with the documented tie-breaks; projectile and zone pools; the six statuses with the
stacking table; health/death/DYING pooling.

**Exit gate.**
```
<pm> run test -- combat
```
Per-rule unit tests naming the `R-*` each asserts (a test that cites no rule ID is not a rule
test). Pool round-trip per pooled type. Determinism re-run.

*[revised]* The first version's gate **specified the test's FORM, not a pass condition** — "unit
tests naming the `R-*` each asserts" is satisfied by a test that asserts nothing, which
`AGENTS.md` §4 calls a defect operationally ("a test that still passes when the implementation
body is deleted"). The runnable assertion is now stated:
- **Rule coverage, measurable:** every `R-5.*`, `R-6.*`, `R-7.*` and `R-8.*` ID in the milestone
  Read list resolves to **at least one test whose name contains that ID**, and the suite fails if
  any listed ID has zero. The check is a script over the test list, not a reviewer's impression.
- **Non-vacuity, measurable:** for each pooled type, deleting the pool's `release` body must make
  the round-trip test **fail**. Two runs — with and without the body — and the second must be red
  (`AGENTS.md` §4's operational definition, applied to the pool invariant).
- **Determinism:** the same seed and tape produce an identical state hash across two runs.
- **Paste** the coverage count, the red run, and both hashes. Numbers are measured, never
  estimated (`AGENTS.md` §6).

**Plus the §11.5 playtest rows, which are new and are not part of the gate above.** Two rows
(`pnpm feel --lab damage`, `pnpm feel --lab status`) produce a capture and a verdict. **They are
owner-accepted, not machine-verified**, and the headless gate above is completely unaffected by
them — the harness's absence or failure cannot make the M2 gate pass (`AGENTS.md` §6's two
halves; §11.7 point 3). The rows are listed in §11.5 rather than duplicated here.

**Non-goals.** No abilities or upgrade effects (M3). No enemies (M4) — tests use fixtures, and
the §11.3 harness shows the **damage lab**, not a fight; pulling M4's spawn director forward is
a §5 violation and the harness is explicitly not a licence for it.

**Blocks.** M3, M4.

**Known defect — B7 is CLOSED; what remains is a rulebook item, not this milestone's work.** *[revised]* The first
version told M2 to close `REVIEW-FINDINGS` B7 — "`03`'s pipeline places stage **5b after 5f**, so
`finalDamage` is set before the incoming-damage multiplier runs, and the same document describes
this arithmetic three incompatible ways". **That defect no longer exists**, verified against the
normative rule on 2026-10-31:

| Claim | Verified site | Verdict |
|---|---|---|
| The window's order is normative and named | `01` `R-6.13` — *"The order is fixed: step 5 (defender resistance) → `5f` (floor) → `5c` (per-hit cap) → `5b` (amplifier) → step 6 (shield absorb)."* | **Closed** |
| The window now has **three** sub-stages, not two | `01` `R-6.13`'s table — `5f` (floor, `R-6.7`), `5c` (per-hit cap, `R-12.10`), `5b` (amplifier, `R-8.7`) | **Closed** |
| `finalDamage` is set once, at the end of the window | `01` `R-6.1` — *"set at the **last** of those sub-stages and never rewritten afterwards"* | **Closed** |
| `5c`'s position is not a don't-care | `01` `R-6.13` — *"the alternative (`5f` → `5b` → `5c`) is arithmetically different whenever `0 < damageCapPerHit < MIN_DAMAGE`, so the choice is observable"* | **Closed** |
| The order is pinned by three independent rule constraints, not asserted | `01` `R-6.13`'s three numbered constraints, drawn from `R-6.7`, `R-12.10` and `R-8.11` | **Closed** |

So **M2 has no stage-order fix to perform**, and the instruction to "fix the stage order before
writing the pipeline" is withdrawn: implementing `R-6.13` as written *is* the fix. `03` and `14`
both conform to `R-6.13` — `14`'s pipeline-window row is discriminating (below-floor and capped
pairs that fail under the rejected order), which is what `REVIEW-FINDINGS` §20's **H-2** asked
for; H-2 is therefore closed by that row.

**The condition that was outstanding at this gate — `REVIEW-FINDINGS` §20's H-1 — is now CLOSED by owner ruling.** *[revised 2026-10-31]* The first version of this paragraph read *"the condition that is actually outstanding at this gate is H-1 … implement whichever formula the rulebook carries at the time … if not, M2 implements `R-6.9` as written"*. **That text is withdrawn, because it now instructs a worker to implement the old formula.** H-1 recorded that `R-6.9`'s overkill formula (`max(0, finalDamage − healthBefore)`) contradicted `R-7.3`'s shield-before-health ordering whenever `absorbed > 0`, the two diverging by exactly the absorbed amount. **The owner has ruled and `R-6.9` is amended in `01`** — verified on 2026-10-31:

| Claim | Verified site | Verdict |
|---|---|---|
| Overkill is computed from the damage that reaches health, not from `finalDamage` | `01` `R-6.9` — *"`healthDamage = finalDamage − absorbed`"* | **Closed** |
| The formula now excludes shield absorption | `01` `R-6.9` — *"Overkill is `max(0, healthDamage − healthBefore)`"* | **Closed** |
| `absorbed` is bound to the rule that produces it | `01` `R-6.9` — *"where `absorbed` is the shield absorption of step 6 (`R-7.3`)"* | **Closed** |
| The bound is well-formed: shields cannot over-absorb | `01` `R-7.3` — *"`absorbed = min(shield, finalDamage)`"*, so `absorbed ≤ finalDamage` | **Closed** |
| The test row discriminates the two formulas | `14` §4's overkill row — `absorbed=4` ⇒ `2` (amended) vs `6` (superseded) | **Closed** |

**What M2 must now do, and it is mechanical.** Implement `R-6.9` **as amended**: compute `healthDamage = finalDamage − absorbed` using step 6's shield absorption (`R-7.3`), and record `Overkill = max(0, healthDamage − healthBefore)`. **Do not implement `max(0, finalDamage − healthBefore)`** — that is the superseded form, and the `14` row above fails under it whenever `absorbed > 0`. The unshielded and shielded cases are both asserted in `14`, so an implementation that only ever sees `absorbed = 0` is not covered by a passing test. This is no longer a hand-off or a blocker: **the ruling has landed and M2 has no discrepancy to resolve.**

**What M2 must in fact get right about the window** (this is the live work item, and it is
implementable today because `R-6.13` settles it): apply the floor to the post-resistance value,
the cap to the floored value, and the amplifier to the capped value; set `finalDamage` once at the
end of `5b`; and preserve `R-8.11`'s zero-cap clause (a cap of `0` yields `0 × M = 0`, so a capped
instance deals no damage and applies no status). `14`'s window row covers all three positions.

---

### M3 — Build system

**Goal.** A level-up offer is generated from a seeded stream, applied to the run, and replays
to the same hash.

**Read.** `04` in full, `11` §2–§8, `01` R-9/R-10/R-16.

**Deliverables.** Ability definitions as data + behaviour registry (no `switch` on content kind
outside the registry); the runtime ability instance; offer generation with the rarity walk;
upgrade application; evolution resolution; the content loader + validator + registry.

**Write scope.** `src/content/abilities/**`, `src/content/upgrades/**`, `src/content/evolutions/**`,
**`src/sim/abilities/**`**, **`src/sim/upgrades/**`**, **`src/sim/progression/**`** (the
level-up/choice path only), `src/content/keys/**`, `src/content/registry/**`, `tests/unit/build/**`.

> **Scope re-derived against `10` §3.1.** *[revised]* The first version claimed `src/sim/build/**`
> and `src/sim/choices/**`; **neither appears in `10`** (the same `grep` that caught M2 returns
> 0 for both). `10` §3.1 places offer generation at **`sim/upgrades/offer-generator.ts`** —
> `sim/upgrades/` also holds `eligibility.ts`, `rarity.ts`, `slot-manager.ts`, `level-cap.ts`,
> `apply.ts`, `effect-handlers.ts` and `evolution-resolver.ts` — and the choice wrapper at
> **`sim/progression/choice-gen.ts`**, beside `level-up.ts`, `experience.ts` and
> `derived-stats.ts`. Ability instances live at **`sim/abilities/`**. The invented prefixes are
> replaced by those three real subtrees. `src/sim/progression/**` is scoped as the **level-up and
> choice path only** — `run-result.ts` and `essence-ledger.ts` in the same directory belong to
> M5/M8, so the prefix is narrowed in the dispatch, not left as a directory grab.

**Exit gate.**
```
<pm> run test -- build
```
Offer-generation reproducibility from `(runSeed, drawsSoFar)`; a schema-invalid record fails load
naming **file, field and rule ID** (`AGENTS.md` §4); determinism re-run.

*[revised]* The gate named no command, and "reproducibility" was stated without a pass
condition. Both are now stated: the same `(runSeed, drawsSoFar)` pair drawn twice returns a
**deep-equal offer set** and an **identical `streamAfter`** (the G3 signature question must be
settled for this to be expressible at all); the invalid-record fixture asserts the error message
contains the file path, the field name **and** the `R-*` ID, and the test **fails** if any of the
three is missing. `R-10.15`'s `MVP_STANDARD_ABILITY_COUNT` and `MVP_PASSIVE_UPGRADE_COUNT` bound
the authored set as a scope ceiling — cited by ID, not restated here (`AGENTS.md` §1). Paste the
two offer sets, the two `streamAfter` values and the error message.

**Non-goals.** No evolution *content* beyond the single MVP example. No synergy tags beyond
what R-10 requires.

**Blocks.** M4, M7.

**Plus the §11.5 playtest row** (`pnpm feel --lab choice`) — the harness of §11.3 grows a real level-up offer from the real pool, so the choice's *comprehensibility* has an observation. **Owner-accepted, not machine-verified**; the reproducibility gate above is untouched by it.

**Known defects to close here — three, all blockers.**
- **G3** — `05` calls `generateChoices`, `04` defines `generateOffers`; the caller has no way
  to write `streamAfter` back, so the reproducibility guarantee above is unimplementable until
  the signature is agreed.
- **G1** — `11` §5.5's evolution record contradicts `04` §9.5 on six fields and drops
  `requiredPassives`, so `flame_core` is not required by the landed schema. **`04` owns, `11`
  conforms.**
- **G2** — no `EliteDef` schema exists, so the second elite cannot be authored. Close here or
  at M4, whichever lands first.

---

### M4 — Enemies and spawning

**Goal.** The spawn director respects every cap under load, and enemy behaviour is data-driven.

**Read.** `06` in full, `01` R-11, `13` §3/§10.

**Deliverables.** The five basic archetypes; behaviour-module registry; steering; the spawn
director with budget arithmetic; elites; the Guardian and final-boss FSMs.

**Write scope.** `src/sim/spawn/**`, `src/sim/ai/**`, **`src/sim/boss/**`**,
**`src/sim/combat/drops.ts`** (the reward step R-5.14/R-9.3 the director's kills feed),
`src/content/enemies/**` (includes `content/enemies/elites/**` per `10` §7.3's worked example),
`src/content/keys/**`, `tests/unit/spawn/**`.

> **Scope re-derived against `10` §3.1.** *[revised]* Two corrections. (i) The boss framework is
> **`sim/boss/`** (`boss-fsm.ts`, `boss-move-scheduler.ts`, `arena-mechanics.ts`,
> `boss-damage-rules.ts`, `boss-scaling.ts`, `boss-summons.ts`, `boss-rewards.ts`) — the first
> version delivered "the Guardian and final-boss FSMs" while scoping no path that could hold one.
> (ii) **`src/content/elites/**` is not a `10` path.** `10` §3.1's L1 list names
> `content/elites/`, but its own worked example at `10` §7.3 writes elites to
> **`src/content/enemies/elites/<modifier-id>.ts`**, and §3.2's module table has no
> `content/elites` row — so the tree comment and the worked example conflict. Per `AGENTS.md` §1
> this document **cites the owner rather than choosing**, and `10` is the owner: the scope is
> written to the path the worked example uses, and the discrepancy is **escalated** (§10) rather
> than silently resolved here. `content/keys` is shared with M2/M3 and serialized per §6.

**Exit gate.** The stress scene (`13` §10) holds `MAX_ENEMIES_ALIVE` and `POOL_ENEMY_CAPACITY`
without allocation in the hot path; boss phase transitions step deterministically; measured
numbers pasted, never estimated.

**Non-goals.** No bosses beyond the MVP two. No pathfinding (`06` forbids it).

**Blocks.** M5.

**Plus the §11.5 playtest rows** (`pnpm feel --fight`, `pnpm feel --stress`) — the harness of §11.3 grows the real archetypes and the real spawn director, which is where the questions §11.3.4 reserves for M4 (creature distinctness, threat readability, readability at the cap) become answerable. **Owner-accepted, not machine-verified**; the cap gate above is untouched by them.

**Known defect to close here.** `REVIEW-FINDINGS` 2.2 — R-11.1 requires two elites and the
rulebook spawns one. Add the second selection path as a rule **appended to `01` §11**.

---

### M5 — World, stages and Survival mode

**Goal.** Both MVP modes run to completion headlessly: a Classic run advances through three
regions to the final boss, and a Survival run reaches its first periodic boss and ends.

**Read.** `07` in full, `01` R-1/R-13, `02` §6 (session FSM).

**Write scope.** `src/sim/world/**`, `src/sim/session/**`, `src/sim/stage/**`, `src/sim/spawn/**`
(the Survival cadence only — see the serialization note in §6), **`src/content/maps/verdant_wilds/**`**,
`src/content/hazards/**`, `tests/headless/**`.

> **Scope re-derived against `10` §3.1.** *[revised]* (i) **`src/content/regions/**` is not a `10`
> path** — `grep -c 'content/regions' docs/design/10-modules.md` → **0**. Region data lives at
> **`content/maps/verdant_wilds/`** ("region JSON (gameplay-authoritative) + generated
> `*.colliders.json`"), specified in `10` §3.2's `content/maps/verdant_wilds` row (`07` §2–3).
> (ii) **`src/sim/stage/**` was missing**: this milestone's headline deliverables — the portal
> charge state machine and the region transition — are `sim/stage/portal.ts` and
> `sim/stage/transition.ts`, with `stage-fsm.ts` and `final-boss-gate.ts` beside them. The scope
> previously named no path that could hold the portal state machine it was delivering.

**Deliverables.** The map and its three regions; arena composition; static hazards and
obstacles; the portal charge state machine; the run-end transition to `RUN_RESULTS`.
**Survival mode's cadence** — `SURVIVAL_ELITE_PERIOD_S`, `SURVIVAL_BOSS_PERIOD_S` and the
Survival spawn-budget multipliers of `01` R-1.12 — with its own run-termination condition.

**Exit gate.**
```
<pm> run test -- headless
```
A headless Classic run reaches the final boss and ends with the correct `RunResult`; **a headless
Survival run survives to its first periodic boss, and both modes end with a correct
`RunResult`.** The replay hash is stable across each whole run; the region-clear arithmetic
matches `01` R-1.10 (`REVIEW-FINDINGS` §8 confirms `05`'s worked example is already exact).

*[revised]* The first version **named no command** — it described two runs and left the runner to
guess the invocation, which is the same defect as M2's form-not-condition gate. The command is now
stated, and the condition is measurable: two mode fixtures exist by name, each asserts a terminal
`RunResult` against the `R-1.11` outcome it should carry, and each **fails** if the run does not
reach its terminal state within its tick budget. Paste both run logs and both final hashes.

> **SPLIT 2026-11-01 — this gate named capability outside its own write scope, and could not
> pass.** The gate as written requires a Classic run that *reaches the final boss*. **No item in
> M5's write scope can produce that**, and the scope is not at fault: the world, the stage machine,
> the session FSM, the Survival cadence, the map and the harness are all M5's and all landed.
> What the gate needs additionally is (i) a **player position that moves** — nothing in `src/sim`
> writes `playerX/Y/Z`, and `Player`/`Transform` are classified `"owed"` in the store register;
> (ii) a **boss-encounter start path in a live run** — `startBossEncounter`'s only non-test caller
> is the dev lab at `src/app/dev/fight-lab.ts:366`; (iii) a **Survival termination path** —
> `01` R-1.12 gives Survival no victory state and nothing writes `"lost"`. Measured consequence:
> a Classic run reaches `REGION_COMPLETE` at tick **9900** and `PORTAL_SPAWNED` one tick later, then
> advances **30,099 further ticks with no state change**, because the region-1 portal needs the
> player within `PORTAL_ACTIVATION_RADIUS_M = 3.0` m of anchor `{25,0,-25}` and the player is
> **35.36 m** away at the origin, permanently.
>
> **(i), (ii) and (iii) are carried to M6 as its first work**, not dropped: M6 renders this run, so
> a run that cannot terminate is M6's problem first. **M5's gate is therefore split** — the part it
> could always have satisfied, and the terminal-run part that is M6's precondition:
>
> **M5's gate (as amended).** `pnpm run test -- headless` is **RED, on exactly two fixtures**, and
> that red is the honest and required state — it is not a pass. Measured at `6fcfcd2`:
> `Test Files 2 failed | 157 passed (159)` / `Tests 2 failed | 1667 passed (1669)`, the two failures
> being the two terminal-state fixtures, each of which prints the measured stall in its own failure
> message and names (i)–(iii). Everything else in M5's own deliverable set is **green**: the stage
> machine reaches `PORTAL_SPAWNED` in region 1 at the measured tick; the `R-1.10` region-clear
> arithmetic holds **in both directions** (two awards granted, a third refused citing `R-1.10`, with a
> control proving the sequential-order refusal is a *different* error); the replay hash is stable
> across a whole run **paired with a vacuity control**; the determinism suite passes.
>
> **The two fixtures are ordinary failing tests, NOT expected-failure markers.** *[Corrected
> 2026-11-01, M6 review round finding D2: this sentence previously read "The two terminal-state
> fixtures ship **as explicit expected-failure markers naming (i)–(iii)**". No such marker exists:
> `grep -rn 'it\.fails\|\.fails(\|TODO\|skip' tests/headless/` returns one prose comment, and the
> suite reports `2 failed`, which is what an **unmarked** failure produces. Vitest 4.1.12 supports
> `it.fails`; it was not used. The correction is deliberate and the distinction is load-bearing: an
> unmarked red gate is visibly red, whereas the claimed marker would have described the gate as
> deliberately satisfied while nothing marked it.]* The gap is tracked by the red itself, in the
> gate's own command — **a fixture asserting the stall instead would make the gate green and the
> green false** (`AGENTS.md` §5, §6), which is refused.
>
> **M6's gate gains (i)–(iii) as its first deliverable — and it is now recorded where the gate of
> record lives.** *[Corrected 2026-11-01, M6 review round finding D3: this paragraph previously
> asserted the carry while `15` §M6's own **Exit gate** was never edited — `git diff 6fcfcd2 HEAD --
> docs/design/15-roadmap.md` showed one hunk, `@@ -913,6 +913,41 @@`, entirely inside M5's section —
> so the claim's antecedent existed in no gate at all. That is M5's named defect class, committed by
> the amendment that exists to record the carry. The M6 Exit gate below now carries it explicitly, and
> this paragraph points at it rather than restating it.]* Until they land, no run in this tree reaches
> a terminal `RunResult`, and **M6 cannot render a replay of a run that does not exist.**
>
> *Why this is an amendment and not a lowered bar:* the original gate measured a **milestone-end
> state** that the same section's deliverable list did not contain. That is a contract
> inconsistency, and the correction records it as one rather than leaving a permanent red that a
> later reader would learn to ignore.

**Non-goals.** Region 4+. Challenge Mode. Co-op. All are out of MVP (`01` R-1.3).

**Blocks.** M6, M7, M8.

**Plus the §11.5 playtest rows** (`pnpm feel --run classic`, `pnpm feel --run survival`) — the harness of §11.3 grows the run, so *pacing* and *escalation* have an observation. **Owner-accepted, not machine-verified**; the terminal-`RunResult` gate above is untouched by them.

> **Survival was missing from the first version of this roadmap.** *[revised]* Brief §20.1 lists
> "**Modes** - Classic. - Survival." and `01` R-1.3 makes both a rulebook obligation — the
> string "Survival" appeared **zero times** in this document. That is the inverse of scope
> creep: a ceiling item with no milestone. Without it, M7 would ship a mode selector with
> nothing behind the second mode, which is close to the fake-functionality case `AGENTS.md` §5
> names. Survival's constants are rulebook-owned (`R-1.12`), so this is implementation, not new
> design.

**This is the last sim milestone, and it is the one that closes the payload set.** After M5,
the simulation is complete and every remaining milestone is a consumer.

---

### M6 — Render and presentation

**Goal.** The M5 replay renders, and the frame budget holds at all three tiers.

**Read.** `09` in full, `13` §7/§9, `02` §9.1.

**Write scope.** `src/render/**`, **`src/ui/sim-bridge/**`**, **`src/services/assets/**`**,
**`src/services/audio/**`**, **`src/sim/snapshot/**`** (the `RenderSnapshot` shape only — see
below), `tests/perf/**`.

> **Path corrected after the LAY-1 fix.** *[revised]* This read `src/services/sim-bridge/**`.
> The LAY-1 resolution moved the projection bridge from `services/sim-bridge` (L3) to
> **`ui/sim-bridge` (L5)** — see `10` §2.3 and the new `IR-5a` — because the bridge's job is to
> *write* the UI projection into the Zustand store, which is an L5 write target that cannot be
> hoisted down.

> **FIX 2 — M6 now has an L3 path, so its declared layer is honest.** *[revised]* The first
> version declared layer **L3** while its scope contained **no L3 path at all** — the only
> remaining L3 mention was the *corrected-away* `services/sim-bridge`. Worse, its "model import
> pipeline" deliverable has no home in the scope: `09` §11.6 places the intake path and the
> per-asset manifest in `services/assets` (`content/assets/<assetId>.asset.json` is build-only
> input, `09` §11.6.1). A layer declared with no path in it is a claim with nothing behind it, so
> one of the two had to move. **`src/services/assets/**` and `src/services/audio/**` are now in
> scope** — the loader and audio bus are the two `services` subtrees M6 is the first to need
> (`10` §3.1), and per the FIX 2 partition in M1 no other milestone writes them. The layer list
> and the scope now agree in both directions.

**Deliverables.** The R3F scene; per-class rendering strategy with instancing; the
instance-data bridge; camera rig; VFX; damage numbers; **the audio bus** (`src/services/audio/**`).
**The placeholder object set and the model import pipeline** (§3.3) — this is the first milestone
that needs a mesh for anything, so it is the first that needs the objects and the intake path
that produces them. That pipeline is written at **`src/services/assets/**`** (`10` §3.1: "GLB/
texture/audio loader") with its build-time converter and the per-asset manifest `09` §11.6.1
places at `content/assets/<assetId>.asset.json` — the §3.3 row that says "Already specified"
covers the *authoring contract and grain* (`09` §11.3, §11.6); the **intake path is a deliverable
here**, with a named owning path, not a citation.

*[revised]* §3.3 listed the import pipeline as both "**the gap**" and, one row above, part of a
table whose other rows read "**Already specified.** Cites only; not re-authored." The first
version of M6 then listed the pipeline as a deliverable while scoping **no path that could hold
it** — the deliverable and the scope disagreed. The reconciliation: `09` §11.3/§11.6 own the
*contract the converter enforces*; **M6 owns the converter and the loader that implement it**,
at `services/assets`. Neither document is edited by the other (`AGENTS.md` §1).

**Exit gate.** *[Amended 2026-11-01 — the `(i)–(iii)` precondition.]* **First, the three blockers
carried from M5, which are this milestone's first deliverable and are NOT optional:** (i) a **player
position that moves**; (ii) a **boss-encounter start path in a live run**; (iii) a **Survival
termination path**. Until they land, **no run in this tree reaches a terminal `RunResult`**, and the
rest of this gate cannot be met — a renderer over a run that does not terminate is a lab, not a
replay. The evidence is `pnpm run test -- headless` **green**, where at `6fcfcd2` it is
`2 failed | 1667 passed (1669)` and those two failures are precisely these blockers. *This block was
added by the M6 review round (finding D3): the carry was previously asserted in §5 M5's SPLIT note
only, while **this** gate — the gate of record — was never edited, so the claim's antecedent existed
in no gate at all. See §5 M5.*

**Then the milestone's own gate.** The stress scene measured against `13` §7 at High/Med/Low, with the profiler
output pasted. Tier changes must not alter a single gameplay outcome — rerun the M1 replay at
each tier and confirm an **identical hash**. Plus, for §3.3: **every MVP object in
`16-object-specs.md` resolves to a real asset or a labelled placeholder**, and the intake step
**rejects a deliberately non-conforming model** with a named error (file, field, violated
contract line) rather than silently accepting it.

**Plus the §11.3.5 assertion, which is a real gate and fails if the harness outlives its phase:**
`src/render/harness/**` is **deleted** at M6, asserted by a file-existence check in the
architecture suite (`tests/architecture/**`, M0's) beside the layer rules it already enforces.
**This is the condition that keeps §11.3's harness legal under `AGENTS.md` §5** — evidence, not a
phase built early — and it is the only assertion §11 adds to a machine gate. If the harness is
still load-bearing at M6, that is a finding about an unowned responsibility, not a reprieve.

**Plus the §11.5 M6 playtest row** — the **mechanical half is `14` §15.5's M6 row unchanged**
(counters non-zero and within `13` §7.1/§7.2, tier-invariant hash, zero console errors); the
**subjective half** (`pnpm feel` → `artifacts/playtest/M6-camera.webm`) asks whether the camera
and VFX serve the fight or obscure it, which is `09` §12's own readability rule and the first
point at which it can be checked at all. **Owner-accepted, not machine-verified.**

**Non-goals.** No post-processing beyond the tiers' named bloom/vignette. The anti-goal is
realism (`09` §10.5).

**Blocks.** Nothing directly; M7 requires it (`M7 ∥ M6` is **not** a safe pair — see §6).

**Known defect — A11 is CLOSED; what remains is a hand-off, not a defect.** *[revised]* The first
version told M6 to close `REVIEW-FINDINGS` A11 — "`09` §5.3 pushes a render-derived lock-on yaw
*down* into `services/input`, where it becomes `InputFrame.aimYaw` and therefore changes gameplay
aim, breaking R-14.8". **That defect no longer exists**, verified against all four cited sites on
2026-10-30:

| Claim | Verified line | Verdict |
|---|---|---|
| `09` §5.3's seam was removed | `09:208` — *"that seam is removed, because it made the replay guarantee depend on a render-side value"* | **Closed** |
| Render re-derives nothing | `09:216` — *"Render therefore re-derives **nothing**; it reads the handle the sim publishes"* | **Closed** |
| The register marks it resolved | `09` §14 item 4 — *"**Closed, not open.**"* | **Closed** |
| The snapshot field now exists | `02:552` — `lockOnHandle: EntityHandle \| null;  // sim-owned lock target (R-4.4); publish-only, render reads it` | **Closed** |

So **M6 has no A11 fix to perform**, and the L2 write-scope justification that rested on it is
gone with it. What M6 actually does with `lockOnHandle` is **consume** a field that already
exists: the camera reads the handle the sim publishes (§5.5) and anchors the rig to that entity's
interpolated transform. **`src/sim/snapshot/**` stays in M6's scope for a different and smaller
reason** — the packed entity block and the `alpha` interpolation contract are read at M6's
boundary and any *shape* correction discovered while wiring the renderer lands there. That is a
conditional edit, not a scheduled deliverable: **if the snapshot shape proves sufficient as
specified, M6 writes nothing in `src/sim/snapshot/**` at all**, and its L2 layer listing is
retained only for that contingency.

> **M6's layer list was wrong in the first version, and is now right for a different reason.**
> *[revised]* It declared L4+L3, and the preferred fix for A11 — adding `lockOnHandle` to
> `RenderSnapshot` — wrote `src/sim/snapshot/render-snapshot.ts`, an **L2** file, so M6 could not
> have performed its own assigned fix. That reasoning is now moot: **`02:552` already declares the
> field**, so no milestone owes that write. M6's layers are **L4, L3, L5, L2** — L4 for `render`,
> L3 for `services/assets` and `services/audio` (the FIX 2 path above), L5 for `ui/sim-bridge`,
> and L2 only for the conditional snapshot-shape contingency.

---

### M7 — UI and the playable loop

**Goal.** A human plays a complete Classic run **and a complete Survival run** in a browser,
and both flows are evidenced.

**Read.** `08` in full, `05` §1–§8, `02` §9.2, `01` R-14.9/R-1.3/R-1.12.

**Write scope.** `src/ui/**`, `src/app/**`, `src/services/input/**`, `src/services/settings/**`,
`tests/browser/**`.

**Deliverables.** Every screen in `08` §2; the **mode selector with both modes live**; the HUD
fed **only** by the throttled projection; the level-up overlay; pause; results; settings.

**Exit gate.** `AGENTS.md` §6's user-facing evidence: a screenshot or short capture of **each**
named flow — one Classic run and one Survival run, start to results — with the exact command
that produced it. If this cannot be produced in a headless
session, the milestone is reported **"complete-sim / unverified-render"** in those words and
left to the owner — never called done.

**Plus the §11.5 M7 playtest row, which is the section's whole point.** The **mechanical half is
`14` §15.5's M7 row unchanged** (six §8 scenarios, six PNGs, a trace, zero console errors).
***[corrected 2026-10-31]* Both M7 sites in this document said "five §8 scenarios, five PNGs". Measured against the table they cite, `14` §8 declares **six** scenarios and `14` §15.5's M7 row requires **six** PNGs — `14` had already corrected its own count on 2026-10-30 and recorded the correction; this document was the stale consumer. `14:1017` had flagged it as an open hand-off to this document's owner. Re-derived from `14` §8's row count, not adjusted by one.**
The **subjective half** is four failable observations recorded before discussion:
a full Classic run completes; **the player can name the ability that killed them**; the
level-up choice is understandable without reading the docs; **each of the three playable
creatures feels mechanically distinct in its first 30 seconds**; and the observer wants a second
run. Its artifacts are `artifacts/playtest/M7-run.webm` and `artifacts/playtest/M7-verdict.md`.
**Owner-accepted, not machine-verified, and a capture without a verdict does not satisfy this
row** (Deferred item 10).

**M7 is the first milestone judged on the real build.** Every §11.5 row before it is judged in
the §11.3 harness; M7's is judged on the game, with real content and real caps. That is why the
harness is deleted at M6 and why this row cannot be substituted by an earlier one (§11.6's
residual-risk note).

**Non-goals.** Achievements, accounts, monetisation, social — all are defects if they appear
(`AGENTS.md` §5). Reroll/Banish ship visibly disabled because `REROLLS_BASE` is 0.

**Blocks.** Nothing. M7 is the last **content** milestone before persistence.

***[revised 2026-11-02]* M7 did not reach this gate and is open at `PARTIAL`. M7.5
(inserted above) must make a run reach a terminal `RunResult` before this milestone's gate can
be evidenced at all. M7's deliverables are unchanged; what changed is that a milestone now sits
between it and them. **This line previously read "M7 is the last milestone before persistence",
which the M7.5 insertion makes false as written** — M7 is the last *content* milestone; M7.5 is
an inserted enabler that sits between M7 and M8. **The two documents that quote this line
(`docs/plans/M7-KICKOFF.md:363`, `docs/plans/M7-ui-and-the-playable-loop.md:213`) are corrected
in the same change**, because a stale quotation of this sentence is the defect class this
document's own headers keep recording.***

**Known defects — A4, A5 and A6 are all CLOSED; none is work for M7.** *[revised]* The first
version listed all three as defects "to close here". Each was verified against its owner document
on 2026-10-30 and each has already been conformed. **M7's job is to consume the conformed
behaviour, not to re-adjudicate it.**

| ID | Claim | Verified line | Verdict |
|---|---|---|---|
| **A4** | `08` mandated "accumulate" on damage-number overflow, against `13`'s drop-newest policy | `08:558` — *"the earlier 'accumulate, do not drop silently' policy is withdrawn: the overflow policy is owned by `13`, not by the UI"*, and it keeps `09`'s below-the-cap aggregation | **Closed** |
| **A5** | `08` declared 11 settings persisted against `12`'s 3 `SettingsDoc` fields | `08:664` — *"`12-save.md` owns the persisted save schema and its `SettingsDoc` (§5.2) declares exactly **three** fields"*; `12:339-343` confirms `camSensitivity`, `difficulty`, `reduceMotion` | **Closed** |
| **A6** | `08` read projection fields that do not exist | `08:476` — the missing field is replaced by a **UI-side build reducer** fed by `UpgradeApplied`/`AbilityEvolved`: *"`UiState` carries **no** 'build summary' field and this document does not ask `02` for one"* | **Closed** |

**What genuinely remains for M7** is the *implementation* of those conformed decisions, and it is
listed as deliverables rather than defects: the damage-number eviction counter A4 requires, the
seven session-only settings with their "not saved between sessions (not in this phase)" helper
text A5 requires (`AGENTS.md` §5's legal partial state), and the two UI-side reducers A6 requires,
each reset at `Run` mount. **If M7 finds any of these three still contradictory at
implementation time, that is a new finding** with a new line number, not a re-opening of A4/A5/A6.

***[inserted 2026-11-02]* M7 was opened, ran seven review rounds, and did not reach its gate. It
is still open at `**Status: PARTIAL**`. M7.5 below was inserted between M7 and M8 to make M7's
gate reachable. M7.5 is not a step in the ladder's own numbering — it is inserted, it is bounded,
and it is removed from the critical path the moment its gate is met.***

---

### M7.5 — The gate-blocker and the class

**Goal.** M7's exit gate becomes **reachable**, and one defect class is closed **by mechanism**
rather than by another instance fix.

**Read.** `AGENTS.md`; `docs/plans/M7-handoff.md`; `docs/plans/M7-rereview-read-half.md` §7 and
§9; `02` §9.2; `06`; `13` §6.1; `14` §15.5.

**Write scope.** `src/sim/spawn/**`, `src/sim/ecs/**`, `src/core/perf/**`, `tests/unit/**`,
`tests/headless/**`.

**Deliverables.**

- **A run reaches a terminal `RunResult`.** The two terminal fixtures are **deliberate
  self-documenting reds** that name **three** blockers — **B1** the portal never accrues a charge
  tick; **B2** no boss encounter is ever started; **B3** Survival has no termination path — and
  their own words are *"The run does not hang and does not throw: it SILENTLY LOOPS."*
  **B2's three sub-claims are each false, and B1's mechanism exists but DOES NOT FIRE under this
  fixture.** B1: a writer exists (`movement-system.ts:396`, from `80486e9`) **but the fixture's
  input tape is identically zero** (`classic-run.test.ts:93-95`), so it writes `0` over `0` and
  **`portalChargeTicks` is still `0` after 9901 ticks** — B1's symptom, unchanged. **B1 is live in
  this fixture.** B2's three sub-claims are each false: there are **two** `run.outcome` writers (neither at the cited `:511`), and
  `BossStartSystem` **is** registered in the production registry (`registry.ts:63,224`, order
  250, from `f1678e4`) and **does** consume the drain (`boss-start-system.ts:132`). The fixture
  prose was authored at **`7be4fd4` (11-01 09:15)** — **before** `80486e9` (10:00) and
  `f1678e4` (10:12) — and was never revised. **`4e0f468` (10:30) only *touched* the file**: it
  appended 54 lines of a new test and deleted nothing. ***[corrected 2026-11-02]* This line said
  the message "was last written at `4e0f468`... **after** both fixes landed". **That is false, and
  it is the same error the M7.5 kickoff and contract both corrected — it survived here, in the
  canonical ladder other documents read from.** The staleness argument is stronger stated
  correctly: the prose was accurate when written and rotted under two later commits.*** **So `BLK-C` ("enemies are never spawned") is not established either; only
  the symptom is — and the likeliest binding blocker is that the fixture drives no input at all.** Job 1 re-measures the cause at `ed930c7` from scratch, and the inherited
  diagnosis is the fifth stale enumeration in this project.**
- **The class guard:** a green test over the store surface that **bites in both directions** and
  **states its coverage boundary**.
- **`sim.hotPathAllocs` made real or deleted.** It is declared, initialised to `0`, and **never
  incremented — there is no `+=`, no `++` and no `set()` call anywhere in `src/`**
  (`src/core/perf/perf-counters.ts:66,94,118,134,149,217,232` are the only non-comment mentions
  **within `src/`**; **outside it, `tests/unit/spawn/stress-scene.ts:391` is an executable
  `+= 0` and `stress-scene.test.ts:144` asserts `toBe(0)` against it — a test that cannot fail
  while line 391 reads `+= 0`**), so `AGENTS.md` §4 has **no enforcement anywhere in this
  project**.
  > ***[resolved 2026-11-02]* DELETED by M7.5 Job 3, under `AGENTS.md` §5.** The second legal
  > outcome was chosen, because the setter had **no production caller** and the gate designed to
  > drive the counter (`tests/perf/allocation-guard.test.ts`, named at `14-testing.md:680`) **was
  > never built**. A counter that reads `0` structurally is fake functionality: it reads as
  > evidence. What replaces it is real — the per-surface allocation-guard tests, each stating its
  > own coverage boundary. **The claim above that §4 had "no enforcement anywhere" is now
  > partially repaired, not fully: A9's coverage is per-surface, and a whole-sim instrument is
  > open work (`13` §6.3 clause 1).** `13` §6.3/§12, `14-testing.md` and `09-presentation.md` were
  > amended in the same change.***
- **The enumeration:** the class's costumes, their live instances, and the count of false *"no
  remaining instances"* claims — **three, in M7 alone**.

**Exit gate.** `G1` a Classic run reaching a terminal `RunResult`, with the command and its
output; `G2` the class guard shown RED against a reverted instance and GREEN on the tree;
`G3` `sim.hotPathAllocs` real or deleted, with line numbers; `G4` the enumeration's **coverage
stated and defended, with its exclusions named**.

**Why G4 is a gate condition.** *"No remaining instances"* was claimed wrongly **three times in
M7** — the third time about a seam M7 had declared **CLOSED in round 1**, and which round 7 found
live. **A coverage claim that does not name its exclusions is not a coverage claim** (§6: *"a
verification claim is only as strong as the enumeration behind it"*). **And a count must carry
the revision it was measured at** — the coordinator measured the same surface at 133 and 131 on
two revisions and initially cited a third number without either.

**Why this milestone exists — the measurement.** M7 ran **seven review rounds** and the gate did
not move. Each fix introduced the next defect: round 4's optimisation introduced round 5's
BLOCKER; round 5's blocker fix introduced round 6's HIGH; round 6's read-half fix left round 7's
HIGH in a different file. **The class was enumerated per-fix instead of once, at the class
level.** M7.5 enumerates it once.

**The class, stated once, because it has been written four times under four names:**

| # | Costume | Live instance |
|---|---|---|
| 1 | a write that silently lands nowhere | frozen enemies — `src/sim/ecs/stores.ts:58` |
| 2 | a write that cannot create its row | `Target`/N1 — a `set()` trapped inside `forEachRow`, which visits occupied slots only |
| 3 | a read that allocates | `writeTarget` F1 — `SoAStore.get` builds a fresh `{}` |
| 4 | a read that allocates inside a write method | `TransformStore.moveTo`/`setFacing` |
| 5 | a declared-but-absent store | `Boss` → `Enemy` → `Player` → `Transform` → `Target` → `Velocity` — **six instances** |
| 6 | a silent failure indistinguishable from a legal state | `getField` validating a field name only for occupied slots |

**Costume 5's mechanism, which is why it is invisible:** **`stateHash` skips a missing store
silently.** A declared-but-absent store is invisible to every test that reads hashes; **it
surfaces only when something tries to WRITE it.**

**Non-goals.** **Every screen in `08` §2** — HUD, level-up, pause, results, settings, mode
selector, the `src/app/**` run mount — **stays in M7**. M7.5 does not build UI. **Any M8 work.**
**Rebuilding the `Target` store**, which M7 verified correct in both directions.

**Blocks.** M7 — its gate cannot be evidenced until a run reaches a terminal `RunResult`.
**M7.5 does not close M7,
and M7.5's gate is not M7's gate.**

**Contract.** `docs/plans/M7.5-COMPLETION-CONTRACT.md`. **Kickoff.**
`docs/plans/M7.5-KICKOFF.md`.

---

### M8 — Persistence and meta

**Goal.** Essence survives a reload, and an old save migrates forward.

**Read.** `12` in full, `05` §1/§6–§11, `01` R-15/R-18.8.

**Deliverables.** The save envelope; per-domain schemas; the migration chain; the write policy;
corruption recovery and quarantine; `SaveService` as the **single** IndexedDB writer;
Essence, permanent upgrades, unlocks, statistics.

**Write scope.** `src/services/save/**`, **`src/content/schemas/**` (the save-record validators
only)**, `tests/save/**`.

> **Scope re-derived against `10` §3.1.** *[revised]* The first version claimed
> `src/content/schemas/save/**` — **not a `10` path**. `grep -c 'content/schemas/save'
> docs/design/10-modules.md` → **0**; `10` §3.1's L1 tree has a flat `content/schemas/`
> ("validator per record type") with no `save/` subtree, and §3.2's `content/schemas` row lists
> nine `validate*` exports, none of them save-specific. The prefix is therefore written as
> **`src/content/schemas/**` narrowed in the dispatch to the save validators**, because the
> canonical tree gives no filename to narrow to. **Flagged for `10`'s owner, not resolved here:**
> if save schemas warrant their own subtree, that is a `10` amendment (`AGENTS.md` §1 — the module
> map has one owner and this document does not edit it); if they do not, the flat directory is
> correct and the dispatch names the files. Either way M8's scope is a real path, not an invented
> one.
>
> **Validator-home amendment note (2026-11-05, owner-approved doc batch — closes the grill
> ledger's deferred "15:1287 validator line").** The re-derivation above is kept verbatim as
> the design-phase statement; reality landed elsewhere and is recorded here without editing
> it: the save-record validators were implemented in **`src/services/save/`** (`validate.ts`
> and its arms). Measured 2026-11-05: `src/services/save/validate.ts` exists, and **no
> `src/content/schemas/` directory exists** — neither the flat tree nor a `save/` subtree was
> ever created — so the dispatch-narrowing question above is moot as built, while the module
> map remains `10`'s single-owner artifact and this document does not amend it. `11`'s
> content-validation home is unaffected: what ships under `src/services/save/**` validates
> *save records*, which is §11-content-schemas.md §2.4's declared boundary (content fails
> loudly at load; saves repair) — cited, not restated.

**Exit gate.**
```
<pm> run test -- save
```
Round-trip: write → reload → identical state. **A real historical fixture per
`12` §13.3 — committed beside the migration, not under `tests/fixtures/replays`**
(`REVIEW-FINDINGS` §6: `14:407` currently mis-specifies the location). Future-version save:
refuse and start fresh **with quarantine and non-overwrite**, matching `12` §7.3 class F4 —
`14`'s "rejected with a typed error" is the wrong contract.

*[revised]* "Identical state" was **undefined** — identical how, over what, compared by what?
The measurable condition is now stated, and it reuses the hash M1 already ships rather than
inventing a second comparison:
- **Field-level equality:** the loaded doc deep-equals the written doc on **every declared field
  of `ProfileDoc` and `SettingsDoc`** (`12` §4/§5), with the comparison driven by the schema so a
  newly added field is covered automatically rather than silently skipped.
- **Hash-level equality:** the `stateHash()`-equivalent over the save payload is byte-identical
  across the round trip (`01` R-16.5's hashing contract, applied to the durable record).
- **Quarantine is asserted, not assumed:** the future-version fixture must leave the on-disk
  record **unmodified** — the test re-reads the raw store after the refusal and asserts the bytes
  are unchanged (`12` §7.3 F4's "non-overwrite" is the claim; the re-read is the evidence).
- **Migration direction only forward**, per the note below. Paste the test output, the two hashes
  and the post-refusal byte comparison (`AGENTS.md` §6 — measured, never estimated).

> **This gate was unsatisfiable in the first version.** *[revised]* It read "a v1 save migrates
to v2 **and back**". M8 is the *first* persistence milestone, so on the day it lands there is
no v2 to migrate to and no v1 record on disk to migrate from; and "and back" is a downgrade
migration, which `12` explicitly refuses (`12:428` "A record NEWER than the build is
**refused, not migrated**"). The gate now tests the one direction `12` actually specifies.
Two section citations were also wrong and are corrected: the fixture requirement is `12`
**§13.3**, not §7.3, and F4 is at `12` **§7.3**, not §5.5.

**Non-goals.** Cloud sync, accounts. `12` §12 reserves the seam and builds nothing.

**Blocks.** Nothing. This is the final MVP milestone.

---

## 6. Dependency map and parallelism

```
M⁻¹ ──► M0 ──► M1 ──┬──► M2 ──┬──► M3 ──┬──► M7 ──► M7.5 ──► (M7 exit)
                     │         │         └──► M4 ──► M5 ──┬──► M6
                     │         │                          └──► M8
                     │         └──► M5 ◄── M4 ────────────┘
                     └─────────────────────────► M5
```

***[revised 2026-11-02]* `M7.5` is inserted on the `M3 → M7` branch, between M7 and M7's exit
gate. It is a **bounded enabler, not a rung**: it makes M7's gate reachable and does not pass it,
and it sits on no other branch. M7's own exit remains the `M7 ──► (M7 exit)` edge. This map was
stale against §3.1's new row until this revision.***

**Serialization points (a milestone that cannot start early):** M⁻¹, **M0 → M1**, and **M5 →
M6/M7/M8**.

> **FIX 7 — the M0 → M1 edge was missing, and it is the most important one in the map.**
> *[revised]* §5's M0 says "**Blocks.** M1–M8" and the diagram above draws `M0 ──► M1`, but the
> serialization list named only M⁻¹, M0 *as a node*, and the M5 barrier — it never stated the
> **M0→M1 edge**. The omission was not cosmetic: **both milestones claim `src/core/**` and
> `src/content/registry/**`**, so on the declared scopes alone they look like an overlap to be
> arbitrated, when the truth is that they are strictly ordered and the ordering is what makes the
> shared prefixes legal. The document was self-inconsistent on its own critical path.
> **Stated now: M0 must pass its gate before M1 writes a line.** M0 lands the boundary lint, the
> `core/` contract declarations and the `content/registry` interface; M1 *implements* against
> them. A second writer in `src/core/**` before the freeze is the one overlap that would defeat
> the entire architecture-first argument in §2.1.

**`src/app/**` is shared by three milestones and is partitioned, not arbitrated.** *[revised]* M0
serves the entry, M1 adds the dev fixture loader, and M7 builds the routes and the run composition
root — `src/app/**` appears in three scopes. Per §8 rule 1 ("one artifact, one writer, at any
instant") the prefix alone is not a safe unit, so the partition is explicit:

| `src/app` path | Owner | Serialized against |
|---|---|---|
| `src/app/main.tsx`, `index.html` (entry) | **M0** | Frozen at M0; later milestones edit only to *add* a mount, never to restructure |
| `src/app/dev/**` (fixture loader, step/pause controls) | **M1** | M7 does not touch it; it is dev-gated and absent from production |
| `src/app/App.tsx`, `src/app/routes/**`, `src/app/run/**` | **M7** | M7 writes these after M6 (M7 ∥ M6 is not a safe pair) |

M0 → M1 → M7 is a total order on `src/app/**`, so no two writers ever hold it at once. The same
applies to `src/core/**` and `src/content/registry/**`, which are **M0 → M1** by the edge above,
and to `src/content/keys/**`, which M2, M3 and M4 all append to and which is therefore
**serialized M2 → M3 → M4** (`AGENTS.md` §1: keys are appended, never restructured).

**Which pairs are safe.** *[revised]* The first version of this map claimed three safe parallel
pairs. **Two of them were not disjoint**, and the error was systematic: disjointness was argued
from *layer names* when what matters is *file paths*. Corrected below, and re-checked against the
re-derived scopes in §5:

| Pair | Verdict | Why |
|---|---|---|
| M3 ∥ M4 | **NOT SAFE — serialized** | Both write `src/content/registry/**` and `src/content/keys/**` (`10` §3: `content/keys` owns "behaviour keys, effect keys, hazard keys … so sim and content agree on legal kinds", cited by both `04` and `06`), and both claim the `EliteDef` schema. **M4 waits for M3's registry.** |
| M6 ∥ M7 | **NOT SAFE — serialized** | M6 ships damage numbers; M7 must render them through `13`'s overflow policy (A4, now closed in `08` — the *artifact* is still shared). Both also write the projection consumer. **M7 waits for M6.** |
| M8 ∥ M6 | **SAFE** | Verified disjoint on the **corrected** scopes: M8 is `services/save` (L3) + save validators in `content/schemas` (L1), M6 is `render` (L4) + `services/assets`/`services/audio` (L3) + `ui/sim-bridge` (L5). `10` confirms `render` reads `RenderSnapshot` while `ui/sim-bridge` reads the UI projection. Genuinely separate artifacts, and `services/save` is the only L3 subtree M8 holds while M6 holds `assets`/`audio`. |
| M2 ∥ M3 | **NOT SAFE — serialized** | Newly checked against the **re-derived** scopes: both now write `src/content/keys/**` (M2 for status/effect keys, M3 for behaviour keys). The invented M2 prefix `sim/status` hid this — the old scopes looked disjoint because one of them named a directory that does not exist. |
| M1 ∥ anything | **NOT SAFE — M1 is a serialization point** | M1 holds `src/services/clock/**`, `src/core/**`, `src/content/registry/**` and `src/app/dev/**`; M0 → M1 is a total order and M1 precedes M2–M5. |

**The generalisable rule, now written into §7: *layer-level disjointness does not imply
file-level disjointness.*** Scope is declared as paths, and two milestones sharing a prefix are
serialized regardless of their layers. This is why `Write scope` is a mandatory field — **and why
an invented path is worse than a missing one: it makes a real overlap invisible.**

**The M5 barrier is intentional.** M6, M7 and M8 all consume the completed run shape, and
`RunResult` is not final until the stage machine is. Starting M8's schema before M5 would mean
designing durable storage against a moving payload — which is precisely the mistake `05`
already made by pre-adjudicating a conflict with a sibling it wrongly believed absent
(`REVIEW-FINDINGS` §6).

---

## 7. What a sub-agent must be handed

Every dispatch carries these, and a dispatch missing any of them is not ready to send.

1. **The eight-field contract** (§4). Field 2, *Read*, is a **closed list** — "read these
   sections" — not "read the design".
2. **The layer and write scope**, as directory prefixes, disjoint from any concurrent worker.
3. **The rule IDs** the worker must hold its change to.
4. **The exit gate command and the evidence format.** "Paste the measured output" — never
   "report the line count", because a stalled worker's self-report is indistinguishable in
   tone from a real one (`AGENTS.md` §6, and this project has been bitten twice).
5. **The prohibition set**, stated explicitly every time: do not delete or move an existing
   file; do not commit or push; do not raise a cap to make a feature work; do not build ahead
   of the milestone.
6. **The known-defect list for that milestone**, from §5 — so the worker does not rediscover
   it, and so a stale sibling claim in a payload doc does not mislead them.

**Reviewer independence** (`AGENTS.md` §2): the reviewer is a **fresh** session that has seen
no author rationale, receiving exactly the diff, the rule IDs, and the acceptance criteria, and
returning a verdict per criterion **plus** at least one finding — or "none, because I checked
X, Y, Z" with the command for each. **The coordinator adjudicates every finding against the
actual code**, verifying both halves. This review round is the worked example: two of the
seven reviewers rejected the premises they were handed, in writing, and both were right to.

---

## 8. Concurrency and write scope

**`AGENTS.md` §2 caps delegated workers at 4 in flight.** *[revised]* The first version of this
section declared that `AGENTS.md`'s cap "is a queueing rule, not a safety property" and treated
it as non-binding for a session that ran seven workers. **That was an unauthorized override.**
`AGENTS.md` supplies exactly one mechanism for a session below the cap — "If the harness allows
fewer, the harness wins — report the reduction rather than exceeding it" — and none at all for
exceeding it; the file's preamble states it "binds every session here … it outranks a subagent's
own convenience." Per §7 of that file, a conflict with the constitution is raised with the owner
and reported in one line, **not reinterpreted in place**.

**Recorded as an override, for owner ratification:** the review session that produced
`REVIEW-FINDINGS.md` ran **7 concurrent reviewers** against a cap of 4. **This overrode
`AGENTS.md` §2.** The reason was throughput on a read-only adversarial pass, where no two
workers shared a write scope — but the reason does not make it authorized, and the owner should
either ratify it or require the cap to hold. **The behaviour expected of future sessions is the
cap: 4 in flight, the rest queued.** The rule set below is what makes any concurrency safe:

1. **One artifact, one writer, at any instant.** Two workers never hold the same file.
2. **Shared documents are merged at milestone boundaries, not mid-flight.** The rulebook and
   the charter are edited by one worker at a time.
3. **A milestone's write scope is declared before it starts** and appears on its task record.
4. **The coordinator verifies the artifact on disk before believing any completion report.**
5. **Where a cap exists, the harness wins** and the reduction is reported rather than exceeded.
6. **Disjointness is a property of file paths, not layer names.** *[revised]* Two milestones
   whose layers differ but whose write prefixes overlap **are not parallel** (see §6).

---

## 9. Version pinning

`DESIGN-CHARTER.md` §2.5 says "pinned majors, from init brief §14" and defers exact versions
to Phase 0. **The brief pins nothing — not even majors** (`REVIEW-FINDINGS` B4: zero semver
tokens in §14; the only numeric version anywhere is `React 18`, which appears in the charter,
not the brief).

So M0's pinning task is **selecting and recording** versions against the brief's policy
("Pin compatible stable versions. Do not adopt alpha or experimental framework versions"),
not transcribing a list. Deliverable: a lockfile plus a table in this document naming each
dependency, its pinned version, and the date of the release it points at. **No alpha or
experimental versions**, per brief §14.

Stack (majors from `charter` §2.5, exact versions to be recorded here at M0): Vite,
TypeScript (strict), React, three.js, `@react-three/fiber`, `@react-three/drei`, Zustand,
Tailwind, Rapier (**bounded scope** — player and environment only), Vitest, Playwright, `idb`.

---

## 10. What this document does not own

- **The numbers.** `01-core-rules.md` owns every value; this document cites IDs.
- **The module map.** `10-modules.md` owns where files live; this document sequences work.
- **The gates' content.** `14-testing.md` owns what each test asserts; this document names
  which gate a milestone must pass.
- **The phase list.** Brief §21 is the source; this document re-sequences it into mergeable
  milestones and adds the sub-agent contract the brief does not have.
- **Scope.** Brief §20 is the ceiling and this document does not raise it.
- **The tuning values themselves.** §11 sequences and instruments the tuning loop; `01` owns
  every value it changes and `content/` records are their definition sites. §11 cites IDs and
  restates no number, for the same reason §1–§10 do not.
- **Whether a subjective observation is a gate.** §11.5 states that its playtest rows are
  **owner-accepted and not machine-verified**; the acceptance authority is the owner's, not this
  document's, and a playtest row is never a CI condition.

### 10.1 Escalated to `10`'s owner — not resolved here

*[revised]* The scope re-derivation (§4.1) surfaced **two internal contradictions in
`10-modules.md`**. Per `AGENTS.md` §1 the owner wins and the consumer conforms, and per §8 a
worker who finds the design wrong **stops and returns it as an open question** rather than
silently choosing. Both are recorded here; neither is decided by this document.

| # | Contradiction in `10` | Where | This document's interim position | Who decides |
|---|---|---|---|---|
| E1 | **`content/elites/` vs `content/enemies/elites/`.** §3.1's L1 tree comment lists `content/elites/`, but §7.3's worked example writes `src/content/enemies/elites/<modifier-id>.ts`, and §3.2's module table has **no** `content/elites` row. The tree and its own worked example disagree. | `10`:70 vs `10`:986-987 | M4's scope is written to §7.3's path (`content/enemies/elites/**`), because it is the one with a worked example, an `index.ts` and a traceability row (`R11`, `10`:1129). **If §3.1 is authoritative, M4's scope is a one-line correction.** | `10`'s owner |
| E2 | **Save schemas have no subtree.** `10` §3.1's L1 tree has a flat `content/schemas/` with no `save/` child, and §3.2's `content/schemas` row lists nine save-less `validate*` exports — but `12` requires per-domain save validators. This document's predecessor invented `content/schemas/save/**` to paper over it; M8 now uses the flat path narrowed in the dispatch. | `10`:109, `10`:302 vs `12` §5–§8 | M8 writes `src/content/schemas/**` narrowed to the save validators. **If save schemas warrant a subtree, that is a `10` amendment** (additive, so no citation breaks). | `10`'s owner |

**Neither is a blocker for M0–M3.** E1 bites at M4 and E2 at M8; both have a working interim
position stated above, so a milestone can start without the answer. They are raised now because
`AGENTS.md` §8 requires the design conflict be *reported*, not absorbed.

**§11.8 adds four further escalations, and none of them is a `10` question.** P1 (two possible
`01` rulebook gaps), P2 (`11`'s item 16, now a live cost decision owned here), P3 (`14`'s
per-milestone browser table) and P4 (`16`'s unresolved elite base archetype) are tabulated in
§11.8 and each names its owner. **P1 is the only one that could become a rulebook change**, and
it is raised as a gap rather than filled: no rule ID is proposed, because `AGENTS.md` §1 makes
that `01`'s owner's call and §8 says a worker who finds the design incomplete returns the
question.

---

## 11. Fun-permitting conditions — the gap this ladder did not have

**Added 2026-10-30, after an owner instruction: *"not just playable, this can have to be
fun."*** Everything from §1 to §10 above sequences **correctness**. This section adds the one
thing the set did not have: the **conditions under which fun can be discovered and cheaply
changed**.

**It is appended, not inserted.** §1–§10 keep their numbers because other documents cite them
by number (`14` §15 cites `15` §3.1 and §5; `04` cites `15`'s M3; `10`, `11` and `16` cite
§3.3). Appending is the same discipline `AGENTS.md` §1 imposes on rule IDs, applied to section
numbers for the reason `14` Deferred item 9 records: a name-citation rots silently, so `03`
and `14` were renumbered and their inbound citations repaired. **No existing section is
renumbered or reworded by this addition.**

### 11.1 The measured problem — seven milestones of unfelt work

**Measured from this document, not asserted.** The ladder in §3.1 covers **eleven milestones** —
`M⁻¹`, `M0` … `M8` — in **eight table rows** (`M2–M5` is one combined row), and **exactly three**
of them are playable by a human:

```
M⁻¹  No       M0  No       M1  No    M2  No    M3  No
M4   No       M5  No       M6  Almost  M7  YES   M8  YES + persistence
```

***[corrected 2026-11-02]* This block said "§3.1 has **ten** rows — `M⁻¹`, `M0` … `M8`" and then
enumerated eleven milestones, because `M2–M5` is a combined row and the sentence counted neither
table rows nor milestones consistently. **It is corrected here rather than left, because
`15` §M7.5's insertion added an eleventh row to §3.1 and a reader checking this self-count against
the table would now find eight rows where it claims ten.** The distinction that matters is stated
explicitly: **eleven milestones, eight table rows.** M7.5 is a milestone and a row, and its own
§3.1 entry records that it changes nothing a visitor sees.***

**Counting the gap: `M⁻¹`, `M0`, `M1`, `M2`, `M3`, `M4`, `M5` — seven milestones — precede the
first human-playable moment at M7.** §3.1's own prose says it plainly ("a stakeholder opening
the site will see an empty canvas for the whole of that span") and calls the cost
"expectation-management". Measured against what the ladder actually does, it is larger than
that. It is a **tuning blind period**, and §3.1's phrasing understates it because
"expectation-management" describes a stakeholder's patience, not a designer's information:

| Span | What is being decided | Information available to the decision-maker | How the decision is checked |
|---|---|---|---|
| **M1** | the tick accumulator's behaviour under load; the five stream states' readability | none — the sim has one capsule in an empty world | hash equality; the dev overlay (§3.2) |
| **M2** | the damage pipeline's stage order and clamps; status stacking; targeting tie-breaks; projectile and zone pools | none — fixtures, not a fight | per-rule unit tests naming the `R-*`; pool round-trip |
| **M3** | the offer pool's rarity walk; eligibility predicates; slot accounting; the XP→level curve's *pacing* | none — offers are generated for a player that does not exist | reproducibility from `(runSeed, drawsSoFar)` |
| **M4** | spawn budget arithmetic; archetype weights; steering feel; elite promotion rate | none — enemies spawn into a world nobody is in | caps held under `13` §10's stress scene |
| **M5** | region pacing; hazard cadence; portal charge; Survival's elite/boss period | none | terminal `RunResult` correctness, headless |
| **M6** | camera rig; interpolation; damage numbers; hit flash; VFX; audio | a **replay** — the renderer is fed the M5 tape, so nothing can be answered by playing | frame budgets; tier-invariant hash |

**Every number in the middle column is a number the game will live or die by.** Spawn rate,
ability cooldown, XP thresholds, enemy health, drop weights, camera smoothing, the length of a
hit flash — `01-core-rules.md` owns all of them, and by §1's precedence they are decided
**before** any of them can be felt. A milestone's exit gate then *ratifies* the number:
the M2 suite proves the pipeline computes the specified clamps correctly, and says nothing
about whether the clamps produce a good fight. **Correctness gates cannot detect an unfun
number, because an unfun number is a correct number.** That is the precise shape of the gap.

**This is not a hypothetical failure mode; it is the predicted one.** The three states a game
can be in after a sim-first build are: correct-and-fun, correct-and-boring, and broken. §1–§10
can distinguish the third from the first two and **cannot distinguish the first from the
second**. A ladder that only ever checks the third has no defence against the second.

**The honest boundary of this section.** Nothing below makes the game fun. What it engineers is
the *permission* to find out: a human in the loop earlier, a cheap loop for changing what they
report, and a replay instrument that says exactly what a change changed. Those three are
properties of the process and are the only part of "fun" that a design document can hold.

### 11.2 Which milestones give the three guarantees, today

The three guarantees are **(i) a human gets hands on it early**, **(ii) changing it is cheap**,
**(iii) the change is measurable**. Stated per milestone as the ladder stands before §11.3:

| M | (i) Hands on it | (ii) Cheap to change | (iii) Change measurable | Verdict |
|---|---|---|---|---|
| **M⁻¹** | No — docs only | n/a — nothing runs | n/a | **All three absent** (correctly: no code exists) |
| **M0** | No — a blank canvas | Yes (nothing to change) | n/a | **(i) absent** |
| **M1** | No | Yes — values are not yet load-bearing | **Yes** — `R-16.5`'s hash and the replay harness first exist here | **(i) absent** |
| **M2** | **No — corrected by §11.3** | Yes | Yes | **(i) absent, fixable at low cost** |
| **M3** | No | Yes | Yes | **(i) absent** |
| **M4** | No | Yes | Yes | **(i) absent** |
| **M5** | No | Yes | Yes | **(i) absent** |
| **M6** | *Partly* — "Almost": a replay can be watched, not played | Yes | Yes | **(i) partially present, and only after the sim is frozen** |
| **M7** | **Yes — first** | Yes | Yes | All three, **seven milestones late** |
| **M8** | Yes | Yes | Yes | All three |

**The blunt reading: seven of the ten milestones give *none* of the three, and the reason is not
that they are headless — it is that the human arrives after the numbers are already load-bearing.**
(ii) is genuinely well-served by the existing design (content-as-data, `charter` §2.4; `01`'s
rulebook owns every value) and (iii) is genuinely well-served by `R-16.5`'s replay hash. Only
(i) is missing, and it is missing for the longest possible stretch. §11.3 fixes exactly that
one, at the cheapest place it can be fixed.

### 11.3 The feel-check — a minimal-render combat harness, adopted at M2

**The chosen approach: (a).** From M2 onward, the *already-built* combat runs in a browser
through a **minimal-render harness** whose visual output is `16`'s placeholder set drawn as
flat primitives, fed by `02` §9.1's `RenderSnapshot`, with the counters `13` §11.1 names shown
beside it. It is created by the milestone whose behaviour it makes observable, it is scoped
there, it uses only artifacts that already exist or are already that milestone's, and it is
**not** a scaffold for M6.

#### The §5 analysis, stated first because it decides the design

`AGENTS.md` §5's two relevant prohibitions are *"do not implement later phases early"* and
*"do not create placeholder modules for the future."* The question for every option below is
therefore precise: **is this artifact later-phase work, or is it this phase's own evidence?**

The test that resolves it — and it is the same test `14` §15.1 applies to the browser half of
every milestone — is:

> **An artifact is legal for milestone M if and only if (a) its input is something M already
> produces, (b) it observes only what M's own exit gate already claims, and (c) deleting it
> would not weaken any gate M or a later milestone owns.**

By **(a)**, a harness at M2 may read the `RenderSnapshot` because `02` §9.1 fixes that contract
at **M1** and `M1`'s exit gate already exercises it headlessly. By **(b)**, it may show damage
numbers and hit flashes because those are `DamageDealt`-driven (`02` §8.2; `09` §7.2/§7.3) and
`DamageDealt` is **M2's own deliverable**. By **(c)**, removing it changes nothing about M2's
headless suite. It is evidence, and it is evidence of a claim M2 already makes.

#### The options, and why each is or is not "later work early"

| Option | Verdict | §5 analysis |
|---|---|---|
| **(a) Minimal-render combat harness at M2** | **ADOPTED** | **Not "later work early."** It re-uses `16` §5.1's placeholder primitives — which exist *precisely* so objects are testable — and the `RenderSnapshot`/`PerfCounters` that already exist, and it renders only events M2 emits. It is **M2's own evidence**, in `14` §15.1's sense: without it, M2's user-facing claim ("damage, statuses and death behave") has no observable half at all. |
| **(b) Tuning console** extending M1's dev overlay | **REJECTED as the primary instrument; adopted as the second half** | **Legal** — it is a test artifact, not a game surface, and M1 already owns the overlay's shape (§3.2). But it shows *parameters*, not *consequences*: a number moving in a console does not tell you whether the fight reads. Rejected as the primary because §11.1's failure is a *feel* failure and a console cannot produce the observation. Kept, because it is the cheapest way to A/B two values (§11.4) and it is the only surface that works at M1, before any combat exists. |
| **(c) Move a thin slice of M6 earlier** | **REJECTED — a §5 violation** | It fails the test on **(a)**: a renderer at M2 would consume a snapshot whose shape M2 does not own and M6 may still correct. It also fails §5's phase order directly — M6's own deliverables (instancing strategy per class, `PRES_*` tunables, the asset intake path at `services/assets`, the `13` §7 budgets) would have to be built at M2 to make the slice render anything real, and each is later-phase work. **Its own cost is the argument:** a thin slice is not thin — the moment it draws a capsule it needs a camera rig, a tier decision and an asset path, i.e. most of M6 minus its measurement. |
| **(d) The better option — "harness first, then delete it"** | **ADOPTED, folded into (a)** | The genuinely better idea is not a different artifact but a different **contract for the artifact**: the harness must be *deletable*, and its deletion must be a stated, gated event rather than a hope. That is §11.3.5 below, and it is what keeps (a) from quietly becoming a second renderer. |

#### 11.3.1 What the harness is

- **Owned by M2**, and extended — not re-owned — by M3, M4 and M5. Each extension is that
  milestone's own evidence, under the same three-part test.
- **It draws through the placeholder path, not a debug path.** `16` §5.3 point 5 is binding:
  *"A placeholder that takes a special code path is a defect, because the swap would then be a
  code change."* The harness therefore uses the same `InstancedMesh`/`SkinnedMesh` decision
  `09` §3.1 specifies, the same instance-data bridge `09` §4 defines, and the same clip-name
  selection `09` §11.3 fixes. It is a **renderer with a small scene**, not a debug renderer.
- **It shows exactly two things beyond geometry:** `DamageDealt`-driven damage numbers and hit
  flashes (`09` §7.2/§7.3, `PRES_*`), because those are the feedback channel the brief's
  pillar 2 (*"readable combat"*) is about and they are driven by events M2 already emits. It
  shows nothing else — no menus, no HUD, no level-up overlay, no results screen. Those are
  `08`'s and they arrive at M7.
- **It is visibly unfinished, per §5.** It carries `09` §11.10's "prototype art" labelling and
  it is **not reachable from the shipping entry point** — a separate dev-gated route, entered
  the same way M1's dev overlay is entered (§3.2's `[DEFAULT — OPEN-QUESTIONS]` mechanism).

#### 11.3.2 What the harness may *not* be — the failure modes, named

Four ways this becomes the thing it is meant to prevent, stated so a reviewer can check for
each in the diff:

1. **Not a second renderer.** It must not grow particle systems, post-processing, audio,
   camera shake, telegraphs, or LOD. Those are `09`'s and `13` §7 measures them at M6. If the
   harness needs a `13` §7 budget to be honest, it has grown past its purpose.
2. **Not a gameplay input path.** It drives `stepSimulation(sim, dtTicks, input)` exactly as
   M1's dev controls do (§3.2's hard constraint). It never mutates sim state, and it never adds
   a shortcut that skips a rule. The keyboard capture it needs is **synthesised into
   `InputFrame`s by the same adapter M7 will replace** — the harness does not get its own input
   rules (`01` R-14.6).
3. **Not a place to put a number.** `01` owns the values and `content/` records are their
   definition sites (`AGENTS.md` §1). The harness reads them through the registry like every
   other consumer. **A tuning value that appears only in the harness is a defect**, because it
   is a second definition site.
4. **Not a gate.** §11.6 says why in full: the harness produces a *capture*, and the capture is
   accepted by the owner, not verified by a machine. Nothing in M2's exit gate becomes
   conditional on the harness.

#### 11.3.3 The M2 scope change, derived rather than invented

The one path this needs is **`src/render/harness/**`** — scoped to M2, deleted at M6 (§11.3.5).
It is a **new child of an existing directory**: `10` §3.1 already gives `src/render/` to L4 and
`10` §3.2 already gives `render/scene/` to "canvas + root scene graph". No new *layer* is
introduced and no new *top-level* directory is invented, which is why this is a scope amendment
inside §11 rather than an escalation to `10`'s owner. Two consequences, both stated rather than
absorbed:

- **M2's layer list gains L4.** M2 currently declares **L2** only; a milestone that writes a
  path must declare its layer, and this document has already corrected that in both directions
  three times (M1's FIX 6, M6's FIX 2, M0's FIX 3). M2 becomes **L2, L4**.
- **M2's non-goal "No enemies (M4) — tests use fixtures" is unchanged.** The harness shows the
  damage lab, not a fight. It is *not* a licence to pull M4's spawn director forward: what a
  human feels at M2 is whether a hit reads, whether a status is visible, whether a number is
  legible — the feedback channel. Pacing is M4's and M5's, and §11.5 gates it there.

> **Two corrections measured while building the harness, both stated rather than absorbed
> (`AGENTS.md` §5/§8).** *[revised 2026-10-31]*
>
> 1. **The harness is split across two layers, and the *driver* is L6, not L4.** §11.3.1's
>    "the harness is `src/render/harness/**`" is the **render** half, and it stays there: the
>    snapshot→draw-rows mapping, the feedback bookkeeping and the WebGL2 uploader. But §11.3.2
>    point 2 also requires the harness to **build a sim and drive `stepSimulation`**, which means
>    seeding component stores and enqueuing damage through `sim/combat` and `sim/ecs` internals —
>    and `10` §6.1's **IR-4 forbids `render` from importing any sim module but `sim/index`**. So
>    the sim-driving composition (`app/dev/feel-harness.ts`) is **L6**, the same layer as M1's
>    `app/dev/debug-host` that already drives the sim for the dev overlay. M2's layer list is
>    therefore **L2, L4, L6**, not L2/L4. No new path is invented: the `app/dev` mount is M1's.
> 2. **The harness draws with raw WebGL2, not shared `three` InstancedMesh code.** §11.3.1's
>    point 5 ("the same `InstancedMesh`/`SkinnedMesh` decision `09` §3.1 specifies") **cannot
>    hold at M2**: `three` is not a project dependency (`package.json` has no `three`), and
>    pulling it forward is the M6 work `15` §11.3's option (c) rejects. The harness therefore
>    draws flat placeholder quads over the **same raw-`WebGL2RenderingContext` path M0's canvas
>    host already uses** (`render/scene/canvas-host.ts`), which is the existing code path at M2
>    rather than a new debug path. This is the §11.3.2 point-1 concern — "not a second renderer"
>    — kept true by drawing no more than geometry, damage numbers and hit flashes.

#### 11.3.4 What the human can actually judge at each milestone — the `--feel` ladder

The honest content of a feel-check is different at every milestone, because that is all the
information that exists. Stated so nobody expects M2 to answer M5's question:

| M | `pnpm feel` shows | The questions a human can genuinely answer | The questions they **cannot** |
|---|---|---|---|
| **M2** | the damage lab: one player capsule, fixture targets, damage numbers, hit flashes, statuses | *Can I read a hit? Is the number legible? Does a crit look different? Is a burn distinguishable from a shock? Is the target's death visible as death?* | anything about pacing, difficulty, spawn density — none exists |
| **M3** | the same lab plus a real level-up offer from the real pool | *Is this choice understandable without the docs? Are the three options meaningfully different? Is the card's effect statement truthful?* | whether a build is fun to play toward |
| **M4** | the fight: real archetypes, real spawn director, caps under load | *Do the three creatures feel different in the first 30 seconds? Can I tell what is about to hit me? Is the crowd readable at cap?* | run pacing; whether a region is too long |
| **M5** | the run: three regions, portal, Survival cadence | *Does a Classic run hold attention? Is the region transition a beat or a chore? Does Survival's cadence escalate?* | whether the *art* carries it — that is M6's |
| **M6** | the M5 replay, rendered | *Do the camera and the VFX serve the fight, or obscure it?* (§11.5's M6 row) | whether it is *controllable* — input is not wired until M7 |
| **M7** | the game | everything, for the first time | — |

**This table is the whole deliverable.** It converts "M7 is when we find out" into six earlier
points at which a specific question has an answer.

#### 11.3.5 The harness's death — the condition that keeps (a) legal

A test artifact that outlives its phase becomes a second system, and a second renderer is
exactly the divergence `AGENTS.md` §3 exists to prevent. So the harness has a **named end
condition**, gated at M6:

- **M6's exit gate gains one assertion:** `src/render/harness/**` is **deleted**, and M6's own
  non-goals already forbid M2–M5 from building anything M6 owns. The check is a file-existence
  assertion in the architecture suite (`tests/architecture/**`, M0's), alongside the layer
  rules it already enforces — not a reviewer's impression.
- **What survives the deletion is not code.** The `perf.config.json` of §11.4 survives, because
  it is data and it is `content/`'s business, not the harness's. The *findings* survive in the
  §11.5 records. The harness itself does not, and its deletion is what proves it was evidence
  rather than a phase built early.
- **If M6 finds the harness still load-bearing, that is a finding, not a reprieve.** It means
  the harness grew a responsibility M6 does not cover, and the correct response is to name that
  responsibility and give it an owner — not to keep an unowned second renderer.

> **Hand-off to `14`'s owner — M2–M5's browser row is now a real row, not "does not apply".** *[revised]*
> **This hand-off has been discharged, and is kept as history.** The first version of it read
> "`14` §15.5 currently records M1–M5 as **'No browser evidence. Does not apply.'**", which was
> **wrong in two ways**: `14` had already split the row — `"does not apply"` attaches to **M1
> only** — and it was never true of M2–M5, whose surface is the §11.3 harness. `14` §15.6 states
> the corrected position (*"exactly **one** milestone has no browser surface: **M1**"*,
> *"**M2–M5 are not in this section**"*), §15.2's audit row says *"**M1 is the only milestone with
> no browser surface at all**"*, and `14` §15.5's revision note tombstones the `M1–M5` form — its
> summary *"previously read '**M1–M5** add nothing on screen', which was the **pre-harness** form of
> `15` §3.1"*, and `14` records that the old sentence **lumped M1 in with M2–M5**. **The two questions this hand-off raised were both answered by `14`, in the form
> this note asked for:**
>
> 1. §15.5's M2–M5 row is **capture-only** — the §11.5 artifact, owner-accepted, with **no
>    Playwright assertion**, exactly because §11.6 establishes the thing being judged cannot be
>    asserted; and
> 2. that row carries **no §15.4 vacuity control**, because §15.4's controls are "every spec fails
>    on a blank page" and a capture-only row is not a spec. `14` states that plainly rather than
>    leaving a control that appears to cover a row it does not.
>
> **What must not happen is a machine gate invented to fill the row.** A Playwright spec that
> asserts the harness booted is a fake gate in the exact sense §15.6 warns about — it would pass
> while the thing being judged was unreadable. `14` §15.5's M2–M5 row records **None — no
> Playwright assertion** and names that as deliberate.

### 11.4 The tuning loop — what one balance iteration costs

The second guarantee is **(ii) changing it is cheap**. "Cheap" is only meaningful as a measured
cost, so the loop is specified as a procedure with a state at each end, and the one thing that
must not happen is a loop whose cost is a rebuild.

**Where the numbers live, and the one rule that matters.** `01-core-rules.md` owns every value
and `content/` records are their definition sites (`AGENTS.md` §1). **This section restates no
number and names no value**; it specifies only how a value is *changed*. The rule that makes
retuning cheap is already stated by `11-content-schemas.md` — *if retuning `cinder_bolt`
required editing a file under `src/sim/`, the value was in the wrong place and the PR is
wrong* — and this section adds nothing to it except the loop that exercises it under time
pressure. A tuning change touches **`content/` and nothing else**.

**One iteration, in six steps:**

| # | Step | Cost, and what it depends on |
|---|---|---|
| 1 | **Pick the seed.** Load a committed tape from `tests/fixtures/replays/` (`02` §7.3's format; M1's scope; deferred decision 6 below). The same tape is used for every run of the comparison. | **0** — the tape is committed and reusable; this is the step that makes the loop an *experiment* rather than an anecdote |
| 2 | **Change the value** in its `content/` definition site. | one record edit; no system code, per `11`'s rule above |
| 3 | **A — replay the unchanged build.** The harness replays the tape; the run is captured with the state hash at the checkpoints `14` §Deferred item 3 fixes. | one command |
| 4 | **B — reload and replay the changed build.** The dev server's module reload replaces the record; **no rebuild and no restart**. The verdict on whether this is achievable is §11.4.1. | one reload + one command |
| 5 | **Diff.** Two facts, and they answer different questions: (i) do the two runs' hashes **differ** at all — if they do not, the edit did not reach the run; (ii) where the first divergence occurs and by how much, from M1's **hash-diff view** (§3.2, whose contract is already "names the first diverging field between two tapes"). The diff is what turns "it felt different" into "the spawn interval moved and the enemy count at 90 s went from *n* to *m*". | one command, one output |
| 6 | **Capture and record** per §11.5. | one capture + one record line |

**Why the replay tape is the A/B instrument, precisely.** `R-16.5` fixes the hash over the tick
counter, the `=hashed` component stores, the run state, level and XP, and the four gameplay
stream states — **excluding `STREAM_COSMETIC`** (`R-16.1`). That exclusion is what makes the
tape a usable measuring instrument rather than a tripwire: a tuning change to a *gameplay* value
moves the hash at a known tick, while cosmetic churn does not, so **the diff attributes the
change to the tick at which the value first bit.** Nothing else in the design gives that
attribution, and it is the reason a tuning loop is worth building at all rather than eyeballing
two runs and guessing.

**The three honest limits of the instrument, stated so it is not over-trusted:**

1. **The tape is the input, so the tape bounds the question.** A tape recorded before a change
   cannot exercise a behaviour the change introduced. A tuning change that only manifests on a
   player reaction the tape never performs is invisible to the diff and must be judged by
   playing, not by replaying.
2. **A hash *difference* proves the change reached the sim; it does not prove the change is
   good.** `R-16.5` is a change detector, not a quality metric. Reading a diff as a verdict is
   the mistake this subsection exists to head off.
3. **Replay is available from M1; the *fight* is not.** The tape instrument is real at M1 and
   measures an empty world. Its usefulness begins at M2, when there is something in the world
   whose movement a diff can attribute.

#### 11.4.1 The reload question — a real open decision, with a working default

**Can a `content/` record change without a rebuild?** *Partly, and the design must say which
part.* The rulebook's values are **constants** in `01` and the balances live in `content/`, so a
record edit at M2–M5 is a module edit under `src/content/**`, which a dev server reloads without
a fresh build. That covers the common case and it is the default this section adopts.

**What it does not cover, and the honest fallback.** Values that `01` owns as constants and that
`R-16.6` requires to be **exact and engine-independent** — the XP curve is the stated example,
precomputed as an integer table *at content load* — are not hot-swappable in the same sense: a
change to one is a rulebook change, and `AGENTS.md` §4's cap discipline says a rulebook change
goes through the rule's ID and the owner. So the loop has **two speeds**, and pretending
otherwise would be the kind of claim this document is supposed to stop making:

- **Fast loop (default):** a `content/` record edit, reload, replay, diff. No rebuild.
- **Slow loop:** a rulebook constant change. The edit is a rulebook edit with its ID cited in
  the change; the rebuild is the price of `R-16.6`'s exactness guarantee. **The slow loop must
  not become the normal loop**, and the way to keep it rare is to keep values in `content/`
  wherever `01` permits — which is the existing content-as-data rule doing the work.

**What the fast loop explicitly is not.** It is not a licence to add a runtime override that
shadows a `content/` record. A second definition site — a URL parameter, a localStorage value, a
dev-only map — is the "we'll balance it later" licence §11.6 forbids, because the shipped value
and the tuned value would then differ with nothing recording which was which. **The tuned value
is committed to its definition site, or it was never a tuning change.**

**Rollback is symmetric.** A tuning change is one record file, so reverting it is reverting one
record. If a change cannot be reverted by touching one file, the value was in the wrong place —
the same test `11` states for forward edits.

### 11.5 Per-milestone playtest gates

**The SUBJECTIVE half of every row below is a *human* gate, owner-accepted at closure, except
where a dated note in the row records otherwise (M8's observation: deferred 2026-11-05; M6/M7:
the machine-verified halves carry their own records).** *(Dated conform, 2026-11-06 — the
umbrella is voided, quoted: "Every row below is a *human* gate, and every row is recorded as
owner-accepted rather than machine-verified." It was stale twice over as a claim about every
row's whole acceptance: the M8 row now records its single observation as **DEFERRED** by owner
ruling 2026-11-05, not accepted, and the M6/M7 rows each carry a machine-verified mechanical
half per `14` §15.5. The claim now scopes to the subjective half — the half these playtest rows
are made of — and each row's own dated acceptance cell governs.)* `AGENTS.md` §6 requires a named artifact and the exact command that produced
it; it does **not** require the artifact's judgement to be mechanical, and `14` §11 already
concedes this class of coverage is "human playtest acceptance". The table below supplies what
was missing: *which* human observation, *when*, and *what artifact*.

**The four columns are the contract.** "What must be observed" is written as a **failable**
observation — every row names a specific failure, not a direction of travel, because §11.7
explains why a gate that cannot fail is worse than no gate. The command column is
**consistent with `14` §15.5's existing commands** (`pnpm dev` starts the app; the M6/M7 rows add
a Playwright command because those rows have assertions); the `feel` script is **new** and is
this section's one addition to the command surface — it starts the harness of §11.3 for the
milestone in question. It is a dev script, present only in the dev build, and it is **not** a
Playwright spec.

| M | Command | What must be observed — and the specific failure | Named artifact | How it is accepted |
|---|---|---|---|---|
| **M2** | `pnpm dev` then `pnpm feel --lab damage` | Hit **readability**: a hit is visible as a hit — the number is legible at the distance the fight happens, a crit is distinguishable from a normal hit without knowing the colour convention, and a target's death is visible as death. **FAIL if** the observer cannot say, without reading `09` §7, whether the last number was a crit — or whether the target died or merely stopped being drawn. | `artifacts/playtest/M2-damage-lab.png` (or a short clip) + `artifacts/playtest/M2-damage-lab.json` (the replay tape id, the seed, and the state hash at each `14` checkpoint) | **Owner-accepted.** Subjective; no assertion. The JSON half is mechanical and is what makes the capture reproducible. |
| **M2** | `pnpm feel --lab status` | **Status distinguishability**: burn, shock and slow are distinguishable from each other at a glance. **FAIL if** two of the three read as "the target looks wrong". | `artifacts/playtest/M2-status-lab.png` | **Owner-accepted.** |
| **M3** | `pnpm feel --lab choice` | **Choice comprehension**, against brief §1.3 pillar 3: the offered upgrade's *effect* is understandable **without reading the docs**, and the three options are meaningfully different from each other. **FAIL if** the observer must open a design doc to know what an option does, or if two of the three options are the same choice in different words. | `artifacts/playtest/M3-choice.png` + `artifacts/playtest/M3-choice.json` (the `(runSeed, drawsSoFar)` triple and the drawn offer set — the same values M3's headless gate already pastes) | **Owner-accepted**; the offer set is mechanical and cross-checks M3's exit gate. |
| **M4** | `pnpm feel --fight` | **Creature distinctness and threat readability**, against brief §1.3 pillars 2 and 4: **each of the archetypes feels different in the first 30 seconds**, and the observer can name what is attacking them. **FAIL if** the observer cannot name the archetype that is dealing the damage, or if two archetypes are indistinguishable in motion. | `artifacts/playtest/M4-fight-30s.webm` (a 30-second capture, unedited and continuous) + `artifacts/playtest/M4-caps.json` (the entity/pool counts `13` §11.1 names, proving the capture was taken at a stated load) | **Owner-accepted.** The 30-second continuous capture is the constraint that makes "in the first 30 seconds" checkable rather than a claim. |
| **M4** | `pnpm feel --stress` | **Readability at the cap** — the condition `09` §12's binding rule already requires ("any VFX that a playtest shows to be *unreadable* at the cap is a defect"). **FAIL if** the observer cannot identify, at the moment they are hit, what hit them. | `artifacts/playtest/M4-stress.png` + the counter sample proving the scene was at load | **Owner-accepted**; the load proof is mechanical. |
| **M5** | `pnpm feel --run classic` | **Pacing**: a Classic run's three regions hold attention, the portal transition reads as a *beat* rather than a chore, and the run's length does not outlast its content. **FAIL if** the observer reports a stretch with nothing to decide, or cannot say at what point the run stopped being interesting. | `artifacts/playtest/M5-classic.png` at each region transition + the three state hashes | **Owner-accepted.** |
| **M5** | `pnpm feel --run survival` | **Escalation**: Survival's cadence escalates visibly and the run's end is legible as an end (`01` R-1.12's periods; `01` R-1.11's outcome). **FAIL if** the observer cannot tell whether difficulty is still rising. | `artifacts/playtest/M5-survival.webm` | **Owner-accepted.** |
| **M6** | `pnpm dev`, then `pnpm test:browser -- --grep "@M6"` (per `14` §15.5) | **The mechanical half is `14` §15.5's M6 row unchanged** — counters non-zero and within `13` §7.1/§7.2, tier-invariant hash. **The subjective half, added here:** the camera and VFX **serve** the fight rather than obscuring it — the observer can follow the player and see the telegraphs through the effects. **FAIL if** the observer loses the player, or cannot see a telegraph that the sim emitted. | `14` §15.5's `artifacts/browser/M6-replay.png` + `M6-counters.json`, **plus** `artifacts/playtest/M6-camera.webm` for the subjective half | **Mechanical half: machine-verified** (`14` §15.5 governs). **Subjective half: owner-accepted** — and it is the half that catches `09` §12's readability defect. |
| **M7** | `pnpm dev`, then `pnpm test:browser -- --grep "@M7"` (per `14` §15.5) | **The mechanical half is `14` §15.5's M7 row unchanged** — the six §8 scenarios, six PNGs, a trace. **The subjective half, added here, and it is the row this whole section exists for:** a full Classic run completes; **the player can name the ability that killed them**; the level-up choice is understandable without reading the docs; **each of the three playable creatures feels mechanically distinct in its first 30 seconds** (brief §1.3 pillar 4); and the observer wants to start a second run. **FAIL if** the observer cannot name the ability that killed them, or does not want a second run. | `14` §15.5's six `artifacts/browser/M7-<scenario>.png` + `M7-trace.zip`, **plus** `artifacts/playtest/M7-run.webm` (one continuous full Classic run) + `artifacts/playtest/M7-verdict.md` (the observer's answers to the five questions, in their own words, written **before** discussing it with anyone) | **Mechanical half: machine-verified** (`14` §15.5). **Subjective half: owner-accepted**, recorded per Deferred item 10. |
| **M8** | `pnpm dev`, then `pnpm test:browser -- --grep "@M8"` (per `14` §15.5) | **No new subjective gate.** M8 adds persistence, and `12` §1.1's boundary — run state is never saved; only the run's frozen result crosses into the profile — is why persistence should be invisible to play. *(Citation repaired 2026-11-05, owner call O-6: this row previously attributed to `12` §1.1 the sentence that the boundary "changes no moment of play"; `12` §1.1 draws the persistence boundary and says no such thing about surfaces — the expectation is this row's own, and `12` §1.1 is now cited only for the boundary it actually states.)* **The one observation worth recording:** the post-run Essence screen makes the failed run feel like it contributed (brief §1.3 pillar 6). | `14` §15.5's M8 artifacts, plus `artifacts/playtest/M8-results.png` — the named artifact deferred with the observation to the run/results-UI milestone, 2026-11-05 owner ruling (no such file on disk, measured 2026-11-06) | **Mechanical half: machine-verified.** The single observation: **DEFERRED by owner ruling 2026-11-05 to the run/results-UI milestone** — see the deferral note in this cell; the row's machine-verified half stands as accepted. *(Dated conform, closure round 2026-11-05 — voided, quoted: "**owner-accepted.**" That word stated an acceptance the owner never gave: the owner **deferred** this observation instead (`docs/evidence/M8.1/OWNER-DECISIONS.md`, the row marked "`15` §11.5 playtest row (closure round, 2026-11-05)"). Only the acceptance word was wrong; the deferral note below stands untouched and is what this cell now points to, and the machine-verified cells are unaltered.)* *(Dated deferral, closure round 2026-11-05 — owner ruling recorded in `docs/evidence/M8.1/OWNER-DECISIONS.md`: the subject of this row's single observation, a post-run Essence **screen**, does not exist in this build (the results/convert UI is M7's open scope, deferred further by O-2's own rulings), and the owner ruled the subjective observation **defers to the run/results-UI milestone**, recorded honestly — NOT satisfied by a dev-chrome or terminal stand-in, either of which would misrepresent what was observed. This row's machine-verified cells are untouched.)* |

**Three rules that keep this table from decaying into a formality:**

1. **The observation is written before the build, not after the playtest.** A row whose
   criterion is chosen after watching the capture is not a gate — it is a description. The
   criteria above are fixed in this document, which is what makes them failable at all.
2. **A failed row blocks the milestone; it does not "carry a note".** `AGENTS.md` §9's
   disposition rule applies: a finding is fixed or rejected in writing with the quoted line.
   "It's subjective" is not a rejection.
3. **The verdict is recorded in the observer's words, before discussion.** That is the one
   procedural defence against a group converging on "it felt fine" — and it is the reason
   Deferred item 10 exists.

### 11.6 What cannot be gated — stated bluntly

**Fun is a human verdict, and no document can render one.** Concretely, none of the following
can be a gate, and each is named here so that a future reader does not "close the gap" by
inventing one:

- **"The game is fun."** Unverifiable, and therefore unfailable — which is precisely the defect
  `AGENTS.md` §5 calls fake functionality. A gate phrased this way is worse than no gate,
  because it converts a real question into a checked box.
- **Taste, difficulty *feel*, pacing, "the camera reads well", "this ability is satisfying".**
  `14` §11 already excludes these from the taxonomy with a stated compensating control. §11.5 is
  that control, and it is an **observation**, not an assertion.
- **Whether a number is *right*.** A balance value can be shown to have changed (`R-16.5`) and
  to be within its clamp (`R-*`), and cannot be shown to be good.

**What the design *can* guarantee — and all three are now guaranteed, which is the entire
product of this section:**

| Guarantee | Mechanism | Where |
|---|---|---|
| **(i) A human gets hands on it early** | the §11.3 harness, from **M2** instead of M7 | §11.3, §11.5 |
| **(ii) Changing it is cheap** | values live in `content/` records; one iteration is a record edit plus a replay, with the reload boundary stated rather than assumed | §11.4 |
| **(iii) The change is measurable** | the committed replay tape plus `R-16.5`'s state hash: same seed, same tape, diff the hash and the first diverging tick | §11.4 |

**The milestones that provide none of the three, before §11.3:** `M⁻¹`, `M0`, `M1`, `M2`,
`M3`, `M4`, `M5` — **seven of ten** — of which five (`M1`–`M5`) provably had (ii) and (iii) and
were missing only (i). **After §11.3**, the answer is `M⁻¹`, `M0` and `M1`: `M⁻¹` and `M0`
correctly, because no gameplay exists to feel; **`M1` is the residual gap**, and it is
deliberate — M1's non-goals forbid combat, so there is nothing to look at and a harness there
would be a renderer for an empty world, i.e. a §5 violation of its own. **M1 keeps the weaker
instrument instead** — §11.4's tuning console, which is honest about being parameters rather
than pixels — and §11.3.4 records what a human can and cannot judge from it.

**One residual risk, stated rather than mitigated.** A harness that is easy to look at can
substitute for the real thing: a milestone passes its playtest row against greybox capsules at
low load and the *shipped* feel is never re-judged once the world scales up. The defence is
§11.5's M7 row — which is judged on the real build with real content and real caps, and is the
only row whose failure is about the game rather than a lab — plus §11.3.5's deletion of the
harness at M6, which makes "we already checked it" unavailable as an answer after M6.

### 11.7 Gate protection — nothing above weakens a correctness gate

**Explicit, because the cheapest way to make a project feel good is to make its gates weaker.**

1. **Every headless gate stands unchanged.** M0–M8's exit gates in §5 are untouched by §11. The
   headless suite still passes or the milestone is not done (`AGENTS.md` §6, §9). The playtest
   rows of §11.5 are **added to** those gates, never substituted for them.
2. **No §11.5 row is a machine assertion**, so no row can *pass vacuously* — the failure mode
   `AGENTS.md` §4 names and `14` §15.4's blank-page control exists to catch. A capture-only row
   cannot go green while asserting nothing, because it asserts nothing by construction and is
   accepted by a person. That is the honest trade, and it is stated rather than hidden.
3. **The harness cannot become a gate.** Nothing in M2–M5's exit gate depends on it (§11.3.2
   point 4). If it breaks, the milestone's headless gate is unaffected — the harness's failure
   mode is a missing capture, which fails the *playtest* row, which is the correct consequence.
4. **No "we'll balance it later" licence.** Two specific licences are refused here:
   - **A harder difficulty setting is not a substitute for a tuned default.** Difficulty changes
     what the player selects (`01`'s difficulty rules); it does not excuse an unexamined base
     value, and a §11.5 row is always judged on the default.
   - **A runtime override is not a tuning mechanism.** §11.4.1: the tuned value is committed to
     its definition site or it was never a tuning change. A dev-only shadow value is a second
     definition site and is the licence in disguise.
5. **§11 creates no gate that is not owner-accepted.** The four `[DEFAULT — OPEN-QUESTIONS]`
   playtest rows are recorded as **owner-accepted**, in `AGENTS.md` §6's two-halves language,
   exactly as `14` §15.1 requires of a milestone whose browser half is a human judgement.
   **They are not called "verified", and a milestone that produced a capture but no verdict is
   not done.**
6. **`13` §11.1's counters are cited, never restated.** Where §11.5 asks for a load proof it
   names the metric and its owner; no budget value appears in this section.

### 11.8 Escalations and hand-offs from this section

**No new `R-*` ID is created by §11 and none is proposed.** Per `AGENTS.md` §1 that is `01`'s
owner's call, and per §8 a worker who finds the design incomplete **returns the question**
rather than filling it locally.

| # | What | Owner | This document's interim position |
|---|---|---|---|
| **P1** | **Two rulebook gaps, raised as a rulebook gap rather than an inline number.** (a) **There is no defined measure of enemy density** — no `R-*` fixes enemies-per-area or per-unit-time as a *readability* quantity; `R-11.12`/`R-11.17` fix the budget *accumulator* and `R-11.14` the cap, and neither bounds how crowded the screen is. Readability is therefore judged on whatever the budget happens to produce. (b) **There is no defined measure of whether attack cadence keeps a full encounter active**; `R-1.6` fixes wave duration and `R-11.13` the rate, and nothing states a minimum liveness. Both are quantities a §11.5 row can only describe qualitatively today. **Proposed, not authored here:** one appended rule per gap, at the end of its section, defining the measure — or a stated decision that neither is a rulebook quantity and both stay playtest judgements. | **`01`'s owner** | §11.5's M4 rows observe density and the M5 rows observe cadence **qualitatively**. No number is invented and nothing in §11 is gated on the answer. |
| **P2** | **`11-content-schemas.md` Deferred item 16** records "true code-free authoring format (JSON/JSON5 + generated types)" as out of MVP **with `15-roadmap` named as owner**. §11.4's tuning loop is the place where that decision now has a cost: with TypeScript records, every tuning iteration is a module edit plus a dev reload, which §11.4.1 adopts as the default. **This is now a decision with a measured alternative**, not a deferred nicety. | **`15` (this document), on the owner's call** | The fast loop of §11.4.1 is adopted as the default. If the owner wants a genuinely code-free authoring format, that changes `content/`'s shape and is a scope question against brief §20 — **not raised here as a request.** |
| **P3** | **CLOSED — the `14` browser-table hand-off was discharged, and its premise was wrong.** The first version of this row read *"`14`'s per-milestone browser table (§15.5) records M1–M5 as 'does not apply'; from M2 there is a surface"* — self-undermining, since the two clauses contradict, and the first clause misdescribed `14`. `14` §15.5 attaches `"does not apply"` to **M1 only** and gives **M2–M5** a real row naming the §11.3 harness, the per-milestone `--lab`/`--fight`/`--run` arguments (§11.5), the capture artifact and the "no Playwright assertion" rationale; `14` §15.6 states *"exactly **one** milestone has no browser surface: **M1**"*. **The residual is nil:** the row was never missing a surface, and it already cites §11.5's per-milestone commands, so the only narrower question this hand-off could have left — whether `14`'s M2–M5 row should name §11.5's commands — is answered on disk. Kept as a resolved entry rather than deleted, per this document's practice. | **Discharged — `14`'s owner; no further action** | §11.5 carries the rows, as it did. `14` remains the owner of the browser evidence mechanism and this document does not edit it. The history is in §11.3.5's hand-off note. |
| **P4** | **`16-object-specs.md` §5.1's `elite_stormshell` row is `TBD`** — the fixed elite's base archetype is unresolved (`16` §4.3). A §11.5 row that asks whether "each type feels different" cannot be judged on an object with no defined size. | **`16`'s owner** | M4's playtest row names the *archetypes* the roster defines; the elite rows are judged when `16` resolves them. **Not a blocker for §11** and not a reason to defer M4's row. |

**Hand-off summary, in one line each:** `14` already carries the capture-only row for M2–M5, so P3 is **closed** (`14` §15.5/§15.6);
`01` may need two appended rules or a stated decision that density and liveness are not rulebook
quantities (P1); `16` owes the unresolved elite base archetype (P4); `11`'s item 16 is now a
live decision owned here (P2).

---

## Deferred (needs a decision)

1. **Phase 5 and Phase 7 have no owning design doc named anywhere** (`REVIEW-FINDINGS` B5).
   Phase 5 (meta progression) maps onto `05` + `12`, and M8 here; Phase 7 is correctly out of
   MVP. **Minimal default:** M8 covers Phase 5; Phase 7 is explicitly out. **Needs a decision**
   from the owner on whether Phase 7 gets a stub section at all.
2. **`05-progression-meta.md` is the only subsystem doc whose `Referenced by` omits
   `15-roadmap.md`.** Minimal default: M8's Read field cites it directly, so the omission is
   cosmetic. **Needs a decision** on whether to add the back-reference.
3. ~~**`03-combat.md` and `14-testing.md` have zero numbered headings**~~ — **CLOSED.**
   *[revised]* Both are now numbered (`03` = 1..15, `14` = 1..14, `Deferred` left bare per the
   house convention), and the decision to number rather than switch consumers to title-citations
   was taken and endorsed. The renumbering worker measured the real damage and it was **larger
   than B1 stated**: **29 citations were wrong and are now right** (6 inbound numeric, 1 inbound
   `14`, and **22 internal `14` self-references that were already wrong before the change** —
   `14` had been written as if numbered `+1` from reality), plus **23** name-form citations
   upgraded to unambiguous numbered form. 5 were verified correct and left alone. Dangling
   citations after the change: **0**. Two caveats recorded by that worker and worth keeping:
   (i) the name-citations *had* already rotted — `§Status`, `§Zone cap`, `§Broad phase` never
   matched a heading, so names hid the defect rather than preventing it; (ii) `AGENTS.md` §1's
   append-only discipline protects **rule IDs**, not **section numbers**, so a future insertion
   into `03`/`14` is unguarded and would break all 44 citations again. **The standing rule: new
   sections in `03`/`14` append, exactly as rule IDs do.**
4. ~~**The MVP content counts "8 abilities / 5 passives" live in no doc as a rule**~~
   — **CLOSED.** *[revised]* The claim was **stale**: `01-core-rules.md:481` now defines
   **`R-10.15` — MVP content counts**, naming `MVP_STANDARD_ABILITY_COUNT = 8` and
   `MVP_PASSIVE_UPGRADE_COUNT = 5`, and both are tabulated in the rulebook's constant table at
   `01:951-952` with rule reference `R-10.15`. Verified by
   `grep -n 'MVP_STANDARD_ABILITY_COUNT\|MVP_PASSIVE_UPGRADE_COUNT' docs/design/01-core-rules.md`
   → **4 hits** (2 in the rule text, 2 in the table). **There is no decision left for the owner:**
   the rulebook owns the counts, exactly as R7 asked, and this document **cites the IDs rather
   than restating the numbers** (`AGENTS.md` §1). M3's gate holds them as a scope ceiling; the
   prose "8 abilities / 5 passives" is removed from the roadmap in favour of `R-10.15`.
5. ~~**`14-testing.md:6` points the roadmap at "§15 of this document"**~~ — **CLOSED.**
   *[revised]* `14` is now numbered 1..14, so the phantom "§15" (which assumed the `+1`
   numbering the doc had been written against) is gone along with the other 21 internal
   self-references of the same class. This document may now cite `14`'s gates **by number**;
   the name-citation default is withdrawn.
6. **The replay-tape format and the stress-tape decisions** are deferred in `02`, `13` and `14`
   and block M1's gate. Minimal default: the format is locked in M1 by the first committed
   tape. **Must be answered by M1**, not later.
7. **Brief §24 constrains the first dispatch to Phases 0–1 only** — a second, narrower scope
   statement independent of §21. Minimal default: M0 + M1 are the first dispatch pair, and this
   document's ladder is followed from there. **Needs owner confirmation** that the milestone
   ladder supersedes the brief's phase numbering for dispatch purposes.
8. **Development mode — how much gets built, and how it is gated.** Raised by the owner; §3.2
   assigns the core half to M1, but three choices are genuinely open and I am not guessing them:
   **(a) the gate mechanism** — a build-time flag (`import.meta.env.DEV`), a URL parameter
   (`?dev=1`), or a runtime toggle. A URL parameter is the most convenient for troubleshooting a
   deployed build but means the code ships, which weakens "absent from production"; a build-time
   flag treeshakes cleanly but cannot be used against a deployed artifact. Minimal default:
   **build-time flag for the heavy instrumentation, plus a narrow read-only overlay behind a URL
   parameter** for deployed troubleshooting. **(b) Whether a production build ships any dev
   surface at all** — `AGENTS.md` §5's fake-functionality rule is about *broken* controls, not
   debug ones, but a visible dev panel in a shipped build is still a product decision, not mine.
   **(c) Whether the team wants a separate `dev` entry point** (a second Vite input) rather than
   a flag — cleaner isolation, more build config.

   **RESOLVED ENOUGH TO PROCEED — M1 is no longer blocked on this.** *[revised]* The predecessor
   text ended "**Needs a decision** before M1 starts, because the answer changes M1's write scope
   and its exit gate" — which made **M1 gated on an open decision**, forbidden by `AGENTS.md` §5.
   The resolution (FIX 8, stated in §3.2 and M1): **M1 builds the narrow, mechanism-independent
   shape**, the mechanism is the `[DEFAULT — OPEN-QUESTIONS]` above, and **M1's write scope and
   exit gate are the same under all three mechanisms** — the scope is `src/ui/debug/**` +
   `src/app/dev/**` either way, and the gate asserts "renders under the configured dev flag, absent
   from the production bundle", which every mechanism satisfies. **What still needs a decision:**
   (b) and (c) only — *product and build-config* choices that change no M1 deliverable. They are
   **deferred to the first milestone that ships a build to a non-developer**, per `09` §14 item 8's
   precedent, and are off M1's critical path. **Needs a decision** at M0's pinning step at the
   earliest, and never *before M1 starts*.
9. **What the dev overlay is allowed to show of enemy and spawn internals.** `02` §9.2 owns the
   projection and publishes a deliberately narrow field set; a full telemetry overlay would want
   far more (per-enemy AI state, spawn-director weights, pool occupancy). Either `02` publishes a
   **second, dev-only projection**, or the overlay reads a separate debug channel that is not
   part of the shipping view-model. Minimal default: a dev-only projection owned by `02`, so the
   shipping projection stays narrow and `AGENTS.md` §3's "UI reads a view-model, never the sim"
   keeps holding for the debug surface too. **Needs a decision** at M4, when the spawn director
   first needs it.

10. **Where a playtest verdict is recorded, and whether it is committed.** §11.5 requires a named
    artifact for every human gate, and four of those artifacts are a **verdict** —
    `artifacts/playtest/M7-verdict.md` and its siblings — not a screenshot. `14` §Deferred
    item 14 already leaves the analogous question open for the browser artifacts ("build output,
    attached to the CI run and the phase-exit report, not committed"), and a verdict that is
    build output is deleted with the build. `[DEFAULT — OPEN-QUESTIONS]` verdicts are captured
    as build output like every other artifact, **except** that the §11.5 rows' verdicts are
    quoted in the milestone's phase-exit report, so the observation survives even if the file
    does not. **Needs a decision** — the alternative is committing the verdicts under
    `docs/evidence/M<n>/`, which gives a durable tuning history at the cost of committing
    prose to the repo. **What is not open** is that a milestone whose playtest row has no
    recorded verdict is not done: `AGENTS.md` §6 requires the named artifact, and the verdict is
    the artifact for a subjective row.

11. **`01`'s rulebook may be missing two readability measures — raised as a gap, not filled
    here.** §11.8/P1 states it in full: no rule defines **enemy density as a readability
    quantity** (the budget accumulator `R-11.12`/`R-11.17` and the cap `R-11.14` bound *how
    many*, not *how crowded*), and no rule defines **whether attack cadence keeps an encounter
    live**. `AGENTS.md` §1 forbids inlining a value that has no ID, and this document does not
    invent a rule ID — that is `01`'s owner's call. `[DEFAULT — OPEN-QUESTIONS]` §11.5's M4 and
    M5 rows observe both **qualitatively**, and no gate depends on the answer. **Needs a
    decision by `01`'s owner** — append one rule per gap at the end of its section, or state
    that neither is a rulebook quantity and both remain playtest judgements. The second answer
    is a legitimate one; leaving it unstated is not, because a future author will otherwise
    invent the number in a playtest harness.

