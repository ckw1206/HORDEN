# M8.1 round — owner decisions record

The handoff names `DECISIONS-REGISTER.md` as absent (M8-REPORT §3(m)); this file is this
round's decision record per that named gap. Decisions collected by the coordinator directly
from the owner, 2026-11-05 (the owner answers are quoted verbatim where given).

## O-1 — M8.1 as a named slice + write scope

**RATIFIED "as proposed"** (owner, 2026-11-05). Write scope: `src/app/**` (mount +
`window.__horden.saved()` test API per `14` §15.5), `src/ui/**` only what the mount needs,
`tests/browser/**` (explicit cross-scope grant; M7 owns that dir today), `src/services/save/**`
ONLY if a mount gap surfaces (every edit recorded), `docs/evidence/M8.1/**`,
`artifacts/browser/**` (build outputs, not committed per `14` §15.5 retention). Commit/push
authority stays coordinator (§7.1) + owner only.

## O-2 — guest-mode persistence shape (the blocking question) — ANSWERED

Owner's first-round words (verbatim): *"guest data are only keep when it converts to an
account after it ends the session, and the rank can be keep, the rank board"*. The
coordinator asked two follow-ups to disambiguate (a save-schema-class answer may not be
inferred, AGENTS §7 "do not assume an answer"); the owner **selected** both clarifications:

1. **"Convert = keep-prompt to local profile"** — no real accounts, no server (brief §20
   intact). At run end the results step offers a "keep progress?" action that folds the run's
   account half (D1–D5 + `lastSettledRunId`) into the ONE local profile (`12` §3.2). This is
   a **sixth durable trigger, T6** — an owner-ratified amendment to `12` §8.1 (whose trigger
   list read "exactly five … and no others"); idempotent per run (R-15.4 / §11 dedupe —
   converting twice never re-credits).
2. **"Rank always persists, no convert needed"** — the guest run's rank/character-tier record
   (D8 `characters[charId]`, the `05` §17 LOCAL rank) is written at settle WITHOUT conversion.
   Everything else (Essence, unlocks, meta-upgrade levels, statistics) is discarded for an
   unconverted guest session. "The rank board" = a **personal** display of that record; the
   `05` §17.7 T-C rule stands (never framed as standing among players — a client-side global
   board would be fake functionality). The rank-board *UI* implementation belongs to the
   milestone that builds the run/results UI (M7's open UI scope); this round lands the data
   and the doc shape, and builds no player-facing screen.
3. **Discard policy (closes `OPEN-QUESTIONS.md` Q-9):** an unconverted guest session's
   non-rank data is discarded at session end; the owner accepts this against `12` §9.4's
   loss line (2026-11-05).

Consequences this decision settles: `12` §8.1 amendment (dispatched this round, task-1);
`08` §2.5.5's H1–H3 hand-off answered from `12`'s side + UI amendments (wave 2); the
`14` §15.5 M8 reload gate is driven by the **converted** path (the gate row's required
assertions — deep-equal across reload, no double-credit, one write per event — are unchanged
and satisfiable); the guest path additionally gets a rank-only-persists assertion.

## Track B — the O-list and M8 open-questions, collected 2026-11-05 (all answered)

| # | Owner's decision | Disposition vehicle |
|---|---|---|
| O-3 | `01-core-rules.md:808` "×45" is arithmetically stale — **fix the prose to ×55**, matching the doc's own cost column and the cap-10 ladder; code already implements 55, no code change. | Wave-2 doc batch (task-4) |
| REV2-02 | Quarantine read gate keeps **refuse-all** (a foreign/planted entry makes the whole list refuse, diagnostic naming the poison entry) — the built, tested, smallest option; `12` §9 states it as decided. | Wave-2 doc batch (task-4) |
| E-1 | `stagesCompleted` is **derived** (`12` §2.5/§5.4 wins; code and the golden already follow it) — amend `05` §11.2's settle-credit row to agree. Doc-only. | Wave-2 doc batch (task-4) |
| E-12.7 (returned by the `12` amendment) | **Retire the erasing clauses** (owner, 2026-11-05): the two `12` §5.4 cross-record repair rows are amended so load repair NEVER mutates the rank lane — the account-bests max row becomes log-only when a D8 entry exceeds the account best (no leak into D4; equality stated over banked entries, guest entries outside its range); the `runsCompleted ≤ totalRuns` row loses its clamp-down clause, keeping "never raise `totalRuns` from D8" and the ≥0 corruption clamps. Measured and recorded: neither rule was ever implemented in code (the validator defers both; no clamp exists in `save-service.ts`; no test pins one), so this is a pure doc amendment — the guest rank survives reload on today's code. | task-4 (h) |
| E-12.8 (returned by the `12` amendment) | `05`'s stale trigger counts (§15.2 item 3, §17.5, §18.2 req 12-4) conformed to `12` §8.1's list **by cite** — `05`'s own clauses assign the trigger list to `12`. | task-4 (i) |
| Copy ratification (08 deferred-item 14) | **C1–C5 RATIFIED as drafted** (owner, 2026-11-05): C1 `No account needed — a run is kept only if you choose "Keep progress?" at its end; your character's rank is always kept on this device` · C2 `No account needed — runs are kept only if you keep them. Rank is always kept.` · C3 `Your character's rank was kept on this device.` · C4 `Unlocks and Essence from this run are kept only if you choose Keep progress.` · C5 `Keep progress?`. The strings now bind; item 14's "awaits the owner" gate closes with a dated revision note (edit assigned to the same 08 session, sequential to task-4). *(Transcription correction, 2026-11-05, coordinator — review round 1, docs reviewer F1: this record earlier wrote C4 WITHOUT its trailing period; the drafted string, verbatim at `08` §2.5.5 :222 as registered before ratification, carries it. The owner ratified the drafted strings exactly, so the ratified C4 is the drafted one — WITH the period. `08` was and is correct; this record was the transcription slip, corrected here in place of conforming `08` to the slip.)* | 08 follow-up edit (m81-docs-12) |
| Doc-drift batch | **Approved as proposed**: F-2, F-5, §6.5 JSON-example createdAt slip, O-5, O-6, O-7, O-8/§10.2 notice copy, F-1(05) reconciliation, E-3 note (retype stays with the `core/events` owner), and the stale lines (15 validator-home note, 15 "Nine milestones" count, 14 §15.2 miscites, 14 stale self-status). | Wave-2 doc batch (task-4) |
| O-5/O-6/O-7/O-8 | Covered by the batch approval above (each was one of its enumerated items). | task-4 |
| **C6 (closure round, 2026-11-05)** | **C6 RATIFIED verbatim** (owner): `Your settings could not be read on this device, so they were reset to defaults. Your progress is unaffected.` — joins C1–C5 as binding; `08` §11.2 and item 14's UNRATIFIED claims are now stale and get the dated conform (dispatched, doc lane). Item 14 retains only the arrangement call. | 08 conform (fix round 2) |
| **T5 write-input semantics (closure round, 2026-11-05)** | Raised independently by both review-round-1 reviewers (and self-flagged by the mount worker): `settleCharacterRank` writes what validation produced, and §7.4's philosophy REPAIRS out-of-grammar input (measured: 1500→0, `runsCompleted 9`→0, silently lowering a durable value; logged; one-deep backup retains it; the lab's max-only fold cannot hit it). Owner ruling: **bless repair-and-write — code unchanged — and record it in `12` §8.1.2** (F3 log + backup as the recovery story); stricter semantics may come later at the owning owner. Smallest reversible, as §8 prefers. | 12 §8.1.2 dated line (fix round 2) |
| **`15` §11.5 playtest row (closure round, 2026-11-05)** | The observation's subject — a post-run Essence **screen** — does not exist (results/convert UI is M7's open scope, deferred further by O-2's own rulings). Owner ruling: **defer the §11.5 M8 playtest observation to the run/results-UI milestone**, recorded honestly; NOT satisfied by a dev-chrome or terminal stand-in (either would misrepresent what was observed). | Recorded here + dated note at 15 §11.5's M8 row |

Remaining owner duties for this round: §7.1 closure acceptance. (Copy: C1–C5 and now C6
are ratified and binding; the `15` §11.5 M8 playtest observation is deferred to the
run/results-UI milestone by the owner ruling recorded above — nothing else is open.)

## Coordinator's §8 minimal-reversible call (recorded, not owner-asked): dev-gated save lab

Measured fact at dispatch: `src/` contains **no player UI** (no results screen, menu, or HUD;
M7 closed PARTIAL — the `ui/sim-bridge`/`src/app/run` composition layer does not exist), so a
player-facing mount is impossible without building M7's open UI scope (§5 ceiling). Per AGENTS
§8 the coordinator took the smallest reversible option: the M8.1 mount is a **dev-gated save
lab** (the `15` §11.3 feel-harness precedent — "a lab, not a game", visibly labelled), driving
a real deterministic sim run through the real `SaveService` on real IndexedDB, with a real
clickable convert action implementing T6. No fake screen ships (§5). If the owner rejects the
dev-lab shape, the honest alternative is `complete-sim / unverified-render` again — recorded
here so the call is reversible and visible.

## Post-closure decisions (2026-11-06)

| ID | Question | Owner answer | Disposition |
|---|---|---|---|
| M8.2 | Next milestone scope — the deferral chain + M7's unwired flows point at a run/results UI milestone | **M8.2 — full run & results UI** (owner choice A, 2026-11-06): menus/HUD/level-up presentation (finishing M7's first-playable), results screen C3/C4, T6 convert prompt C5, guest notices C1/C2/C6, rank board per 05 §17.7. Gate proposal + roadmap-row draft: docs/plans/M8.2-HANDOFF.md, pending owner sign-off of the §3.1 row | Ratified as scope; the ladder row lands only at M8.2's first change, per §5's in-change rule |
| HY-1 | Hygiene batch (lint-to-green + cite sweeps; @M8 progress/settings seeding) | First "Hold part of it", then both parts held, then **"wrap up everything and push to dev" (2026-11-06)** — the wrap instruction is operative | Worker A landed Parts 1–2 (five tracked files formatted; scratch/ lint-ignored) — coordinator-gated here and committed (lint green FIRST time; 2385; browser 11; artifact aggregate d5dacc04 unchanged). Parts 3–4 + seeding never written — re-dispatched next session, task-11/task-12 carry the full briefs. The two workers were non-addressable mid-run; late reports are unverified. |
