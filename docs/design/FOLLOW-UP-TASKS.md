# HORDEN — Follow-up tasks (design phase)

**Purpose.** Everything still outstanding on the HORDEN design-doc set, written so a
different agent can pick each task up cold. The coordinator is no longer opening new
subagent sessions; dispatch these instead.

**Repo:** `/opt/horden` · branch `dev` · remote `origin → git@github.com:ckw1206/HORDEN.git`
(no push authorized yet) · nothing committed since `85b1e07`.

**Read before dispatching anything:** `/opt/horden/AGENTS.md`. It is the project
constitution and every rule below assumes it. In particular:

- §2 — one change is authored once and reviewed by a *different* session; at most **4
  delegated workers in flight** at any time, counting every delegation mechanism.
- §1 — **shared artifacts have exactly one owner.** When two docs disagree about an
  artifact, the owner wins and the *consumer* conforms. Never compromise by editing both,
  and never widen the owned artifact just to satisfy one consumer.
- §1 — numbers live in `01-core-rules.md` only, cited by `R-<section>.<n>`. Never restated.
- §6 — a worker's "completed" is a self-report, not evidence. **Verify the artifact on
  disk before believing any report.** This has already bitten this project twice.

**Dispatch hygiene (learned the hard way here):**

- Large documents are written in **chunks** — an opening `write_file`, then appended
  sections via targeted `patch`. One oversized write stalls mid-call and writes *nothing*
  while still reporting success.
- Every brief must state: **do not delete or move any existing file.** A worker once
  deleted `docs/horden_spec_and_development_plan_init.md` (1365 lines) outright; it was
  recoverable only because it had been committed.
- Authors must report a **measured** line count read back from disk (`wc -l`).

---

## 0. Current state

**Complete (12 docs, ~10,200 lines):** `DESIGN-CHARTER.md`, `01-core-rules.md` (217 rules),
`02-simulation.md`, `03-combat.md`, `04-abilities-upgrades.md`, `05-progression-meta.md`,
`06-enemies-bosses.md`, `07-world-stages.md`, `10-modules.md` (1328 ln),
`11-content-schemas.md` (1488 ln), `13-performance.md` (564 ln), `14-testing.md` (793 ln).

**In flight when this file was written (verify these landed before dispatching T3+):**

| Doc | Note |
|---|---|
| `08-ui-ux.md` | UI/UX, screens, HUD, input — **writing** |
| `09-presentation.md` | rendering, VFX, audio, asset pipeline — **writing** |
| `12-save.md` | save schema, migrations, write policy — **writing** |
| `06-enemies-bosses.md` edit | **✅ landed and verified** — D1 is closed, see T2 |

**Missing entirely (Wave C):** `00-overview.md`, `15-roadmap.md`, `RISKS.md`,
`OPEN-QUESTIONS.md`, `DECISIONS-REGISTER.md`, `README.md`, `adr/`.

---

## T0 — Verify the in-flight docs landed

**Blocking for T3 onward.** When `08-ui-ux.md`, `09-presentation.md` and `12-save.md`
finish, do not believe their completion reports. For each: confirm the file exists, read
its tail, check the line count on disk, and confirm the header block (Status / Owner
layer(s) / Depends on / Referenced by / Rule IDs owned) plus a trailing
`## Deferred (needs a decision)` section are present. A prior worker in this project
returned `status=completed` with a summary that read like success while its transcript
showed the write had stalled and produced **no file at all**.

Then re-run the cross-reference check over the whole set (every cited `R-<section>.<n>`
resolves; no doc re-defines a rulebook ID) and confirm `08`/`09`/`12` use `02`'s event
names verbatim and adopted `11`'s versioning and `13`'s budget numbers rather than
inventing their own.

---

## T1 — Full-set consistency audit

**Depends on:** T0 (the in-flight docs having landed).
**Deliverable:** a findings report written to `/opt/horden/docs/design/AUDIT-FINDINGS.md`.
Do not fix anything in this task.

**What it is.** An independent, adversarial consistency audit of the whole design set. The
sibling docs were authored **in parallel and blind to each other**, so each one invented
resolutions and field names where its neighbours were silent. Three such disagreements are
already known and listed in T2; the audit's job is to find the rest and to say, per
finding, **which doc is the owner**.

**Method — required, not optional.** Read the files. Do not accept any doc's self-report
of what it did, including its own conflict list. For every finding, quote the exact line
and state the consequence. A finding has two halves — the line cited *and* the effect
claimed — and both must be verified, or a true fact with a false consequence gets
"fixed" as though it were verified.

**Check at minimum:**

1. **Event names and payloads.** `02-simulation.md` §8.2 owns the frozen catalogue. Any
   doc that names an event, or gives an event a payload, must match it exactly.
2. **Cross-references.** Every `R-<section>.<n>` cited anywhere must exist in
   `01-core-rules.md`. Every same-doc reference (`§n.m`, `R-x.y`) must resolve.
3. **Numbers.** No doc may restate a value that `01-core-rules.md` owns. Report every
   duplicated literal.
4. **Ownership.** For every shared artifact (event catalogue, registries, schemas, type
   declarations, pool capacities, module paths) confirm exactly one owner and that
   consumers conform.
5. **Scope.** Nothing outside the MVP ceiling (init brief §20) designed in as required
   behaviour. Flag any unrequested capability — alerting, telemetry, accounts,
   monetisation, social features — as a defect to be removed whole.
6. **Layer rules.** No doc may place a module so as to breach `AGENTS.md` §3
   (`sim` never imports `render`/`ui`/`three`/`react`; downward-only imports).
7. **IP.** No franchise-derived names, terms or designs anywhere.

**Output format:** one table, `ID | Severity (Blocker/High/Medium/Low) | File:line |
Finding | Evidence | Owner doc | Suggested disposition`. Plus a short section listing
anything you checked and found *clean*, naming the command or method used — a reviewer
that cannot say what it checked has not reviewed.

---

## T2 — Integration fix round

**Depends on:** T1.
**Deliverable:** the fixes applied, each with a before/after quote.

Dispatch as **separate focused tasks grouped by owner doc** — never one worker editing ten
files. Apply the T1 findings plus the **already-confirmed defects** below. Per `AGENTS.md`
§1, a consumer conforms to the owner; only where the owner is genuinely missing something
does the owner get amended.

### Already-confirmed defects

**D1 — `06-enemies-bosses.md`, false claim — ✅ RESOLVED (verified).** The claim that
"R-11.1 names one elite" while the brief requires two appeared in **three** places: the
deferred list (fixed first) and two body locations (§2.3 elite tier ~line 154, §6.4
minimum guarantees ~line 421). All three are now corrected; a re-grep for
`names one elite|one elite|rulebook lists one|brief requires two|Q-06.1` returns 0
matches and the file is intact at 796 lines. **No action needed.** Retained here only
because the follow-on point stands: the second elite, `elite_stormshell`, still needs its
content definition authored — that is development work, not a rule conflict.

**D2 — `05-progression-meta.md` §5.5 event payloads vs `02`'s catalogue** (owner: `02`;
`05` conforms, unless a field is genuinely required and absent):

| Event | `05` §5.5 gives | `02` §8.2 gives |
|---|---|---|
| `UpgradeApplied` | `{upgradeDefId, category, rarity, newLevel, levelUpScreenIndex, tick}` | `{upgradeDefId, newLevel: u16, category, tick}` |
| `AbilityEvolved` | `{ingredients, outputAbilityDefId, slot}` | `{abilityDefId, ingredientIds: string[], outputId, tick}` |
| `LevelUpSkipped` | `{level, essenceAwarded}` | `{essenceGained: f64, tick}` |

**D3 — `RunEnded` payload shape.** `05` §1.2 writes `RunEnded(RunResult)`; `02` §8.2
declares `RunEnded { outcome, runTimeS, tick }`. Decide whether `RunResult` is a distinct
richer payload (then `02`'s catalogue is incomplete and gets amended) or shorthand for the
existing payload (then `05` conforms).

**D4 — the event bus has no layer-3 producer path.** `02` §8.1 says *"The sim emits;
L3/L4/L5 consumers subscribe"* and annotates `EventSink` as `// sim side (write)`. But `05`
§1.2 requires the **SaveService (L3)** to emit `RunResultCommitted`. One of them is wrong.
This is a genuine boundary decision, not a wording fix: either the bus is sim-only and
service→UI signalling needs its own channel, or `02` §8.1 must state that the bus is
app-wide with layer-typed producers. A prior worker correctly refused to paper over this
by adding a service event to the sim catalogue — do not do that either. Decide it
explicitly and record it as an ADR.

**D5 — `10-modules.md` §3.3 resolved 18 cross-doc conflicts (C1–C18) unilaterally.** They
are binding, but each implies edits in the losing sibling doc that were never made. The
conflicts are: module paths for stat recompute (C1), session FSM (C2), run timer (C3),
replay hash (C4), spatial hash (C5), physics bridge (C6), targeting (C7), pools (C8),
key-union ownership (C9), enemy behaviour registry (C10), ability behaviour registry and
US/UK spelling (C11), upgrade module casing (C12), XP table ownership (C13), scaling
module (C14), player movement (C15), boss rewards casing (C16), hazard ownership (C17),
and level-up FSM nesting (C18). **Task: for each, correct the losing doc to point at the
canonical path** — or, if `10`'s resolution is wrong, change `10`. Do not leave either
side stale.

**D6 — `11-content-schemas.md` named 17 fields/types its owners never declared.** Each is
a one-line addition to the owner doc, after which `11`'s definition is authoritative.
Owners: **`04`** — `AbilityDef.knockback/stunChance/chainCount/chainRangeM`,
`AbilityDef.baseDamagePerTick`, the `TriggerEffect` member set, `UpgradeEffect.essence`,
`AbilityDef.charges`, and the `attackIntervalS` vs `fireRateHz` naming reconciliation;
**`06`** — `EnemyDef.eliteTierGate`, `BossMoveDef.spawnsHazardId`,
`WaveSet.hordeBudgetCurve`, `HazardDef` enemy-status path; **`07`** —
`RegionDef.entryProfile.enemyStatScale/playerLevelTarget`, `MapDef.portalAnchors` shape;
**`01`/`04`** — `UltimateDef.bossCcImmuneSafe`; **`01`/`06`** — the `DropTableDef` /
`DropEntry` container type, plus a decision on whether XP/Essence live on the enemy record
or in the drop table (currently conceptually duplicated); **`01`/`03`** — `StatusDef.cleanseable`.
`11`'s own Deferred section is the authoritative list — read it and work through it.

**D7 — open items raised but not yet dispositioned:**
- `13-performance.md` made the damage-instance pool the sole grow-once exception to
  "never drop damage instances"; confirm this reconciles with R-18.17 rather than
  contradicting it.
- `11` set `schemaVersion` / `contentVersion`; confirm `12-save.md` adopted them rather
  than building a parallel scheme.
- `13` §7 sets the render budgets; confirm `09-presentation.md` adopted them and logged
  any disagreement instead of silently using different values.

---

## T3–T7 — Wave C: the synthesising docs

All of `08`/`09`/`12` must exist first. Each of these is a **new author with clean
context**, required reading: `AGENTS.md`, `DESIGN-CHARTER.md`, `01-core-rules.md`, and
every design doc it synthesises.

**T3 — `00-overview.md`.** Vision, design pillars, goals / non-goals / **anti-goals**,
the glossary of project terms (rule ID, charter, layer, registry, evolution, Essence,
region, god-tier, etc.), and the reading order for the whole set. Must link every doc and
state what each owns. No new design decisions — synthesis only.

**T4 — `15-roadmap.md`.** The phase plan from the init brief §21, made concrete: per phase,
the tasks, the acceptance criteria, the **exit gate**, and what depends on what. Add the
version pinning Phase 0 requires (exact dependency versions, stable releases only — the
brief forbids alpha/experimental framework versions). Each phase's acceptance criteria
must be objectively checkable and cross-reference `14-testing.md`'s gates. Also state
where `14-testing.md`'s deferred replay-format and stress-tape decisions get locked (they
block Phase-1 test work).

**T5 — `OPEN-QUESTIONS.md`.** Aggregate every `## Deferred (needs a decision)` item from
`02`, `03`, `04`, `05`, `06`, `07`, `10`, `11`, `12`, `13`, `14` into one register. Each
entry: the question, the doc that raised it, the **minimal default currently in force**,
who owns the decision, and the phase by which it must be answered. Several deferred items
are cross-doc duplicates (e.g. the replay tape format appears in `02`, `13`, `14`; the
`dropCount > 1` orb policy appears in `01`, `05`, `06`) — **merge duplicates**, do not
list each occurrence. This register is what stops the same question being re-decided
three ways later.

**T6 — `DECISIONS-REGISTER.md` and `RISKS.md`.** The decisions register records every call
made where the init brief was silent, with the reasoning and the doc that owns it —
including the 18 conflicts in `10` §3.3 and the versioning scheme in `11`. The risk
register lists risks with a mitigation and a **trigger** (the observable that says the
risk has materialised). Keep both proportional; neither should invent new design.

**T7 — `README.md` and `adr/`.** The README indexes every doc with a one-line description,
its status, and its owner layer. The ADR directory records the load-bearing architectural
decisions in `docs/design/adr/NNNN-<slug>.md` form — at minimum: tech stack and the
sim/render boundary; the layer model and separability mechanism; the fixed-timestep loop
and determinism contract; data-driven content with registry extension points; the ECS
choice; the event bus and its producer layers (**including whatever T2/D4 concludes**);
Rapier's bounded scope; and the save schema versioning approach. Use the superseded/
accepted status convention.

---

## T8 — Final independent review of the whole set

**Depends on:** T2–T7.

A fresh adversarial review of the complete design set by a session that authored none of
it, run per `AGENTS.md` §2: it receives the docs, the rule IDs it must hold them to, and
the acceptance criteria, and returns a verdict per criterion plus at least one finding —
or an explicit "none, and here is what I checked". Then adjudicate its findings against
the actual text: verify both halves of every finding, reject wrong ones **in writing**
with the quoted line and counter-argument, and never relay a report unverified.

---

## T9 — Commit and push (owner-gated)

`/opt/horden` is a git repo on branch `dev` with remote `origin`. The design docs are
currently **untracked**. The owner runs git operations and has said they will say when a
push is authorized. Do not commit or push without that instruction.

Recommended commit shape once authorized: one commit for the design set (charter +
`01`–`15`), one for the ADRs and registers, keeping `AGENTS.md` in the first.

---

## Explicitly out of scope

Do not start implementation. The design set is not approved yet, and no product code,
scaffolding, dependency installation, or project scaffolding may begin until the owner
approves the design (`AGENTS.md` §5, §9). Roadmap order is binding once T4 lands: one
phase at a time, and no phase starts until the previous one works.