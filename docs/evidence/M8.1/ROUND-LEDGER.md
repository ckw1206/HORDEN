# M8.1 + owner-decisions round — coordinator ledger

Coordinator's running adjudication record for the post-M8 round. Owner decisions live in
`OWNER-DECISIONS.md` (same directory); this ledger records dispatches, dispositions, and
findings — every finding fixed, or rejected in writing with the quoted line and the
counter-argument (AGENTS §9). Round closes only on: M8.1 gate green + four artifacts +
playtest PNG owner-observed; suite green in this session; review round closed per §9;
§7.1 conditions re-checked.

## Governance snapshot

- Cap-2 in force: at most 2 working sessions in flight at all times this round (verified at
  every dispatch: doc-track and mount-track never exceeded two concurrent members).
- Commit/push authority: coordinator (§7.1) + owner only; zero git operations were run by any
  worker (each dispatch prohibited them; each report confirmed none).
- Deps untouched all round: `idb@8.0.4` + `fake-indexeddb@6.2.7` exact pins stand.
- Pre-existing 23 prettier reds (18 `scratch/**` + 5 other-milestone files): NOT touched by
  any worker or the coordinator, per handoff trap; eslint + depcruise green throughout
  (re-measured in-session at each report).

## Dispatches and dispositions

### Track B — owner decisions (all collected 2026-11-05)
O-1 ratified; O-2 answered + two clarifying follow-ups (guest saves only rank; convert =
"Keep progress?" → T6 into the one local profile); O-3 ×55; REV2-02 refuse-all; E-1
derived-wins; doc-drift batch approved; E-12.7 retire-the-erasing-clauses; E-12.8 conformed
by cite; copy C1–C5 ratified verbatim; C6 (settings-corruption notice) drafted UNRATIFIED,
awaits owner at 08 item 14. Full text: `OWNER-DECISIONS.md`.

### Task-1 — `12-save.md` T6/guest amendment + Q-9 close (m81-docs-12) — ACCEPTED
Coordinator verified from disk: 1304→1345 lines; trigger table = 6 rows (`^| T` count);
T6 row + §8.1.2 + §2/§2.9 lane notes + §9.4 fourth acceptable-loss bullet + §14 traceability;
Q-9 CLOSED with owner words; every §8 count agrees with the table. Escalations born here:
E-12.7, E-12.8 (both later owner-decided and closed in-task-4). Derivation flagged by the
worker — guest settle emits nothing, the converted run's only emission is its T6 commit —
ACCEPTED (coordinator confirmed the forcing: a guest settle must not move `lastSettledRunId`,
else T6 would be §11.1 no-op for every run).

### Task-3 — `08-ui-ux.md` convert-prompt UI half (m81-docs-12) — ACCEPTED
1243→1256. H1–H3 → ANSWERED pointing at 12 §8.1/§8.1.2/§9.4 + Q-9; helper-text meaning
concretised; §8.4 step 5 Keep-progress action (one-shot, current run only — 12 §8.1.2
soundness condition); rank board framed personal-per-05 §17.7, build deferred (new Deferred
item 20). Worker flags adjudicated: the three "slightly beyond the letter" edits (footnote
five-trigger fix, T1–T5 provenance fix, §8.5 Retry-row qualifier) ACCEPTED as exactly what
the one-pass duty demanded; the Q-9-DEFAULT correction ACCEPTED (disk carried (b), the text
claimed (a)); H2's split label ("answered from 12's side; open on 10's") kept — correct per
`12` §12.1 ownership rule.

### Task-4 — owner-approved doc-drift batch (m81-docs-12) — ACCEPTED
Items (a)–(j) verified item-by-item against disk (01:808 → Σ_{l=0..9}=×55 with O-3 dated
note, ID intact; 05 §11.2 derived row; 12 §5.4 both rows banked-range/log-only with the
coordinator-measured never-implemented fact recorded, E-12.7+E-12.8 CLOSED; F-2/F-5/§6.5→
1793040000000/O-5/O-7/REV2-02 refuse-all stated; 14 six F4 miscites + §15.7 conform; 15
Eleven-milestones/validator-home/O-6; 18 reconciled; 08 newline (j)). Findings ON the
coordinator's own task-letter, both RECORDED in writing: (1) the letter's "(client-security)"
parenthetical was the coordinator's slip — the grill ledger §4/§13 name
**18-milestone-review.md** (its M8 row names the artifacts; ledger :49/:297); the worker's
file choice was right. (2) The letter omitted batch-approved O-8 and F-1(05) — moved to
task-5, not silently dropped.

### Ratification edit — C1–C5 → 08 (m81-docs-12, scope-extended by coordinator) — ACCEPTED
5 RATIFIED markers; item 14 lists all five strings verbatim; zero live pending-status claims
outside void-quotes. Disclosed fifth site (item 20's stale "item 14's to ratify" on ratified
C3) APPROVED — a stale pending claim fails the copy gate and §5 honesty.

### Task-5 — F-1(05) reconcile, O-8 draft C6, §15.7 correction (m81-docs-12) — ACCEPTED
05 §16.5 note cites 12 §5.1 without restating any field set; C6 registered UNRATIFIED at 08
§11.2 + item 14 (grep-proven non-binding, true-by-construction against 12 §10.2); §15.7 same-
day self-correction carries the coordinator-measured split (M7 six-scenario flow unexecuted /
renderer capture exists on divergent path / M6 nowhere) with the worker's own sentence
tombstoned.

### Follow-up — §15.6 status-row conform — ACCEPTED, worker stood down
The live sentence "the M6/M7 rows are **not** executed" at §15.6 escaped the plain-string
tombstone grep via bold markers. Adjudicated: both rows consume one fact; two-sided
corrections land in one pass (the standing T-class lesson). The conform landed as one dated
in-cell clause pointing at §15.7's note (verified on disk at :826, wc 1026→1026, prettier
clean). m81-docs-12 stood down: task-4 (a)–(j), the C1–C5 ratification edit (with the
adjudicated item-20 site), task-5, and this pointer — all accepted; board tasks 3/4/5
completed. Open from their track: C6 awaits owner ratification at 08 item 14.

Doc track CLOSED 2026-11-05 (tasks 1, 3, 4, 5 + ratification edit + §15.6 conform — every
report verified against disk by the coordinator before acceptance).

## Coordinator measurements this round (read-only, for the record)
- `wc -l` baselines and post-states of all touched docs (recorded per task above).
- E-12.7 adjudication evidence: `src/services/save/validate.ts` defers both cross-record
  §5.4 rows to the loader (comments name them); `save-service.ts` contains no implementing
  clamp (its runsCompleted sites = settle credit + equality predicate); no test pins either
  invariant — the doc rows prescribed a repair nobody built.
- §15.6 grep-escape: `grep -c "M6/M7 rows are not executed"` = 1 (the §15.7 void-quote only)
  while §15.6 :826 survives with bold markers — basis of the conform dispatch.
- M2 evidence-PNG churn (`docs/evidence/M2/*.png` modified) observed once in `git status`;
  no worker claimed it; it is harness-output churn from a browser run. COMMIT HYGIENE:
  restore before the M8.1 commit (out of scope; do not sweep up).

## Track A — mount (m81-mount) — IN FLIGHT
Task-2: dev-gated save lab (`src/app/dev/save-lab*.ts`) + `window.__horden.saved()` +
`tests/browser/m8-save-reload.spec.ts` (@M8) + four `artifacts/browser/M8-*` artifacts +
`docs/evidence/M8.1/MOUNT-RUN.md`. Steering sent mid-flight after task-1 landed: (1) §8.1.2
is the landing contract; (2) the cross-record §5.4 clamps are unimplemented (measured) — the
guest-rank-persistence assertions state today's truth, no test may pin a clamp; (3) gate
priority = the converted-path reload gate per 14 §15.5 verbatim. Save-module gap edits
(`src/services/save/index.ts`, `save-service.ts` show modified) — every edit must arrive
individually recorded per dispatch; scrutinize at report.

## ROUND PAUSED BY OWNER ORDER — 2026-11-05 ~19:00 MST (safe point taken)

**Owner instruction:** "pls pause at a safe point." Pause executed as follows — nothing was
interrupted mid-write:

- Doc track was already CLOSED and verified (above) at pause time — no doc work in flight.
- Pause order sent to the only working session (`m81-mount`): finish only its atomic
  operation, write a 'WIP STATE AT PAUSE' section (or message it), stand down. No git, no
  new cycles.
- `/tmp` snapshot per the established break-run restore method (tree is largely untracked —
  git cannot save it): `/tmp/horden-m81-pause-<ts>/horden-m81-state.tar` (path recorded in
  `/tmp/horden-m81-pause-latest`; 975 files / 15 MB, covering `src tests docs artifacts
  scratch` + configs; `node_modules/.git/dist` excluded — deps are the exact-pinned
  `pnpm install` away). Taken 18:59 MST; refresh once the mount worker's WIP section lands.
- **Nothing committed or pushed; nothing may be while paused.** Uncommitted round state:
  7 design docs + OPEN-QUESTIONS modified; `src/app/dev/save-lab*` ×3 +
  `tests/browser/m8-save-reload.spec.ts` new; `src/app/dev/index.ts`, `src/app/main.tsx`,
  `src/services/save/index.ts`, `src/services/save/save-service.ts` modified (save-module
  edits = gap-list pending worker's record); `docs/evidence/M8.1/` new; M8 browser artifacts
  on disk (build outputs, never committed); M2 evidence PNGs churned by a harness run —
  restore or exclude at commit time.

**Resume checklist (for the next session, on the owner's word):**
1. `list_agents` + read `docs/evidence/M8.1/MOUNT-RUN.md` WIP section; re-take the /tmp
   snapshot if any further writes happened after 18:59.
2. Have a worker (fresh or the same session) finish task-2 per its board text: complete the
   @M8 gate run to green, produce/verify the four named artifacts, evidence body, and the
   recorded save-module gap-edit list.
3. Coordinator in-session verification: `pnpm run test:browser -- --grep "@M8"` green; full
   suite green (baseline 2359 passed / 4 skipped); artifacts read back from disk; lint shape
   = known 23 reds + eslint/depcruise clean.
4. Review batch on the frozen revision (fresh sessions, narrow slices, cap-2, both-halves
   adjudication) — slices: spec assertions + double-credit control; save-module gap edits;
   lab mount + layering; docs amendments (12/08 batch); then §9 close.
5. Owner round-items: C6 ratification (08 item 14); `15` §11.5 playtest observation on
   `artifacts/playtest/M8-results.png`; §7.1 closure acceptance → then commit+push (restore
   the churned M2 PNGs; scoped commit; `dev` only).
6. Layout/visual-weight arrangement remains open at 08 item 14 (not this round's).

## RESUMED 2026-11-05 19:34 MST — owner: "continue working, wake up the subagents"

- Pause verified safe on resume (all read-only): `MOUNT-RUN.md` = **222 lines** (the worker
  had self-corrected an unmeasured "221" — the correction was recorded, and the true figure
  measured; exemplary §6 conduct). Artifacts on disk confirmed: all four named —
  `M8-before-reload.png` 104558, `M8-after-reload.png` 47888, `M8-saved-before.json` 2931,
  **`M8-saved-after.json` 2205** (the coordinator's earlier "not observed" predated the
  worker's rename of its own mis-named write — accepted correction) + `M8-control-flat-canvas.png`
  4258 (§15.4 control). /tmp snapshot refreshed (v2, 975 entries).
- Mount self-report at stand-down (treated as self-report; verification at its final report):
  @M8 spec green 3/3 file-scoped; save suite 525; architecture 64; dev suite 30; full suite
  2377/4; typecheck + eslint + depcruise clean. Gap edits = exactly 2, one file pair
  (`settleCharacterRank` + header note). NOT yet run: whole browser suite post-M8, `build`.
- Coordinator adjudication of the worker's returns:
  - **Headline (§8.1.2 "rides today's T1-D8-portion write path" vs measured absence of any
    characters-only write path): ACCEPTED as a real doc-vs-code divergence** (§5). The code
    gap was filled by the sanctioned gap edit (`settleCharacterRank`, reusing §8.3's existing
    tail-serializer + rotation writer — no new queue, no new trigger). Doc correction to 12
    §8.1.x dispatched (task-6); the worker's dated header note in `save-service.ts` stays.
  - Guest→convert writes `characters` before `profile` (§6.9.2 inversion): recorded as
    O-2-forced sequencing between temporally-separate triggers; no in-settle ordering was
    inverted. Reviewer slice will re-check against §6.9.2's actual words.
  - D8 has no dedupe key (§6.9.3 territory): lab never re-fires a guest settle; measured
    zero characters transactions on post-reload re-drive. Recorded; reviewer's attention.
  - Only `saved()` (+ lab-only `writes()`) ships of 14 §8's five `__horden` members:
    correct under §5 no-fake-functionality — the rest land with the real app mount.
  - F-7 (`RunResult` carries no creature id; lab names `emberling`): lab-only necessity;
    the real flow learns the id at selection. Recorded, no action this round.
  - `tier`/`runsCompleted` carried-not-folded (E-12.1): correct — no rulebook row licenses
    a count fold; real rank-folding belongs to the rank ladder's owning milestone.
  - Essence exercised only as zero-delta (empty lab registry): accepted lab limitation,
    must appear verbatim in the evidence body's honest-status sentence; the double-credit
    control's discriminating arm is the account lane (totalRuns/lastSettledRunId/tx journal).
- **Scope extension granted (recorded):** the resumed mount may ADD one new headless test
  file under `tests/save/**` evidencing `settleCharacterRank` (the gap edit must not ship
  evidenced only by the browser gate — §4/§6); zero edits to existing files; recorded in its
  report; disclosed to the owner at closure. Rationale: extends the O-1 gap-edit clause's
  duty (a recorded edit carries its verification) without touching ratified behavior scope.

### Task-6 — 12 §8.1.x doc-vs-code reconcile (m81-docs-12) — ACCEPTED, one conform follow-up
Both reconcile notes verified verbatim from disk (§8.1.2 clause 1 + §8.1.1's same-day second
note; split stated as trigger-list-true / code-surface-false; `settleCharacterRank` facts
attributed to the mount session as recorded). Worker's disclosed micro-incident (JSON-escape
backslash, self-caught by re-read, single measured replacement) accepted. Worker's clean-site
checks (§8.1 T5 cell, case-table rows, §5.5, §6.9) spot-verified.
**Finding ON THE WORKER, found by coordinator sweep and returned in writing:** H-12.d hand-off
row (:1352) carried "…is §8.1.1's T5-alone case, not a new mechanism." as LIVE text — the
row's phrasing dropped the demonstrative ("This is"), so the worker's tombstone grep passed it
while the claim survived. One-line conform dispatched ('not a new trigger — §8.1.2's dated
reconcile note states the trigger-list/code-surface split'). Same grep-escape class as §15.6;
the round's lesson reinforced: survivor-proofs must vary the pattern they grep for, not grep
the exact string they voided (AGENTS §6 — an enumeration that cannot find the near-miss is
not evidence).

**Conform addendum ACCEPTED** (verified from disk): :1352 now reads '…T5-alone case, not a
new trigger — §8.1.2's dated reconcile note states the trigger-list/code-surface split (the
service entry the mount added is new; the mechanism it rides is not).' — new phrase
grep-count 1; final battery: surviving "not a new mechanism" hits are only the pre-existing
unrelated §6.6 content-migration sentence (:301) and the dated void-quote (:942); wc
1351→1351; prettier clean. Worker took the lesson in writing (tombstone the SHARED tail of a
claim, not the demonstrative head). **DOC TRACK CLOSED**: tasks 3/4/5/6 + ratification edit
+ two adjudicated addenda, all accepted; C6 open at 08 item 14 awaiting owner ratification.
Only task-2 (mount) in flight.

### Task-2 — mount + @M8 spec + gap edits + headless port test + artifacts (m81-mount) — ACCEPTED (coordinator-verified), review pending
Worker self-corrected two mis-stated per-page counters in its completion report BEFORE
acceptance (refused arm `{attempted:1, banked:0, alreadySettled:1}` @spec:735-738; credit arm
`{attempted:2, banked:1, alreadySettled:1}` + `RunResultCommitted 1` @spec:776-779; per-page vs
durable gap itself part of the evidence). Correction verified by the coordinator directly in
the spec source and §12 control 4 — accepted; §4's pause record already held the right figures.
Coordinator in-session verification (all independent of the worker's runs):
- `pnpm run test:browser` → **11 passed (26.6s)** incl. all three @M8 tests; full `pnpm run
  test` → **2384 passed | 4 skipped** exit 0; `vitest run tests/save src/app/dev
  tests/architecture` → 626 passed; typecheck clean; depcruise clean (323 modules/1266 deps).
- `wc -l` all nine files match the report exactly (207/722/271/100/109/1990/44/938/398; MOUNT-RUN 670).
- Artifacts read back independently: PIL decode of M8-before-reload 626 colours / 612,479
  non-background px; M8-after-reload 607 / 395,796; the flat control 1 / 0 — non-triviality
  and vacuity-control values match the spec's own assertions; the two saved() snapshots'
  **nested `saved` documents are deep-equal across the reload** (characters equal, profile
  field-diffs = []), which is 14 §15.5's M8 row demand verified field-for-field by the
  coordinator's own script, not only asserted by the spec.
- Gap diff: +188/−6 across the 4 recorded files — matches the 5-change gap list; zero edits
  for T6 confirmed by diff (settleRun untouched).
- Build measured for the first time: `pnpm run build` exit 0, and the emitted bundle greps 0
  hits for save-lab/__horden/Keep progress/settleCharacterRank/saved — D-11 dead-strip proven
  on the artifact.
- Two findings FROM THE WORKER, recorded: (a) its first-draft assertion on wrong-typed-field
  rejection was wrong (validation REPAIRS per §7.4; premise corrected to the rulebook, red
  kept in §9.1); (b) port-contract fact for review: `settleCharacterRank` writes what
  validation produced — out-of-grammar input is DEFAULTED not rejected (measured
  out-of-grammar-defaulted 1500→0, runsCompleted 9→0 pinned arm-5); whether the port should
  reject instead is a §7.4-class owner call — escalated, see Open Items.
Harness PNG churn from runs (M2/M7/M0-canvas, same sizes moved mtimes) left on disk per
order; byte-identity NOT claimed. Review batch dispatched against this frozen revision.

### Review round 1 (M8.1) — batch against the frozen revision, cap-2
Frozen revision = the uncommitted tree as measured above; HEAD baselines + `code.diff`
snapshotted to `/tmp/horden-m81-frozen/` before dispatch (no reviewer can be raced by a
worker — both authoring sessions stood down; no writer is active on any reviewed file).
- Reviewer 1 (subagent, fresh, author-blind): CODE slice — diff + 4 new files; rules §3
  layering/deep-imports, §4 determinism + test-vacuity, §5 no-fake-functionality, 12 §8.1
  T5/§8.1.2, §8.3 single writer, §9.2 rotation, §11 dedupe; 5 numbered acceptance criteria.
  Prohibitions: no edits, no git, no browser lane (owned by reviewer 2 — port contention =
  false red), writes only in /tmp.
- Reviewer 2 (subagent, fresh, author-blind): SPEC slice — m8-save-reload.spec.ts + the five
  artifacts vs 14 §15.5's M8-row words verbatim + §15.4 + §6 two-halves + the M0
  control-variable lesson; 5 numbered acceptance criteria (every row clause asserted;
  field-for-field reload equality; double-credit two-directionality with non-coinciding
  expected values; vacuity controls genuinely fail; artifact names/non-triviality).
  Sole browser-lane owner this batch.
- Queued (slot frees with either verdict): Reviewer 3 — DOCS/EVIDENCE slice (12/08/05/01/14/
  15/18 amendments vs the OWNER-DECISIONS.md record; tombstone integrity incl. the two
  grep-escape classes found this round; MOUNT-RUN §13 honest-status wording).
Both reviewers owe: verdict per criterion with cited evidence + ≥1 finding, or a legal null
naming what they checked with command+output. Adjudication: both halves per AGENTS §6/§2;
rejections in writing; fix rounds to fresh workers.

### Reviewer 1 (CODE slice) — returned: 5/5 criteria PASS, 4 findings. Adjudicated by the
coordinator against source (own sed/grep of the cited lines, agreeing with the reviewer):
- **F1 MEDIUM — ACCEPTED (fix).** Verified: `setBusy` (:432-441) gates both convert and
  re-deliver on `driven === null` only; both call the same `convert()`; the re-deliver title
  asserts "R-15.4/§11.1 must make it a no-op". First-clicked, re-deliver IS the first
  delivery — it banks under a no-op caption. Both halves confirmed (label line + false-
  control consequence); §5 label-vs-behavior, and this is the double-credit instrument.
  Fix: enable re-deliver only after `converts.attempted > 0`.
- **F2 LOW — ACCEPTED (fix).** Verified: arm 7's spy (`installWriteSpy` :360) is last read
  pre-replay (:388 `putsTo("characters")`); post-replay assertions cover return + emissions
  only. The reviewer's mitigation also verified — the zero-write property IS pinned
  pre-existing (settle.test.ts re-delivery `putsTo("profile")===0`), so over-claim, not
  coverage hole. Fix: post-replay spy-delta assert so the arm carries its own claim.
- **F3 LOW — ACCEPTED (fix).** Verified: `getCharacter` catch → `storeError:true`
  (:1176-1184 area), `settleCharacterRank` reads only `current.doc`, never `current.load`;
  default-equal input + unreachable store ⇒ "unchanged" claims disk content never read.
  Fix: honor `current.load.storeError` (propagate or a distinct honest reason — no write).
- **F4 LOW — ESCALATED TO OWNER, no code fix.** Independently confirms the worker's
  self-flagged §7.4-class question (port writes validation-REPAIRED input; mis-sent field
  silently lowers a durable value; test pins runsCompleted 9→0; lab's max-only fold cannot
  hit it). Design-silent for T5 ⇒ AGENTS §8 owner call, batched with C6 at the closure ask:
  (a) doc blesses repaired-input writes at T5, or (b) refuse-lowerer/best-merge at the
  owning owner. Round does not ship on top of a silent standing behavior either way — the
  escalation itself stands until answered; lab-side exposure measured zero.
Fix round (F1+F2+F3) = task-7, held until reviewer 2 returns so nobody edits under a
reviewer's frozen revision; fresh worker, not the author.

### Reviewer 2 (SPEC slice) — returned: 5/5 criteria MET, 9 findings (R2-F1..F8 + F9
observation). Coordinator adjudication of each, against source:
- **R2-F1 HIGH — ACCEPTED (fix; round cannot close on it).** Verified the whole vacuity
  chain: spec:572-574 pins the convert's diff to `PROFILE_FOLD_FIELDS` (statistics lane +
  lastSettledRunId only); `defaults.ts:58/:65` give essenceBalance 0 / [STARTER_CREATURE_ID]
  / levels all-0 — so at the before-reload capture, 3 of 14 §15.5's four named groups carry
  values where correct == buggy: a load defect dropping-and-redefaulting them (the §7.4
  repair shape) deep-equals and passes. Fix = seed a legal NON-DEFAULT durable profile
  fixture in page context before boot (test fixture, not a product API), values chosen to
  pass validate.ts grammars unchanged, statistics kept all-zero so the account-lane
  double-credit expectations hold untouched; plus per-group != -default asserts and §6
  disclosure of any group that must stay vacuous.
- **R2-F2 MEDIUM — ACCEPTED.** Verified: both artifacts are `fullPage` captures (:610/:690),
  thresholds >5,000/>3 on the whole page, and the lab's own button CSS
  (save-lab.ts:391-394 `#1a2233`/`#4b5a7a`) alone measures ~30,626 px per the reviewer's
  histogram; the flat control is `locator("canvas")`-scoped (:929) — a different capture
  kind, the exact §6 control-variable trap. Fix: assert on the canvas region; align the
  control's claim.
- **R2-F3 MEDIUM — ACCEPTED.** Verified by grep: the only console.error/pageerror mentions
  in tests/browser are collector definitions + prose; nothing injects an error anywhere, so
  the row's zero-console-errors clause has never been shown able to fail, and collector
  survival across page.reload() is unproven. Fix: inject both error kinds in the vacuity
  control + post-reload liveness probe.
- **R2-F4 MEDIUM — ACCEPTED.** Verified: readwriteTxStarted is asserted only ===0;
  committedTx/puts spot-checked on two named keys; aborted/adds/deletes/failures never
  asserted (declaration-only instrument fields). Fix: whole-instrument map asserts per event.
- **R2-F5/F6/F7/F8 LOW — ACCEPTED as fixes** (hardcoded deepEqualsRecorded:true before the
  on-disk compare; journal comment vs seven-name-allowlist drift; characterIds tautology;
  §15.4 in-suite simulation → MOUNT-RUN dated note).
- **R2-F9 OBSERVATION — recorded, no action**: the fifth artifact is §15.4-justified but
  unnamed in the row; T2/T3 triggers un-driven is scope-of-evidence, within the row's letter.
- Reviewer's own rejected candidates noted (guard-is-in-the-lab, seed-as-runId) — both
  rejected by the reviewer with resolved citations; coordinator spot-checked the guard
  (save-lab.ts convert calls `service.settleRun` and reads the service's return).
- Reproducibility evidence from the reviewer's own re-run: all five artifact SHA-256s
  byte-identical after a fresh suite run; `--grep "@M8" --list` = exactly 3 tests.
Fix lanes disjoint: task-7 = src save-service + dev lab + tests/save; task-8 = spec +
MOUNT-RUN notes. R1 fixer released (fresh session); task-8 fixer queues for the next slot;
docs reviewer still in flight (cap-2 respected at all times).

### Reviewer 3 (DOCS/EVIDENCE slice) — returned: 6 PASS + 1 FAIL, 7 findings (F1–F7).
Coordinator adjudication:
- **F1 HIGH — ACCEPTED, fixed in the coordinator's own record, not in `08`.** C4's ratified
  string carries the trailing period: the drafted string (08 §2.5.5 :222, registered
  pre-ratification) has it; the owner ratified the drafted strings exactly, so 08 was right
  and this round's decision record had a transcription slip. OWNER-DECISIONS.md corrected in
  place with a dated note quoting the reviewer's finding. (Reviewer's suggested direction was
  the reverse; both halves of its observation were true — the mismatch was real, the fix
  direction adjudicated against the ratification chain.)
- **F2 HIGH — ACCEPTED (fix round 2, doc lane).** Four 2026-11-05-dated 'no M8-named
  artifacts (measured)' claims (14 ×3, 18 ×1) rotted the same day the mount produced the
  artifacts (coordinator-measured: all five on disk, MOUNT-RUN §9). Conforming notes at all
  four sites; historical measurements preserved, closure framing untouched. This is the
  same-day-rot class §6 polices — logged as a round lesson: measurements written into docs
  with the SAME date as a still-running mount were inevitable rot-bait; future rounds should
  date-scope measurements to a phase, not a day that a running round can outlive.
- **F3 MEDIUM — ACCEPTED:** 'no repair ANYWHERE in §5.4 mutates a D8 field' generalized the
  owner's ROW-scoped ruling into a table-wide absolute contradicted by the ≥0 clamp row in
  the same table; re-scoped to cross-record repairs per E-12.7's actual words.
- **F4/F5/F6 LOW — ACCEPTED:** 12 §2.9.1 T1-only cite → T1-or-T5-alone; 05 req 12-2's
  field-set 'ceiling' → by-cite conform (the consumer-not-conformed tail of the F-1 class);
  15 :144's lost 'in §3.1' scope restored.
- **F7 — ADJUDICATED, not reflex-fixed, then overtaken:** at writing time item 14 did hold
  pending copy (C6) — ambiguous, not false. The owner then ratified C6 in the closure round,
  which makes the sentence stale for a NEW reason; a dated conform lands with the C6 edit.
- Reviewer's legal nulls (same-day void-quotes unverifiable vs HEAD, grill-ledger cite out of
  inputs, deeper §5.4 code claims via corroborations) accepted as honest scope statements.

### Closure-round owner answers (2026-11-05 ~21:45 MST, coordinator ask)
1. **C6 RATIFIED verbatim** → lands as the 08 §11.2/item-14 ratification edit (task-9).
2. **T5 write-input semantics: bless repair-and-write, code unchanged**, dated line at
   12 §8.1.2 (recovery = repair log + one-deep backup; stricter semantics = later owner call
   at the owning owner). Closes the worker's §7.4 escalation AND reviewer 1's F4.
3. **15 §11.5 playtest observation DEFERRED to the run/results-UI milestone** — honest: the
   post-run Essence screen does not exist (M7 open scope, O-2 deferrals); no dev-chrome or
   terminal stand-in (either would misrepresent what was observed). Dated note at the row.
   Remaining owner duty after this: §7.1 closure acceptance ONLY.

### R1 fixer (task-7) — ACCEPTED (coordinator-verified from disk)
save-lab.ts 722→752 (re-deliver gated on driven AND converts.attempted>0, three truthful
titles — 'Convert once first — this control fires AFTER a real delivery'),
character-rank.test.ts 398→411 (arm 7 now measures its own zero-write claim:
`spy.order().slice(putsBeforeReplay)` toStrictEqual [] post-drain; non-vacuous by
construction), save-service.ts 1990→2030 (**type change:** CharacterRankWrite union +
`reason: "store-unavailable"` arm before the equality check — no write, no unchanged-claim
over unread bytes; barrel coherent by name re-export; lab consumer typechecks). Worker
self-disclosed a deleted tautological assertion before any gate ran (recorded, praised).
Known gap disclosed: no dedicated store-unavailable test (532 pinned by dispatch) — folded
into review round 2's checklist.

### Fix round 2 (spec lane, task-8) — IN FLIGHT (fresh session; R2-F1..F8 per task text).
### Fix round 2 (doc lane, task-9) — ACCEPTED (coordinator-verified from disk)
All six files verified: wc figures exact (12 1351→1353, others line-local); four
same-day-rot artifact claims conformed with dated notes citing MOUNT-RUN §9/§4 (originals
preserved); §5.4 count row re-scoped to 'no **cross-record** repair…' with the ≥0 clamps
named as the only sanctioned D8 mutations; §2.9 → '(§8.1's T1, or its T5-alone case on guest
runs, §8.1.2)'; req 12-2 conformed by cite mirroring 12-4; 15 §3's 'eight table rows **in
§3.1**' scope restored; C6 RATIFIED at both 08 sites (byte-identical string vs the decision
record, remaining UNRATIFIED only inside void-quotes); item 13's 'pending copy' conformed;
12 §8.1.2 carries the dated owner-bless paragraph; 15 §11.5 M8 row carries the dated
deferral note; both C4 sites keep the ratified period (the slip lived in my decision record
— corrected there, per F1's adjudication). Worker flagged its own out-of-scope residual —
05 §19 hand-over line ('holds two fields (§16.5); it is written only at T1 (12-4)'):
coordinator checked it, BOTH halves stale (count-restatement class + the O-2 T5-alone case);
dispatched as a one-line fresh-session conform (last doc edit of the round), sweep included.
**§19 addendum ACCEPTED** (verified from disk: cited-not-restated field set + T5-alone/O-2
cite, three surviving clauses byte-identical, both void-quotes dated, wc 1347→1347,
prettier clean, sweep classified every survivor as voided/unrelated/other-document).
Doc lane of the round is now fully conformed.
### Task-10 (store-unavailable test arm, 532→533) — ACCEPTED (see above; my own runs).
### Spec fix round 3 (M1+L1–L5) — ACCEPTED (coordinator-verified from disk)
wc exact (spec 1941, MOUNT-RUN 1110 — FIX ROUND 3 appendix at :1035; validate.ts 1153,
idb.ts 147 comment-only). Header now names progress/achievements/settings (§27's claim now
true); L1 truth in all three places (seed moves creaturesUnlocked 2 vs fresh 1 AND the fold
moves it again); L2 comment corrected after reading the null-notice lines; L3 converted to
section anchors — ZERO live 12-save.md line-cites in the spec (measured count 0), runtime
rule:-strings refused as asserted data (correct), two dispatch section-labels corrected via
the escape clause against the doc's real headings (§3.2 not §2.1; §5.4 rows not §5.1 — both
verified by me); L4 terminal bound before assertNoErrors, passed clean — no product
write-path surprise on trailing reads; L5 claim scoped with the quoted inversion.
### FINAL COORDINATOR GATES (in-session, 2026-11-06 ~00:05 MST) — §7.1 conditions 1–3, 5
- Full vitest: **2385 passed | 4 skipped (2389)**, exit 0.
- Browser suite ×2 in-session: **11 passed** each; sha256 aggregate of all seven M8
  artifacts IDENTICAL across runs (d5dacc04… == d5dacc04…) → the reproducibility claim
  verified by the coordinator, not just the workers.
- typecheck exit 0; depcruise clean (323 modules / 1266 deps).
- HEAD 7bca8cd on dev; round lives uncommitted in the tree as designed until §7.1.
### Delta review of fix rounds 2–3 — DISPATCHED (fresh session f6348046; 11 criteria incl.
grep-the-quoted-fragment survival checks, rule:-string untouched count, terminal-bound map
parity, 3×@M8 test count, and a new-breakage hunt on every replacement sentence).
### Closure pending: (1) delta-review verdict + dispositions; (2) owner §7.1 acceptance —
the ONLY owner duty left; (3) scoped commit (source + docs + spec; EXCLUDE scratch/**,
artifacts/**, churned M2/M7/M0 PNG mtimes) + push dev. C4/C6 ratified strings in-file;
§11.5 observation DEFERRED per owner (recorded); playtest PNG stands deferred.
### Task-10 — ACCEPTED (coordinator-verified: 679 wc, installReadFault at :141, my own
`vitest run tests/save` → 533 passed). Worker report highlights recorded: fault-idiom survey
rejected 3 existing levers with reasons (hostile-indexedDB kills writes too; connection close
inert vs runTx's per-call connections; corrupt bytes → F2/F6, never storeError); chosen
lever = one-store `get` raise inside the tx body, fault proven live (rejects, not undefined;
writes still commit; reversible); FOUR directions incl. the exact confusion pair (failed
read + default-equal input ⇒ store-unavailable NOT unchanged; same bytes healthy ⇒
unchanged); vacuity MEASURED with two /tmp mutants (arm deleted → red; forced-true → red on
the legal-input direction). Honest disclosure: first draft failed typecheck, fixed with the
file's narrowing idiom. 15.7-class lesson: this is what a both-directions pin looks like.
### Review round 2 (doc-lane) — DISPATCHED (fresh session b6d88b15; inputs: docs-r2.diff +
decision record + disk; 7 criteria incl. rot-claim conform sweep, §5.4 revision-note
adjudication, C6 byte-match, bless-line truth, §3 row-count consistency, no-regression).
### Spec-lane fixer — measured progress on disk (self-report pending): spec 938→1912;
artifacts regenerated 22:51 — coordinator peek: seeded profile REAL in both snapshots
(essence 250, unlocks [emberling, m8-fixture-second-creature] — the grammar accepted the
second id, levels [3,2,1], statistics all-zero as designed), nested saved deep-equal True;
canvas-region captures now exist alongside fullPage artifacts. Awaiting its report + review.
### Spec-lane fix round 2 (task-8) — ACCEPTED (coordinator-verified from disk)
Spec 938→1912, MOUNT-RUN 670→1023 (append-only §20–§27). All eight findings landed: F1
seeded fixture through the REAL envelope mechanism (constructEnvelope + fnv1a64 over
canonicalPayload; versions read at runtime), per-group exact-value AND not-default asserts,
header + §20 disclosure table (four named groups now discriminate; progress/achievements/
settings disclosed-still-vacuous — R2-F1 never asked for them; recorded as a named follow-up,
not hidden); falsification probe measured (deleted groups → boot repaired + values default →
the expected values CANNOT coincide with the buggy read — the §6 control-variable lesson
applied by the fixer). F2 same-capture-kind region thresholds, named constants, fullPage
tied (⊇ region), measured lab side 374,879/626 → 158,196/606 vs control 0/1; honest caveat
ACCEPTED by coordinator: region pixels are the lab's painted surface inside the canvas box —
the control earns 'mounted lab, not blank document' (§15.4's actual requirement), the
persistence claim stays the JSON deep-equal + journal; §15.5's artifacts are 'evidence for a
human, not a test oracle' (14:944). F3 collector self-test + post-reload survival measured.
F4 whole-instrument exact bounds at all 7 points, no assertion removed. F5–F8 as directed.
Coordinator in-session gates: full `pnpm run test` → **2385 passed | 4 skipped** (532→533
tests/save + fixer-internal changes; the +1 is task-10's arm); `pnpm run test:browser` →
**11 passed**; ALL SEVEN artifact sha256s byte-identical to the fixer's table (incl. two new
canvas artifacts); typecheck exit 0; depcruise exit 0 (323/1266). Fixer-reported 'two
pre-existing TS6133s in character-rank.test.ts' measured ABSENT on the frozen revision
(exit 0) — a mid-edit sequencing artifact of concurrent fixers, observation recorded, no
action. Frozen for round-2 review: sha 71041a45… (r2.HASHES), baseline .HEAD retained.
### Review round 2 (spec-lane) — DISPATCHED (fresh session ba7698f8; 7 criteria: per-finding
closure both-halves, fixture legality re-verified against validate.ts by the reviewer,
new-vacuity hunt naming the bug each load-bearing assert would catch, disclosure truth).
**Coordinator error recorded (§6, own-goal):** the dispatch named a baseline path
(m8-save-reload.spec.ts.HEAD) that does not exist — the spec was git-UNTRACKED at round-1
freeze, so `git diff` shows nothing for it and no .HEAD was ever snapshotted (spec-r2.diff
is 0 lines for the same reason). Mitigation sent-in-brief: every round-1 finding quotes its
pre-fix condition verbatim, so the reviewer greps each quoted fragment against the current
frozen file (any survival as a live assertion = finding) and byte-level baseline diff is a
declared could-not-verify. Lesson for closure notes: untracked-but-under-review files must
be `cp`-snapshotted explicitly at freeze time — `git diff` is blind to them.
### Review round 2 (spec-lane) — RETURNED: NO blocker, NO high → round-closing per §9.
All eight round-1 findings verified CLOSED on both halves, independently (the reviewer
re-checked the fixture grammar against validate.ts clause-by-clause, decoded the PNGs itself
— control region 1 colour/0 px same-kind same-bbox, lab sides match §21's table exactly —
re-ran the artifact file-vs-file comparison, recovered the 938-line baseline itself from the
pause tar after flagging my snapshot gap, and named the concrete bug each of three
load-bearing asserts reddens). New-vacuity hunt: the `.not`-halves are entailed by adjacent
exact-value asserts (documentation value; the pair fires) — accepted, no change. Findings
1 MEDIUM + 6 LOW, coordinator dispositions (each verified against disk first):
- M1 MED ACCEPTED — MOUNT-RUN §27 claims progress/achievements/settings are 'named in the
  spec header'; they are not (header says only 'Nothing else §15.5 names is left vacuous').
  One-sentence header edit naming the three; §20's table already has the wording.
- L1 ACCEPTED (×3 wording): 'fixture does not move statistics' is false — creaturesUnlocked
  2 seeded vs 1 default; re-word to 'moves off default via seed AND via the fold'.
- L2 ACCEPTED (comment): notices cannot see repaired/F1-fresh (notice null) — comment now
  credits boot-class as the real guard, notices as belt-and-braces.
- L3 ACCEPTED (cites): five 12-save.md line-cites in the spec + stale ones in validate.ts/
  idb.ts drifted +4 when the doc grew — converted to section anchors (house rule: no
  positional cites), which makes the drift class structurally impossible.
- L4 ACCEPTED: terminal journal bound added before assertNoErrors (F6-fresh read-path write
  is real — save-service.ts:1297); expectation unchanged — if the product reddens it, STOP.
- L5 ACCEPTED (scope): 'nothing was removed' scoped to admit the one boot-class inversion.
- L6 REJECTED IN WRITING: the fullPage⊇region tie asserts are entailed by construction;
  the spec/doc never claims them as independent coverage — the coverage claim lives on the
  region threshold + flat control, which stand. No change; observation logged.
Fix round 3 dispatched (fresh session 738adca3): spec header/comments + ONE assertion group
(L4) + comment-only cite conversions in validate.ts/idb.ts + MOUNT-RUN §28. Test counts
must NOT move (3 browser / 11 full / 533 save). Sole browser runner; sha-stability ×2.
### Review round 2 (doc-lane) — RETURNED: all seven AC PASS, no blocker/no high → closed.
Independently verified by the reviewer: C6 byte-identity (od -c/uniq -c across both 08 sites
+ record), bless-line vs OWNER-DECISIONS element-for-element + example matches the MEASURED
MOUNT-RUN F3 line (bestRunScore 1500→0), §3 table = 10 rows / §3.1 = 8 rows / 11 milestones
with §11.1's quoted sentence verbatim, M6/M7 split re-verified true on disk today (no M6
artifacts, M7 renderer captures present), sweep found no other LIVE absence claim (the two
remaining hits are dated frozen-state records, cleared with evidence), prettier 6/6.
AC2's flagged revision-note phrase adjudicated ROW-SCOPED-not-live by the reviewer's own
four-part argument (note's scope sentence, subject, its (b) half forecloses the wide
reading, mirrors the owner's own sentence) — coordinator concurs: no change. Findings:
- F3 MED ACCEPTED — '15:1910' accepted-cell still reads 'single observation: **owner-
  accepted.**' beside a note saying the owner DEFERRED it (coordinator verified the fragment
  on disk). Void/re-anchor to DEFERRED per the ruling; machine-verified half untouched.
  (Why MED not HIGH: same-cell note + column is modality — reviewer's own weighing, accepted.)
- F1/F2 LOW ACCEPTED — 14:977 mis-pointed '§15.6's status row' (§15.6 has no rows; it is
  §14's — verified) and the M2–M5 capture-presence read (artifacts/playtest/ holds M2-*/M4-*
  ONLY — verified by me); regime named precisely, captures-on-disk scoped to M2/M4.
- F4 LOW ACCEPTED (carried, pre-existing) — 08 item 15's `01-core-rules.md:687` positional
  cite points at a blank line; R-14.5 measured at 01:751 → section anchor.
- F5 LOW ACCEPTED — 'only sanctioned D8 mutations' narrowed to VALUE-mutations of valid
  records (the :559 key-drop row removes records — verified adjacent).
- OBS recorded (no edit requested): 14:946's dated 2026-10-30 note cross-locates 15's M7 row
  'five' vs today's 'six' — a dated note's own locator rotted; for 14's next owner.
Doc fix round 3 dispatched (fresh session e5321ea4): the five edits above, docs-only.
**Doc fix round 3 ACCEPTED** (coordinator-verified from disk): 15:1910 'owner-accepted' now
appears exactly once in the row, inside the dated void-quote, replaced by the DEFERRED
re-anchor (machine-verified cells + deferral note intact); 14:977 mis-pointer re-anchored to
§14's row (tail-citing §15.6) AND the M2–M5 regime sentence now names measured presence
(M2-*/M4-* only — reviewer's claim reproduced by me twice); 08 item 15's positional cite
→ '§14, R-14.5'; 12:562 narrowed to VALUE-mutations of valid D8 records with the key-drop
row carve-out sentence, the day's cross-record scoping untouched; wc unchanged all four;
prettier 4/4. Worker flags for the ledger (both verified by me, NOT edited — out of scope,
for the next touching): 08:1016 carries a positional `10-modules.md:251` cite (same class as
F4); 12-save.md ends without a trailing newline (pre-existing both directions, prettier
clean either way). Round-3 test counts unaffected (docs-only).
### Review round 2 — to dispatch after both fix lanes land: fresh reviewers, cap-2, narrow
slices: (a) spec-lane fixes vs R2 findings (does each fix actually close its finding, both
halves, no new vacuity); (c) doc-lane round-2 diffs (conform fidelity, bless-line truth,
sweep residuals). Closes at no blocker/no high. Coordinator in-session: all three regions verified by grep;
`vitest run tests/save src/app/dev` → **562 passed** (532+30, exit 0).

### Delta review of fix rounds 2–3 — RETURNED: all 11 criteria PASS; 1 MED + 5 LOW, none
touching an assertion value or gate strength. Input integrity hash-verified against
r3.FINAL-HASHES; vacuity verified not assumed (three groups vs defaults.ts lines); rule-
string census recorded (26 in validate.ts, 0 in idb.ts — asserted data via
chain.test.ts:192); terminal-bound map parity and 3×@M8 count measured by the reviewer.
Coordinator dispositions (each verified against disk BEFORE dispositioning):
- F-1 MED ACCEPTED — terminal-bound rationale says F6-fresh re-puts "on a miss"; measured
  miss path (save-service.ts:1195-1199) is F1-fresh writeBack:false with NO write; the
  re-put needs a corrupt record + no good backup. Comment + §28 mirror get the true
  mechanism; the bound itself unchanged.
- F-2 LOW ACCEPTED — notices tail contradicts its own parenthetical (F1-fresh WITH
  storeError notifies: NOTICE_F1_STORE :318/:728 — measured).
- F-3 LOW ACCEPTED — 'seed those domains' follow-up impossible for achievements (§2.7's
  always-empty D7 + validate.ts "a defect, not a feature"); vacuity recorded STRUCTURAL
  in MVP (closable only by §2.7 amendment or a raw-store read).
- F-4 LOW — DISPOSITION (written): reviewer's own criterion PASSED (zero live spec cites,
  rule strings untouched); the ~53/~29 stale COMMENT cites in validate.ts/idb.ts are a
  NAMED FOLLOW-UP for the save module's next functional touch — bulk comment churn at
  closure risks more than it fixes; §28 gains the missing idb.ts declaration.
- F-5 LOW ACCEPTED — 15 §11.5 preamble umbrella 'every row … owner-accepted' re-grants the
  voided M8 acceptance read alone; scoped to the subjective half, dated.
- F-6 LOW ACCEPTED — 14:977 leading clause rewritten (regime vs measured presence);
  15:1910 evidence cell's nonexistent M8-results.png annotated deferred-with-observation.
- §20 'through the fold' row: reviewer adjudicated benign-consistent (row's own columns
  print 2-vs-1, 'see below' lands on the corrected paragraph); coordinator concurs — no
  edit, recorded.
Fix round 4 dispatched (cap-2 exactly): 217177c1 spec lane (F-1/F-2/F-3 + §28 declaration;
comments/prose ONLY — 3/11/533 counts and the seven artifact sha256s must NOT move; sole
browser runner) ∥ 535ad9a8 doc lane (F-5/F-6a/F-6b, docs-only).
Reviewer's side-flag, coordinator-resolved: MOUNT-RUN §27's 'typecheck red on two TS6133s
in character-rank.test.ts' was true only while the concurrent task-10 fixer held the file
mid-edit — coordinator's own typecheck at 23:04 and 00:04 measured exit 0 and my 00:04
full-suite run carried the file's final state at 533. A dated correction note in MOUNT-RUN
is owed; dispatched next (the file is currently owned by the in-flight fix round 4 worker —
no writer collision per §7.1-6 discipline).

### Doc fix round 4 (F-5/F-6a/F-6b) — ACCEPTED (coordinator-verified from disk)
Umbrella scoped to the subjective half with the dated void (old fragment count 1 = void-
quote only); M8 row moved 1910→1917 with ZERO positional ':1910' cites left in docs (row-
shift safe, measured); evidence cell keeps the artifact NAME, annotated deferred-with-
observation, mechanical cell intact; 14:977 leading half now regime-vs-presence clean with
the M6/M7 split and both earlier conforms untouched (each fixed-string grep = 1). Worker's
disclosed deviation (appending its own measured-absence paren to my supplied annotation)
ACCEPTED — house style, honest. wc 2117→2124 / 1026 unchanged; prettier 2/2.

### Spec fix round 4 (F-1/F-2/F-3 + F-4 declaration) — ACCEPTED (coordinator-verified)
CORRUPT-record mechanism at spec :1717-1720 (miss path explicitly 'writes nothing'); §28
mirror corrected (surviving phrase = the dated correction's own void-quote); STRUCTURAL
achievements wording at spec :108 + §27 :1008 + third spot :1044 (worker FLAGGED the out-
of-scope same-claim spot rather than hiding it — deviation ACCEPTED); §28 declares idb.ts's
29 stale comment cites with the deferral disposition. Comments/prose only: test|expect|
describe 163→163, 3/11/533 counts held, and the seven-artifact hash aggregate is BYTE-
IDENTICAL to my 00:04 run (d5dacc04…) — comments moved zero product bytes.

### §27 TS6133 correction — ACCEPTED (note-only at MOUNT-RUN :1002-1011; original dated
observation untouched; two independent final-tree typecheck exit-0 measurements recorded).

### ROUND CLOSURE STATE (coordinator, 2026-11-06 ~00:50 MST) — §7.1 six conditions:
1. GATE: @M8 = 3 tests (measured via playwright --list); MOUNT-RUN §10 records that the
   milestone table's literal `-- --grep` form is inert and the equivalent `pnpm exec
   playwright test --grep "@M8"` is what executes the named tests; all five §15.5-named
   artifacts + two canvas-region captures exist, non-empty, byte-stable across runs
   (aggregate d5dacc04…, measured by fixers AND by me). §11.5 subjective observation +
   its named PNG: DEFERRED per owner ruling (recorded at the row).
2. Headless suite IN THIS SESSION on final bytes: 2385 passed | 4 skipped, exit 0.
3. Browser evidence: this round's artifacts are the evidence; M8's earlier complete-sim/
   unverified-render closure stands owner-accepted; §11.5 deferral recorded honestly.
4. REVIEW CLOSED per §9: round 2 produced no blocker/no high; delta review 11/11 PASS with
   6 LOW/MED findings all dispositioned in writing above (accepted-fixed or rejected with
   quoted line + counter-argument; L6 and §20-row rejected-in-writing as non-defects).
5. Docs describe reality: every conform/bless/deferral/ratification landed same-change;
   typecheck/depcruise clean on final tree.
6. Tree: 21 paths in commit scope (8 design docs + OPEN-QUESTIONS; 5 save-service src +
   main.tsx + dev/index; new: save-lab trio, @M8 spec, character-rank test, docs/evidence/
   M8.1/). EXCLUDED: scratch/**, artifacts/** (gitignored), churned M2-damage-lab.png
   (browser-test mtime/binary churn, not this round's content). No writer active on any
   staged file — every worker stood down.
PENDING: owner §7.1 acceptance → scoped commit + push dev.

### Post-closure hygiene batch + wrap-up (2026-11-06, owner: wrap up and push)
Owner ratified the NEXT milestone: M8.2 — full run & results UI (menus/HUD/level-up
presentation finishing M7's unwired first-playable parts, results screen C3/C4, T6 convert
prompt C5, guest notices C1/C2/C6, rank board per 05 §17.7; gate proposal + plan in
docs/plans/M8.2-HANDOFF.md). Hygiene batch dispatched (task-11 lint/cites, task-12 spec
seeding), then owner said HOLD; both stood-down orders could not be delivered (subagents
non-addressable mid-run). By wrap-up time: worker A landed Parts 1-2 only (five tracked
files prettier-formatted; scratch/ added to .prettierignore + eslintrc ignorePatterns;
Parts 3-4 never started), worker B wrote nothing (spec byte-identical). Both treated as
FAILED WORKERS (§6) — their unfinished parts stay as queued follow-ups, NOT half-committed.
What IS committed after MY in-session gates on these exact bytes: pnpm run lint exit 0
— FIRST fully green lint in repo history (23 reds: 18 scratch probes now ignored + 5
tracked files formatted); vitest 2385 | 4 skipped; typecheck 0; test:browser 11 passed;
seven-artifact hash aggregate unchanged (d5dacc04…). §7.1-6: no live writer at commit — the
two dead workers' un-finished scopes are documented in the handoff for re-dispatch.

### Post-wrap: held worker B COMPLETED its seed extension (2026-11-06, after f6b8aae)
The held H-B worker stood down on its own terms and delivered: spec 1963→2188, progress
+ settings seeded legally (progress two completed:false entries — honest: §5.4's
stagesCompleted derivation forces the frozen account counter otherwise — settings all
three fields off defaults; achievements untouched), per-group exact+not pairs, boot-class
guards, F1-fresh coverage relocated to the gate-control test. Coordinator verification
(before any verdict): all seven artifact hashes on disk match the worker's table exactly;
MY OWN session re-ran the full browser suite → 11 passed, THIRD consecutive byte-identical
run across two sessions (aggregate ce420cde…; the pre-extension d5dacc04 aggregate is
superseded by design — captures now embed the richer fixture), typecheck 0; content
spot-verified on disk (header load-bearing + structural paragraphs, boot inversion,
post-reload pairs, relocated virgin-store arms). Fresh-session review dispatched on the
frozen 1963→2188 diff (criteria 1–7 incl. the control-variable check on each new assert).
Commit waits on the verdict. Worker A (cite sweeps) still in flight — root .scratch-*.mjs
helpers are its in-flight files, left alone; four now.
