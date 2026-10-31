# HORDEN — design-phase handoff

**Date:** 2026-10-31 · **Branch:** `dev` · **Remote:** `git@github.com:ckw1206/HORDEN.git`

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
| `docs/design/FOLLOW-UP-TASKS.md` | 267 | **Open tasks T0–T9, written to be dispatched to another agent.** |
| `AGENTS.md` | — | The project constitution. Binding on every session in this repo. |

**Total design prose: ~13,700 lines across 16 documents.**

**Reading order:** `AGENTS.md` → `DESIGN-CHARTER.md` → `01-core-rules.md` → the subsystem
doc for the work at hand.

---

## 2. Verification performed

Every figure below is measured from disk, not taken from a worker's report. The lesson is
in the repo history: a worker in this project once returned `status=completed` with a
confident summary while its write had stalled and produced **no file at all**, and another
deleted the 1365-line source brief outright. Both were caught only by reading the disk.

- **Rule-ID integrity, whole set.** 217 IDs defined in `01`; every `R-<section>.<n>`
  cited in all 15 other docs resolves. **Two dangling citations remain** (below).
- **No duplicated rule definitions.** `01` is the only doc that defines an `R-` ID; no
  other doc restates a rulebook number.
- **Header blocks.** All 14 subsystem docs carry Status / Owner layer(s) / Depends on /
  Referenced by / Rule IDs owned, per `DESIGN-CHARTER.md` §3.
- **Deferred sections.** All carry `## Deferred (needs a decision)` — except `10-modules`
  (below).
- **Line counts.** Measured with `wc -l` and matching each author's claim exactly
  (`08`=855, `09`=777, `12`=846).
- **Author isolation.** Each author reported touching only its own file; spot checks of
  `git status` and mtimes across all three runs confirmed it.

**Not verified:** the design has had **no independent adversarial review** yet. All
cross-doc reconciliation to date was done by the authors themselves or by workers that had
seen each other's output. That is precisely what task **T8** in `FOLLOW-UP-TASKS.md` is for,
and it should happen before implementation starts.

---

## 3. Known defects (all recorded, none hidden)

1. **Two dangling rule citations.** `10-modules.md` cites `R-2.13` and
   `11-content-schemas.md` cites `R-8.15`; neither ID exists in the rulebook. Either the
   citation is a typo or the rulebook is missing a rule — it needs an owner's call. Low
   severity (both are single-line fixes) but they are the only two broken references in
   the set.
2. **`10-modules.md` has no `## Deferred` section**, unlike every other subsystem doc. It
   is the largest doc in the set (1328 lines, 145 modules), so it is unlikely to have no
   open questions — it most likely has unresolved items that were never listed.
3. **Three events are declared in `05` and `08` but absent from `02`'s frozen catalogue:**
   `CreatureUnlocked`, `RunResultCommitted`, `MetaUpgradePurchased`. This is the strongest
   signal in the set: **two independent authors**, neither able to see the other, both
   needed these events. `02` §8.2 is the owner of the catalogue, so the likely resolution
   is that `02` is genuinely incomplete and gets amended — but that is a decision, not a
   mechanical fix. `05` also has payload-level mismatches against `02` on three further
   events. All of it is written up as defect **D2–D4** in `FOLLOW-UP-TASKS.md`.
4. **`10-modules.md` §3.3 unilaterally resolved 18 cross-doc conflicts (C1–C18).** The
   resolutions are binding, but each implies edits in the losing sibling doc that were
   never made — so several docs currently name a module path or a file casing that the
   module map contradicts. Defect **D5**.

---

## 4. What happens next

**`docs/design/FOLLOW-UP-TASKS.md` is the work queue.** It contains T0–T9, each written to
be picked up cold by a different agent — with the files, the owner, the acceptance
criteria, and the evidence already gathered:

- **T0** verify docs that landed in flight · **T1** full-set consistency audit →
  `AUDIT-FINDINGS.md` · **T2** integration fix round (defects D1–D7, D1 already closed)
- **T3–T7** the synthesising docs still missing: `00-overview.md`, `15-roadmap.md`,
  `OPEN-QUESTIONS.md`, `RISKS.md`, `DECISIONS-REGISTER.md`, `README.md`, and `adr/`
- **T8** independent adversarial review of the whole set · **T9** commit/push

**The two things that matter most**, in order: the **event-catalogue decision** (§3.3
above) because five events now hang off it and every UI and presentation doc consumes the
catalogue; and **T8's independent review**, because this set has been authored and
reconciled by parties that were never fully independent of each other.

**Do not start implementation.** The design is not approved, and `AGENTS.md` §5 forbids
building ahead of the roadmap. Once `15-roadmap.md` exists, its phase order is binding:
one phase at a time, and no phase starts until the previous one actually works.

---

## 5. Repository state

- Branch `dev`, pushed to `origin` at this commit. `main` holds the initial two commits.
- `AGENTS.md` is the constitution and is loaded automatically by agents working in this
  repo. It encodes the hard-won rules: **shared artifacts have exactly one owner**;
  **numbers live only in `01` and are cited by ID**; **a worker's "completed" is a
  self-report, not evidence — read the artifact**; **never delete or move a file**; and at
  most **4 delegated workers in flight**.
- The design docs were authored by parallel, mutually-blind delegated workers. Sibling
  docs therefore agree by *convention* (the charter and rulebook) rather than by having
  seen each other — which is why the audit in T1 and the review in T8 are not optional.