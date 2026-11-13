# m07-stage-id verification — 2026-11-13 (this device)

Branch: fix/m07-stage-id @ a9a8acd, base origin/dev @ 34c8b48
Device: Darwin arm64

## Owed item 1: full-suite red-set diff vs base
base: 12 reds | m07: 10 reds
REMOVED (exactly the two victory arms, zero others):
  - stage-completion > stage completion at the fold > a Classic victory settle records...
  - stage-completion > stage completion in the durable record > a Classic victory settle lands...
ADDED: (none)

## Owed item 2: determinism equality vs base
base determinism reds: 7 | m07 determinism reds: 7 | diff: IDENTICAL (name-for-name)
golden produced hash on m07: 8956383929555496797n == base produced hash (sim untouched)

## Gates
typecheck exit 0; lint exit 0 (598 modules, 0 violations); build exit 0
gate file tests/save/gate/stage-completion.test.ts: 8/8

## 4 revert-check
gutting the victory clause in settle.ts -> gate file 2 failed | 6 passed; restored -> 8/8

## Browser half (possible on this device)
pnpm exec playwright test --grep "@M8" -> 3 passed (7.3s), exit 0
includes the real save-reload durable-state flow + gate control + vacuity control
=> unverified-render word DROPPED

## Review round 1 (fresh Reviewer, rev-m07) — CLOSED
Verdict: 7/7 criteria PASS. **No Blocker, no High** => round closes (AGENTS.md §2.3 step 7).
Reviewer's independent §4 probes (A: body deleted, B: mode guard removed, C: always-overwrite,
D: counter accumulated) each reddened tests => the guards are load-bearing.
Reviewer confirmed: worktree untouched, HEAD a9a8acd, scratch edits reverted.

### Adjudication of the two Mediums
M1 (settle echoes a non-grammatical firstCompletedAt from an already-completed entry):
  NOT FIXED — rejected as out of scope in writing. §2.5 says the entry is CARRIED, which is
  exactly what the code does; validate.ts is the loader's grammar gate and repairs it on next
  load. Reachable only from a profile built outside validation; no production writer produces
  such a stamp. No rule violated, no data loss. Recorded, not fixed.
M2 (firstCompletedAt now documented as having no MVP writer): NOT FIXED — documented-but-
  unreachable field, not an inconsistency; §2.5 declares it optional and §6.6/validate still
  support it. The doc already states the settle writes `completed` alone. Recorded.

### The reviewer's coverage note — adjudicated by inspection, NOT a defect
The @M8 browser spec drives `abandoned` runs and seeds `completed: false` entries only
(m8-save-reload.spec.ts:68-70, :117-120), so it does NOT exercise m07's victory write.
It DOES evidence save/reload durability (3/3 pass on this device).
Why no new browser test is added: tests/browser/p2-gate.spec.ts:29-30 states a full Classic
victory "takes about 18 real minutes in a browser, so it is proven by the headless bot gate
(tests/headless/p2-classic-victory.test.ts)". The project deliberately routes victory evidence
to headless. Adding an in-browser victory spec would contradict the repo's own evidence
strategy and cost ~18 min per run.

=> STATUS WORD for m07: complete-sim / browser-durable-flow-verified.
   The victory write specifically is headless-verified only, by project design.
