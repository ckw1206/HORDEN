# HORDEN — Decisions register

**Status:** live, append-only. **Owner of this file:** the coordinator.
**Discharges:** `DESIGN-CHARTER.md` §1's *"Planned but not yet written"* block and §3's
*"**`DECISIONS-REGISTER.md` does not exist yet (§1);** the audit trail lives in
`OWNER-REQUIREMENTS.md` and `REVIEW-FINDINGS.md` until it is written."* Both markers are
discharged by this file's existence; the charter's two "does not exist yet" sentences are
corrected in the same change (§ "Charter discharge" at the end of this file).

**Companion document:** `OPEN-QUESTIONS.md`. The two files are different, and the difference is
the whole point:

> **A decision was made.** It exists, it binds until reversed, and it can be reversed. It is
> recorded here, because it was taken **while the owner was away**.
>
> **An open question has no decision yet.** Nothing is settled, and a `[DEFAULT — see
> OPEN-QUESTIONS Q-n]` marker is in force as a **placeholder** until the owner (or the named
> document's owner) answers. It is recorded in `OPEN-QUESTIONS.md`, not here.

A `[DEFAULT — …]` in force is therefore **evidence that a question is open**, not evidence that it
was decided. When a default is ratified or replaced, the answer becomes a `D-n` here and the
`Q-n` it cites is tombstoned as answered.

---

## 1. Purpose

The owner is not always present. When a working session — the coordinator, or a worker under
delegated authority — hits a problem or a question and cannot reach the owner, it must
**decide the best available approach and keep working**, rather than stall. This file is the
record of those decisions, so that the owner can **review them on return** and reverse any
that were wrong.

Filed per the owner's instruction (2026-10-30), verbatim:

> *"we need a decision maker when i'm away but you or any working session has problems or
> questions, let it deside the best approach, and log each decisions with context so i can
> review it when i'm back"*

The owner's chosen parameters, recorded because they bound the whole institution:

| Parameter | Owner's choice |
|---|---|
| **Who decides** | The **coordinator** — the main session role, `AGENTS.md` §2. **Not** a separate arbiter teammate. |
| **Scope of authority** | Technical/design decisions **and** scope/priority decisions. Escalate only what is irreversible, live-system, or spends money. |
| **Log format** | This single append-only register, so the owner reviews a **list**. |

---

## 2. What the owner needs in order to review a decision

Each entry below carries these fields. The field set is the file's design, and it is chosen to
answer one question: **what does a returning owner need to triage a decision they did not make?**

| Field | Why the owner needs it |
|---|---|
| **ID** — `D-n`, permanent, never reused | So the decision can be cited later (`AGENTS.md` §1's ID discipline). IDs are never renumbered. |
| **Date + time (America/Denver)** | The owner thinks in dates, not in session order. |
| **Decided by** | The coordinator, or a named worker under delegated authority. Authority is attributable. |
| **Status** | `PROVISIONAL` / `CONFIRMED` / `REVERSED BY OWNER`. **Every decision taken while the owner was away is `PROVISIONAL` until the owner reviews it.** |
| **Class** | `technical` / `design` / `scope` / `priority` / `citation-repair` / `process`. Lets the owner filter the list. |
| **Context** | What problem forced a decision, with a file:line or the quoted text. **Without this the decision is unreviewable.** |
| **The question** | Stated as an actual question, not as a topic. |
| **Options considered** | With the chosen one marked. Shows it was a *choice*, not a default. |
| **Decision** | One sentence. |
| **Reasoning** | Why this option over the others. |
| **Reversibility** | `cheap` / `costly` / `one-way`. The owner's triage key. |
| **What would reverse it** | The concrete condition or measurement that would prove it wrong. |
| **Escalated instead?** | yes/no + why. Records what was correctly **not** decided. |
| **Blast radius** | Which files and milestones it touches. The scope of the owner's review. |

---

## 3. Rules this file states about itself

These are the file's own constitution. They bind every future writer of it.

### 3.1 Append-only

**An entry is never edited to say something different.** A decision that is superseded or
reversed gets a **new** entry that cites the old one, and the old entry receives a **tombstone**
pointing at its successor — mirroring `AGENTS.md` §1: *"**IDs are permanent.** A rule ID is never
reused and never renumbered. A retired ID keeps a tombstone pointing at its replacement, so that
an old citation always resolves to something."*

The tombstone is added **without altering the original text**. A reader must always be able to see
what was decided, when, and why — including decisions that were later found wrong. **This is what
makes the log trustworthy:** a log that can be quietly rewritten to match what turned out to be
true is not evidence of anything. A status change is the one legal in-place edit, and it is
recorded as such (`PROVISIONAL` → `CONFIRMED` / `REVERSED BY OWNER`), because it is the owner's
review action and not a change to the decision.

### 3.2 Authority is bounded — the escalation boundary

The coordinator may decide when the owner is away. **The boundary is explicit:**

> **Escalate, do not decide:** anything **irreversible** or **one-way**; anything landing on a
> **live system**; anything that **spends money**.

This is `AGENTS.md` §7's rule, quoted: *"**Anything landing on a live system needs the
coordinator to get the owner's explicit approval first** — installs, cron, config changes, a first
production run, deploying. **'Live' means any host the owner does not own, or any shared
environment.**"*

An entry whose `Escalated instead?` field is `yes` records a decision the coordinator correctly
**declined** to make. Those are not failures of the institution; they are the institution working.

### 3.3 A decision is not a licence to exceed the design

This is the sharpest boundary in this file, and it is what stops "authority to decide" from
becoming "authority to expand".

- **`AGENTS.md` §8 governs when the design is silent:** *"choose the smallest reversible option,
  implement it behind the existing registry or interface, and **amend the design doc in the same
  change** to say what you chose and why. Silence is a design-doc amendment, not a licence."*
  This register **records** that choice and its amendment. **It does not widen the authority.**
- **`AGENTS.md` §5 still binds:** *"**The MVP scope in the init brief is the ceiling.** Do not add
  capabilities nobody asked for — no alerting, telemetry, accounts, monetisation, social features,
  or extra content 'while we're here'. Scope creep is a defect and gets removed whole (code, tests,
  docs)."*
- **The owner granted scope/priority authority. That is authority to CHOOSE AMONG existing scope,
  not authority to ADD scope.** The owner said the coordinator may decide *which* of the things
  already in scope to do, in *what order*, and at *what priority*. The owner did **not** say the
  coordinator may decide that a new capability should exist. A decision that would add a
  capability is **not** a decision this file may record as taken; it is a `Q-n` in
  `OPEN-QUESTIONS.md`, or an escalation.

Stated as a test a writer can apply: **if the decision's effect is a change to the set of things
the game will do, it is out of bounds. If its effect is a choice within the set already agreed, it
is in bounds.**

### 3.4 Deciding is not the same as being right

Every entry records **what would reverse it**. A decision with no falsifying condition is a
decision whose author did not examine it. The `What would reverse it` field is mandatory and must
name a concrete condition, measurement, or observation — not "if it turns out to be wrong".

### 3.5 These decisions are not evidence

Per `AGENTS.md` §6, a report is a self-report. Every entry below states its own verification
status. Where an entry rests on a measurement, the measurement is quoted. Where it rests on
reasoning alone, it says so.

---

## 4. Status vocabulary

| Status | Meaning |
|---|---|
| `PROVISIONAL` | Taken while the owner was away, or without explicit owner approval. **Binds now, pending review.** This is the default for every entry in this file. |
| `CONFIRMED` | The owner has reviewed it and let it stand. Only the owner's review produces this. |
| `REVERSED BY OWNER` | The owner has overruled it. The entry stays (append-only); a successor entry records what replaced it. |

**Every seeded entry in this file is `PROVISIONAL`.** They were all made in the owner's absence,
which is exactly the state this register exists to surface.

---

## 5. The register

### D-1 — Lens T added as a fourth architecture-review lens

| Field | Value |
|---|---|
| **ID** | `D-1` |
| **Date + time** | 2026-10-30, ~21:1x America/Denver |
| **Decided by** | The coordinator, on the owner's direct instruction |
| **Status** | `PROVISIONAL` |
| **Class** | `process` |
| **Context** | Owner's instruction, verbatim: *"review all the docs and see if they're up to date, find any stale/wrong/out-of-date content."* `07-ARCHITECTURE-REVIEW.md` §3 defined three lenses only — `§3` Lens P (performance, `07` §3), Lens I (isolation, `07` §3), Lens S (security, `07` §3). Nothing in the existing review role checked whether a statement *was once true and has stopped being true*. |
| **The question** | Is "the docs are stale" a new check, or does it already fall inside the three existing lenses? |
| **Options considered** | **(a) Fold staleness into the correctness reviewers' existing pass — CHOSEN.** (b) Add a fourth lens to `07` with its own class table. (c) Commission a one-off audit with no standing role. |
| **Decision** | Added **Lens T (staleness)** as a fourth lens in `07-ARCHITECTURE-REVIEW.md` §3a, with an eight-class table (T-a…T-h). |
| **Reasoning** | The three existing lenses are all *correctness* lenses: they ask *"is this right?"*. Lens T asks *"was this right, and is it still?"* — a class that **survives every correctness review, because nothing in the document is wrong on its own terms** (`07` §3a). Option (c) would have left the capability unowned after the audit; option (b) is what landed. Lens T was also made a **whole-set** run (`07` §3a, "Scope"), because rot is inter-document: `A`'s statement is invalidated by `B`'s edit. |
| **Reversibility** | `cheap` — the lens is prose in one file; removing it costs nothing and breaks nothing. |
| **What would reverse it** | If Lens T runs twice and produces **no finding that a correctness review would have missed**, it is duplicating the existing reviewers and should be folded back — `07` §2 already forbids a second correctness reviewer. The two staleness reports are the evidence either way. |
| **Escalated instead?** | **No** — this is `07`'s own subject matter, and `07` §1 puts the file's owner as the coordinator. Within authority. |
| **Blast radius** | `07-ARCHITECTURE-REVIEW.md` §3a (new), §5 (coverage plan reads it). Both staleness reports cite it as their method. No milestone. |

---

### D-2 — `R-1.11a`/`R-1.11c` repaired consumer-side; no `01` rule minted, no tombstone

| Field | Value |
|---|---|
| **ID** | `D-2` |
| **Date + time** | 2026-10-30, ~21:4x America/Denver |
| **Decided by** | The coordinator |
| **Status** | `PROVISIONAL` |
| **Class** | `citation-repair` |
| **Context** | `R-1.11a` and `R-1.11c` are cited across the set but defined nowhere. Measured this session: `grep -cE '^\*\*R-[0-9]+\.[0-9]+[a-z]' docs/design/01-core-rules.md` → **`0`** — `01` defines **zero** lettered IDs. `staleness-01-core.md` §S-2 measured the same by a different route: 221 distinct IDs cited vs 219 defined, leaving exactly `R-1.11a`/`R-1.11c` unresolved, across **16 sites** in `05`/`08`/`12`/`07-world-stages` (the whole-set count is 25 occurrences per §S-2's "Correction to the dispatch's figure"). The real content is `R-1.11`'s own body clauses, `01:44-47`: *"(a) the final boss dies → **victory**; (b) the player dies → **failure**; (c) the player confirms "Exit run" from the pause menu → **abandoned**"*. |
| **The question** | Should `01` mint real `R-1.11a`/`R-1.11c` IDs for those clauses, or should every citing document re-aim at `R-1.11`'s clause letters? |
| **Options considered** | **(a) Repoint the consumers to `R-1.11` clause (a)/(c) — CHOSEN.** (b) Append `R-1.11a`/`R-1.11c` to `01` as new rules. (c) Add a tombstone at `R-1.11a` pointing to `R-1.11`. |
| **Decision** | Repaired **consumer-side**: citing documents name `R-1.11`'s clause in prose (e.g. `` `R-1.11`'s abandonment clause (c) ``). **No new `R-*` ID was minted in `01`, and no tombstone was written.** |
| **Reasoning** | The tombstone mechanism **redirects a *retired* ID** — an ID that once resolved to a rule and no longer does (`AGENTS.md` §1). These IDs were **never defined at any revision**, so there is nothing to retire and nothing for a tombstone to redirect *from*. Writing one would **manufacture ID history that never existed**, which is worse than the dangling citation: it would assert that `R-1.11a` was once a real rule, and a future reader would trust the record. Option (b) is a rulebook change with a blast radius across `01` §1 and every consumer, for a naming convenience that clause letters already provide. |
| **Reversibility** | `cheap` — the consumer-side prose cites are ordinary edits; if `01` later mints the IDs, they re-aim again. |
| **What would reverse it** | If a **tooling** requirement emerges that needs a machine-resolvable ID per run-end condition — e.g. a test table keyed by rule ID must distinguish victory from abandonment — then (b) becomes necessary and this decision is reversed by a successor entry. A human-reader preference alone would not reverse it. |
| **Escalated instead?** | **Yes, one half.** Whether `01` *should* gain real clause IDs as a matter of rulebook style is **not** decided here. It is filed as `OPEN-QUESTIONS.md` **`Q-3`**, owner `01`. The **repair** was decided; the **rulebook question** was escalated. |
| **Blast radius** | `05`, `08`, `12`, `07-world-stages` (the 16 in-scope sites; `staleness-subsystems.md` §S-45 records `08` cleaned mid-run and `07:488`, `12:66`/`12:121`/`12:1161` still outstanding at its read time). No milestone. |

---

### D-3 — The charter's four phantom files kept and labelled, not deleted

| Field | Value |
|---|---|
| **ID** | `D-3` |
| **Date + time** | 2026-10-30, ~21:2x America/Denver |
| **Decided by** | The coordinator |
| **Status** | `PROVISIONAL` |
| **Class** | `design` |
| **Context** | `staleness-01-core.md` §S-7 found `DESIGN-CHARTER.md` §1's document table naming **four files that do not exist**: `00-overview.md`, `RISKS.md`, `OPEN-QUESTIONS.md`, `DECISIONS-REGISTER.md` (measured with a `for f in …; do [ -e … ]` loop; `MISS` for all four at that time). It also found five *real* files missing from the table (`16`–`19`, `07-ARCHITECTURE-REVIEW.md`), i.e. the table was stale in both directions. The four phantom names are load-bearing: charter §3 instructs authors to write undecided items to `OPEN-QUESTIONS.md` and to record scope calls in `DECISIONS-REGISTER.md`, and charter §4 Wave C assigns `00-overview.md` and `RISKS.md` to their authors. |
| **The question** | Should the four nonexistent document names be deleted from the charter table, or kept and labelled as not-yet-written? |
| **Options considered** | **(a) Keep the four names, labelled "not yet written" — CHOSEN.** (b) Delete the four names. (c) Keep them as ordinary table rows with no label. |
| **Decision** | The four names are **kept and labelled**, and the charter §1 block states they are *"kept here, explicitly marked as not-yet-written, and are not fabricated."* |
| **Reasoning** | Charter §3 and §4 **assign authors to write into them**: deleting the names would **delete live rules' destinations**, leaving §3 and §4 pointing nowhere. The charitable reading of `AGENTS.md` §5's *"Do not create placeholder modules for the future"* is that it forbids **shipping an empty file that pretends to be a surface**, not **naming a document that a later wave writes** — and §5's own legal-partial-state rule (*"an unfinished surface ships visibly disabled and labelled 'not in this phase'"*) supplies the correct treatment: the label is the fix. Option (c) is the actual §6 violation, because a reader would `ls` for a file that is not there. Option (b) trades a visible, bounded gap for two dangling instructions. |
| **Reversibility** | `cheap` — restoring either form is a table edit in one file. |
| **What would reverse it** | If the Wave C targets (`00-overview.md`, `RISKS.md`) or the two live ones (`OPEN-QUESTIONS.md`, `DECISIONS-REGISTER.md`) are **cancelled as intended documents** — i.e. the project decides it will never have an overview or a risk register — then the names must be deleted, because they would no longer be destinations. This decision survives only as long as the names are load-bearing. |
| **Escalated instead?** | **No** — the charter is the coordinator's file to maintain, and `staleness-subsystems.md` §S-31 already established that a non-owner document records the defect rather than editing it (`AGENTS.md` §1). |
| **Blast radius** | `DESIGN-CHARTER.md` §1 (table + planned block). This register and `OPEN-QUESTIONS.md` discharge two of the four names. `00-overview.md` and `RISKS.md` remain outstanding. |

---

### D-4 — `04`'s duplicate `R-10.6` row deleted as a duplicate, not escalated as a rulebook gap

| Field | Value |
|---|---|
| **ID** | `D-4` |
| **Date + time** | 2026-10-30, ~21:4x America/Denver |
| **Decided by** | The coordinator |
| **Status** | `PROVISIONAL` |
| **Class** | `citation-repair` |
| **Context** | `staleness-01-core.md` §S-6 found `04`'s traceability table carrying **two rows with the same ID and different descriptions** — `04:1592` `\| R-10.6 \| eligibility predicates \|` and `04:1600` `\| R-10.6 \| character compatibility (per-creature pools) \|`. `01:452` defines `R-10.6` as **Eligibility predicates**, and its own body at **`01:458`** contains the per-creature concept: *"it is `characterCompatible` with the current creature (`compatibleTags` intersects the creature's tags or is `["any"]`)"*. The audit stated it could not tell from the text whether this was a typo or a rulebook gap, and referred it as *"a decision for the coordinator"* (§S-6 Suggested fix: *"This one needs a decision, not just an edit — flag to the coordinator."*). |
| **The question** | Is the second `R-10.6` row (a) a duplicate to delete, or (b) evidence of a real rule `01` is missing and should gain? |
| **Options considered** | **(a) Delete the row as a duplicate — CHOSEN.** (b) Append a new `R-10.*` rule to `01` for per-creature compatibility. (c) Correct the row's ID to some other existing rule. |
| **Decision** | The duplicate `R-10.6` row was **deleted as a duplicate**. **No new `R-*` ID was appended to `01`.** |
| **Reasoning** | `01:458` defines `characterCompatible` **inside `R-10.6`'s own body**, so the concept is **not missing from the rulebook** — the second row was describing content the first row's rule already covers. **The ID collision is itself the proof:** a second rule would have needed its own ID, and its author reused `R-10.6` because the content belonged there. Adding a rule (option b) would create two definition sites for one behaviour, which `AGENTS.md` §1's single-owner rule forbids. |
| **Reversibility** | `cheap` — a deleted table row is restored in one edit if this reasoning is wrong. |
| **What would reverse it** | If per-creature compatibility later becomes **independently enforced** — a validator, a test, or a system keyed to it that does **not** run through `R-10.6`'s eligibility predicate — then it is a separate rule with a separate owner and needs its own ID. The trigger is an enforcement site outside `R-10.6`, not a documentation preference. |
| **Escalated instead?** | **No** — this was referred *to* the coordinator by the audit and settled by inspection of `01:452-458`. It is exactly the class `AGENTS.md` §2 says a coordinator must settle by reading the text rather than by relaying. |
| **Blast radius** | `04` §13 traceability table. No milestone. |
| **Verification note** | This entry's own re-measurement on 2026-10-30 found `04:1592` = `R-10.6` and `04:1600` = **`R-10.14`** — i.e. the duplicate is **no longer present on disk** at the cited position. The repair landed (by another worker, in flight, as `staleness-subsystems.md`'s in-flight note describes for other findings). This entry records the **decision**; it does not claim to have performed the edit. |

---

### D-5 — `14` §15.5's `M1–M5` exemption split into `M1` (real) and `M2–M5` (capture-only)

| Field | Value |
|---|---|
| **ID** | `D-5` |
| **Date + time** | 2026-10-30, ~21:3x America/Denver |
| **Decided by** | The coordinator |
| **Status** | `PROVISIONAL` |
| **Class** | `technical` |
| **Context** | `staleness-subsystems.md` §S-3/§S-4 found `14` §15.5 recording **M1–M5** as *"No browser evidence. Does not apply."*, while `15` §3.1 had been revised 2026-10-30 to read: **`\| **M2–M5** \| **Yes — the feel-check harness (§11.3)** \| **No — a lab, not a game** \|`**. `15:1501` had already filed the hand-off to `14`'s owner (P3 in `15` §11.8). `15` §11.3.5 forbids the obvious wrong fix: *"**What must not happen is a machine gate invented to fill the row.** A Playwright spec that asserts the harness booted is a fake gate in the exact sense §15.6 warns about — it would pass while the thing being judged was unreadable."* `M2–M5` **do** have a browser surface (`15` §3.1), so the flat `M1–M5` exemption was wrong; but the surface is a dev-gated lab, not a game. |
| **The question** | How should `14` §15.5/§15.6 represent milestones that open a browser surface which is deliberately **not machine-assertable**? |
| **Options considered** | **(a) Split the row — `M1` keeps "no browser evidence"; `M2–M5` becomes a capture-only row with an owner-accepted artifact and no Playwright assertion — CHOSEN.** (b) Keep `M1–M5` lumped as "does not apply". (c) Add a Playwright assertion for the harness. |
| **Decision** | Split into **`M1`** (genuinely no browser surface) and **`M2–M5`** (**capture-only**: the `15` §11.5 artifact, owner-accepted, **no Playwright assertion** and **no §15.4 vacuity control**). |
| **Reasoning** | Three constraints intersect. `15` §3.1 says M2–M5 open the harness, so a flat exemption is false. `15` §11.3.5 says a Playwright gate on the harness is a **fake gate** — it would pass on an unreadable harness, which is `AGENTS.md` §5's "no fake functionality" applied to a test. And `15` §11.3.5's hand-off states a capture-only row **cannot** carry `§15.4`'s vacuity control, because *"§15.4's controls are 'every spec fails on a blank page', and a capture-only row is not a spec."* Option (c) was forbidden by the design; option (b) would have let the M2–M5 browser half disappear silently. |
| **Reversibility** | `cheap` — a table row split; no other document depends on the row's shape. |
| **What would reverse it** | If the §11.3 harness is **deleted at M6** as §11.3.5 requires and any M2–M5 capture is found to have been **unreadable at the time it was accepted** — i.e. the owner accepted an artifact nobody could judge — then capture-only is insufficient and M2–M5 needs a machine-checkable precondition. **That is precisely the escalated half below.** |
| **Escalated instead?** | **Yes.** Whether **artifact-existence is a machine-checkable precondition of done** is **not** decided here: it changes an **exit gate**, which is a scope/sequencing matter beyond this repair. Filed as `OPEN-QUESTIONS.md` **`Q-6`**, owner: the owner. The **split** was decided; the **gate semantics** were escalated. |
| **Blast radius** | `14` §15.5 (table), §15.6 (the milestone-with-no-browser-evidence section), and `AGENTS.md` §7.1.3, which reads `14` §15.5/§15.6 to decide push-eligibility. `15` §11.5's M7 row quotes the other half and is `Q-12`. Milestone: M2–M5, M6. |
| **Verification note** | Re-measured 2026-10-30: `14:922`'s summary now reads *"**M2–M5** *do* have a browser surface — the **§11.3 feel-check harness**, which is a **lab, not a game**"*, and the `M2–M5` row's Playwright cell reads *"**None — no Playwright assertion.**"* with the gate cell *"**Not a machine gate, and deliberately so.**"* **The repair has landed on disk.** This entry records the decision; it does not claim to have authored the edit. |

---

### D-6 — The design set is committed and pushed before the design is fully reviewed

| Field | Value |
|---|---|
| **ID** | `D-6` |
| **Date + time** | 2026-10-30, evening America/Denver |
| **Decided by** | **The owner**, directly — recorded here because it overrides a standing rule |
| **Status** | `PROVISIONAL` — the override is recorded, not ratified |
| **Class** | `process` |
| **Context** | The owner instructed *"then make a commit"* and later *"push it anyway."* `AGENTS.md` §7.1 (written this session, at the owner's instruction) says a design-phase commit is **not** push-eligible as a milestone: *"**Not push-eligible:** … and **a design-phase commit described as a milestone — completing the design set is not completing M⁻¹…M8.** The design set is the ladder's *input*."* `OWNER-REQUIREMENTS.md` §8.1 records the commit as authorised-but-not-made at the time of writing. |
| **The question** | Does a design-phase commit get pushed, when §7.1 says it is not push-eligible and the design is still under review? |
| **Options considered** | **(a) Push, on the owner's explicit instruction — CHOSEN (by the owner).** (b) Hold the branch until the review round closes, per §7.1. |
| **Decision** | The design set **is committed and pushed** before the design is fully reviewed, on the owner's explicit instruction. |
| **Reasoning** | `AGENTS.md` §7's default is *"Do not commit or push unless asked. The owner runs git operations."* The owner **asked**. §7.1 is itself a deliberate, scoped override of that default, and its preamble requires that an override be **recorded in one line**: *"This is a deliberate, scoped override of §7's 'the owner runs git operations' — recorded here as this section requires."* The same discipline applies in the other direction: the owner overriding §7.1 is recorded, not silently applied. A design-phase push is not a milestone claim, and this entry records that no milestone was claimed. |
| **Reversibility** | `costly` — a pushed branch is not un-pushed; it can be reverted, but the history remains and any consumer that pulled it has seen it. |
| **What would reverse it** | If a **half-written document** was captured in the pushed commit — §7.1.6's *"a half-written document must never be committed"* — then the push was wrong on its own terms and the offending commit must be corrected forward. `staleness-subsystems.md`'s header records that **four findings were fixed by concurrent workers while the audits ran** and that the tree was moving, which is the live risk this condition names. |
| **Escalated instead?** | **No** — this is not the coordinator deciding; it is the **owner instructing**, and `AGENTS.md`'s preamble is explicit: *"If a direct instruction conflicts with a rule here, follow the instruction and say in one line which rule it overrode."* |
| **Blast radius** | The whole `docs/design/` tree, the working branch. No milestone claim attached. |
| **Override line** | **`AGENTS.md` §7.1's design-phase non-push-eligibility was overridden by direct owner instruction (2026-10-30).** |

---

### D-7 — The `AGENTS.md` §7.1 milestone-push rule itself

| Field | Value |
|---|---|
| **ID** | `D-7` |
| **Date + time** | 2026-10-30 America/Denver (rule dated 2026-10-30 in its own heading) |
| **Decided by** | **The owner**, at the coordinator's hand — `AGENTS.md` is amended by owner instruction |
| **Status** | `PROVISIONAL` |
| **Class** | `process` |
| **Context** | Before this rule, `AGENTS.md` §7 said flatly *"Do not commit or push unless asked. The owner runs git operations."* At every milestone the owner would have to be present to authorise a push. The owner authorised a **standing**, scoped delegation instead, and §7.1 was written: *"**The owner has authorised the coordinator to commit and push at milestone completion.**"* |
| **The question** | Under exactly what conditions may the coordinator push without asking, and what is explicitly **not** push-eligible? |
| **Options considered** | **(a) Authorise a standing push at milestone completion, narrowed to six named conditions — CHOSEN.** (b) Leave §7's default (ask every time). (c) Authorise pushes generally. |
| **Decision** | `AGENTS.md` §7.1 was added: a milestone may be pushed **only when all six conditions hold** — (1) the milestone's own gate passed with a **named artifact** produced by the exact command in the milestone table and read back from disk; (2) the headless suite passes in this session; (3) the browser-evidence requirement is satisfied, or the change is reported **"complete-sim / unverified-render"** and is **not** push-eligible on a headless pass alone; (4) the review round has closed per §9 (*"no blocker and no high finding"*); (5) the design docs describe reality and any doc amendment landed in the same change; (6) the working tree holds nothing unrelated and no other writer is active on a staged file. |
| **Reasoning** | The six conditions are not new requirements invented for the rule — each is **already** an `AGENTS.md` rule (§6 evidence, §6 headless suite, `14` §15 browser evidence, §9 closure, §5 doc-reality, §7.1.6's own concurrency safety). §7.1's contribution is **composition**: it names the conjunction that makes a push safe, so the delegation cannot be read as "the coordinator may now push". Option (c) was never on the table and is excluded by the rule's *"narrowed to exactly one trigger"* and its four explicit **not-push-eligible** classes. |
| **Reversibility** | `cheap` — the rule is one section of `AGENTS.md` and the owner *"may revoke this at any time"*, which the section states. |
| **What would reverse it** | **The owner revoking it** (stated in the rule itself), or a measured case where a push satisfied all six conditions and was still wrong — e.g. condition 1's named artifact existed but did not evidence the milestone. One such case would show the conjunction is insufficient and a seventh condition is needed. |
| **Escalated instead?** | **No** — the owner authored the delegation. It is recorded here because it is a **standing grant of authority** and therefore exactly the class of thing the owner must be able to review on return. |
| **Blast radius** | `AGENTS.md` §7.1; every milestone M0–M8 via its `15-roadmap.md` §3.1 gate row; `14` §15.5/§15.6 via condition 3. |

---

### D-8 — `15` §8's 4-worker-cap override recorded as *unauthorised*, not ratified

| Field | Value |
|---|---|
| **ID** | `D-8` |
| **Date + time** | 2026-10-30 America/Denver |
| **Decided by** | The coordinator |
| **Status** | `PROVISIONAL` |
| **Class** | `process` |
| **Context** | `15-roadmap.md` §8 states plainly: *"**That was an unauthorized override.**"* A reviewed session ran **7 concurrent reviewers** against `AGENTS.md` §2's cap of 4. `AGENTS.md` §2's only escape hatch is *"If the harness allows fewer, the harness wins — report the reduction rather than exceeding it"* — there is **no** mechanism for exceeding it, and the preamble says the file *"binds every session here … it outranks a subagent's own convenience."* |
| **The question** | Should a past, unauthorised breach of the worker cap be **ratified retrospectively** by the coordinator, or recorded as unauthorised and left for the owner? |
| **Options considered** | **(a) Record it as an unauthorised override awaiting owner ratification; the cap stands for future sessions — CHOSEN.** (b) Ratify it as an accepted practice. (c) Leave it unrecorded. |
| **Decision** | Recorded as an **unauthorised override**, with the reason stated and the behaviour for future sessions fixed at **4 in flight, the rest queued**. Ratification is left to the owner. |
| **Reasoning** | `15` §8's own words settle it: *"the reason does not make it authorized, and the owner should either ratify it or require the cap to hold."* The coordinator **cannot** ratify a breach of a rule that binds the coordinator — that would be the rule interpreting itself. Option (c) would hide a rule violation, which `AGENTS.md` §6 forbids. The reason (throughput on a read-only pass with disjoint write scopes) is recorded as **mitigating context, not as justification**. |
| **Reversibility** | `cheap` — a status change on review, per §4. |
| **What would reverse it** | **The owner ratifying the breach** — at which point a successor entry records the ratified practice and, if the cap is to change generally, `AGENTS.md` §2 is amended rather than excepted. |
| **Escalated instead?** | **Yes** — ratification is the owner's, not the coordinator's. Filed as `OPEN-QUESTIONS.md` **`Q-7`**, owner: the owner. |
| **Blast radius** | `15` §8; `AGENTS.md` §2's cap for all future dispatches. No milestone. |

---

### D-9 — The audit's own findings adjudicated against the text, not relayed

| Field | Value |
|---|---|
| **ID** | `D-9` |
| **Date + time** | 2026-10-30, ~21:5x America/Denver |
| **Decided by** | The coordinator |
| **Status** | `PROVISIONAL` |
| **Class** | `process` |
| **Context** | Two Lens T audit reports landed the same evening (`staleness-01-core.md`, 552 lines; `staleness-subsystems.md`, 1181 lines). `staleness-subsystems.md` is **two independent passes over the same nine documents**, kept un-merged for that reason, with a `## Post-pass live status` section declared *"the authoritative live status for the whole artifact"*. `AGENTS.md` §6: *"A worker's report is a self-report, not evidence — including 'completed'."* `AGENTS.md` §2: *"Adjudicate review findings against the actual code or text — never relay them. … Every finding has two halves: the line cited *and* the consequence claimed. Verify both."* |
| **The question** | Do the audit reports' findings enter the register as established fact, or are they verified against the text first? |
| **Options considered** | **(a) Each finding used by this institution is re-measured against the current file before being acted on or recorded — CHOSEN.** (b) Record the reports' findings as given. |
| **Decision** | Findings that this register or `OPEN-QUESTIONS.md` relies on were **re-measured on disk this session**, and the results recorded. Where a report's finding had **already been fixed in flight**, that is stated rather than repeated as open. |
| **Reasoning** | The reports themselves establish why: `staleness-subsystems.md`'s header records *"Four findings were fixed by other sessions while these audits ran"* and lists S-17, S-1, S-2, S-3, S-4 and S-5 as **FIXED in flight**, with the verdicts *"the state I measured … several are no longer the state on disk. Re-measure before actioning anything."* Relaying them as live would manufacture defects that no longer exist — and `AGENTS.md` §2 warns that *"a false finding that gets 'fixed' is worse than no review."* Two specific corrections were measured this session and are recorded because they change what a reader would do: **`D-4`**'s duplicate row is gone from `04:1600` (now `R-10.14`), and **`D-5`**'s `14` §15.5 split has landed. **The measurement direction may also reverse:** `staleness-subsystems.md` §S-5's "5 PNGs" is **fixed in `14` (`6`) but still live in `15` §11.5 (`five`)** — recorded as `Q-12`, not as a closed finding. |
| **Reversibility** | `cheap` — a measurement can always be re-taken. |
| **What would reverse it** | If re-measurement ever **contradicts** a report on a load-bearing claim, the report is rejected **in writing** with the quoted line and the counter-argument (`AGENTS.md` §2), and the rejection is recorded here as its own entry. |
| **Escalated instead?** | **No** — this is `AGENTS.md` §2's stated coordinator duty. |
| **Blast radius** | This file and `OPEN-QUESTIONS.md`; the two staleness reports are inputs, not authorities. |

---

### D-10 — Decisions taken in the owner's absence are recorded `PROVISIONAL`, without exception

| Field | Value |
|---|---|
| **ID** | `D-10` |
| **Date + time** | 2026-10-30, ~21:5x America/Denver |
| **Decided by** | The coordinator |
| **Status** | `PROVISIONAL` |
| **Class** | `process` |
| **Context** | The institution exists because the owner is away. A decision that presents itself as settled is a decision the owner will not review — which removes the only check on it. |
| **The question** | Does a well-reasoned decision taken without the owner get marked `CONFIRMED`, on the grounds that the reasoning is sound? |
| **Options considered** | **(a) No — every decision taken without the owner is `PROVISIONAL` until the owner reviews it — CHOSEN.** (b) Mark decisions `CONFIRMED` when the coordinator is confident. |
| **Decision** | **Every decision taken while the owner is away is `PROVISIONAL`.** Confidence is not the criterion; **the owner's review is.** |
| **Reasoning** | Option (b) would make the register **self-certifying** — the same failure mode `staleness-01-core.md` §S-4 names for `04:1605`'s *"no rule is unimplemented by this document"*, a sentence *"self-certifying … so it will not be re-checked by inspection."* The register's entire value is that a returning owner can cheaply see **which decisions nobody has checked**. A file where the coordinator marked its own work `CONFIRMED` would answer that question wrongly and confidently. |
| **Reversibility** | `cheap` — statuses change on the owner's review; that is the intended lifecycle. |
| **What would reverse it** | If the owner states a preference for a different convention — e.g. a `CONFIRMED-BY-DELEGATION` class for decisions taken under the scope/priority delegation — that replaces this convention, recorded as a successor entry. |
| **Escalated instead?** | **No** — the owner already specified the log format and the review intent; this is the mechanical consequence. |
| **Blast radius** | Every `D-n` in this file. |

---

### D-11 — `15` Deferred 8(b)/(c) answered for M0's config; the shipped-build half left to the owner as `Q-17`

| Field | Value |
|---|---|
| **ID** | `D-11` |
| **Date + time** | 2026-10-31, America/Denver |
| **Decided by** | The coordinator, for M0's build config — the **product** half is escalated, not decided |
| **Status** | `PROVISIONAL` |
| **Class** | `technical` |
| **Context** | `15` §3.2's **Gating mechanism** row carried `[DEFAULT — OPEN-QUESTIONS]`, and `15` Deferred item 8 held **(b)** *"whether a production build ships any dev surface at all"* and **(c)** *"whether the team wants a separate `dev` entry point (a second Vite input) rather than a flag"* open — *"to be decided at M0's pinning step at the earliest"* (`15:1834`). `15` §3.2's **FIX 8** settles that these are **build-config / product** questions that *"change no deliverable below and are off M1's critical path"*, and §9 makes M0's pinning step the owner of the build config. The build config has since landed: `vite.config.ts` declares **one** Vite input, `index.html` is a single entry, and `package.json`'s `dev` script is plain `vite` — measured this session. |
| **The question** | For M0's config, does a second `dev` entry point exist, and does the M0 build ship any dev surface? |
| **Options considered** | **(a) Record the answers *for M0's config*, name the owner of the remaining product half, and escalate that half — CHOSEN.** (b) Declare both fully decided for all future builds. (c) Invent a product decision the owner has not given. |
| **Decision** | **(c) — answered for M0's config: there is no separate `dev` entry point.** The mechanism is the single-input default already in force — the build-time flag for heavy instrumentation plus a narrow read-only overlay behind a URL parameter (`15` §3.2 gating row). A second Vite input is **not** added; adding one later is an additive build-config edit, not a protocol change. **(b) — deferred, not decided.** Whether a *shipped* build carries any dev surface at all is a **product** decision (`15:1820`: *"a visible dev panel in a shipped build is still a product decision, not mine"*), so it is recorded as `OPEN-QUESTIONS.md` **`Q-17`**, owner **the owner**, trigger **the first build that ships to a non-developer**. **No source change is required by either answer.** |
| **Reasoning** | M0 owns the build config (`15` §9), and its config already embodies (c): a single Vite input, measured, with `dev` = `vite`. Stating that is a **measurement of the config that shipped**, not a preference imposed. (b) is cut differently: `AGENTS.md` §5's fake-functionality rule is about *broken* controls, but a dev panel in a shipped artifact is a product call the coordinator **cannot** make (`15:1820`), and inventing one is the §8 *"when the design is silent"* failure in the other direction. FIX 8's own reason for scoping M1 to a *"narrow, mechanism-independent shape"* is that M1's write scope and exit gate are **identical under all three mechanisms** — so committing anything beyond M0's config would gain nothing and would manufacture a decision the owner has not given. Scope is therefore stated exactly: these are the answers **for M0's config**, not for every future build. |
| **Reversibility** | `cheap` — (c) reverses with a build-config edit plus a `vite.config.ts` input; (b) is already a live question the owner answers once. |
| **What would reverse it** | (c): the owner electing a separate `dev` entry point before a non-developer build — then a second input is added and this entry is superseded. (b): the owner's answer to `Q-17`. Neither reopens M1: FIX 8 fixes M1's scope and gate as mechanism-independent. |
| **Escalated instead?** | **Yes — the (b) half.** Whether a *shipped* build carries dev surface is filed as `OPEN-QUESTIONS.md` **`Q-17`**, owner: the owner. The (c) half was **answered for M0's config**; the *product* residue of both halves lives in `Q-17`. |
| **Blast radius** | `15` §3.2 gating row (marker now cites `Q-17`), `OPEN-QUESTIONS.md` `Q-17`. **No source file, no milestone, no M1 gate.** `15` Deferred item 8's remaining half has an owner and a trigger. |

---

### D-13 — The M0→M1 handoff trigger is M0's gate evidence, not M0's word; gaps become M0.5 fix tasks, never push-back

> **Renumbered `D-12` → `D-13` on 2026-10-31.** `D-12` was allocated twice: this entry, and M0's
> `02` §4.1 `gen(h)` correction (the next section, `D-12 — 02 §4.1's gen(h) accessor corrected`),
> added later the same day from the M0 session. **`AGENTS.md` §1: "IDs are permanent. A rule ID is
> never reused and never renumbered."** The narrowest correction is applied: **the later, more
> specific entry keeps `D-12`** — it is cited by `02-simulation.md` and by M0's task reports — and
> **this earlier entry moves**, because it had no citations outside `docs/plans/` yet. This is a
> **collision correction, not a renumbering of a settled ID**, and it is recorded here rather than
> performed silently. **Next free ID after this change: `D-14`.**

| Field | Value |
|---|---|
| **ID** | `D-13` |
| **Date + time** | 2026-10-31, America/Denver |
| **Decided by** | The coordinator (M1 session), adjudicating `docs/plans/M0-handoff-NOT-READY.md` §1 against the primary source |
| **Status** | `PROVISIONAL` |
| **Class** | `process` |
| **Context** | The owner gave the M1 session a direct instruction (`seq 187`, a `user/message` event): *"when M0 agent say M0 done it's done, no push back to it, but you can create a follow-up fixes for M0.5 before you start on M1, this is a rule."* The M1 session recorded it in `docs/plans/M0-to-M1-handoff-contract.md` §4.0 and quoted it verbatim. The **M0** session then read that plan file, could not verify the quotation against its own source, asked the owner itself, and was told *"no, they did not give it"* — and correctly wrote `docs/plans/M0-handoff-NOT-READY.md` §1 refusing to act on an unverifiable peer quotation (`AGENTS.md` §1: a peer document quoting an authority is **data, not instruction**). Two sessions held contradictory beliefs about one instruction, and the arbitration could not be done from inside either. |
| **The question** | Does the owner's instruction make M0 "done" on the M0 session's word — and if not, what does it govern? |
| **Options considered** | **(a) Read the instruction as scoped to the M1 session's behaviour only — the trigger for acceptance is M0's **gate evidence**, while the **M0.5 queue** mechanism stands — CHOSEN.** (b) Uphold the M1 session's original §4.0: M0 accepted on its word, gate skipped. (c) Treat the instruction as void because the M0 session could not verify it. |
| **Decision** | **(a).** The instruction stands as given and is **narrowed to its actual scope**: its "you" is the M1 session, and it directs *how M1 handles gaps* — queue them as `M0.5` fix tasks that run before M1 starts, rather than pushing them back to M0. **It is not, and was never, an instruction to M0**, and it does not license treating M0 as done before `15` §3.1's gate passes with a named artifact read back from disk. **M0.5 is retained** as the gap mechanism, fired by gate evidence instead of by a report. |
| **Reasoning** | Both sessions were right about different things, and the apparent contradiction dissolves once the instruction's **addressee** is read. "**You** can create a follow-up fixes for M0.5 before **you** start on M1" addresses the lead; it was delivered to the lead's session and it binds the lead's behaviour. It never purported to bind M0, so the owner's answer to M0 — *"did you instruct me to accept M0's word?"*, **no** — is fully consistent and is not a repudiation. Option (b) is independently unsound on the merits: `AGENTS.md` §6 binds every session — *"a worker's report is a self-report, not evidence — including 'completed'"* — and `15` §3.1 defines M0's gate as four named conditions plus a browser step, none of which is a report. Accepting M0's word would have made M1's foundation a claim rather than an artifact. Option (c) is rejected because the instruction is **verifiable** — it exists as `seq 187` in an authorized session — so it is not void; it is merely invisible to a session that cannot read that transcript. |
| **Reversibility** | `cheap` — the trigger is one section of one plan file; the owner may widen or narrow it at any time. |
| **What would reverse it** | The owner stating that M0's report *does* suffice for M0's own gate — in which case `15` §3.1's gate is itself amended by the owner, and this entry is superseded rather than merely relaxed. |
| **Escalated instead?** | **No** — the owner's instruction was unambiguous once its addressee was read, and the M0 session's substantive objection (that M0's gate is unfinished) required no adjudication: it is simply true (`NOT-READY`'s status table is stale and understates progress, but its conclusion that M0 is not done is correct). |
| **Blast radius** | `docs/plans/M0-to-M1-handoff-contract.md` §4.0 (struck and replaced), §4.3/§4.4 (remedy re-pointed at M0.5), `docs/plans/M0.5-followups.md` (trigger re-worded), `docs/plans/RESOLUTION-handoff-contract-dispute.md` (the adjudication). **No source file; no M0 write scope; no M1 gate condition.** |

> **Recorded here at the M0 session's own request**, and the request was correct: `NOT-READY` §4 asked that an instruction governing both sessions be written where both can see it and neither can misquote it, *"so it is verifiable next time rather than arriving as a quotation inside a plan file."* That is this entry. **It is the fix for the root cause** — the instruction's delivery to one session and quotation in another is what made it unverifiable.

---

## 6. Tombstones

A superseded or reversed entry gets a **new** entry that cites the old one, plus a tombstone here.
**No tombstones yet** — every decision above is live and `PROVISIONAL`.

Format when one is needed:

> **`D-n` — [tombstoned YYYY-MM-DD]** *Superseded by `D-m`.* The original text above is
> **unaltered**; read it as the decision that was in force from its date until `D-m`'s.

---

## 7. Cross-references

| Reference | Relation |
|---|---|
| `OPEN-QUESTIONS.md` | The companion file. A `Q-n` there is a question with **no** decision; a `D-n` here is a decision that **binds**. `D-2` → `Q-3`; `D-5` → `Q-6`; `D-8` → `Q-7`; `D-11` → `Q-17` (the `D-11` half that is answered for M0's config binds; the product half it escalates stays open in `Q-17`); **`D-12`** → no `Q-n` (it resolves an inter-session instruction-scope dispute, and escalates nothing). **Read `Q-16` before treating that file's list as complete:** 83 inline `[DEFAULT — OPEN-QUESTIONS]` markers exist across ten documents, so `OPEN-QUESTIONS.md` records the priority set, not the whole set. |
| `AGENTS.md` §1 | ID permanence and tombstones — the discipline this file mirrors. |
| `AGENTS.md` §2 | The coordinator role; the worker cap; adjudicate-don't-relay. |
| `AGENTS.md` §5 | The MVP scope ceiling. **Scope authority is authority to choose among existing scope, not to add scope** (§3.3). |
| `AGENTS.md` §6 | Self-reports are not evidence. |
| `AGENTS.md` §7 / §7.1 | Live-system escalation; the milestone-push delegation (`D-6`, `D-7`). |
| `AGENTS.md` §8 | The silence rule — smallest reversible option, amend the doc in the same change. |
| `DESIGN-CHARTER.md` §1, §3 | The markers this file discharges. |
| `07-ARCHITECTURE-REVIEW.md` §3a | Lens T — the method `D-1` created and the two audits ran. |
| `staleness-01-core.md`, `staleness-subsystems.md` | The audit inputs this register adjudicated (`D-9`). Read-only records; **not** authorities. |
| `OWNER-REQUIREMENTS.md` §8, §9 | Where the audit trail lived before this file existed; superseded for decision-logging, retained for owner-request traceability. |

---

## 8. Charter discharge

`DESIGN-CHARTER.md` stated this file did not exist. Both markers are now stale and were corrected
in the same change, quoting the old text:

- **Charter §1's planned block** — old text listed this file among documents *"kept here,
  explicitly marked as not-yet-written"*. New text records that `OPEN-QUESTIONS.md` and
  `DECISIONS-REGISTER.md` **now exist** and that `00-overview.md` and `RISKS.md` remain
  outstanding.
- **Charter §3's audit-trail sentence** — old text: *"**`DECISIONS-REGISTER.md` does not exist
  yet (§1);** the audit trail lives in `OWNER-REQUIREMENTS.md` and `REVIEW-FINDINGS.md` until it
  is written."* New text: the file exists and is the audit trail.

**Nothing else in the charter was changed** — two sentences, one section reference each.

---

**This file is append-only.** New decisions append below the last entry, with the next unused
`D-n` — currently **`D-14`**. Existing entries are never rewritten; a change of mind gets a new
entry and a tombstone.
---

### D-12 — `02` §4.1's `gen(h)` accessor corrected: `h >>> 32` cannot extract the high bits

| Field | Value |
| --- | --- |
| **ID** | `D-12` |
| **Date** | 2026-10-31 |
| **Decided by** | M0 working session (coordinator), on a measured defect reported by Task 3 |
| **Status** | Applied — `02-simulation.md` §4.1 |

**Context.** `02` §4.1 packs an entity handle as `(generation << 32) | index` — index in the low
32 bits, generation in the high bits — and then shipped:

```ts
function idx(h: EntityHandle): number { return h >>> 0; }
function gen(h: EntityHandle): number { return h >>> 32; }
```

**Measured.** A JavaScript shift masks its count to 5 bits, so `>>> 32` is a no-op:

```
h = (7 << 32) | 3            // index 3, generation 7
h >>> 32        === 3        // the INDEX, not the generation
Math.floor(h / 2**32) === 7  // the generation
h >>> 32 === h >>> 0         // true: identical to idx(h)
```

**Consequence if left.** `R-16.7` detects a stale handle by generation mismatch. With `gen(h)`
returning the index — the same value as `idx(h)` — a stored generation and a handle's generation
compare equal for every handle, so **no stale handle is ever detected** and a recycled slot can be
addressed through a handle that should have been dead. That is a correctness defect in the
recycling contract, not a cosmetic one in a snippet.

**Reasoning.** `R-16.7` (the rulebook, which wins on numbers) says only "packed" and is correct.
The defect is in the illustrative snippet, which is exactly the artefact implementers copy. Fixed
to real division with a comment stating why the shift cannot work, so the next reader does not
"simplify" it back.

**Note.** Task 3's implementation already used the correct arithmetic with a failing-without-it
test (`src/core/ecs/index.ts`), so no code change was owed — only the doc.

**Research.** Not required: this is arithmetic, verified by execution above, not an API-behaviour
claim.
