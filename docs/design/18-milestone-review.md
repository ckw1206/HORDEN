# The milestone review team

**Status:** standing review-team definition, defined here, invoked per milestone.
**Owner of this file:** the coordinator. This file defines a *team and its method*, not a design.
**Sibling of:** `07-ARCHITECTURE-REVIEW.md` — that file defines the **architecture review role**
and runs it per **document** through three lenses (performance, isolation, security). This file
defines the **team that reviews a milestone** and runs it per **milestone**. The two are
complements, not competitors: `07-ARCHITECTURE-REVIEW.md` reviews a document in isolation; this file reviews the
*artifacts and evidence a milestone leaves behind*. **`07-ARCHITECTURE-REVIEW.md` is not restated here.** Its three
lenses, its output contract, its independence rule and its known limitations are cited by
section, and the reader is expected to have read it.
**Scope:** the roles, the per-milestone gate, the round protocol, the independence mechanics,
the honesty rules, and the limits of what a milestone review can prove.
**Depends on:** `AGENTS.md` §2, §5, §6, §9; `07-ARCHITECTURE-REVIEW.md`; `14-testing.md` §12,
§15; `15-roadmap.md` §3.1, §4, §5, §7, §8, §11.5.
**Referenced by:** `15-roadmap.md` §5 (each milestone's exit gate), the coordinator's dispatch
templates.
**Rule IDs owned:** **no new `R-*`.** This document creates no rule ID and no `R-*` citation
beyond IDs already defined in `01-core-rules.md`. Per `AGENTS.md` §1 a rulebook gap is
escalated, not filled — see §10.

---

## 1. Why a milestone needs its own team

`AGENTS.md` §2 defines one reviewer shape: a **fresh** session, **exactly three inputs** (the
diff or document, the rule IDs, the acceptance criteria), a verdict per criterion **and at least
one finding**, and a null result legal only as *"no findings because I checked X, Y and Z — here
is the command and output for each."* `07-ARCHITECTURE-REVIEW.md` §1 records what that shape already caught (a false
frame-budget claim, a nonexistent charging path, an unsatisfiable elite count) and §1 of `07-ARCHITECTURE-REVIEW.md`
also states what it does **not** cover: cross-cutting quality.

**A milestone exit gate is a different object from a document,** and it bundles verification
needs that one fresh reviewer cannot honestly cover at once:

| Need | What it is | Where it is owned |
|---|---|---|
| **Scope conformance** | Does what was built match the milestone's declared deliverables and non-goals? | `15` §4 (the eight-field contract), §5 (per-milestone) |
| **Cross-cutting quality** | Performance, isolation, security — three lenses that belong to no single subsystem doc. | `07-ARCHITECTURE-REVIEW.md` §3 |
| **Machine evidence** | The headless suite and the browser command actually *ran*, and the named artifact exists on disk. | `AGENTS.md` §6; `14` §12, §15 |
| **Human evidence** | A person felt the thing and said so in their own words. | `15` §11.5 |

These are four different jobs with four different failure modes. Collapsing them into one
"reviewer" produces the exact defect `07-ARCHITECTURE-REVIEW.md` §1 measured: a correctness reviewer asked to also be
a performance reviewer is a reviewer who does none of the three well, and whose report cannot be
audited because the lenses are indistinguishable in the prose.

**The second reason this file exists.** `15` §3.1 (as amended by §11.3) means a milestone from
M2 onward has **two kinds of human gate** — browser evidence (`14` §15.5) and a playtest row
(`15` §11.5) — *plus* the headless suite (`14` §12). `15` §11.7 rule 5 is explicit that a
milestone which *"produced a capture but no verdict is not done."* A ladder with three
verification surfaces and one reviewer role is under-specified, and the gap shows up as either
an unassigned artifact or a reviewer quietly grading their own homework.

---

## 2. Role definitions

Four roles. Each is defined with **what it does**, **its inputs**, and — because overlapping
roles are how a team of four becomes a team of one — **what it is explicitly not responsible
for**.

**Naming convention used below:** a role is a *responsibility*, not a headcount. §3 assigns
roles to sessions and answers the sizing question.

### 2.1 R1 — Correctness reviewer

**Does.** Holds the milestone to its documented scope and acceptance criteria: does the artifact
match its declared deliverables, does it stay inside its `Write scope`, does it respect its
declared non-goals, and do its rule citations resolve. This is `AGENTS.md` §2's reviewer shape
applied to a milestone instead of a single document. At M⁻¹, `15` §5's exit gate states the
identical rule in milestone terms: each fix *"is reviewed by a session that authored neither the
fix nor the register."*

**Inputs — exactly three, per `AGENTS.md` §2:**
1. the milestone artifact set (the diff, or the document paths — it reads them itself),
2. the rule IDs the milestone must hold to (`15` §7 item 3 puts this in the dispatch),
3. the milestone's acceptance criteria (`15` §5's exit gate and non-goals).

**Not responsible for:**
- **Not the three lenses.** Performance, isolation and security belong to R2. A correctness
  reviewer that raises a performance finding is duplicating R2 and spending the independence
  budget twice on one question (`07-ARCHITECTURE-REVIEW.md` §2 says the same of itself in reverse).
- **Not the evidence.** It does not run the suite and does not produce the artifact; it reads
  the artifact R3 produced and checks that it exists and says what it claims (§7.1).
- **Not adjudication.** It returns findings; the coordinator adjudicates (`AGENTS.md` §2).
- **Not a human verdict.** It does not grade the playtest row, and it may not rewrite a
  subjective verdict as a pass.

### 2.2 R2 — Architecture reviewer

**Does.** The three lenses defined in `07-ARCHITECTURE-REVIEW.md` §3 — **P** (performance), **I** (isolation), **S**
(security) — against the milestone's artifacts, using `07-ARCHITECTURE-REVIEW.md` §4's method and returning `07-ARCHITECTURE-REVIEW.md` §4's
output contract.

**Relationship to the milestone gate — stated plainly, because this is where the two files
meet.** `07-ARCHITECTURE-REVIEW.md` §2 says the role **is not a gate**: *"It does not block a milestone by itself. It
produces findings; the coordinator adjudicates them per `AGENTS.md` §2."* That remains true.
What this file adds is a **routing rule**, not a new power:

- R2 runs **per document**, in `07-ARCHITECTURE-REVIEW.md` §5's waves — that is `07-ARCHITECTURE-REVIEW.md`'s cadence and this file does not
  change it.
- **At a milestone gate, R2 is invoked over the documents and artifacts that milestone
  produced or amended** — not over the whole design set, which would be a re-run of `07-ARCHITECTURE-REVIEW.md` §5.
- **Its findings enter the milestone's disposition list on the same terms as R1's** (§5.4): each
  is fixed, or rejected in writing with the quoted line and the counter-argument. A `CONCERN`
  is a finding and is dispositioned; it does not silently become a pass.
- **A `blocker`/`high` finding from R2 therefore does block** — not because `07-ARCHITECTURE-REVIEW.md` §2 was wrong,
  but because `AGENTS.md` §9's closure rule is stated **by severity, not by source**: *"A review
  round ends when a round produces no blocker and no high finding."* A high finding is a high
  finding regardless of which role raised it. This reconciles the two rules rather than
  overriding either.

**Inputs — `07-ARCHITECTURE-REVIEW.md` §4's three and nothing else:** (1) the document under review, (2)
`07-ARCHITECTURE-REVIEW.md` itself, (3) the acceptance criteria. **`07-ARCHITECTURE-REVIEW.md` §4 already states what it
does not receive — the author's report, the coordinator's opinion, any other reviewer's
findings — and that is cited, not restated.**

**Not responsible for:**
- **Not a second correctness reviewer** (`07-ARCHITECTURE-REVIEW.md` §2, verbatim intent): it does not re-check
  citations, numbering, ownership or arithmetic.
- **Not an author** (`07-ARCHITECTURE-REVIEW.md` §2): it produces findings, not edits.
- **Not a licence to add scope** (`07-ARCHITECTURE-REVIEW.md` §2, `AGENTS.md` §5).
- **Not the runner.** It reads evidence; it does not produce it.

### 2.3 R3 — Verification runner

**Does.** Runs the headless suite (`14` §12's stages) and, where the milestone has a browser
row, the browser command from `14` §15.5 — and records the **named artifact** with **the exact
command that produced it** (`AGENTS.md` §6). It is the producer of the evidence the other roles
read.

**This role is not a reviewer, and that distinction is load-bearing.** A runner reports *what
happened*; a reviewer reports *whether what happened satisfies the criteria*. Merging them is
how "the tests passed" becomes an acceptance verdict with no criterion behind it.

**Who the runner is — reconciling `AGENTS.md` §2 with a per-milestone team.** `AGENTS.md` §2:
*"Verification and testing belong to the authoring worker, and are delegated separately only
when the change touches determinism, pooling, or load-time validation."* Read against a
milestone team, the answer is:

| Case | Runner | Why |
|---|---|---|
| The milestone touches **none** of determinism, pooling, load-time validation | **The authoring worker.** | `AGENTS.md` §2's default. The milestone's own worker runs its gate and records the artifact. |
| The milestone touches **any** of the three | **An independent session**, delegated separately. | `AGENTS.md` §2's stated exception. The author does not verify their own determinism/pooling/validation work. |

**Which milestones this puts on the independent path** is read from `15` §5, not assumed here:
**M1** (determinism is its entire deliverable), **M2** (pooling — combat pools round-trip),
**M4** (pooling and caps — the spawn director under stress), **M6** (pooling at the measured
stress load), and **M8** (load-time validation of save data and migration). **M⁻¹, M0, M3, M5
and M7** take the authoring-worker path unless their own change touches one of the three.

**Why the runner is the author and not always an independent session.** Two reasons, and the
second is the one that decides it. First, `AGENTS.md` §2 says so, and this file does not
override the constitution. Second, the runner's output is **mechanical and re-runnable**: the
artifact and the command are on disk, so the author's incentive to shade the result is defeated
not by independence but by **read-back** — R1 and R2 read the artifact from disk (§7.1), and the
coordinator confirms it exists (`15` §8 rule 4). Independence is spent where it buys something
(the three-input reviewer, and the three exception classes); it is not spent re-running a
command whose output is a file. **Where the change touches determinism, pooling or validation,
shading is undetectable by read-back alone** — a hash is a single value and a pool count is a
single value — which is exactly why §2 spends an independent session there.

**Not responsible for:**
- **Not a verdict.** It does not say PASS. It says what ran and what it printed.
- **Not the playtest.** Human observation is R4's (`15` §11.5).
- **Not the criteria.** It runs the commands the criteria name; it does not choose them.

### 2.4 R4 — Playtest observer

**Does.** Performs the milestone's `15` §11.5 row — a **human**, running the row's command,
making the row's failable observation, and recording the named artifact (a capture *and*, where
the row requires one, a verdict in the observer's own words).

**What a reviewer does with a subjective verdict.** The team has exactly one correct handling,
and it is stated here because the wrong one is natural:

> **The reviewer records it. The reviewer does not adjudicate it as if it were machine
> evidence.**

Concretely: R4's verdict is carried into the milestone's evidence set **quoted, attributed, and
labelled `owner-accepted`** — the label `15` §11.5 uses in its "How it is accepted" column for
every row. It is **never** converted into a `PASS` on a machine criterion, **never** averaged
against the headless suite, and **never** overridden by a reviewer who did not observe it. A
reviewer may check that the row *ran* and that its artifact *exists*; a reviewer may not
substitute their own opinion for the observer's, because they did not perform the observation.

**The one thing a reviewer does do with it:** a row whose observation **failed** is a finding
with `15` §11.5 rule 2's force — *"A failed row blocks the milestone; it does not 'carry a
note.'"* Recording is not leniency. The reviewer's job is to keep the verdict honest, not to
soften it.

**Not responsible for:**
- **Not a machine assertion** (`15` §11.7 rule 2), and so it has no vacuity problem and no
  blank-page control — a capture-only row asserts nothing by construction and is accepted by a
  person.
- **Not a scope or citation check.** That is R1.
- **Not a re-run of `14` §15.5's mechanical half** where a row has one; the split is stated in
  `15` §11.5's M6/M7 rows and this file follows it.

### 2.5 Why these four and not fewer

Each role's non-responsibility list above is an intersection with another role's job. Remove
any one and the gap is concrete:

- **Drop R2** → the three lenses have no owner at the milestone level. `07-ARCHITECTURE-REVIEW.md` §1 measured the
  result of that: performance is owned well by `13`, isolation is *"architectural only"*, and
  the client has **no security owner at all**.
- **Drop R3** → evidence has no producer, and the reviewer defaults to reviewing the author's
  **summary** — the exact substitution `AGENTS.md` §6 forbids and §7.1 below makes a hard rule.
- **Drop R4** → `15` §11.5's rows become unassigned and the human gates rot. `15` §11.6 is
  explicit that no document can render a fun verdict; a team with no observer renders none.
- **Drop R1** → nothing checks scope, non-goals or citations, and `AGENTS.md` §5's scope ceiling
  becomes unenforced at exactly the point where work was actually done.

---

## 3. Sizing — the minimum viable team, and the cap tension

### 3.1 The two caps that apply

| Cap | Value | Source | Nature |
|---|---|---|---|
| **Delegated workers in flight** | **4** | `AGENTS.md` §2 | Constitutional. *"If the harness allows fewer, the harness wins — report the reduction rather than exceeding it."* |
| **Durable teammates** | **8** | The harness (this project's runtime) | Environmental. A platform limit, not a design decision. |

The lower cap governs, so **4 is the working limit**, and this section sizes the team against
it.

### 3.2 Minimum viable team per milestone: three sessions

**Not four roles as four sessions — three sessions, because two roles never run concurrently.**

| Session | Roles held | Concurrency |
|---|---|---|
| **S1 — the runner** | R3 | Runs **first**, alone. |
| **S2 — the correctness reviewer** | R1 | Runs **after** S1's evidence exists. |
| **S3 — the architecture reviewer** | R2 | Runs **concurrently with S2** — different inputs, different lenses. |
| **R4** | Playtest observer — **a human**, not a session, and not counted against either cap | Runs the `15` §11.5 row. |

**Minimum viable team = S1 + S2 + S3 = 3 concurrent sessions**, with R4 as a human outside the
cap. Justification, in order:

1. **S1 cannot overlap S2/S3, and that is by design, not by accident.** §4.2 puts evidence
   first: a reviewer cannot review an artifact that does not exist. So the peak concurrency is
   **2** (S2 ∥ S3), and 3 is the team size across the whole round.
2. **S2 and S3 are genuinely independent**, which is why they may run together rather than
   being serialized to save a slot. Their inputs differ (§6), their outputs do not merge, and
   `07-ARCHITECTURE-REVIEW.md` §7's last point already concedes the cost: *"A fresh session per document per wave is
   expensive in context. The executor decides how many to run concurrently; the coordinator's
   cap is `AGENTS.md` §2's, or the harness's, whichever is lower."*
3. **Peak 2 of 4 leaves two slots for the fix round.** A round that produces findings needs
   fresh fix workers (`AGENTS.md` §2: *"Fix rounds go back to a fresh worker"*), and a
   milestone typically yields more than one. Sizing the review team at 4 would consume the
   entire cap on review and leave nothing to act on what review found — a team that cannot fit
   the cap *and* cannot close its own findings is the design defect the brief asks this section
   to name.

**Is a team of 3 enough? It is enough for the roles above, and not enough for the roles that
were correctly excluded.** R2 at a milestone gate reviews only the documents that milestone
produced or amended — not `07-ARCHITECTURE-REVIEW.md` §5's full four-wave set. If a milestone amends many documents,
R2 is **queued per document**, not widened into parallel sessions: `AGENTS.md` §2's cap holds,
and `15` §8's rule 3 — *"A milestone's write scope is declared before it starts"* — keeps the
amended set small enough to review.

### 3.3 The cap tension on record — `15` §8's unauthorized override

**This is the one place where a governance question is already open, and this file does not
quietly design around it.**

`15` §8 records, in its own words:

> **"Recorded as an override, for owner ratification:"** the review session that produced
> `REVIEW-FINDINGS.md` ran **7 concurrent reviewers** against a cap of 4. **"This overrode
> `AGENTS.md` §2."** The reason was throughput on a read-only adversarial pass, where no two
> workers shared a write scope — but **"the reason does not make it authorized, and the owner
> should either ratify it or require the cap to hold."**

And the same section's earlier revision note:

> **"That was an unauthorized override."** … the file supplies exactly one mechanism for a
> session below the cap and *"none at all for exceeding it."*

**This file's position, stated so the two documents do not diverge:**

1. **`15` §8's override is not settled. It is a recorded breach awaiting ratification.** This
   file cites it as such and assumes **no** headroom from it.
2. **The team above is sized to fit 4 regardless of how the owner rules.** If the owner ratifies
   the override, the extra headroom buys *faster fix rounds* and *queued per-document R2 runs* —
   it does **not** buy a bigger standing team, because §3.2's argument rests on the roles being
   distinct, not on the cap being generous.
3. **The harness's cap of 8 does not license exceeding 4.** `AGENTS.md` §2's rule is
   "whichever is lower" and it names one legal direction — downward. A higher harness limit is
   not a grant.
4. **`15` §11.5's four owner-accepted playtest rows are not a cap question at all** — R4 is a
   human and is not a delegated worker. Counting a person against a worker cap would silently
   change the cap's meaning.

**Escalated, not resolved:** see §10 E1.

---

## 4. The per-milestone review gate

### 4.1 How to read the table

- **Column "Roles"** — which of §2's roles review this milestone. **R3 always runs** (it is the
  evidence producer) and is not repeated per row.
- **Column "Criteria"** — specific and **failable**. A criterion that cannot fail is a defect
  (`AGENTS.md` §5); where a criterion is inherited, its owner is cited and its text is not
  restated (`AGENTS.md` §1).
- **Column "Artifact"** — the **named file** plus **the exact command** that produced it
  (`AGENTS.md` §6). Paths are `14` §15.5's and `15` §11.5's; this file coins none.
- **Column "Fails if"** — the concrete failing condition.
- **Column "Surface"** — **headless** or **browser**, per `14` §15.5 and `15` §3.1. Where a
  milestone is headless-only, **no browser gate is manufactured for it** — `14` §15.5 and §15.6
  argue that deliberately, and §4.4 below states why this file conforms.

**Milestone identity, ordering and per-milestone scope are `15` §3.1 and §5's and are cited,
never restated.** The exit-gate text below is a *pointer to* `15` §5's gate for that milestone,
reviewed through §2's roles — not a second definition of it.

### 4.2 The gate table

| M | Roles | Criteria (failable) | Artifact + command | Fails if | Surface |
|---|---|---|---|---|---|
| **M⁻¹** | R1, R2 | **R1:** every one of `15` §5 M⁻¹'s **7** blockers and its High findings is either fixed or rejected in writing; each fix carries a before/after quote; the reviewer authored neither the fix nor `REVIEW-FINDINGS.md` (`15` §5 M⁻¹). *[Corrected 2026-10-31: this criterion read "6 blockers", a stale count inherited from `REVIEW-FINDINGS` §10's summary row; `15` §5 M⁻¹ was corrected to **7** with a dated tombstone and `REVIEW-FINDINGS` §16 rules 7 authoritative. The owner is `15`; if the count changes there again, this criterion conforms. Note `15` §5's gate is open on three counts (independence, closure test, and the count) — see `15`'s tombstone before reading this as satisfiable.]* **R2:** the amended rulebook sections and the amended `04`/`06` surfaces respect `07-ARCHITECTURE-REVIEW.md` §3's three lenses — specifically that a fix did not introduce a security or isolation regression while correcting a correctness defect. | **No browser artifact** (`14` §15.6: docs-only, no source tree). Evidence is the before/after quotes in the fix records plus the reviewer's written verdict. | Any blocker left outstanding; any finding closed by silence rather than by fix or written rejection (`AGENTS.md` §9); a fix reviewed by a session that authored it or authored the register. | **Headless** (documents) |
| **M0** | R1, R2, R3 | **R1:** scope matches `15` §5 M0's `Write scope`, and M0's non-goals hold — `14` §15.5's M0 row requires **no HUD, no menu, no interactive control**. **R2:** the boundary is enforce*able* — the lint and arch test exist and the negative import test actually fails the build when an upward import is introduced. **R3:** the browser row runs and its artifact exists. | `artifacts/browser/M0-canvas.png` (full-page screenshot taken **after** the `webgl2` assertion resolves) + `artifacts/browser/M0-console.log`; commands `pnpm dev`, `pnpm test:browser -- --grep "@M0"` (`14` §15.5). | The `webgl2` context is null; the canvas has zero area; any `error`-level console message or `pageerror`; **any game UI present** (M0 built ahead of its milestone — `AGENTS.md` §5); the artifact does not exist. | **Browser** |
| **M1** | R1, R2, R3 (**independent** — determinism) | **R1:** scope matches `15` §5 M1; the dev overlay is absent from the production build, asserted by grepping the built output (`15` §3.2's exit gate). **R2:** isolation — the overlay reads `sim` **only** through the same L5 view-model every other UI surface uses, never by importing sim internals. **R3:** a seeded headless run replays to an identical state hash, **twice**. | Headless suite output (`14` §12 stages 1–5, plus §6's determinism suite and stage 7 for timing/allocations); hash-diff view localising a deliberately corrupted tick to the right field and system (`15` §3.2). **No browser artifact** (`14` §15.5, `15` §3.1). | Either replay hash differs; the overlay is reachable in the production bundle; the overlay imports sim internals; the hash-diff view cannot localise a corruption. | **Headless** |
| **M2** | R1, R2, R3 (**independent** — pooling), **R4** | **R1:** scope matches `15` §5 M2's re-derived scope; pools round-trip and the caps hold. **R2:** allocation discipline — no allocation on the fixed-timestep path (`AGENTS.md` §4). **R3:** damage/status/targeting unit tests pass headless; pool-invariant test asserts pool length and zero live objects after full release. **R4:** `15` §11.5's two M2 rows, verbatim. | Headless suite; **plus** `artifacts/playtest/M2-damage-lab.png` + `M2-damage-lab.json` (`pnpm feel --lab damage`) and `artifacts/playtest/M2-status-lab.png` (`pnpm feel --lab status`) (`15` §11.5). | Any pool-invariant failure; any allocation on the hot path; **R4's named failure** — the observer cannot say whether the last number was a crit, or whether the target died or merely stopped being drawn; two of burn/shock/slow read as "the target looks wrong". | **Headless** on the mechanical axis (no machine browser gate exists for M2 — `14` §15.5's M2–M5 row carries *"None — no Playwright assertion"*); the §11.5 rows are **capture-only, owner-accepted** on the human axis |
| **M3** | R1, R2, R3, **R4** | **R1:** an upgrade offer is generated, applied, persisted in-run, and replays to the same hash (`15` §5 M3). **R2:** the offer path does not restate a cap or a count that `01` owns. **R3:** the M3 headless gate runs. **R4:** `15` §11.5's M3 row, verbatim. | Headless suite; **plus** `artifacts/playtest/M3-choice.png` + `M3-choice.json` (`pnpm feel --lab choice`) (`15` §11.5). | Hash mismatch; the offer set diverges from the `(runSeed, drawsSoFar)` triple recorded in the JSON; **R4's named failure** — the observer must open a design doc to know what an option does, or two of three options are the same choice in different words. | **Headless**; §11.5 rows **owner-accepted** |
| **M4** | R1, R2, R3 (**independent** — pooling/caps), **R4** | **R1:** the director holds the caps under the stress scene; boss FSM steps deterministically (`15` §5 M4). **R2:** caps are cited from `01` and **not raised in code to make a feature work** (`AGENTS.md` §4). **R3:** the stress-scene run holds caps and the FSM hash is stable. **R4:** `15` §11.5's two M4 rows, verbatim. | Headless suite; **plus** `artifacts/playtest/M4-fight-30s.webm` + `M4-caps.json` (`pnpm feel --fight`) and `artifacts/playtest/M4-stress.png` + the counter sample (`pnpm feel --stress`) (`15` §11.5). | An FSM step is non-deterministic; a cap is exceeded or silently raised; the 30-second capture is not continuous (which is what makes "in the first 30 seconds" checkable); the load proof is absent, i.e. the capture was not taken at a stated load; **R4's named failure** — the observer cannot name the archetype dealing the damage, or cannot tell what hit them at the cap. | **Headless**; §11.5 rows **owner-accepted** |
| **M5** | R1, R2, R3, **R4** | **R1:** a Classic run advances region 1→2→3 **and** a Survival run reaches its first boss, headlessly (`15` §5 M5). **R2:** isolation — determinism reaches nothing outside the sim for a value (`07-ARCHITECTURE-REVIEW.md` §3 Lens I). **R3:** both runs execute headless with stable hashes. **R4:** `15` §11.5's two M5 rows, verbatim. | Headless suite; **plus** `artifacts/playtest/M5-classic.png` (at each region transition) + the three state hashes (`pnpm feel --run classic`) and `artifacts/playtest/M5-survival.webm` (`pnpm feel --run survival`) (`15` §11.5). | Either run fails to reach its stated end state; a hash diverges; **R4's named failure** — the observer reports a stretch with nothing to decide, cannot say when the run stopped being interesting, or cannot tell whether difficulty is still rising. | **Headless**; §11.5 rows **owner-accepted** |
| **M6** | R1, R2, R3 (**independent** — pooling), **R4** | **R1:** the M1 replay renders; budgets are measured on the stress scene at all three tiers (`15` §5 M6). **R2:** lenses P and I at the measured load — `13` §7.1/§7.2's budgets are the owner and are cited, not restated. **R3:** the counter gate runs **at stress load**, with `calls > 0` and `triangles > 0` asserted **in the same sample** (`14` §15.3's two non-fake conditions). **R4:** `15` §11.5's M6 subjective half. | `artifacts/browser/M6-replay.png` + `M6-counters.json` (`pnpm dev`; `pnpm test:browser -- --grep "@M6"`); **plus** `artifacts/playtest/M6-camera.webm` (`15` §11.5). | Counters are zero (nothing rendered); a counter exceeds `13` §7.1/§7.2; the tier-equivalence hash check fails; any console error; the stress load is not asserted in the same sample; **R4's named failure** — the observer loses the player, or cannot see a telegraph the sim emitted. | **Browser** (mechanical half machine-verified per `14` §15.5; subjective half **owner-accepted**) |
| **M7** | R1, R2, R3, **R4** | **R1:** a human plays a full Classic run **and** a Survival run; flow evidenced (`15` §5 M7). **R2:** the client-surface lenses — injection and escaping on rendered text, and the `window.__horden` test surface being dev-guarded (`07-ARCHITECTURE-REVIEW.md` §3 Lens S). **R3:** all six `14` §8 scenarios run. **R4:** `15` §11.5's M7 row — **the row §11 exists for**. | Six `artifacts/browser/M7-<scenario>.png` + `artifacts/browser/M7-trace.zip` (`pnpm dev`; `pnpm test:browser -- --grep "@M7"`); **plus** `artifacts/playtest/M7-run.webm` (one continuous full Classic run) + `artifacts/playtest/M7-verdict.md`, written **before** discussion (`15` §11.5). | Any §8 scenario assertion fails; any console error; **any of the six PNGs is missing** — a scenario with no screenshot is not evidenced (`AGENTS.md` §6); **R4's named failure** — the observer cannot name the ability that killed them, or does not want a second run. | **Browser** |
***[corrected 2026-11-02]* This row's M7 entry said **"all five `14` §8 scenarios"**, **"Five `artifacts/browser/M7-<scenario>.png`"** and **"any of the five PNGs is missing"**. `14` §8 declares **six** scenarios; `14` §15.5 had already corrected its own count on 2026-10-30, and `15` §11.5's M7 row was corrected on 2026-10-31 (`15:1123`, which records that `14:1017` flagged it as an open hand-off). **This document was the third and last stale consumer of that count** and is corrected in the same change, re-derived from `14` §8's row count rather than adjusted. **Three documents held two copies of one count and each was corrected by a different session at a different time** — which is the inter-document rot class this file's own §3a exists to catch, arriving a third time.***

| **M8** | R1, R2, R3 (**independent** — load-time validation), **R4** | **R1:** Essence survives reload; a v1 fixture migrates forward to the current version (`15` §5 M8). **R2:** lens S on save integrity — `12`'s checksum-is-not-a-signature reasoning and whether its expiry is recorded (`07-ARCHITECTURE-REVIEW.md` §3 Lens S). **R3:** the reload scenario runs with **no double-credit**. **R4:** `15` §11.5's single M8 observation. | `artifacts/browser/M8-before-reload.png`, `M8-after-reload.png`, `M8-saved-before.json`, `M8-saved-after.json` (`pnpm dev`; `pnpm test:browser -- --grep "@M8"`); **plus** `artifacts/playtest/M8-results.png` (`15` §11.5). | Any field mismatch between before/after JSON; a doubled credit (`R-15.4`, `R-18.8`); more than one durable write for a discrete event; a missing PNG; the migration fixture does not migrate forward. | **Browser** |

***[reconciled 2026-11-05, owner-approved doc batch — the grill ledger's §13 deferred item "18's M8 row reconciling" lands here (the row above; `docs/plans/M8-GRILL-ADJUDICATION.md` §4 names this document's M8 row as its third artifact-set concurring).]* The M8 row above was authored before two owner decisions and is reconciled against them as **record, not redesign**. (i) **Owner decision O-2 (2026-11-05)** scopes **R1**: "Essence survives reload" holds on the local-profile path and for a run the player **converts** at its results step (`12` §8.1's T6); an **unconverted guest run's Essence legitimately does not survive** — the owner-accepted loss (`12` §9.4's fourth acceptable-loss bullet) — while the guest **rank** survives every reload (`12` §8.1.2). R3's no-double-credit and single-durable-write-per-event criteria are **unchanged** and satisfiable on the converted path, and the gate set gains a rank-only-persists assertion on the guest path. (ii) **M8 closed complete-sim / unverified-render**, owner-accepted 2026-11-05 (`docs/plans/M8-GRILL-ADJUDICATION.md` §14); **this row's artifacts are M8.1's ratified duty** (owner decision O-1) and were not present as of that date — measured: `artifacts/browser/` held no M8-named artifacts. *(Conformed 2026-11-05, M8.1 closure round: that measurement stood as of its writing moment; M8.1's mount has since produced this row's four named artifacts plus the `14` §15.4 control capture `M8-control-flat-canvas.png` — recorded in `docs/evidence/M8.1/MOUNT-RUN.md` §9, the artifact table at §4. M8's complete-sim / unverified-render closure remains owner-accepted (2026-11-05), and the M8.1 gate's owner acceptance is pending this round's closure per `AGENTS.md` §7.1.)* The row text above is otherwise unchanged.***

### 4.3 What the table deliberately does not do

1. **No milestone has a gate invented for it.** **M1**'s row carries a **headless** surface because
   `14` §15.5 records **M1** — and M1 alone — as *"No browser evidence. Does not apply"*, and
   `15` §3.1 says the browser build does not mount M1. `14` §15.6 is explicit: *"This section
   deliberately invents no browser gate for M1, and a future reader should not 'close the gap'
   by adding one."* **This file conforms to that instruction rather than repeating the mistake.**
   *[Corrected 2026-10-31: this item read `M1–M5` in both the attribution and the quotation. `14`
   §15.6 states the boundary is **M1 alone** — *"exactly **one** milestone has no browser surface:
   **M1**"* and *"**M2–M5 are not in this section**"* — and it carries a tombstone retracting the
   `M1–M5` form: *"previously read '**M1–M5** add nothing on screen', which was the **pre-harness**
   form of `15` §3.1." The old text quoted retracted wording back at the document that retracted
   it, in the one direction that document is explicit is wrong. `15` §3.1 agrees: M2–M5's row is
   *"Yes — the feel-check harness (§11.3)"*, and only M1 reads "No". The M2–M5 half is §4.3 item 4's
   subject, not this item's.]*
2. **No criterion restates a number.** Where a criterion needs a budget, a cap or a cap-count it
   names the owner (`13` §7.1/§7.2, `01`'s `R-*`) and cites it (`AGENTS.md` §1).
3. **No gate is claimed to have run.** Nothing in this table has been executed; §8 states the
   honest status of this document.
4. **M2–M5's browser rows are `15` §11.5's, not `14` §15.5's.** The two are different gates
   with different owners. `14` §15.5 gives M2–M5 a **capture-only, owner-accepted** row carrying
   *"None — no Playwright assertion"*, while `15` §11.5 gives them its own **capture-only,
   owner-accepted** playtest rows naming the per-milestone `--lab`/`--fight`/`--run` command. Both
   are true because they assert different things — a *machine* gate that is deliberately absent
   and a *human* observation that is required. The table above marks the M2–M5 rows `Headless` on
   the **mechanical** axis (no machine browser gate exists for them) and carries §11.5's rows on
   the **human** axis. `15` §11.8's **P3** hand-off records the residual: `14`'s M2–M5 row is
   capture-only, so a reader looking for a *command* finds none; this file does not edit `14`.
   *[Corrected 2026-10-31: this item read "`14` §15.5 says M2–M5 have no browser evidence", which
   contradicted §4.2's own M2–M5 rows in the same section and was false against the owner. `14`
   §15.5's M2–M5 row is headed **"the §11.3 feel-check harness is the surface"** and is
   capture-only; `14` §15.6 states *"**M2–M5 are not in this section**"*; and `14`'s own §15.2
   audit row says *"**M1 is the only milestone with no browser surface at all**"*. `15` §3.1 and
   `15` §11.5 agree. The defect was this document's alone — see §4.3 item 1, corrected the same
   way.]*

### 4.4 Order within a milestone

The table's role order is not editorial. **R3 → (R1 ∥ R2) → R4**, for the reason in §5.2: a
review of an artifact that does not exist is a review of a claim.

---

## 5. Review-round protocol

### 5.1 When a round is run

**At milestone exit, and before the next milestone is dispatched.** Two authorities, one rule:

- `15` §3: *"The ordering is strict: no milestone starts until its predecessor's exit gate has
  been **run and evidenced** in the session that claims it."*
- `15` §6's serialization points make the same demand structurally: **M⁻¹**, **M0 → M1**, and
  **M5 → M6/M7/M8** are edges that cannot be crossed early.

A review round is therefore **the last act of a milestone and the first gate of the next one**.
It is not run mid-milestone as a progress check — §9.1 explains why that would corrupt it.

### 5.2 Order: evidence, then lenses, then the verdict

| Step | Actor | Why this order |
|---|---|---|
| **1. Produce evidence** | R3 | A reviewer cannot review without the artifact. `AGENTS.md` §6 requires a named artifact **with the exact command**; without it, step 2 degenerates into reviewing a summary (§7.1). |
| **2a. Check scope and criteria** | R1 | Reads the artifact from disk against `15` §5's scope, non-goals and exit gate. |
| **2b. Run the three lenses** | R2 | Reads the same documents against `07-ARCHITECTURE-REVIEW.md` §3. Independent of 2a (§6). |
| **3. Observe** | R4 | Runs the `15` §11.5 row and records the verdict in their own words. May run before or during step 2 — it is a human schedule, not a machine one — but its artifact must exist before step 4. |
| **4. Adjudicate and disposition** | Coordinator | Verifies each finding against the text (`AGENTS.md` §2), then fixes, routes, or rejects it in writing. |

**Steps 2a and 2b run concurrently**, which is what makes §3.2's three-session team fit the cap.

### 5.3 Closure

Cited from `AGENTS.md` §9, and not paraphrased:

> **"A review round ends when a round produces no blocker and no high finding."**
>
> **"Round count is not a quality measure; 'no findings are outstanding' is satisfied by
> disposition, not by exhaustion."**

Two consequences the team is bound by:

- **A round does not end because it is round *n*.** Running more rounds is not evidence of
  quality, and stopping after one green round is not evidence of speed. The only exit is the
  severity condition above.
- **Closure is a property of the disposition list, not of the reviewers' opinions.** A round
  with a high finding that was *rejected in writing with the quoted line and the
  counter-argument* has closed that finding. A round with a medium finding left unaddressed has
  not closed it — silence is not disposition (`AGENTS.md` §9).

### 5.4 What a reviewer must return

**The `07-ARCHITECTURE-REVIEW.md` §4 output contract, referenced and not restated.** For R2, that contract applies
verbatim, per lens: verdict, what I checked, findings, severity, suggested owner, plus `07-ARCHITECTURE-REVIEW.md` §4's
minimum-output rule. **For R1, the same contract applies with `07-ARCHITECTURE-REVIEW.md` §4's three lenses replaced by
the milestone's acceptance criteria** — one verdict per criterion rather than one per lens.

**`AGENTS.md` §2's minimum holds for both:** at least one finding, or a null result expressed
only as *"no findings because I checked X, Y and Z — here is the command and output for each."*
A reviewer that cannot say what it checked has not reviewed; that sentence is §7.4's and it binds
R1 and R2 alike.

### 5.5 Disposition — and who adjudicates

**Every finding is fixed, or rejected in writing with the quoted line and the counter-argument.
Never outstanding by silence** (`AGENTS.md` §9). This applies identically to R1's, R2's and R4's
findings.

| Stage | Who | Rule |
|---|---|---|
| **Verify both halves** | Coordinator | Each finding has *the line cited* **and** *the consequence claimed*. Verify both. *"If the claim is wrong, say so with evidence and reject it; a false finding that gets 'fixed' is worse than no review."* (`AGENTS.md` §2) |
| **Reject in writing** | Coordinator | With the quoted line and the counter-argument — *"never by silence, and never by 'we disagree'."* (`AGENTS.md` §2) |
| **Cannot settle by inspection** | Coordinator → **the owner** | `AGENTS.md` §2: *"A finding the coordinator cannot settle by inspection goes to the owner, not to the bin."* **Not binned, not deferred by default, not averaged away.** |
| **Fix** | A **fresh** worker | `AGENTS.md` §2: *"Fix rounds go back to a fresh worker, with specific, actionable feedback (file, line, why, what good looks like)."* |

**R4's findings are dispositioned on the same terms, with one asymmetry that must be stated.**
A failed `15` §11.5 row blocks the milestone — *"'It's subjective' is not a rejection"*
(`15` §11.5 rule 2). The coordinator **cannot** reject a playtest finding by asserting the
observation was wrong; only the observer can revise their own observation, and only in their own
words (`15` §11.5 rule 3). What the coordinator *can* reject is a playtest finding that
misdescribes the artifact — e.g. a verdict claiming the capture was taken at load when
`M4-caps.json` shows otherwise. **That is a finding about the artifact, not about the
experience**, and it is settled by inspection like any other.

---

## 6. Independence, mechanically

**For each role: exactly what it receives.** Nothing else.

| Role | Inputs | Explicitly does **not** receive |
|---|---|---|
| **R1 — correctness** | (1) the diff or document paths; (2) the rule IDs the milestone must hold to; (3) the acceptance criteria (`AGENTS.md` §2) | the author's report or self-assessment; the coordinator's opinion; **R2's findings**; R4's verdict; any other reviewer's output |
| **R2 — architecture** | (1) the document under review (a path — it reads the file itself); (2) **`07-ARCHITECTURE-REVIEW.md` itself**; (3) the acceptance criteria (`07-ARCHITECTURE-REVIEW.md` §4) | the author's report; the coordinator's opinion of the document; **the findings of any other reviewer** (`07-ARCHITECTURE-REVIEW.md` §4) |
| **R3 — verification runner** | the milestone's exit-gate command and evidence format (`15` §7 item 4: *"Paste the measured output"*) | **No acceptance criteria and no rule IDs** — it is not reviewing, so it is not owed the inputs a reviewer gets. It is not independent by design (§2.3). |
| **R4 — playtest observer** | `15` §11.5's row: the command, the observation, the named artifact — and the build | the headless suite result, the reviewers' findings, **and any other person's opinion of the capture before they have written theirs** (`15` §11.5 rule 3) |

**Two rules that make the table real rather than aspirational:**

1. **Reviewers do not see each other's findings before returning their own.** R1 and R2 run
   concurrently on different inputs precisely so that neither anchors the other. `07-ARCHITECTURE-REVIEW.md` §4 imposes
   this on R2; this file extends the same prohibition to R1, and it is the reason §5.2 merges
   their outputs only at adjudication.
2. **The coordinator's opinion is not an input.** `AGENTS.md` §2's independence rule exists
   because a reviewer who knows what answer is wanted produces it. A coordinator who "just
   mentions" that a document is believed fine has destroyed the review it paid for — and `07-ARCHITECTURE-REVIEW.md` §4
   named this explicitly in its own input list.

**`07-ARCHITECTURE-REVIEW.md` §4 already states the independence requirement for the architecture role and is cited,
not restated.** What this section adds is the **same mechanical statement for the other three
roles**, which `07-ARCHITECTURE-REVIEW.md` does not cover because it defines one role.

---

## 7. The honesty rules

Stated here, where they bite — each against the specific team behaviour it governs.

### 7.1 A worker's report is a self-report, not evidence. The artifact is read from disk.

`AGENTS.md` §6: **"A worker's report is a self-report, not evidence — including 'completed'."**
And: *"A run that reports success while having written nothing does happen, has happened here,
and produces a summary indistinguishable in tone from a real one."*

**As a hard rule of this team:**

1. **A milestone is never reviewed on the basis of a summary.** R1 and R2 receive **paths**, not
   prose about paths, and read the file themselves (`07-ARCHITECTURE-REVIEW.md` §4 makes this the architecture
   reviewer's input shape; this file applies it to both reviewers).
2. **R3's output is read back, not believed.** R3 reports; the coordinator confirms the artifact
   exists and reads it before the round proceeds — `15` §8 rule 4: *"The coordinator verifies the
   artifact on disk before believing any completion report."*
3. **A cited path with no file behind it is a failure, not a gap.** `14` §15.5: *"A phase-exit
   report that cites a path with no file behind it is the 'described-but-not-run verification'
   `AGENTS.md` §6 forbids."*
4. **A stalled or truncated worker is a failed worker, whatever status it returned**
   (`AGENTS.md` §6). A reviewer that returns a verdict with no "what I checked" has not reviewed
   (§7.4).

**Why this is a *team* rule and not just a coordinator habit.** The failure this prevents is
specific to a multi-role structure: R1 asked to review "the milestone" will review the most
readable thing available, and the most readable thing is almost always R3's summary. That
substitution is invisible — the review reads normally and cites the right milestone. Reading
from disk is the only mechanical defence.

### 7.2 No fake gates. Every criterion in §4.2 must be failable.

`AGENTS.md` §5 makes fake functionality a defect; `14` §15.1 applies the same to gates: *"A gate
that cannot run is not a gate."* And `15` §11.5: *"every row names a specific failure, not a
direction of travel, because §11.7 explains why a gate that cannot fail is worse than no gate."*

**The team's rules:**

- **Every criterion in §4.2's table names a failure condition.** "Looks good", "is reasonable",
  "mostly works" appear nowhere, and a criterion phrased that way is a defect of this document.
- **The `14` §15.4 controls still apply.** The blank-page control, the counter control at zero
  load, and the boot control must keep failing; a browser spec that passes against a blank page
  is asserting nothing and is removed or rewritten (`14` §15.4). A control that is never re-run
  rots, so the blank-page control runs in `14` §12 stage 6.
- **A criterion that a reviewer cannot fail is removed, not softened.** If a milestone has no
  surface for a criterion, §4.2 says **headless** — it does not invent a browser gate to fill the
  cell (`14` §15.6).

### 7.3 Subjective verdicts are labelled as such.

- R4's verdict is **evidence of a human experience, not a machine assertion** (`15` §11.7
  rule 2). It is recorded as **owner-accepted** — `15` §11.5's own label for every row.
- It is **never** called "verified", and a milestone that produced a capture but no verdict is
  **not done** (`15` §11.7 rule 5).
- It is **never** re-described by a reviewer in machine terms. A reviewer may quote it; a
  reviewer may not upgrade it.
- **The honest trade is stated rather than hidden** (`15` §11.7 rule 2): a capture-only row
  cannot pass vacuously, because it asserts nothing by construction and is accepted by a person.
  That is weaker than a machine gate, and this document says so rather than implying parity.

### 7.4 A reviewer that cannot say what it checked has not reviewed.

This is `AGENTS.md` §2's closing sentence, and it is the **falsifiability condition for every
verdict this team issues**:

> **"A reviewer that cannot say what it checked has not reviewed."**

Operationally, for this team: a verdict without a "what I checked" block — the commands run and
the lines read (`07-ARCHITECTURE-REVIEW.md` §4) — is **returned, not adjudicated**. There is nothing to verify: a
finding whose line cannot be located and a null result with no command behind it are the same
defect from opposite directions, and neither can be dispositioned under §5.5 because neither has
two halves to check.

---

## 8. What the team cannot do

Stated up front, per `AGENTS.md` §6.

1. **No code exists, so a milestone review verifies documents and evidence — not implementation
   quality.** There is no `src/` tree. A finding here is *"this is unspecified or unsound on
   paper"*, never *"this is broken"* — `07-ARCHITECTURE-REVIEW.md` §7 says exactly this of its own role, and the same
   ceiling applies to R1 and R3 until a source tree exists. **At M0 that ceiling lifts for the
   first time, and only for what M0 actually builds.**

2. **A design flaw found at M4 may require a document change before the milestone can pass.**
   `AGENTS.md` §5: *"a change that discovers a design conflict mid-implementation is not done
   until the doc reflects reality."* The consequence for this team: **a review round can return a
   finding whose fix is a design edit, and the milestone stays open until it lands.** A round is
   not "implementation review" plus "docs later" — the doc amendment belongs to the change that
   caused it, and it is a worker assignment, not a deferral.

3. **A milestone with no browser surface cannot produce browser evidence — and that is a state
   the owner accepts, not a failure.** `AGENTS.md` §6's word for it is **"complete-sim /
   unverified-render"**, and `14` §15.1 generalises it to every row of `14` §15.5. `14` §15.6
   sharpens it further for **M1**, the one milestone in that section: its *render is not claimed*,
   so the honest statement is **complete-sim with no render claim**. **This team does not treat
   that as a gap to close, and does not manufacture a browser gate to make the milestone look
   verified** (`14` §15.6: a future reader *"should not 'close the gap' by adding one"*).
   *[Corrected 2026-10-31: this item read `M1–M5`, applying to five milestones a statement `14`
   §15.6 scopes to one — *"The boundary this section draws is M1, and it is the only milestone in
   it."* M2–M5 are a separate case with a surface and a capture requirement, covered by §4.3 item 4
   and §4.2's M2–M5 rows; conflating them here obscured the one milestone the point is about.]*

4. **The team cannot verify a claim about third-party technology.** `07-ARCHITECTURE-REVIEW.md` §7: if a lens depends
   on browser behaviour, the reviewer *"should state what it is confident of and flag the rest
   rather than asserting."* This bounds Lens S particularly hard — a design document cannot be
   penetration-tested (`07-ARCHITECTURE-REVIEW.md` §7).

5. **The team cannot make a milestone fun, and cannot gate it.** `15` §11.6: *"Fun is a human
   verdict, and no document can render one."* No role here holds that power, and §4.2 contains no
   such criterion.

6. **The team cannot substitute for the harness's own limits.** `07-ARCHITECTURE-REVIEW.md` §7's last point stands: the
   cap is `AGENTS.md` §2's or the harness's, **whichever is lower** — and this file is sized to
   the lower one (§3.2).

---

## 9. Anti-decay

`15` §11.5 has three anti-decay rules for playtest rows. **Each is assessed below for whether it
extends to the review team** — and two more the team needs are added.

### 9.1 Whether each of `15` §11.5's three rules extends

| `15` §11.5 rule | Extends to the review team? | How |
|---|---|---|
| **1. "The observation is written before the build, not after the playtest."** Criterion chosen after watching the capture *"is not a gate — it is a description."* | **YES — and it is the strongest of the three.** | Extended in §9.2 as the general rule: **criteria are fixed before the milestone starts, not after it succeeds.** `15` §5's eight-field contract already forces this for scope and exit gate; §9.2 extends it to the reviewers' criteria. |
| **2. "A failed row blocks the milestone; it does not 'carry a note.'"** `AGENTS.md` §9's disposition rule applies; *"'It's subjective' is not a rejection."* | **YES.** | Already §5.5's rule, applied to every role's findings — not only R4's. A finding that is neither fixed nor rejected **in writing with the quoted line and the counter-argument** keeps the round open. |
| **3. "The verdict is recorded in the observer's words, before discussion."** The defence against *"a group converging on 'it felt fine'"*. | **YES, in two directions.** | For R4: §6's input table — no other person's opinion before theirs is written. For R1/R2: **findings are returned before the reviewers confer**, and before the coordinator shares any opinion (§6's second rule). The anchoring failure `15` §11.5 rule 3 defends against is not specific to playtests; it is what happens whenever a reviewer knows the group's answer. |

### 9.2 The rules the team needs, added here

1. **Criteria are fixed before the milestone starts, not after it succeeds.** The acceptance
   criteria R1 and R2 receive are the ones in the milestone's dispatch — derived from `15` §5's
   exit gate and non-goals at the time the milestone is **dispatched** (`15` §4's eight-field
   contract). **A criterion authored after the artifact exists is not a gate**; it is a
   description of what happened (`15` §11.5 rule 1's reasoning, generalised). If the milestone's
   work legitimately changes shape, the criterion changes **by a recorded dispatch amendment**,
   with the reason — not silently, and not backwards from the result.

2. **The role holders are recorded per round, and a role with no holder is a failed round.**
   A round where no one held R2 is not a round that passed the three lenses; it is a round that
   skipped them. `15` §11.7 rule 5's principle applies: **an unperformed gate is not a passed
   gate.** The milestone's exit report names who held each role.

3. **The gate table in §4.2 is re-checked against its owners when its owners change.** Where this
   file cites `14` §15.5 or `15` §5, the cited text can be amended by that document's owner
   (`AGENTS.md` §1: one owner, consumers conform). This file then **conforms**, and the amendment
   is a `18` edit — the citation is the contract, so a stale citation here is a defect here.
   `15` §11.8's **P3** hand-off is the live instance: if `14` gains capture-only rows for M2–M5,
   §4.2's Surface column is corrected in the same change.

4. **No new role is added mid-round to absorb a finding.** A round that discovers a need for a
   fifth verification surface reports it as a finding against **this document** (§10), rather
   than improvising a reviewer whose inputs and non-responsibilities are undefined. An
   improvised role has no independence rule, which means it has none.

---

## 10. Escalations and hand-offs

**Nothing below is resolved by this document.** Per `AGENTS.md` §8, a worker who finds the design
incomplete **returns the question** rather than filling it locally — and per `AGENTS.md` §2,
what a worker cannot settle goes **to the owner, not to the bin**. This document creates **no new
`R-*` ID** and edits no other document.

### E1 — The `15` §8 concurrency override is unratified, and this document's sizing inherits the question

**The record, quoted.** `15` §8:

> **"`AGENTS.md` §2 caps delegated workers at 4 in flight."** *[revised]* The first version of
> this section declared that `AGENTS.md`'s cap *"is a queueing rule, not a safety property"* and
> treated it as non-binding for a session that ran seven workers. **"That was an unauthorized
> override."** … **"Recorded as an override, for owner ratification:"** the review session that
> produced `REVIEW-FINDINGS.md` ran **7 concurrent reviewers** against a cap of 4. **"This
> overrode `AGENTS.md` §2."** … **"the reason does not make it authorized, and the owner should
> either ratify it or require the cap to hold."**

**Why it matters here.** This document sizes a standing team against the cap of 4 (§3.2). If the
owner ratifies the 7-reviewer override, the **standing team does not change** — §3.2's argument
rests on the roles being distinct, not on the cap being tight — but the **fix-round and R2
queueing policy** would. Designing against an unratified override would repeat the exact error
`15` §8 was revised to record.

**Escalated to: the owner.** *Needs a decision:* ratify the override, or require the cap to hold.
**This document's interim position:** the cap holds; the team is 3 sessions; peak concurrency 2.
**Nothing here is gated on the answer** — the role definitions and the gate table are identical
under either ruling.

### E2 — Whether R4's verdicts are retained is `15` Deferred item 10's question, not this document's

`15` Deferred item 10 records that four §11.5 artifacts are a **verdict** rather than a
screenshot, and that `14` Deferred item 14 leaves the analogous browser-artifact retention
question open. `15`'s default: verdicts are build output, **quoted in the milestone's phase-exit
report** so the observation survives even if the file does not.

**This document depends on that answer but does not own it.** §5.5's disposition rule and §7.1's
read-from-disk rule both presuppose that a reviewer can **open** the verdict. If verdicts are
build output and deleted with the build, then after the fact only the phase-exit report's quoted
form survives — which is a *self-report about an artifact* and therefore weaker than `AGENTS.md`
§6's named artifact plus exact command.

**Escalated to: the owner, via `15` Deferred item 10.** *Needs a decision:* build output
(quoted into the report), or committed under `docs/evidence/M<n>/` with a durable record.
**This document's interim position:** conforms to `15`'s default, and **states the cost** — a
verdict that exists only as a quote is the weakest evidence class this team handles.

### E3 — No rule defines the threshold at which a finding stops being "high"

**The gap, stated precisely.** `AGENTS.md` §9's closure rule is *"A review round ends when a
round produces no blocker and no high finding."* `07-ARCHITECTURE-REVIEW.md` §4 requires each lens finding to carry a
**severity** — blocker / high / medium / low — and `07-ARCHITECTURE-REVIEW.md` §4's table is the only place that
enumeration appears. Nothing in the rulebook or the design set defines **what makes a finding
high rather than medium.**

This is a **process** gap, not a rulebook gap: it is not a number, so `AGENTS.md` §1's
"cite the ID" discipline does not apply, and it is **not** a new `R-*` request. But the closure
rule is only as sharp as the severity assignment, and two reviewers can assign the same finding
to either side of the line with equal confidence.

**Escalated to: the coordinator, and if unsettled, the owner.** *Proposed, not authored here:* a
severity rubric owned by `07-ARCHITECTURE-REVIEW.md` — the natural home, since `07-ARCHITECTURE-REVIEW.md` §4 already owns the enumeration —
with one testable line per level. **This document's interim position:** severity is assigned by
the reviewer and **verified by the coordinator at adjudication**, on the same two-halves basis as
the finding itself; a severity the coordinator cannot settle by inspection **does not close the
round**, because §5.3's exit condition is defined in terms of it.

### E4 — `15` §11.8/P3: this file's Surface column for M2–M5 tracks an open `14` hand-off

`15` §11.8 lists **P3** as a hand-off to **`14`'s owner**: `14` §15.5 attaches *"No browser
evidence. Does not apply"* to its **M1** row, while from M2 there is a surface (`15` §11.3's
harness) with no *machine* gate behind it. `15` §11.5 carries the rows interim.

**This document does not edit `14`.** §4.2 therefore carries M2–M5 as `Headless` on the
mechanical axis while carrying `15` §11.5's capture-only rows on the human axis, and §4.3
states why both are true.

*[Corrected 2026-10-31, and the correction narrows this finding.]* The premise above was read
against the owner and is **partly stale in the other direction**: `14` §15.5's M2–M5 row already
**is** the capture-only row P3 asks for — headed *"the §11.3 feel-check harness is the surface"*,
carrying *"None — no Playwright assertion"* and *"**Capture-only, owner-accepted**"*. So the
residual is narrower than "P3 is open": **no *machine* gate exists for M2–M5, and that absence is
deliberate** (`14` §15.5: a spec asserting only that it booted *"would be a **fake gate**"*).
What remains for `14`'s owner is only whether its M2–M5 row should also name `15` §11.5's per-row
commands. **Hand-off to: `15`'s owner** — `15` §11.8's own **P3 row still reads *"records M1–M5 as
'does not apply'"***, which is now false against `14` §15.5 and is the stale side; `15` also owns
§11.3.5's fuller statement of it. **This document does not edit `15` either.**

**Hand-off to: `14`'s owner (narrowed) and `15`'s owner (new).** *Not a blocker for this document.*

---

## 11. Honest status of this document

**Nothing in this document has been executed.** There is no `src/` tree, so no milestone has
been reached, no round has been run, and **§4.2's table describes gates that do not yet exist.**
There are no run results to report and none are implied (`AGENTS.md` §5, §6).

What is verified, and how:

| Claim | How it was checked |
|---|---|
| The cited sections exist and say what is quoted | **Corrected 2026-10-31.** This row previously asserted a read of "`07` §1–§7" and was **false as written**: that read was of `07-world-stages.md` §1–§7 — the wrong document — which contains no lenses at all, and a check of the criteria against it would have surfaced the wrong-target defect immediately (`07-world-stages.md` §3 is "Arena construction and authoring", not "The three lenses"). What is verified **now**, by direct read from disk: `07-ARCHITECTURE-REVIEW.md` §1 ("Why this role exists" — the measured cross-cutting gap), §2 ("What this role is NOT" — including that the role is not a gate), §3 ("The three lenses, defined concretely"), §4 ("Method — how a review run works", which contains the output contract and its minimum-output rule), §5 ("Coverage plan"), §7 ("Known limitations of this role"); `AGENTS.md` §2, §4, §5, §6, §8, §9; `14` §12, §15.1–§15.7 and its Deferred items 12–14; `15` §3.1, §4, §4.1, §5 (M⁻¹, M0), §6, §7, §8, §11.5–§11.8 and its Deferred items 10–11. **`07-world-stages.md` is not cited by this document at all** — every `07` reference here is to `07-ARCHITECTURE-REVIEW.md`, now spelled in full so the ambiguity cannot recur. *[Corrected again 2026-10-31: the previous correction fixed the **document** and then invented a **section description** in the same row — it claimed `07-ARCHITECTURE-REVIEW.md` §2 was "YAML front matter", and that file contains no front-matter block and no occurrence of "YAML" at all (`grep -c 'YAML' docs/design/07-ARCHITECTURE-REVIEW.md` → `0`; its first line is `# The architecture review role`). §4's label was likewise imprecise. Each description above is now the target's **own heading, quoted**, so it can be checked by eye against the target rather than taken on trust. A description here that is not a quotation is the defect this row exists to catch.]* |
| No number owned by `01`, `13`, `14`, `15` or `12` is restated | Every budget, cap and count appears as a citation (`13` §7.1/§7.2, `01`'s `R-*`, `14` §12) and none as a value |
| No new `R-*` ID is created | This document cites only IDs already defined in `01-core-rules.md`, and proposes no new one (§10 E3 is a process gap, not a rulebook number) |
| No new module or file path is created | Every path cited is a `14` §15.5 or `15` §11.5 artifact path, or a `15` §5 write-scope prefix |

**Not verified, and claimed as such:** the team has never run. The role boundaries in §2, the
sizing in §3.2 and the protocol in §5 are **design positions**, and the first round that runs
will be the first evidence about whether they hold.

---

## Deferred (needs a decision)

One line each. Where a minimal default is used inline it is marked as such and attributed to the
document that owns it.

1. **Whether a milestone's review round may be split across sessions for a long milestone.**
   `[DEFAULT — this document]` **No** — a round is one round, and §5.3's closure condition is
   evaluated over the whole finding set. Splitting a round by artifact would let each half close
   independently and produce a milestone with two green half-rounds and one open high finding.
   **Needs a decision** only if a milestone's artifact set outgrows a single R1/R2 pair; the
   correct response then is to queue R2 per document (§3.2), not to split the round.
2. **Whether the coordinator may hold a reviewer role in a small round.** `[DEFAULT — this
   document]` **No.** `AGENTS.md` §2 makes the coordinator the **adjudicator** of findings;
   a coordinator who also authored a finding is adjudicating their own work, and §5.5's
   "verify both halves" step has no independent party left. **Needs a decision** if a future
   harness cannot supply three sessions — the fallback is a **named session with a recorded
   write scope** (`AGENTS.md` §2's own fallback for a harness without subagents), never the
   adjudicator reviewing themselves.
3. **The retention and location of R4's verdicts.** Owned by `15` Deferred item 10; stated and
   escalated as **E2** above. This document conforms to `15`'s default and does not decide it.
4. **The severity rubric behind `AGENTS.md` §9's closure rule.** Stated and escalated as
   **E3** above. **Needs a decision by `07-ARCHITECTURE-REVIEW.md`'s owner** (the natural home) or the coordinator
   if `07-ARCHITECTURE-REVIEW.md` declines it; the interim position is in E3.
5. **The standing of `15` §8's unratified 7-reviewer override.** Stated and escalated as **E1**
   above. **Needs the owner's ratification or rejection.** No part of this document is gated on
   it.
6. **Whether this document's §4.2 table should be duplicated into each dispatch, or cited.**
   `[DEFAULT — this document]` **Cited** — the dispatch names the milestone's criteria and
   cites `18` §4.2 for the roles, consistent with `AGENTS.md` §1's one-owner rule. A dispatch
   that copies the table creates a second definition site that will drift. **Needs a decision**
   only if dispatches are read without the design set available.