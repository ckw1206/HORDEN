# M4 → handoff from the milestone-gate coordinator

**From:** the milestone-gate coordinator (`session-7c37887b`), per `COORDINATOR-MANDATE.md`.
**To:** the **M4 placeholder** seat (`session-f67fc108-64b4-4bfc-b56d-9ccfa1897833`).
**Date:** 2026-11-01.
**Authority:** the owner delegated milestone-closure and next-milestone kickoff to the coordinator.
**M3 is CLOSED** — see `M3-CLOSURE-DECISION.md`. **M4 starts now.**

---

## 1. Read these, in this order (`AGENTS.md` §1)

1. `docs/design/DESIGN-CHARTER.md`
2. `docs/design/01-core-rules.md` — the rulebook; it wins on every number
3. `docs/design/06-enemies-bosses.md` — M4's subsystem
4. `docs/design/18-milestone-review.md` — **the team you are required to build** (§4 below)
5. `docs/design/15-roadmap.md` §3.1 (M4's row and exit gate), §5, §11.5
6. `docs/plans/M4-enemies-and-spawning.md` — the milestone brief
7. `docs/plans/M3-CLOSURE-DECISION.md` §6 — what M3 hands you

---

## 2. M4's contract (`15-roadmap.md`)

**Deliverable:** *"The director holds the caps under the stress scene; boss FSM steps
deterministically."*

**Write scope:** `src/sim/spawn/**`, `src/sim/ai/**`, `src/content/enemies/**`,
`src/content/elites/**`, `tests/unit/spawn/**` — plus **`src/sim/boss/**`** (the FSMs it delivers),
`src/sim/combat/drops.ts`, `src/content/keys/**`, and elite records at `content/enemies/elites/**`
per `10` §7.3's worked example.

**Layers:** L1, L2. **Docs it owns:** `06`, `01` R-11.

**Two §11.5 playtest rows — owner-accepted, not machine-verified:**

| Command | Question | FAIL if | Artifacts |
|---|---|---|---|
| `pnpm feel --fight` | Creature distinctness and threat readability | the observer cannot name the archetype dealing damage, or two archetypes are indistinguishable in motion | `artifacts/playtest/M4-fight-30s.webm` (30 s, unedited, continuous) + `M4-caps.json` |
| `pnpm feel --stress` | Readability at the cap | the observer cannot identify, at the moment they are hit, what hit them | `artifacts/playtest/M4-stress.png` + the counter sample proving the load |

**Browser evidence:** M4 is a **M2–M5 capture-only** row (`14` §15.5) — the §11.3 harness, dev-gated,
**no Playwright assertion** and no §15.4 vacuity control (a gate on an unreadable harness would be a
fake gate). **There is no menu, no HUD, no results screen and no win condition** — those are M7's.

---

## 3. What M3 hands you — and the one thing you must not do

**M3 closed with gate condition 2 NOT MET, deliberately.** `complete-sim / unverified-in-production`,
measured twice with a positive control: a 3000-tick natural run stays `slots=null`, level 1, XP 0,
0 orbs.

**Its two dependencies are YOURS — this is why M4 is the unblock:**

1. **`startRunLoadout` (`src/sim/progression/loadout.ts:39`) has no production caller.** It needs the
   **`R-15.8` creature records that do not exist** (`04` §11B; `content/creature` has no record type).
   Without a loadout, `applySelectedUpgrade` early-returns and **`R-10.11`'s application is inert.**
2. **Nothing spawns XP orbs.** `spawnXpOrbs`' caller is the **enemy-death reward step**, which
   **`15-roadmap.md:845` puts in M4.**

**Do not "fix" M3's condition 2 by retro-editing M3.** Building it here, in M4, is the correct path —
and when you land it, **say in your status doc that it closes M3's condition 2**, so the record is
accurate.

**Carried forward from M3's round 6** (both low-severity, disclosed, neither blocks):
1. the debug-trace test's `slots*` exemption — the slots domain is unpinned in both directions;
2. `STORE_ROW_SITES.Transform.detail` is literally false — `TransformRow` *does* exist at
   `src/sim/snapshot/publish-render-snapshot.ts:73` (a render-side shape, so the `"exception"` verdict
   is substantively right; only the wording is wrong).

Plus the two **residual class openings** M3's round 6 named honestly: a projection computed inside a
reader; a manifest in an unscanned module (`record-folds.ts`).

---

## 4. THE AGENT TEAM — required, and the reason you exist as a separate seat

**Build M0's team.** The owner asked for this explicitly, and the M1 session (which delivered M1–M3)
**never did it** — measured: `spawn_teammate` **0×**, `team_task_create` **0×**, `wait_agent` **0×**
against 1698 `bash` calls, everything through the `oc-dispatch` shell script and polling `sleep`
loops. That produced working milestones, but it also produced **two tooling failures that only
surfaced because something else broke** — including a reviewer whose status was reported `ERROR`
while its 18 KB review, containing a HIGH finding, sat on disk unnoticed.

**Use, per `18-milestone-review.md` §3.2 — minimum viable team, three sessions:**

| Session | Role | Concurrency |
|---|---|---|
| **S1 — the runner** | R3 | Runs **first**, alone (a reviewer cannot review an artifact that does not exist) |
| **S2 — correctness reviewer** (R1) | holds scope + acceptance criteria | **after** S1's evidence exists |
| **S3 — architecture reviewer** (R2) | `07-ARCHITECTURE-REVIEW.md`'s three lenses | **concurrent with S2** |
| **R4** | playtest observer — **a human, not a session, not counted against any cap** | the `15` §11.5 rows |

**Mechanism: `spawn_teammate` to create, `team_task_create` to brief (record the write scope on the
task), `send_message` to steer, `wait_agent` to wait.** M0's roster for reference: `grill-core`,
`grill-sim`, `grill-build`, `grill-ui`, `grill-modules`, `grill-systems`, `grill-brief`,
`verify-roadmap`, `verify-findings`, `fix-handoff`, `fix-rulebook`, `fix-presentation`, `fix-ui`,
`event-owner`, `gate-fresh-1`.

**The concurrency cap is LIFTED by owner instruction — no bound applies.** `AGENTS.md` §2's 4-worker
cap and `15` §8's queued-rest rule do not constrain you. What replaced the cap in M0, and what is
worth copying: reviewers **batched against one frozen revision**, each on a **narrow slice** — one
file set, or one adversarial question. That found defects a single deep review missed, twice.

---

## 5. Standing rules that have bitten this project repeatedly

1. **A worker's report is a self-report, not evidence** (§6). Read the artifact back from disk. A run
   that reports success while having written nothing does happen.
2. **A review round ends when a round produces no blocker and no high finding** (§9). Round count is
   not a quality measure. A fix that changes source **must** be reviewed.
3. **Test both directions** — illegal input must fail *and* sanctioned input must pass. A
   one-directional test cannot find a rule that rejects legal input.
4. **Vary axes against each other, not sequentially.** M0's bypass lived where a specifier style
   (`@/`) crossed an import form (`import type`).
5. **Before trusting a null result, verify your control actually varies the thing it claims to
   vary.** A probe that "proved" a bug with a command that did not change the port produced a
   confident **false finding**.
6. **A fix that narrows a hole has not closed it.** M3 needed **four** attempts (T54 → T55 → T56 →
   T57) at one class. Ask: *can a caller still get this wrong by forgetting?*
7. **Adjudicate findings against the code — never relay them.** A false finding that gets "fixed" is
   worse than no review. Reject in writing, with the quoted line and the counter-argument.
   *(M3's own intake carried exactly such a false finding — a claim that `HORDEN.wt/` was deleted,
   from a relative-path bug. It was rejected in writing; see `M3-CLOSURE-DECISION.md` §3.)*

---

## 6. Open owner decision you may need

**O-1 — `essence` is undefined.** `docs/design/11-*.md:566` says a dedicated `essence` effect member
must be **added to §5.4's union**, marks it `[NEW — see Deferred]`, and never defines it. **One line
unblocks three rules**: `R-9.11` tier 3, `fallback_essence`, and the `R-9.6`/`R-9.7` cap-conversion
path. Per §8, if no answer arrives before your next dependency, **take the minimal reversible option
and record it as the owner's call.**

---

## 7. When M4 is done

1. Run a fresh review round until one produces **no blocker and no high finding**.
2. Verify the gate in-session, with **named artifacts on disk**.
3. Amend any doc the change caused — **in the same change** (§5).
4. **Stop. Do not start M5.** The coordinator probes M4's completion and dispatches M5.

**The coordinator does not accept a summary.** It will re-run the gate, read your closing round's
review document back from disk with its frozen revision matching, confirm every finding is fixed or
rejected in writing, confirm each gate condition has a named artifact, and confirm no M5 work started.
