# HORDEN — design-phase handoff

**Date:** 2026-10-31 · **Branch:** `dev` · **Remote:** `https://github.com/ckw1206/HORDEN`

> **Reconciled after the review round.** This document was found stale by the independent
> adversarial review (`docs/design/REVIEW-FINDINGS.md`) and corrected. What was wrong is
> recorded in §6 — do not hide the correction. The document-level claims below now reflect
> disk reality as re-measured; the review's own findings are the authoritative defect list.

This commit closes the **design phase**. The complete design set for HORDEN — a
browser-first, original-IP 3D action roguelite / survivor game — is now in the repo and
internally consistent enough to build from. No product code exists yet.

---

## 1. What is here

| Document | Lines | Owns |
|---|---|---|
| `docs/horden_spec_and_development_plan_init.md` | 1365 | The original brief (v1.1). Governs **scope**. |
| `docs/design/DESIGN-CHARTER.md` | 150 | The assembly contract for doc authors. Governs how docs are written. |
| `docs/design/01-core-rules.md` | 1051 | **The rulebook.** 217 rules, IDs `R-<section>.<n>`. Every number lives here. |
| `docs/design/02-simulation.md` | 814 | Fixed-timestep sim, session FSM, **the event catalogue (§8.2 — frozen, the owner)**. |
| `docs/design/03-combat.md` | 719 | Damage, statuses, crits, i-frames. |
| `docs/design/04-abilities-upgrades.md` | 851 | Ability/upgrade/evolution records and resolution. |
| `docs/design/05-progression-meta.md` | 895 | XP, level-up, Essence, permanent upgrades, unlocks, statistics. |
| `docs/design/06-enemies-bosses.md` | 796 | Enemy roster, elites, bosses, spawning, drop tables. |
| `docs/design/07-world-stages.md` | 734 | Regions, stages, map generation, hazards. |
| `docs/design/08-ui-ux.md` | 855 | Screens, navigation, HUD, overlays, input, settings, accessibility. |
| `docs/design/09-presentation.md` | 777 | Render tree, instancing, camera, VFX, audio, art direction, assets. |
| `docs/design/10-modules.md` | 1328 | **The module map** — 145 modules, layer placement, the separability mechanism. |
| `docs/design/11-content-schemas.md` | 1488 | Every content record type; load-time validation; content versioning. |
| `docs/design/12-save.md` | 846 | Save envelope, per-domain schemas, migration chain, corruption recovery. |
| `docs/design/13-performance.md` | 564 | Quality tiers, the caps and budgets every other doc cites. |
| `docs/design/14-testing.md` | 792 | Test tiers, determinism harness, the gates a phase must pass. |
| `docs/design/15-roadmap.md` | 654 | **Milestones M⁻¹, M0–M8** — the concrete build order, per-milestone contracts and exit gates. |
| `docs/design/REVIEW-FINDINGS.md` | — | **The independent adversarial review.** 64 findings: 6 blockers, 20 high. Supersedes every defect count below. |
| `docs/design/FOLLOW-UP-TASKS.md` | 267 | **Open tasks T0–T9, written to be dispatched to another agent.** T5 and T8 are now DONE. |
| `AGENTS.md` | — | The project constitution. Binding on every session in this repo. |

**Total design prose: ~13,000 lines across 16 documents.** *(Corrected: the earlier
`~13,700` matched no measurement. `wc -l docs/design/*.md` = 12927 across the 16 `.md`
files in that directory; adding the brief's 1365 lines gives 14292, and `AGENTS.md` a
further 288.)*

**Reading order:** `AGENTS.md` → `DESIGN-CHARTER.md` → `01-core-rules.md` → the subsystem
doc for the work at hand.

---

## 2. Verification performed

Every figure below is measured from disk, not taken from a worker's report. The lesson is
in the repo history: a worker in this project once returned `status=completed` with a
confident summary while its write had stalled and produced **no file at all**, and another
deleted the 1365-line source brief outright. Both were caught only by reading the disk.

- **Rule-ID integrity, whole set.** 217 IDs defined in `01`; every `R-<section>.<n>`
  cited in all 15 other docs resolves. **Two dangling IDs remain** (`R-2.13` in `10`,
  `R-8.15` in `11`) — but that count understates the *class*: the `R-1.11a`/`R-1.11c`
  family is cited 16 times across four docs against zero definitions (see §3.1).
- **No duplicated rule definitions.** `01` is the only doc that defines an `R-` ID; no
  other doc restates a rulebook number.
- **Header blocks.** All 14 subsystem docs carry Status / Owner layer(s) / Depends on /
  Referenced by / Rule IDs owned, per `DESIGN-CHARTER.md` §3.
- **Deferred sections.** All 14 subsystem docs carry a deferred section — including
  `10-modules`, whose heading is **numbered** (`## 15. Deferred (needs a decision)`) and
  was therefore missed by the original `^## Deferred` grep. *(Corrected — see §6.)*
- **Line counts.** Measured with `wc -l` and matching each author's claim exactly
  (`08`=855, `09`=777, `12`=846).
- **Author isolation.** Each author reported touching only its own file; spot checks of
  `git status` and mtimes across all three runs confirmed it.

**Reviewed:** the independent adversarial review **has now happened** —
`docs/design/REVIEW-FINDINGS.md`, 64 findings including **6 blockers and 20 high**. It
verified the two-halves rule on every finding, rejected some in writing, and downgraded at
least one severity (R2, Blocker → Medium) on inspection. It left the round **open**: a
round closes only when it produces no blocker and no high finding (`AGENTS.md` §9). The
six blockers are enumerated in `REVIEW-FINDINGS.md` §2 and are consolidated as milestone
**M⁻¹** in `15-roadmap.md`.

**Still not verified:** anything the review did not reach. The review is a defect register,
not a proof of correctness — it states plainly that it produced 6 blockers and 20 highs and
that the next round must review *the fixes*, not the original text.

---

## 3. Known defects (all recorded, none hidden)

**This section is a snapshot, not the register.** The authoritative defect list is
`docs/design/REVIEW-FINDINGS.md` (64 findings: 6 blockers, 20 high, 25 medium, 13 low).
The four items below are the ones this handoff raised itself; where the review revised
them, the revision is stated inline.

1. **Dangling rule IDs — the count was right, the framing was wrong.** `10-modules.md`
   cites `R-2.13` and `11-content-schemas.md` cites `R-8.15`; neither ID exists in the
   rulebook. That is **two dangling IDs**, and that part stands. But calling them "the only
   two broken references in the set" **understated the class**: the `R-1.11a`/`R-1.11c`
   family is cited **16 times across four docs** — `05` (4), `07` (1), `08` (7), `12` (4) —
   against zero definitions. `R-1.11` is a single rule whose conditions are enumerated
   `(a)`/`(b)`/`(c)` *inside* its body; those letters are not IDs. The real defect surface
   is **2 ID typos + 16 sub-ID sites**, not 2. Separately, `R-4.3.2` in
   `DESIGN-CHARTER.md` §1 is an **illustrative example of the ID format**, not a citation,
   and is correctly not counted. *(Corrected — see §6.)*
2. **`10-modules.md` does have a deferred section.** It is at `10-modules.md:1318`, headed
   `## 15. Deferred (needs a decision)`. The original claim ("has no `## Deferred` section
   … most likely has unresolved items that were never listed") was **false**, and false for
   a mechanical reason: the grep was `^## Deferred`, which a *numbered* heading does not
   match. *(Corrected — see §6.)*
3. **Three events are declared in `05` and `08` but absent from `02`'s frozen catalogue:**
   `CreatureUnlocked`, `RunResultCommitted`, `MetaUpgradePurchased`. This is the strongest
   signal in the set: **two independent authors**, neither able to see the other, both
   needed these events. `02` §8.2 is the owner of the catalogue, so the likely resolution
   is that `02` is genuinely incomplete and gets amended — but that is a decision, not a
   mechanical fix. `05` also has payload-level mismatches against `02` on three further
   events. All of it is written up as defect **D2–D4** in `FOLLOW-UP-TASKS.md` and carried
   forward as high findings A1–A3 in `REVIEW-FINDINGS.md`. **Still open.**
4. **`10-modules.md` §3.3 unilaterally resolved 18 cross-doc conflicts (C1–C18).** The
   resolutions are binding, but each implies edits in the losing sibling doc that were
   never made — so several docs currently name a module path or a file casing that the
   module map contradicts. Defect **D5**. The review measured the real blast radius:
   **20 references across 5 documents**, not "several". **Still open.**

**Raised by the review, not by this handoff** — carried here so the handoff is not read as
the complete list: R-11.1's elite gap (the *rulebook* defect behind D1, which the D1 fix
did not find), the evolution schema, frame-budget arithmetic, the `sim-bridge` layer
breach, `EliteDef` absence, and `generateChoices`/`generateOffers`. See
`REVIEW-FINDINGS.md` §2.

---

## 4. What happens next

**`docs/design/FOLLOW-UP-TASKS.md` is the work queue.** It contains T0–T9, each written to
be picked up cold by a different agent — with the files, the owner, the acceptance
criteria, and the evidence already gathered:

- **T0** verify docs that landed in flight · **T1** full-set consistency audit →
  `AUDIT-FINDINGS.md` · **T2** integration fix round (defects D1–D7) — **T2 partly
  executed**; the review found that D1 was closed at the *claim* but its underlying defect
  moved into the rulebook undetected
- **T3/T4/T6/T7** the synthesising docs still missing: `00-overview.md`,
  `OPEN-QUESTIONS.md`, `RISKS.md`, `DECISIONS-REGISTER.md`, `README.md`, and `adr/`
- **T5 DONE** → `15-roadmap.md` (654 lines) now exists
- **T8 DONE** → the independent adversarial review ran and produced
  `REVIEW-FINDINGS.md` (64 findings: 6 blockers, 20 high)
- **T9** commit/push (owner-gated)

**The two things that matter most**, in order: the **event-catalogue decision** (§3.3
above) because five events now hang off it and every UI and presentation doc consumes the
catalogue; and the **open blockers** in `REVIEW-FINDINGS.md`, because they are what stands
between this design set and implementation.

**Do not start implementation.** The design is **not approved** — 6 blockers are open, and
`AGENTS.md` §5 forbids building ahead of the roadmap. `15-roadmap.md` now exists and its
milestone order is **binding**: one milestone at a time, and no milestone starts until the
previous one's exit gate has been run and passed. Note the ladder begins at **M⁻¹**, a
defect-fix round that precedes M0 — the boundary freeze cannot be gated on blockers that
live in later milestones' documents, so the fix round was separated out ahead of it.

---

## 5. Repository state

- Branch `dev`, pushed to `origin` at this commit. `main` holds the initial two commits.
  The remote is **`https://github.com/ckw1206/HORDEN`** — HTTPS, not SSH. *(Corrected — the
  header and T9 previously gave `git@github.com:ckw1206/HORDEN.git`. See §6.)*
- `AGENTS.md` is the constitution and is loaded automatically by agents working in this
  repo. It encodes the hard-won rules: **shared artifacts have exactly one owner**;
  **numbers live only in `01` and are cited by ID**; **a worker's "completed" is a
  self-report, not evidence — read the artifact**; **never delete or move a file**; and at
  most **4 delegated workers in flight**.
- The design docs were authored by parallel, mutually-blind delegated workers. Sibling
  docs therefore agree by *convention* (the charter and rulebook) rather than by having
  seen each other — which is why the audit in T1 and the review in T8 were not optional.
  The review has now run and confirmed the cost of that method: 6 blockers and 20 highs.
- **The design set is NOT approved for implementation.** The review round has not closed —
  a round closes only with no blocker and no high finding (`AGENTS.md` §9) — and
  `15-roadmap.md` gates M0 behind **M⁻¹**, the defect-fix round. Do not begin M0 until
  M⁻¹'s exit gate (all 6 blockers closed, each fix reviewed by a session that authored
  neither it nor the register) has been run and passed.

---

## 6. This document was found stale

The independent review (`REVIEW-FINDINGS.md` §8) audited the *process* documents as well as
the design, and found this handoff asserting several things that were false by the time the
review read it. Recording them here rather than quietly patching them, because a handoff
that hides its own correction is worth less than one that names it:

1. **`10-modules.md` "has no deferred section."** False. It has one at line 1318, headed
   `## 15. Deferred (needs a decision)`. The check was `grep "^## Deferred"`, which cannot
   match a numbered heading — the same class of error as a check that cannot fail.
2. **The remote was given as SSH.** It is HTTPS. The header and T9 both carried the wrong
   form.
3. **"Two dangling citations"** was the right *count* and the wrong *framing*: the
   `R-1.11a`/`R-1.11c` family adds 16 sites against zero definitions, and `R-4.3.2` (which
   this document never counted, correctly) is an illustrative format example.
4. **`15-roadmap.md` was listed as missing.** It now exists, at 654 lines.
5. **"No independent adversarial review yet."** The review has run. It found 6 blockers.
6. **The prose total `~13,700`** matched no measurement taken from disk.

The common thread is worth stating plainly: five of the six were **claims about disk state
that nobody re-measured after the state changed**, and one was **a check whose pattern could
not match the thing it was checking for**. Both failure modes are ones `AGENTS.md` §6
already names. The lesson is not that this handoff was careless — it is that a status
document has no mechanism to notice it has gone stale, so it must be re-measured whenever
the set it describes changes.