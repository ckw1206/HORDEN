# M8.1 — mount and run of the dev save lab

**Worker:** `m81-mount` (board task-2). **Branch:** `dev`, session revision `7bca8cd`
at intake. **Scope (owner-ratified O-1):** `src/app/**`, the `src/ui/**` the mount
needs, `tests/browser/**` (cross-scope grant), `src/services/save/**` only for a
mount gap (every edit recorded below), `docs/evidence/M8.1/**`,
`artifacts/browser/**` (gitignored). `docs/design/**` was **not** edited (task-1
owns the §8.1.2/T6 amendment). No git operation was performed at any point.

> **Status: the evidence body has landed** (§9–§16, written in the resumed round
> under the coordinator's 19:34 MST order of 2026-11-05). §1–§8 stand as written
> at the owner's ~19:05 MST pause — the record of the paused state, including
> what had not yet been run and the one number I reported unmeasured (this file's
> line count: the coordinator measured **222**, and `wc -l` now confirms 222).
> §9 onward replaces §7's "remains to do". Nothing here is estimated: every
> number was measured in this session and read back from disk, and anything not
> measured says so in those words.

**This is a dev-lab-evidenced mount, not a player UI flow.** The surface is a
DEV SURFACE gated on `import.meta.env.DEV` **and** `?save=1` (the D-11
mechanism, reached only through `main.tsx`'s DEV-guarded dynamic import).
Building the real run/results UI is not this task's scope (§5's scope ceiling),
and no player-facing screen was invented for it.

---

## WIP STATE AT PAUSE (2026-11-05)

### 1. Files created

| File | Lines (measured) | State |
|---|---|---|
| `src/app/dev/save-lab-run.ts` | 207 | complete, green. The deterministic run driver: empty-registry `SimDeps` via `buildFixtureSim`, 600 ticks of `LAB_NEUTRAL_INPUT`, `endRunManually(sim.terminationScratch)` (`R-11.11(c)`), bounded wait for the registered `RunTerminationSystem@1500` to put the frozen `RunResult` in `sim.terminationScratch.result`. Throws rather than return a payload-less run. |
| `src/app/dev/save-lab-run.test.ts` | 271 | complete, green (18 tests). Headless determinism + the measured payload + both-direction controls on the D8 fold and the profile diff + both directions of the gate predicates. |
| `src/app/dev/save-lab.ts` | 722 | complete, green under typecheck/eslint/prettier, exercised by the browser gate. The gated mount: real `SaveService` on real browser IndexedDB, four real `<button>` controls, the D8 fold (`foldCharacterRank`), `profileFieldDiff`, `window.__horden.saved()` / `.writes()`, and a DOM state machine mirrored to `data-save-lab-state` / `-rank-write` / `-convert` / `-held-seed` for the spec to wait on. |
| `tests/browser/m8-save-reload.spec.ts` | 938 | complete, **green (3/3)** on the last run. §8's reload scenario + the guest/convert asymmetry in both directions + the two-arm double-credit control + the gate/vacuity/PNG-triviality controls + an instrument self-test. |

### 2. Files modified

| File | Lines | Change |
|---|---|---|
| `src/services/save/save-service.ts` | 1990 (was 1849) | **the sanctioned mount gap** — see §3. |
| `src/services/save/index.ts` | 44 | +1 line: `type CharacterRankWrite` added to the barrel's type exports (needed to name the new port's result across the layer boundary). No runtime export changed. |
| `src/app/dev/index.ts` | 100 (was 70) | dev barrel: re-exports the save-lab driver, fold/diff helpers, gate predicates, mount and view types. No `export *`. |
| `src/app/main.tsx` | 109 (was 99) | +one mount inside the **existing** `import.meta.env.DEV` guarded dynamic `import("./dev")`: `mountSaveLab(rootElement, import.meta.env.DEV, new URLSearchParams(location.search))`, with the comment naming why the shipping route stays clean. No restructure (§6's `src/app` partition rule). |

Untouched, as required: `docs/design/**`, `scratch/**`, and the 23 pre-existing
prettier reds (no `prettier --write` was ever run over files I do not own).

### 3. Save-module gap edits (every edit, with reason) — TWO edits, one file pair

> Two **logical** edits (a new port, and the header's revision note) spanning two
> files. §16 is the final, finer-grained list of the five concrete changes inside
> them — same work, more granularity; nothing new was added in the resumed round.

1. `save-service.ts` — new public method **`settleCharacterRank(charId, doc)`**
   (+ its exported result type `CharacterRankWrite`, + a module-private
   `characterDocsEqual` that `characterEqualsDefault` now delegates to). It is
   `12-save.md` §8.1's **T5** row made real: validate with `validateCharacterDoc`
   (a structural reject writes nothing and returns a `rejected` arm; a `repaired`
   arm logs its F3 line like `saveSettings`), read the durable record (no D8
   cache exists to read), take a no-op arm when nothing changed, then write
   through the **existing** `characters` tail (`serializeOnTail`, REV3-03's
   one-open-transaction law) and the **existing** `writeRecordWithRotation`
   (§8.3, one-deep backup, integrity recomputed in-tx). It opens no `profile`/
   `settings` transaction, never moves `lastSettledRunId`, takes no §11.1
   `SETTLED` transition and emits nothing.
2. `save-service.ts` module header — the D8 paragraph
   ("this service NEVER writes `characters` from a gameplay event … A T5-era
   character write path is E-12.1-blocked and NOT faked") is kept verbatim and
   followed by a dated revision note recording that owner decision O-2 makes a
   D8-only write part of the normal flow, that §8.1.2's phrase *"rides today's
   T1-D8-portion write path"* did **not** match the measured code (no such path
   existed — that paragraph is why it was deliberately not built), and that
   `tier` remains un-computed (E-12.1).

**Zero edits were needed for T6** (the existing `settleRun` already *is* the
profile-only, same-shape-as-T1's-account-half write) and **zero edits for write
accounting** (it is `SaveLab.writes()` in the mount plus a spec-side IndexedDB
journal — no counter was added to the save module).

### 4. The four gate artifacts — measured on disk after the last run

`artifacts/browser/` (gitignored; never to be committed):

| File | Bytes | Named by 14 §15.5's M8 row? |
|---|---|---|
| `M8-before-reload.png` | 104558 | yes — asserted non-empty and decoded non-trivial (>5 000 non-background pixels, >3 distinct colours) |
| `M8-after-reload.png` | 47888 | yes — same assertions |
| `M8-saved-before.json` | 2931 | yes — the recorded `saved()` + run facts + accounting + journal |
| `M8-saved-after.json` | **2205 — PRESENT** | yes — the post-reload read-back; the spec also reads **both files back from disk** and deep-equals `saved` field-for-field |
| `M8-control-flat-canvas.png` | 4258 | no — the §15.4 vacuity control's flat capture (must decode to 1 colour, 0 non-background pixels) |

**Correction to the coordinator's measurement:** `M8-saved-after.json` **does**
exist (2205 B, written by the last run). The name `M8-after-reload.json` the
coordinator saw was my earlier mis-named write; it was renamed to §15.5's name
and the stale file was deleted before that run, so the directory now holds the
four named artifacts plus the control PNG.

Measured contents, verbatim from `M8-saved-before.json` (the recorded value):
`profile.lastSettledRunId 1521549313`, `statistics.totalRuns 1`,
`statistics.totalPlaytimeS 10.016666666666666`, `statistics.bestRunScore 100`,
`statistics.bestSurvivalTimeS 10.016666666666666`,
`statistics.totalKills 0` (a `KILLS_NOT_TALLIED` payload contributes 0),
`currency.essenceBalance 0`, `unlocks.ownedCreatureIds ["emberling"]`,
`characters.emberling {bestRunScore: 100, bestSurvivalTimeS: 10.016666666666666,
runsCompleted: 0, tier: 0}`; journal
`{readwriteTxStarted: 2, committedTx: {"characters+characters_backup": 1,
"profile+profile_backup": 1}, puts: {characters: 1, profile: 1}, deletes: {},
adds: {}, abortedTx: 0}`; accounting
`{boot: {profile: "F1-fresh", settings: "F1-fresh", characters: {"emberling": "F1-fresh"}, writePortCallsAtBoot: 0},
guestSettles: {fired: 1, written: 1, unchanged: 0, rejected: 0},
converts: {attempted: 1, banked: 1, alreadySettled: 0},
laneD: {RunResultCommitted: 1, MetaUpgradePurchased: 0, CreatureUnlocked: 0},
failures: []}`.
`M8-saved-after.json` reads the same `saved` document with
`boot.profile "loaded"`, `boot.characters.emberling "loaded"`,
`writePortCallsAtBoot 0` and an **empty** journal
(`readwriteTxStarted: 0, committedTx: {}`) — the reload booted, read, and wrote
nothing.

The driven run, measured (`runFacts` in the same artifact):
`{key: "a", runSeed: 1521549313, phase: "RUN_RESULTS", outcome: "abandoned",
mode: "survival", ticksDriven: 601, runTimeS: 10.016666666666666,
survivalSeconds: 10.016666666666666, score: 100, essenceEarned: 0,
totalKills: -1}`. Seed `b` measures identically except
`runSeed: 1521549314` — an empty content registry makes run duration the only
score source, **which is exactly why the double-credit control keys on the
account lane** (`lastSettledRunId`, `statistics.totalRuns`, committed
transaction counts) and not on D8.

### 5. Verification measured before the pause

| Command | Result (verbatim tail) |
|---|---|
| `pnpm exec playwright test m8-save-reload` | `✓ … @M8 settle a short run, record saved(), reload, and read back the same durable state — no double credit, exactly one durable write per event, zero console errors (1.1s)` / `✓ … @M8 gate control: the lab and the test API exist only behind ?save=1 (288ms)` / `✓ … @M8 vacuity control: an empty document and a flat capture both fail the M8 assertions (223ms)` / `3 passed (2.6s)` |
| `pnpm exec vitest run tests/save` | `Test Files 29 passed (29)` / `Tests 525 passed (525)` — no regressions from the gap edit |
| `pnpm exec vitest run tests/architecture` | `Test Files 12 passed (12)` / `Tests 64 passed (64)` |
| `pnpm exec vitest run src/app/dev` | `Test Files 2 passed (2)` / `Tests 30 passed (30)` (12 pre-existing + 18 new) |
| `pnpm run test` | `Test Files 229 passed \| 4 skipped (233)` / `Tests 2377 passed \| 4 skipped (2381)` — the intake baseline was 2359 passed / 4 skipped; 2359 + 18 new = 2377, skipped unchanged |
| `pnpm run typecheck` | clean (no diagnostics) |
| `pnpm exec eslint --no-error-on-unmatched-pattern src tests *.config.ts *.config.cjs .eslintrc.cjs` | exit 0 |
| `pnpm run depcruise` | `✔ no dependency violations found (323 modules, 1266 dependencies cruised)` — measured after the `src/` edits (the rule crawls `src` only) |
| `pnpm exec prettier --check` on my 8 files | `All matched files use Prettier code style!` |

**Not measured, stated as such:** the **whole** browser suite has not been run
since the M8 spec landed. My runs selected `m8-save-reload` only. The intake
browser baseline was `8 passed (25.7s)` (`/tmp/m0-baseline.log`, whose tail was
recorded verbatim at intake), and the expected figure with this spec is 11
tests; that number is a prediction, not a result. Also not measured:
`pnpm run build` (never run in this session) and any production-bundle grep for
the dev marker.

> **Superseded by the resumed round:** all four gaps closed — §9.3 ran the whole
> browser suite (**11 passed**), §9.4 the dispatch form (**11 passed**), §9.5 ran
> `pnpm run build` (**exit 0**) and grepped the emitted bundle for the dev markers
> (**0 hits**), and §9.2/§9.6 re-ran the headless suites after the new save test
> landed. The line above is kept as the honest state at the pause.

### 6. What was running when the pause order arrived

Two commands had just returned and nothing was mid-write: `pnpm run test`
(result above) and the full `pnpm exec eslint …` over `src tests` + the config
files (exit 0). No test run, file write, or artifact regeneration was in flight;
no artifact was regenerated after the pause order, and no edit was made except
this file.

### 7. What remains before the report

> **Closed in the resumed round:** items 1–4 are this file's §9–§18 and the report
> that follows it; item 5 became the coordinator's scope extension and landed as
> `tests/save/service/character-rank.test.ts` (§9.1, §11).

1. The evidence body of this file: the verbatim command tails for each gate, the
   both-directional control results written up one by one (zero writes at boot
   vs one committed tx per event, with the instrument self-test; guest settle →
   profile byte-equal vs convert → exactly the five fold fields; same-seed
   re-delivery → 0 writes/0 credit vs different-seed → 1 write/1 credit; PNG
   non-trivial with the lab vs flat on the bare route; empty-document route
   failing the spec's own reads), and the two-path `artifacts/` vs
   `docs/evidence/` naming note (this row says `artifacts/browser/**`; the M7
   spec writes committed `docs/evidence/M7/` — a pre-existing conflict for the
   owner, not something to resolve silently).
2. One full browser-suite run (`pnpm run test:browser -- --grep "@M8"`, which
   measures as running the **whole** suite) to replace the unmeasured line above,
   plus its verbatim tail.
3. Re-reading every written file back from disk after the last edit round
   (partially done: the artifacts and the spec's edited regions were read back;
   the full-file read-back pass is outstanding).
4. The report to the lead: files with `wc -l`, verbatim tails, artifact byte
   sizes, the gap-edit list above, the double-credit rationale, and the open
   questions below.
5. Optional, only if the owner wants it: a co-located headless test for the
   `settleCharacterRank` port itself. `tests/save/**` is not in my write scope,
   so the port is currently exercised only by the browser gate; the fold it
   writes is covered headlessly by `src/app/dev/save-lab-run.test.ts`.

### 8. Open questions carried into the pause (worker cannot reach the owner)

> **Disposition after resume (coordinator, 19:34 MST):** item 1 — the §8.1.2
> divergence — is **ACCEPTED**, and the `12-save.md` correction is dispatched to
> another task; this worker touched no design doc. Items 2–8 are recorded for the
> reviewer slices and are restated in §13–§14 where they belong to the evidence.

1. **§8.1.2 clause 1's wording vs the code.** "the guest settle's D8 write rides
   today's T1-D8-portion write path" — measured: no D8 write path existed
   (`save-service.ts`'s own D8 paragraph; `settle.ts`'s header refusing to
   synthesise a `CharacterDoc` transform; §5.3 "A D8 default is read, never
   written"). The minimal T5 port above is the smallest reversible option under
   §8's silence rule; the doc line should be amended to name the port that now
   exists. **The guest-path assertions were written to the measured truth, not
   adjusted to pass.**
2. **F-7 key naming.** `RunResult` carries no creature id, so the lab names
   `charId` (`emberling`, the id the save defaults already carry). 05 Deferred
   Q-5.O decides whether the payload should carry it instead.
3. **`tier` and `runsCompleted` are carried, never folded.** E-12.1 mints no
   threshold; no rulebook row names when the per-character run count moves
   (`grep runsCompleted docs/design/05-progression-meta.md` → nothing).
4. **E-12.7 is a doc-only pending owner call.** The §5.4 rows
   `characters[*].runsCompleted ≤ statistics.totalRuns` and account-bests-vs-
   `chars[*]`-max have **no repair implemented** in `validate.ts` (both rows are
   explicitly deferred there), so guest rank records survive reload intact on
   today's code — which is what the guest-persistence assertions pin. **No test
   pins clamp-down behaviour**, per the coordinator's instruction; on today's
   bytes a rank-only settle leaves `runsCompleted 0` and `totalRuns 1`, and a
   convert makes `totalRuns 2` with the rank record unmoved.
5. **Order inversion, forced by O-2.** Guest-settle-then-convert writes
   `characters` **before** `profile`, inverting §6.9.2's profile-first order.
   Unavoidable on the guest lane; recorded, not hidden.
6. **No dedupe key exists for D8** (§6.9.3: "no second idempotency key and no
   second guard"). The lab therefore never re-fires a guest settle for one run,
   and the fold it writes is idempotent by construction (max-folds only) — the
   browser run shows this: the post-reload re-drive of seed `a` committed
   **zero** characters transactions.
7. **`14` §8 declares five `__horden` members; only `saved()` ships** (plus this
   lab's own `writes()` accounting port). The four others read UI/renderer state
   that does not exist yet; stubbing them would be fake functionality (§5).
8. **The essence lane is exercised only as a zero-delta fold.** With no shipped
   content registry (`src/content/index.ts` is `export {}`) the driven run earns
   0 essence, so `RunResultCommitted.essenceAdded` is 0 and
   `currency.essenceBalance` never moves. The double-credit control is keyed on
   fields that always move instead; a non-zero-essence double-credit case needs
   shipped content and is out of this task's scope.

---

## RESUMED ROUND (2026-11-05, coordinator order 19:34 MST) — GATE RESULTS

### 9. Every gate, with its verbatim tail

All commands run from the repo root in this round, 19:40–20:05 MST. `EXIT=` is the
command's own exit code, measured. Logs were kept outside the repo (`/tmp/m81-*.log`)
so nothing here adds stray files to the tree.

**9.1 The new headless save test (scope-extension item 2).**
`pnpm exec vitest run tests/save/service/character-rank.test.ts` → `EXIT=0`

```
 ✓ tests/save/service/character-rank.test.ts (7 tests) 44ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  20:02:58
   Duration  316ms (transform 124ms, setup 0ms, import 169ms, tests 44ms, environment 0ms)
```

Its first draft was **red**, and the red is kept here because it is the evidence
that the assertion was written before the answer was known (§6):

```
 ❯ tests/save/service/character-rank.test.ts (7 tests | 1 failed) 41ms
     × input that is structurally not a CharacterDoc is REJECTED and writes nothing; an empty charId is rejected too (§7.4 :874) 8ms
AssertionError: expected true to be false // Object.is equality
- Expected
+ Received
- false
+ true
 ❯ tests/save/service/character-rank.test.ts:240:32
      Tests  1 failed | 6 passed (7)
```

What it was wrong *about*, and the fix: I had asserted that a `CharacterDoc` with
one wrong-typed field is **rejected**. It is not — `validateCharacterDoc`'s own
header (read from source, `src/services/save/validate.ts` ≈`:875-881`) says it
*"repairs field-by-field and rejects only a structurally-not-a-record payload
(§7.4 `:874` class)"*. So the code was right and my premise was wrong; the
premise was corrected to the documented behaviour (a non-record is rejected, a
wrong-typed field is repaired), and the repair behaviour got its own test instead
of being quietly dropped. That is a premise correction against the rulebook, not
an assertion adjusted to pass — the distinction is §6's, and the arm stayed
strict: a rejection still has to write **zero** bytes.

**9.2 The whole save suite** — `pnpm exec vitest run tests/save` → `EXIT=0`

```
 Test Files  30 passed (30)
      Tests  532 passed (532)
   Start at  19:58:08
   Duration  1.51s (transform 1.99s, setup 0ms, import 4.39s, tests 1.60s, environment 2ms)
```

532 = the 525 intake baseline + these 7; the file count went 29 → 30 with a new
file and **zero edits to any existing `tests/save` file** (the coordinator's
condition).

**9.3 The whole browser suite, all specs, nothing selected** —
`pnpm run test:browser` → `EXIT=0`

```
Running 11 tests using 1 worker
  ✓   9 [chromium] › tests/browser/m8-save-reload.spec.ts:438:3 › [M8] save and reload (14 §8's scenario, §15.5's M8 row) › @M8 settle a short run, record saved(), reload, and read back the same durable state — no double credit, exactly one durable write per event, zero console errors (1.0s)
  ✓  10 [chromium] › tests/browser/m8-save-reload.spec.ts:831:3 › [M8] save and reload (14 §8's scenario, §15.5's M8 row) › @M8 gate control: the lab and the test API exist only behind ?save=1 (389ms)
  ✓  11 [chromium] › tests/browser/m8-save-reload.spec.ts:869:3 › [M8] vacuity control: an empty document and a flat capture both fail the M8 assertions (313ms)

  11 passed (26.8s)
```

The intake baseline was 8; **11 is now a measurement, not the prediction §5
called itself out for.** No M2 or M7 test failed; §10 below records what the run
rewrote on disk.

**9.4 The dispatch form of the gate** — `pnpm run test:browser -- --grep "@M8"` →
`EXIT=0`

```
Running 11 tests using 1 worker
  11 passed (26.1s)
```

**Measured, and it matters for how the gate is quoted:** the `--` form does **not**
filter — Playwright receives the argument after the script's own `playwright
test`, ignores the filter, and runs **all 11**. This matches the intake
measurement of `-- --grep "@M0"` (whole suite). The filtered form is
`pnpm exec playwright test m8-save-reload` → `EXIT=0`, tail:

```
  ✓  1 [chromium] › tests/browser/m8-save-reload.spec.ts:438:3 › [M8] save and reload (14 §8's scenario, §15.5's M8 row) › @M8 settle a short run, record saved(), reload, and read back the same durable state — no double credit, exactly one durable write per event, zero console errors (1.2s)
  ✓  2 [chromium] › tests/browser/m8-save-reload.spec.ts:831:3 › [M8] save and reload (14 §8's scenario, §15.5's M8 row) › @M8 gate control: the lab and the test API exist only behind ?save=1 (275ms)
  ✓  3 [chromium] › tests/browser/m8-save-reload.spec.ts:869:3 › [M8] save and reload (14 §8's scenario, §15.5's M8 row) › @M8 vacuity control: an empty document and a flat capture both fail the M8 assertions (222ms)

  3 passed (2.8s)
```

So: **11 passed** through the dispatch command, **3 passed** when only this spec
is selected. Both are reported because quoting only one would flatter the claim.

**9.5 The production build, run for the first time in this session** —
`pnpm run build` → `EXIT=0`

```
vite v8.3.5 building client environment for production...
transforming...
✓ 7 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                0.44 kB │ gzip: 0.31 kB
dist/assets/index-CiwwxTGi.js  1.17 kB │ gzip: 0.68 kB
✓ built in 20ms
```

It passed, so nothing outside scope had to be touched. The build also gave a dead-strip
control that no dev-server test can produce — grepping the emitted bundle for every
marker the lab owns:

```
save-lab               -> 0 hit(s)
dev-save-lab           -> 0 hit(s)
__horden               -> 0 hit(s)
Keep progress          -> 0 hit(s)
settleCharacterRank    -> 0 hit(s)
saved                  -> 0 hit(s)
```

Zero hits, so `main.tsx`'s DEV-guarded dynamic import really does take the whole
dev graph (the lab, its buttons, its labels, `window.__horden`, and the save
service it reaches through) out of the production bundle — D-11 measured on the
artefact rather than argued from the source. `dist/` is gitignored
(`.gitignore:6`), as is `artifacts/` (`:18`), so neither enters the tree.

**9.6 The headless suite** — `pnpm run test` → `EXIT=0`

```
 Test Files  230 passed | 4 skipped (234)
      Tests  2384 passed | 4 skipped (2388)
   Start at  20:00:01
   Duration  96.72s (transform 9.89s, setup 0ms, import 54.29s, tests 618.46s, environment 25ms)
```

2384 = the 2377 of §5 + the 7 new save tests; the 4 skipped are unchanged, and
the file count 229 → 230 is the one new file. The long pole in that run is
`scratch/tape-fix/probe-seeds.test.ts` at ≈103 s — pre-existing, not mine.

**9.7 The static gates**

| Command | Exit | Verbatim |
|---|---|---|
| `pnpm run typecheck` | 0 | `> tsc --noEmit` (no diagnostics) |
| `pnpm exec eslint --no-error-on-unmatched-pattern src tests *.config.ts *.config.cjs .eslintrc.cjs` | 0 | (no output — no errors, no warnings) |
| `pnpm run depcruise` | 0 | `✔ no dependency violations found (323 modules, 1266 dependencies cruised)` |
| `pnpm exec prettier --check` on my 9 files (5 in `src/`, 2 in `tests/`, `main.tsx`, this doc) | 0 | `All matched files use Prettier code style!` |

`pnpm run lint` as a whole still exits 1 on the **23 pre-existing prettier reds**
recorded at intake; none of them is a file I own, and no `prettier --write` was
ever run over a file outside my scope. The depcruise module count is unchanged
(323) because the new test lives in `tests/`, which the rule does not crawl — the
`src/` graph it does crawl is the one that gained the mount.

### 10. What the full browser run rewrote on disk (the churn, measured)

The browser suite writes screenshots into **committed** paths, so running it
churns the tree. Measured immediately before and after §9.3, by size and mtime:

| Path | Bytes before | Bytes after | mtime before → after |
|---|---|---|---|
| `docs/evidence/M2/M2-damage-lab.png` | 14986 | 14986 | 17:40 → 19:58:49 |
| `docs/evidence/M2/M2-status-lab.png` | 14838 | 14838 | 17:40 → 19:58:50 |
| `docs/evidence/M7/M7-game-renderer.png` | 9930 | 9930 | 17:40 → 19:58:51 |
| `artifacts/browser/M0-canvas.png` | 4475 | 4475 | (gitignored) → 19:58:27 |

All three committed PNGs were **rewritten** (mtimes moved) at the **same size**.
Honest limit on that claim: I hashed them only *after* the run
(`M2-damage 67f9c3955c2abcbb6d6781b612fec544`, `M2-status 6fa6faef7d23a102097e70139212ad80`,
`M7-game-renderer a98feb3516579efa5b870e711db7b3e4`), so **identical bytes is not
measured — identical size and a moved mtime are.** The M2 spec also writes scratch
captures under `scratch/**`, which I do not own and did not inspect.

Per the coordinator's order these files are **left on disk as the run left them**;
no git operation was performed, so nothing was restored. Whoever stages next
should expect those three paths to show as modified by the suite, not by an edit.

The M8 artifacts, re-measured after every run in this round — identical to the
pause-round values, i.e. the lab's renders and its recorded durable state are
stable across runs:

| Artifact | Bytes |
|---|---|
| `artifacts/browser/M8-before-reload.png` | 104558 |
| `artifacts/browser/M8-after-reload.png` | 47888 |
| `artifacts/browser/M8-saved-before.json` | 2931 |
| `artifacts/browser/M8-saved-after.json` | 2205 |
| `artifacts/browser/M8-control-flat-canvas.png` (the §15.4 control, not one of the four) | 4258 |

### 11. The new headless test — seven arms, and the finding it produced

`tests/save/service/character-rank.test.ts`, **398 lines**, one new file, zero
edits to existing `tests/save` files. It follows the directory's convention
(`service/` for behaviour against `SaveService`, kebab-case subject name, the
shared `env.ts` harness and its store-door spies, `S<design-section>` describes).
Every claim is two-sided:

| # | Arm | The direction that must pass | The direction that must fail |
|---|---|---|---|
| 1 | A **changed** rank writes exactly one `characters` record + its one-deep promote | `puts(characters)=1`, `puts(characters_backup)=1`, `commits(characters)=1` | `puts(profile)=0`, `commits(profile)=0`, `commits(settings)=0`, profile bytes `toStrictEqual` their prior value, `lastSettledRunId`/`essenceBalance`/`totalRuns` read back at the planted values, **nothing emitted** |
| 2 | **No-op** arm — the record already holds those values | `reason: "unchanged"`, `spy.order() === []`, `commits` 0 everywhere, bytes identical | the same call with **one** changed field must (and does, arm 1) write — so "nothing happened" cannot be confused with "nothing ever happens" |
| 3 | A **missing** record: the default read writes nothing (§6.8), and the write that follows has no previous bytes to promote | `F1-fresh`, `order() === []` after the read | then `written: true`, `puts(characters)=1`, `puts(characters_backup)=0` and **no backup record exists** — and the identical call again is the no-op arm, proving the arm is keyed on record contents, not on a session memory |
| 4 | Input that is **not a record** (`null`, `42`, a string) is rejected; an empty `charId` is rejected | `written: false`, `reason: "rejected"`, a non-empty `detail`, `order() === []`, bytes unchanged | a *record* with a wrong-typed field is **not** rejected (arm 5) — the two arms are different, and conflating them is exactly the mistake this file's first draft made |
| 5 | A field needing **repair** logs F3 and persists the **repaired** value; the backup keeps what the repair destroyed | one F3 line naming the id; stored payload `toStrictEqual` the returned doc; `characters_backup` still holds the pre-repair record | and a *second* repair logs a second F3 line (count 2) — the log is not one-shot |
| 6 | Two rank writes on one store never hold concurrent transactions (§8.4 :952, REV3-03) | `commits(characters) === 2` | `maxConcurrent(characters) === 1` — a parallel-tx implementation would commit 2 as well, so only the overlap assertion distinguishes them |
| 7 | It does **not** take the §11.1 guard | control first: the planted `lastSettledRunId` is rejected (guard genuinely live), emitting nothing | then a *different* seed banks (`alreadySettled: false`, one `RunResultCommitted`, `peekProfile().lastSettledRunId` moved, `puts(characters)` still 1), and *that* id is then rejected with no further emission |

Arm 7 is the headless twin of O-2: *"if the guest settle moved
`lastSettledRunId`, T6 would be a no-op for every run."* Both halves are needed —
the control catches a guard that was never live (double credit), the fresh seed
catches a guard the rank write consumed (dead convert).

**Finding from this file, for the reviewer slices (about the port's contract, not
a claim that anything is broken):** the port writes what validation produced —
the `saveSettings` symmetry — and validation **defaults** a wrong-typed field.
Measured verbatim from the log entry it emits:

```
{"where":"settleCharacterRank","fClass":"F3","via":"primary","repairs":[
 {"path":"character.bestRunScore","action":"out-of-grammar-defaulted","rule":"12-save.md:851; 12-save.md:490; 12-save.md:557","from":"1500","to":0},
 {"path":"character.bestSurvivalTimeS","action":"out-of-range-clamped","rule":"12-save.md:878; 12-save.md:491 (float ≥ 0); 12-save.md:557","from":-3,"to":0}],
 "id":"emberling"}
```

So a caller that sends garbage in one field gets that field at its D8 default,
**which can be lower than the stored value** — arm 5 pins `runsCompleted: 9` being
rewritten to `0`. Two existing mechanisms make that survivable rather than fatal:
the F3 line names it, and the one-deep backup holds the pre-repair record (arm 5
asserts exactly that). It is not hidden here, and it is why the lab's fold is
max-only: `foldCharacterRank` never echoes a `RunResult` field it has not read.
If the owner wants the port to *reject* out-of-grammar input instead of defaulting
it, that is a `12-save.md` §7.4 decision, not a worker edit.

### 12. Two-directional controls, one by one

Each row states the claim, the arm that must **fire**, the arm that must **not**,
and how it was measured. A `green` here means the arm is an assertion in the spec
that passed in the §9.3 run — Playwright's pass *is* the measurement, because the
expected value in the file is what the instrument reported. A `recorded` value is
read out of the artifact JSON, quoted in §4.

| # | Claim under test | Must-fire arm | Must-not-fire arm | How it is measured |
|---|---|---|---|---|
| 1 | The instrument counts what it claims to count (§6's "control variable actually varies") | a scratch write to a scratch store is seen: `readwriteTxStarted 1`, `committedTx.scratch 1`, `otherStoreCalls 1`, `puts {}` (the store-name filter works both ways) | the same instrument on a real clean boot reports **0** transactions and `writePortCallsAtBoot 0` | `page.addInitScript` journal wrapping `IDBObjectStore.prototype.put/add/delete` + `IDBDatabase.prototype.transaction`, self-tested against a write it must count; green |
| 2 | One durable write per event, and none for no event | guest settle → exactly `{"characters+characters_backup": 1}` committed tx, `puts.characters 1` | boot → `committedTx {}`; convert → adds exactly `{"profile+profile_backup": 1}` and leaves characters at 1 | journal per navigation (the init script re-runs on reload), recorded `recorded` in §4 |
| 3 | The guest settle touches no account byte | `changedPaths(before, after) === []` across the guest settle — a spec-side recursive diff, independent of the mount's own `profileFieldDiff` | the convert must differ, and does: exactly `["lastSettledRunId", "statistics.bestRunScore", "statistics.bestSurvivalTimeS", "statistics.totalPlaytimeS", "statistics.totalRuns"]` | green in §9.3; the convert's five-field set is `PROFILE_FOLD_FIELDS`, spec line 425, asserted at 573 |
| 4 | No double credit for one run | a re-drive of the **same** seed after reload writes nothing new (characters `committedTx` 0, because the max-fold hits the no-op arm) and its convert is refused: `data-save-lab-convert="already-settled"`, **per-page** counters `{attempted: 1, banked: 0, alreadySettled: 1}`, `laneD.RunResultCommitted 0`, profile `committedTx` 0, `puts.profile` undefined, durable state `toEqual` the post-reload read-back | a **different** seed must credit, and does: `{attempted: 2, banked: 1, alreadySettled: 1}`, `laneD.RunResultCommitted 1`, one profile tx, `puts.profile 1`, characters still 0, `totalRuns 2`, `lastSettledRunId = 1521549314`, `totalPlaytimeS ≈ 2 × 10.016666666666666`, and the diff against the post-reload profile is exactly `[lastSettledRunId, statistics.totalPlaytimeS, statistics.totalRuns]` | green in §9.3 (spec lines 701–812). Note the counters are **per page** — the post-reload page has attempted 2 / banked 1 while the durable `totalRuns` is 2 across the reload, and that gap between the two views is itself part of the evidence. The pair keys on the **account lane**, see §13 |
| 5 | The reload read-back is the recorded value, not a re-derivation | `M8-saved-after.json`'s `saved` deep-equals `M8-saved-before.json`'s — **both files read back from disk** by the spec, not compared in page memory | an empty journal on reload: `readwriteTxStarted 0`, `committedTx {}`, `writePortCallsAtBoot 0`, boot classes flip `F1-fresh` → `loaded` (proof it really read durable bytes rather than reusing the page's objects) | `writeArtifact` + `statSync` non-empty + `readFileSync` + `toEqual`; green in §9.3 |
| 6 | The driven run is the real terminal payload, reproducibly | re-driving seed `a` after the reload yields `toEqual(runFacts)` — the same payload across a page teardown and a fresh boot | seed `b` is a different run (`runSeed 1521549314`), so arm 4 cannot pass by both seeds being the same run | spec lines 702–706 against the §4 payload; the headless twin is `save-lab-run.test.ts`'s two-drives-one-key / two-keys control pair |
| 7 | The captures are real pixels | both M8 PNGs decode `nonBackgroundPixels > 5000` and `distinctColours > 3` | the **flat** control capture decodes `nonBackgroundPixels === 0`, `distinctColours === 1` and therefore cannot satisfy the left-hand thresholds | `png-decode.ts`'s `decodePngStats` against the lab's background `[13,15,23]`; green in §9.3 |
| 8 | The spec's reads are not tautologies (§15.4 vacuity) | on a `page.route`-supplied **empty document** the spec's own reads fail: no canvas, no script, no game surface, and `__horden.saved()` **rejects** | on the real page those same reads succeed | green in §9.3 (test 3) |
| 9 | The lab exists only behind the gate (D-11) | bare `/`: no `[data-save-lab]`, **zero** `<button>` elements (`FORBIDDEN_UI_SELECTORS` shares this control with M0), no `window.__horden`, `saved()` rejects | `/?save=1`: two enabled drive buttons, convert **disabled** until a run is held (§5's legal partial state), `saved()` resolves `{characterIds: ["emberling"]}` | green in §9.3 (test 2) |
| 10 | The dev graph is absent from the shipping artefact | `dist/` greps **0** hits for `save-lab`, `dev-save-lab`, `__horden`, `Keep progress`, `settleCharacterRank`, `saved` | and the dev route serves all of them (arm 9's right-hand side) | `pnpm run build` then grep — §9.5. This is the axis no dev-server test can see |

### 13. Honest status

**This is a dev-lab-evidenced mount, not a player UI flow.** The convert action is
real and clickable — a real `<button>` on a DEV SURFACE gated to
`import.meta.env.DEV` **and** `?save=1`, wired to the real `SaveService` on real
Chromium IndexedDB, and it moves real durable bytes — but no player reaches it,
because no player has a results screen to click it from: building the run/results
UI is outside this task (§5's scope ceiling), so the lab stands in for a screen
that does not exist yet and is labelled as doing so on its own face
(*"Keep progress? (dev save-lab — converts guest run to local profile)"*).

The four asymmetries the coordinator asked to be kept honest about, restated here
rather than left in §8:

- **Ordering inversion, forced by O-2.** Guest settle then convert writes
  `characters` **before** `profile`, inverting §6.9.2's profile-first order. On the
  guest lane there is no alternative — the rank must be durable before the run is
  abandoned to the guest boundary — and the inversion is now visible in §4's
  journal (`characters+characters_backup` committed first, at 2 transactions total).
- **D8 has no dedupe key** (§6.9.3: *"no second idempotency key and no second
  guard"*). Nothing in the save module can refuse a second rank write for one run;
  the lab therefore fires the guest settle at most once per held run, and the fold
  it writes is idempotent by construction (max-folds only, `runsCompleted` and
  `tier` carried). §11 arm 3's tail and control 4's left arm are the evidence that
  this holds after a reload, when the lab has no memory left.
- **The test API is `saved()` only**, plus this lab's own `writes()`. `14` §8
  declares five `__horden` members; the other four read UI and renderer state that
  does not exist, and a stub that returns a shape nobody produced would be fake
  functionality (§5), so they do not ship at all.
- **F-7, and the id the lab names.** `RunResult` carries no creature id, so the
  caller must name the D8 key: the lab uses `emberling`, the `STARTER_CREATURE_ID`
  the save defaults already carry. Whether the payload should carry it instead is
  05 Deferred Q-5.O, not this worker's call.
- **`tier` is carried, never folded**, because E-12.1 mints no threshold; and
  `runsCompleted` is carried for the separate reason that no rulebook row names
  when it moves (`grep runsCompleted docs/design/05-progression-meta.md` → empty).

**The essence lane is exercised only as a zero-delta fold, and that limitation is
load-bearing for control 4.** With no shipped content registry
(`src/content/index.ts` is `export {}`), the driven run measures
`essenceEarned 0`, so a settle folds `+0` into `currency.essenceBalance` and the
balance never moves — for a first settle or a hundredth. A double-credit test keyed
on essence could therefore not distinguish "credited once" from "credited twice"
(§6's "a test whose result is the same under both hypotheses is not evidence"),
which is precisely why the discriminating arm is the **account lane**:
`statistics.totalRuns` 1 → 2, `lastSettledRunId` `1521549313` → `1521549314`,
`totalPlaytimeS` doubling, and the committed-transaction counts. A non-zero-essence
double-credit case needs shipped content and is out of this task's scope.

### 14. E-12.7 — one sentence, as instructed

E-12.7 is a pending owner call on `12-save.md` §5.4's doc rows only
(`characters[*].runsCompleted ≤ statistics.totalRuns` and account-bests-vs-
`chars[*]`-max); `validate.ts` implements **no** cross-record repair for either row
(its own header defers both to the loader/settle pass), so there is no live code
behind them, and **no test in this change pins clamp-down behaviour**.

### 15. The `artifacts/browser/**` vs `docs/evidence/**` naming conflict — pointer only

`14-testing.md` §15.5's M8 row names `artifacts/browser/**`; the M7 spec writes a
committed `docs/evidence/M7/` PNG, and the M2 spec a committed
`docs/evidence/M2/` pair — §10 above shows the churn that produces on this
machine. That divergence is **already recorded by task-4 in `14` §15.7** and is for
the owner to adjudicate; this round adjudicates nothing and edited no design doc.
The dispatch fixed this task's outputs, so that is what they are: gate artifacts in
`artifacts/browser/**` (gitignored, `.gitignore:18`) and the written evidence at
`docs/evidence/M8.1/MOUNT-RUN.md`.

### 16. Save-module gap edits — the complete list, final

Everything this change did inside `src/services/save/**`, and nothing else lives
there beyond the pre-existing code:

1. `save-service.ts` — new public **`settleCharacterRank(charId, doc)`**:
   `validateCharacterDoc` → read the durable record (there is no D8 cache) → no-op
   arm when unchanged → write through the existing `serializeOnTail("characters")`
   and `writeRecordWithRotation`. No `profile`/`settings` transaction, no
   `lastSettledRunId`, no §11.1 transition, no emission; a storage failure
   propagates (there is no cache to roll back).
2. `save-service.ts` — the exported result type **`CharacterRankWrite`**
   (`written: true` | `unchanged` | `rejected`, each carrying `charId`), shaped like
   the other ports' results rather than throwing, because
   `SaveInputRejectedError`'s message is pinned by
   `tests/save/service/diagnostics.test.ts` to `/^saveSettings: input rejected \(/`
   and that class is not barrel-exported — throwing it from a new port would either
   red that test or widen the barrel.
3. `save-service.ts` — a private **`characterDocsEqual(a, b)`** that
   `characterEqualsDefault` now delegates to, so "is this record still the
   default" and "would this write change anything" cannot drift apart.
4. `save-service.ts` module header — the D8 paragraph kept verbatim, followed by
   the dated revision note (O-2; §8.1.2's *"today's write path"* wording not
   matching the measured code; `tier` still un-computed, E-12.1).
5. `index.ts` — `type CharacterRankWrite` added to the barrel's type exports
   (+1 line; no runtime export changed), because §3 forbids the `app` layer a deep
   import.

**Zero** other save edits: none for T6 (the existing `settleRun` already *is*
T6 — a profile-only write in T1's account-half shape, through the same
single-writer queue), and none for write accounting (the counter lives in the
mount's `writes()` and in the spec's IndexedDB journal; the save module gained no
instrumentation). `SaveBoundary` and `SettleResult` are unchanged, and the owner
has accepted the §8.1.2 divergence itself — the `12-save.md` correction is
dispatched elsewhere, and no design doc was touched here.

### 17. Files, measured sizes, and the read-back

`wc -l` read back from disk after the final edit round. "Read back" = the file was
re-read from disk after its last modification (structure inventory for the two
largest: every `export`/`describe`/`it` line plus the tail; full read for the
smaller ones and for the regions this round patched).

| Path | Lines | Notes |
|---|---|---|
| `src/app/dev/save-lab-run.ts` | 207 | new; 8 exports; run driver |
| `src/app/dev/save-lab.ts` | 722 | new; the gated mount, 12 top-level exports |
| `src/app/dev/save-lab-run.test.ts` | 271 | new; 18 tests, 4 describes |
| `src/app/dev/index.ts` | 100 | modified; dev barrel |
| `src/app/main.tsx` | 109 | modified; `mountSaveLab` at lines 49 and 64, inside the existing DEV guard |
| `src/services/save/save-service.ts` | 1990 | modified; gap edits §16.1–§16.4 |
| `src/services/save/index.ts` | 44 | modified; `type CharacterRankWrite` at line 23 |
| `tests/browser/m8-save-reload.spec.ts` | 938 | new; 3 `@M8` tests |
| `tests/save/service/character-rank.test.ts` | 398 | new this round; 7 tests, §11 |
| `docs/evidence/M8.1/MOUNT-RUN.md` | (this file) | the line count of this file is measured at the end of the write, in the report |

No file in `scratch/**`, `docs/design/**`, or any dependency manifest was touched;
`pnpm install` was never run.

### 18. Not verified, stated plainly

- Whether the **production** bundle would behave correctly if the lab were un-gated:
  the build proves the dev graph is *absent* (§9.5), which is the D-11 requirement;
  it says nothing about running the save service outside a dev build, and no such
  product exists to test.
- Non-Chromium engines: `playwright.config` runs one project (chromium) with one
  worker; Firefox/WebKit IndexedDB behaviour is unmeasured.
- Real quota/eviction behaviour, and multi-tab contention on the single writer:
  neither is exercised by anything in this change.
- Non-zero-essence crediting, for the reason given in §13 — it needs shipped
  content.
- Cross-record §5.4 repairs (§14), and whether `tier` or `runsCompleted` should
  ever move on a settle: E-12.1 and the missing rulebook row respectively.
- `pnpm run lint` as a single command still exits 1 on the 23 pre-existing
  prettier reds; per-file eslint and prettier on my nine files are 0 (§9.7).

### 19. Final combined confirmation, after the last edit

The last code edit in this round landed before §9.1–§9.7 were captured; after
those captures the only file changed was this one. One more combined pass over the
three suites this task touches, so the record ends on the tree's final state:
`pnpm exec vitest run tests/save src/app/dev tests/architecture` → exit 0

```
 Test Files  44 passed (44)
      Tests  626 passed (626)
   Start at  20:08:33
   Duration  6.51s (transform 4.56s, setup 0ms, import 10.06s, tests 27.20s, environment 3ms)
```

626 = 532 (`tests/save`, including the 7 new arms) + 30 (`src/app/dev`) + 64
(`tests/architecture`). `pnpm exec eslint` over every file I touched → exit 0;
`prettier --check` over all nine files plus this document →
`All matched files use Prettier code style!`; the five artifacts re-measured at
104558 / 47888 / 2931 / 2205 / 4258 bytes, unchanged from §10.

---

## FIX ROUND 2 (2026-11-05, coordinator adjudication R2-F1 … R2-F8)

Two files changed in this round: `tests/browser/m8-save-reload.spec.ts`
(938 → 1912 lines, measured with `wc -l`) and this document, appended here. No
`src/` file was touched, no product API was added, no other test was touched.
Every cited line was read before it was edited: all eight findings' cited lines were
real (each is quoted in the worker's report), and §24 records instead the citations
this round's own comments got wrong on the first draft, and the real lines.

### 20. R2-F1 — the seeded durable profile, and which §15.5 groups now discriminate

**The defect, verified before editing.** At the before-reload capture, three of the
four groups §15.5's M8 row names (`Essence, unlocks, permanent-upgrade levels and
statistics`) held their F1-fresh defaults, so a load that dropped a domain and
re-defaulted it (§7.4's repair observable) deep-initialised to the same document and
the deep-equal passed. The old `expect(credited.profile?.currency.essenceBalance).toBe(0)`
asserted a value the *buggy* read also produces — `AGENTS.md` §6's third M0 lesson
(an expected value that can coincide with the buggy value).

**What was added.** `seedDurableProfileFixture(page)` runs on `/` **before** the lab
boots, through the page's own module graph (Vite-served `/src/services/save/*.ts`,
the house idiom from `m7-game-render.spec.ts:100-105`), and writes through the real
mechanism: database `horden-save` v1, store `profile` (+ `profile_backup`, the pair
the service itself opens), key `local`, value
`JSON.stringify(constructEnvelope({ …, integrity: { algo: "fnv1a64", value:
fnv1a64Hex(canonicalPayload(payload)) } }))` — the shape `composeWriteText` writes
(`save-service.ts:1769-1794`). `saveVersion` and `contentVersion` are read from
`migrations/index.ts` and `content/registry/resolver.ts` at runtime, not retyped:
`SAVE_VERSION` "1.1" means no migration step runs, so a clean load stays class
`loaded` with no write-back. The seed is read back and compared to the text that was
put, so the fixture's own presence in the store is an assertion, not an assumption.

| §15.5 group | seeded value | F1-fresh default | discriminates after the reload? |
|---|---|---|---|
| Essence (`currency.essenceBalance`) | 250 | 0 | **yes** — `toBe(250)` + `.not.toBe(0)` |
| Permanent-upgrade levels | 3/2/1/4/2 | all five 0 | **yes** — `toEqual(FIXTURE_META_LEVELS)` + `.not.toEqual(all-zero)` |
| Unlocks (`ownedCreatureIds`) | `["emberling","m8-fixture-second-creature"]` | `["emberling"]` | **yes** — exact array + `.not.toEqual(starter-only)` |
| Statistics | rulebook defaults, `creaturesUnlocked: 2` only | `creaturesUnlocked: 1` | **yes, through the fold** — see below |
| `lastSettledRunId` | 0 (legal u32) | 0 | no **before** the convert; after it, `SEED_A` ≠ 0 → yes |
| `progress`, `achievements` | not seeded (defaults) | defaults | **no — still vacuous**, stated rather than left to inference |
| `settings` domain | not seeded (the finding asked for the profile) | F1-fresh | **no — still vacuous**; `boot.settings` is asserted as `"F1-fresh"` so the vacuity is named, not hidden |
| `characters` (rank doc) | earned by the settle, not seeded | default doc | **yes** — the folded doc ≠ default, and the store's KEYS are now read (finding F7) |

**`§6 test fixture` — stated as §6 requires.** These values are invented for the
test. No product rule derives 250 or 3/2/1/4/2; nothing "earned" them. They exist to
put every named group's expected value out of reach of the buggy read.

**Statistics is not "the group the fixture does not move" — it discriminates on both
axes (fix round 3, finding L1, 2026-11-05).** The fixture *does* move one statistics
field: `creaturesUnlocked: 2`, and it must — the seeded D3 carries two ids, so §5.4's
derivation row (`creaturesUnlocked` = `unlocks.ownedCreatureIds.length`) makes a
fixture carrying `1` a fixture the loader repairs, and a repaired load writes back.
So the seed already differs from the F1-fresh default (`1`, §2.4's default row) at
capture, and the convert then moves the group off it again: after the fold it reads
`{totalRuns: 1, bestRunScore: 100, totalPlaytimeS / bestSurvivalTimeS: 10.0166…,
creaturesUnlocked: 2}` — the deep-equal catches a dropped-and-re-defaulted D4 on the
seeded value AND on the folded values, and the folded values are provably *earned*.
The rest of D4 is deliberately the rulebook zero-start, because a fixture out of
grammar with §5.4 is a repaired fixture — that is the reason, and it binds only the
other fields.

**Legality, verified against the grammar rather than assumed.** essence int ≥ 0 with
no maximum; levels are 0..10 ints (`validate.ts:420-426`); unlock ids are non-empty
strings, sorted and deduped, with the starter re-added (`:489-559`) —
`"m8-fixture-second-creature"` sorts after `"emberling"` on purpose so the fixture is
already in canonical order; `lastSettledRunId` is a u32 so it is seeded as `0`, never
`null` (`:1121-1133`, where `null` is the repair shape). The second creature id is a
lab-only string: §6.6.3's registry-id pass is the identity when no resolver is wired
(`profileIdPass`, `save-service.ts:1445-1486`) and the lab wires none
(`save-lab.ts:328-336`; `this.resolver = options.resolver` at `:689`), so the grammar
accepts it unchanged. Measured: boot class `loaded`, `writeBack` false, zero console
errors, and the read-back profile deep-equals the fixture.

**Falsification, measured.** A throwaway probe (`/tmp/m8probe/falsify.mjs`, a
Playwright-library script against the dev server — **not** part of the committed gate)
seeds two mutations of the same fixture and reads what the app then reports:

```
--- mutate=dropped ---          (currency/metaUpgrades absent from the payload)
boot class: repaired   essence 0   levels {vitality:0,…all zero}   unlocks ["emberling"]
--- mutate=outofgrammar ---     (levels.vitality = 99, above META_UPGRADE_LEVEL_MAX)
boot class: repaired   essence 250  levels {vitality:10,…}          unlocks both ids
```

Both halves of §6's requirement are satisfied: the buggy read (`0`, all-zero) cannot
coincide with the expected read (`250`, 3/2/1/4/2), so the new `toBe`/`toEqual` and
`not.toBe`/`not.toEqual` pairs both fire on it; and the boot-class assertion
(`toBe("loaded")`) fires on **both** mutants, which also makes it the live guard that
would shout if a grammar change ever made this fixture illegal.

### 21. R2-F2 — the content thresholds now sit on the same capture kind the control uses

**The trap, verified.** The thresholds were applied to `page.screenshot({fullPage:
true})` while §15.4's flat control captured the canvas *element*. Measured on this
route, the viewport is 1288×900 = 1,159,200 px and the canvas box is 1280×720 =
921,600 px, so **237,600 px lie outside the canvas** — and a fullPage capture of the
bare route, with no lab and no game content, decodes to **237,600 non-background
pixels in 2 colours** (the page background is not the canvas's clear colour). The
>5,000 / >3 thresholds were therefore payable entirely by chrome, and the control
varied two things at once: whether the lab mounted, and which capture kind was
measured.

Now: `canvasRegionCapture()` (an element-scoped capture clipped to the canvas bbox)
is used by **both** sides — the main scenario thresholds it, and §15.4's flat control
measures the identical kind with the identical `PNG_MIN_NON_BACKGROUND` /
`PNG_MIN_COLOURS` constants, which are now named once instead of being re-typed as
literals in two places. The §15.5-named fullPage files are kept, asserted non-empty,
and tied to the measurement (`fullPage ⊇ region`, asserted on both colour count and
non-background pixel count) so the named artifact cannot drift away from what was
measured. The measured figures go **into** the two JSON artifacts under `capture`, so
they are on disk rather than only in a comment:

| capture | size | colours | non-background px |
|---|---|---|---|
| before-reload, canvas region (thresholded) | 1280×720 | 626 | 374,879 |
| before-reload, fullPage (named artifact) | 1288×900 | 626 | 612,479 |
| after-reload, canvas region (thresholded) | 1280×720 | 606 | 158,196 |
| after-reload, fullPage (named artifact) | 1288×900 | 607 | 395,796 |
| §15.4 flat control, canvas region | 1280×720 | **1** | **0** |
| bare route, fullPage (the trap, measured) | 1288×900 | 2 | 237,600 |

**What those pixels actually are, stated plainly.** They are the mounted **lab's own
painted surface** lying inside the canvas bounding box — the panel is `position:fixed;
left:8px; top:8px` (`save-lab.ts:361`) and the canvas fills the viewport, so the
panel is inside the box. **This route draws no game content into the canvas at all**:
a capture of the canvas's own pixels reads 1 colour / 0 non-background at boot, after
a driven run, after the convert and after the reload (measured by the same throwaway
probe; not asserted by the gate, because pinning the lab's pixel budget is not this
gate's claim). So this control earns exactly what §15.4 asks of a capture — *the gate
ran against the mounted lab, not a blank document* — and not more. The persistence
claim is the JSON deep-equal and the write journal, which is also what §15.5's own
"the PNG is required as evidence for a human, not as a test oracle"
(`14-testing.md:944`) says a PNG in this table is for. The pixel floors are kept
because they are §15.4's triviality control (AGENTS §4: a spec that passes on a blank
page asserts nothing) — a lower bound on "there is a page here", never a visual diff
or an expected pixel value, which is what `:944` actually excludes.

### 22. R2-F3 — the zero-console-errors clause, shown able to fail

`assertNoErrors` had never been demonstrated to observe anything: nothing in the
suite injected a `console.error` or a `pageerror`, and its survival across
`page.reload()` was assumed. The §15.4 control test now injects exactly one
`console.error` and exactly one thrown `Error` (thrown from a `setTimeout`, so it
arrives as a real `pageerror` and not as the `evaluate` rejection), waits by poll for
delivery, and asserts the collector holds **exactly those two strings** — no more, no
fewer. Then it calls `page.reload()` and injects one more, asserting the third is
collected while the earlier two are still in the array: that is the proof the
collector is Node-side and survives navigation, which is what the main scenario's
"zero errors across a reload" silently depended on. The main scenario's zero-error
assertion is untouched — it was not weakened, only shown to be live. The probe strings
travel as the `evaluate` **argument**: a page-side function is serialized by source
and cannot close over a Node-side constant (measured before the fix: the first draft
of this block would have thrown a `ReferenceError` in the page).

### 23. R2-F4 — the whole journal instrument at every event point

Every "≤" / single-key bound became an exact-map bound, via two helpers
(`expectJournalInstrument`, `expectWriteAccounting`), at all seven discrete event
points: boot, after the guest settle, after the convert, after the reload, after the
re-delivered drive, after the rejected convert, after the second bank. Nothing was
removed by this helper pass — every pre-existing assertion in the file is still
there; the bounds were added beside them. One in-scope qualification (fix round 3,
finding L5, 2026-11-05): one pre-existing assert was inverted **by design elsewhere in
the same round** — boot `profile` `"F1-fresh"` → `"loaded"`. The §20 fixture makes
`loaded` the correct boot class for the profile, and the F1-fresh coverage moved to
the two stores the fixture does not seed (`boot.settings`, `boot.characters`). Quoted
here, as it now stands: `expect(writesAtBoot.boot.profile, …).toBe("loaded")`.

| event | `committedTx` (exact) | `readwriteTxStarted` | `puts` (exact) |
|---|---|---|---|
| boot | `{}` | 0 | `{}` |
| guest settle | `{"characters+characters_backup": 1}` | 1 | `{characters: 1}` |
| convert | `{"characters+characters_backup": 1, "profile+profile_backup": 1}` | 2 | `{characters: 1, profile: 1, profile_backup: 1}` |
| reload | `{}` | 0 | `{}` |
| re-delivered drive | `{}` | 0 | `{}` |
| rejected convert | `{}` | 0 | `{}` |
| second bank | `{"profile+profile_backup": 1}` | 1 | `{profile: 1, profile_backup: 1}` |

`abortedTx` 0, `adds {}`, `deletes {}` and `otherStoreCalls` 0 are asserted at every
point, plus `writes.failures` and `writes.notices` empty and the exact per-event
`writePortCalls` / `guestSettles` / `converts` / `runsDriven` / `laneD` maps. Two
things worth reading in the table: the guest settle puts **one** record and not two,
because §9.2's one-deep promote skips the backup when there is no previous record
(`save-service.ts:1753-1755`) even though the transaction spans both stores; and
`profile_backup` is put at all **only because of finding F1's fixture** — before this
round there was never a previous profile record, so the rotation the spec has been
describing was not on the measured path, and now it is.

`profileChangeNotifications` is deliberately **not** bounded to zero, and the helper
says why in a comment: the notification also fires on clean reads
(`save-service.ts:775`), so a zero bound there would be asserting something the
product does not promise.

### 24. R2-F5, R2-F6, R2-F7 — the three low findings

**R2-F5 (`deepEqualsRecorded: true` typed before the comparison).** Verified: the old
line read `deepEqualsRecorded: true,` inside the object literal that *became* the
after-reload artifact, with the file-vs-file comparison 20-odd lines further down —
so the artifact asserted a fact the gate had not yet established. Now the flag is
computed from the before-reload artifact **read back off disk**, by the same
independent path walk the gate uses
(`changedPaths(beforeArtifact.saved, afterReload).length === 0`), that result is
asserted `true`, and only then is `M8-saved-after.json` written; the file-vs-file
comparison still runs afterwards on the final bytes, and the artifact's own flag is
re-read and asserted. Nothing was deleted from the comparison.

**R2-F6 (comment contradicted the code).** Verified: the doc-comment claimed the
allowlist catches names *"that do NOT start with `horden`"*, while
`isSaveStore`/`otherStoreCalls` implement an **exact allowlist of the seven real store
names plus `meta`**. The behaviour is what the gate wants — a prefix test would
silently pass a new `horden-*` store — so the **comment was rewritten to say what the
code does** (exact list, `SAVE_STORE_NAMES` at `idb.ts:73-81`, plus `meta` counted
even though nothing in `src/` creates it), and it names finding F6 as the reason. The
main scenario's own assertion that the allowlist covers the real stores is unchanged,
so the allowlist stays checked against the database the product actually opens rather
than against a comment.

**R2-F7 (`toMatchObject({characterIds: ["emberling"]})` echoed a lab constant).**
Verified: `saved()` builds `characterIds` from the lab's own `knownCharacterIds`
(`save-lab.ts:619`, returned at `:624`), so it reports `["emberling"]` on a page whose
`characters` store is provably **empty** — the old assertion could not fail. The gate
control now asserts both halves: the lab's claim (`toEqual(["emberling"])`), and
`readCharacterStoreKeys(page)` — a real `getAllKeys` on the store, through the
service's own `openSaveDb()` so the read can never fabricate a half-built database —
which reads `[]` there, and that is exactly §6.8's "defaults are read, never written"
made visible. The durable direction moved to where it is a fact about bytes: the main
scenario requires `[]` before the settle, `["emberling"]` after it, the same single key
across `page.reload()`, and still one key after the re-delivery and the second bank.

**Citations this round's comments got wrong on the first draft, and the real lines**
(all re-read before use; none changed a conclusion): `composeWriteText`
`save-service.ts:1769-1794` (not 1743-1757, which is `writeRecordWithRotation`); the
§9.2 promote-skip at `:1753-1755`; the resolver wiring at `save-lab.ts:689` (not
`:693`); `profileIdPass` at `save-service.ts:1445-1486` (not `:1479`); the unlock
grammar at `validate.ts:489-559` (not `:501-543`); `CONTENT_VERSION` at
`resolver.ts:68`; §15.5's "not a test oracle" paragraph at `14-testing.md:944` (not
`:945`); `characterIds` at `save-lab.ts:619`/`:624`; the lab panel's inline style at
`save-lab.ts:361`.

### 25. R2-F8 — the §15.4 blank-page control here is a `page.route` simulation, and why that is equivalent

§15.4's blank-page row says *"Run each milestone's Playwright spec against a server
serving an empty document (no app bundle) with the same commands"*
(`14-testing.md:919`). This spec implements it with `page.route("**/", …)` fulfilling
`<!doctype html><title></title>` and then `page.goto("/")`, rather than by starting a
second HTTP server. **It is a simulation of that procedure, and the record should say
so.** It is equivalent on the axis the control exists to test, because the route
handler replaces the response for the document URL *before* navigation: the browser
receives an empty document and never receives the bundle. That the simulation actually
holds is asserted, not assumed — the test requires `canvas` count 0,
`script[src='/src/app/main.tsx']` count 0, `[data-save-lab]` count 0, and only then
requires the M8 read to **reject**. A server that really served an empty document
would produce exactly those four observations plus the same rejection; anything the
spec could observe differently between the two is not something the spec observes.
What the simulation does **not** cover: a server that 404s, serves a malformed
content-type, or is unreachable — three different failure modes that would each need
their own control if anyone wanted to claim coverage of them. The control was not
restructured in this round, per the finding.

### 26. This round's gates, verbatim, after every edit had landed

Sizes measured with `wc -l`: `tests/browser/m8-save-reload.spec.ts` **938 → 1912**;
this document **670 → 1023**, re-measured after the last append landed. Appends only:
sections 1–19 were not rewritten.

**Gate 1 — `pnpm exec prettier --check tests/browser/m8-save-reload.spec.ts
docs/evidence/M8.1/MOUNT-RUN.md`**

```
Checking formatting...
All matched files use Prettier code style!
EXIT=0
```

**Gate 2 — `pnpm exec playwright test m8-save-reload`**

```
  ✓  1 …m8-save-reload.spec.ts:946:3 › @M8 settle a short run, record saved(), reload,
       and read back the same durable state — no double credit, exactly one durable
       write per event, zero console errors (1.3s)
  ✓  2 …m8-save-reload.spec.ts:1697:3 › @M8 gate control: the lab and the test API
       exist only behind ?save=1 (260ms)
  ✓  3 …m8-save-reload.spec.ts:1754:3 › @M8 vacuity control: an empty document and a
       flat capture both fail the M8 assertions (387ms)

  3 passed (2.9s)
```

**Gates 3 and 4 — `pnpm run test:browser`, twice over the final bytes**

```
  11 passed (25.7s)   # run A
  11 passed (25.7s)   # run B
```

`diff` of the two runs' `shasum -a 256` output over the M8 artifacts is empty —
byte-identical, not merely same-sized. The five §15.5-named files plus the two new
region captures:

| artifact | bytes | sha256 (identical in both runs) |
|---|---|---|
| `M8-before-reload.png` | 104,972 | `71ff811ddc49f84ae19370bb6d8c90e6e757603e45af9a3b5046e86225dad9f9` |
| `M8-after-reload.png` | 47,888 | `90f394973dfc5597217e59fc504f1cdfaa79dd8eeed05b2513b58aa5968d1583` |
| `M8-saved-before.json` | 4,258 | `3612ab0e8d5749d2c258f770992314de0f8997655ba5b79b25f60043cb0b4f95` |
| `M8-saved-after.json` | 2,843 | `9879e257723078cd159a228fa701d605b98724615224e224b36ad004211f72b2` |
| `M8-control-flat-canvas.png` | 4,258 | `3b41a665d49fc5a41509294b57358346ed2dc3892d96567916067c4cd9956c46` |
| `M8-before-reload-canvas.png` (**new**) | 103,578 | `293eabe06bb50b144f2e8555aa12c4b01c165a2c53af88a06501a3688a466cb8` |
| `M8-after-reload-canvas.png` (**new**) | 46,718 | `aa22fc8f33766696ecef4caa7f4ed5471bec80f8886151f5b8476ab48cb8ff9d` |

Two of the named files moved off their pre-fix hashes and both moved for a stated
reason: `M8-before-reload.png` (104,558 → 104,972) because the lab panel now reports
the seeded 250 essence, the five non-zero upgrade levels and the two unlock ids, and
`M8-saved-before.json` (2,931 → 4,258) / `M8-saved-after.json` (2,205 → 2,843)
because they now carry the `capture` measurements and the `seededFixture` block.
`M8-after-reload.png` and the flat control are unchanged (`90f39497…`, `3b41a665…`) —
the after-reload panel text and the blank-page canvas are the same bytes as before
this round, which is the expected null: neither was affected by the fixture.
The two new region captures are disclosed here because they are new files in
`artifacts/browser/`; §15.5's named four are all still written, unchanged in name.

**Static gates.** `pnpm exec eslint tests/browser/m8-save-reload.spec.ts` → exit 0.
`pnpm exec tsc --noEmit` reports **nothing in this file**; it does report two
`TS6133` unused-symbol errors in `tests/save/service/character-rank.test.ts`, which
is not one of this round's two files and was not touched — stated rather than hidden,
because it means the repo-wide `pnpm run typecheck` is not green for a reason
independent of this change. `pnpm run lint` as a single command is still red on the
23 pre-existing prettier findings recorded in §9.7; unchanged by this round.

**Correction note (2026-11-06, note-only — the original sentence stands as a
dated observation of the mid-round state and is not altered):** the `TS6133`
redness reported above was true when written, but only transiently.
Coordinator's measurement, recorded verbatim: "that was true only transiently
while a concurrent fixer held that file mid-edit; coordinator measured
`pnpm run typecheck` exit 0 at 23:04, 00:04 and again in the 00:4x hour on the
final tree, and the file's final state carries 533 passing tests in the
suite." Independently, this correcting session re-ran `pnpm run typecheck` on
the final tree on 2026-11-06 and measured **exit 0** with no diagnostics.
Corrected now: the final-tree repo-wide typecheck is clean, on both measurements.

### 27. What this round did not verify, stated plainly

- **The fixture's values are invented.** 250 essence and 3/2/1/4/2 are not earned by
  anything and no rule derives them; they exist to put the expected values out of
  reach of the buggy read (§6's requirement on an expected value, not a claim about
  progression).
- **Three groups in the deep-equal are still vacuous**: `progress`, `achievements`,
  and the whole `settings` domain are left at their defaults, so a load that dropped
  one of *those* would still deep-equal. Named in the spec header and in §20's table
  rather than left to inference. `progress` and `settings` stay closable by seeding
  those domains too, which finding R2-F1 did not ask for; it is a small, obvious
  follow-up. `achievements` is not closable by seeding — fix-delta finding F-3: its
  vacuity is STRUCTURAL in MVP, 12 §2.7 reserves D7 as an always-empty field and
  `validate.ts`'s `ACHIEVEMENTS_DECLARED` treats a non-empty D7 as "a defect, not a
  feature"; closable only by a §2.7 amendment or a raw-store read (the `getAllKeys`
  idiom) in place of the deep-equal, not by seeding.
- **The region capture's pixels are the lab's surface, not the game's.** This route
  draws nothing into the canvas (§21), so the region thresholds evidence "the mounted
  lab was captured", never "the game rendered". The persistence claim is the JSON
  deep-equal and the write journal.
- **Two claims in §20/§21 rest on throwaway probes, not on the committed gate**: the
  falsification table (`/tmp/m8probe/falsify.mjs`) and the canvas-is-flat-at-every-stage
  measurement (`/tmp/m8probe/probe2.mjs`, a 2D readback after `drawImage`, the
  `m0-canvas.assert.ts` idiom, against a temporary Vite on port 5199 since stopped).
  They were not committed because this round's write scope is two files. Their numbers
  are recorded here so a reviewer can recreate them; they are **not** re-checked on
  every run of the gate.
- **The blank-page control is still a `page.route` simulation** (§25), and does not
  cover a 404, a wrong content-type, or an unreachable server.
- **The exact journal maps are a pin against today's write path.** They are the point
  of finding F4, but they mean a future legitimate write — a write-back at boot, a
  quarantine add, an extra promoted backup — will fail this spec loudly and must be
  updated in the same change that adds it, with the reason.
- **Still unmeasured, as in §18**: Firefox/WebKit IndexedDB behaviour (the config runs
  chromium, one worker), real quota and eviction, multi-tab contention on the single
  writer, and non-zero-essence crediting — the last of which is why the essence lane
  is exercised as a *zero-delta fold of a non-default base*, and no more.

## FIX ROUND 3 (2026-11-05, round-2 review, coordinator-adjudicated M1 + L1–L5)

### 28. Round 3 — wording, citations, and one terminal bound

Five wording/comment findings and one added assertion group; no assertion value moved,
no test was added (3 browser tests in this file before and after).

- **M1 (med):** the spec header now *names* the three still-vacuous deep-equal groups
  — `progress`, `achievements`, and the whole `settings` domain — dated by design,
  mirroring §20's table (deliberately left at defaults; `progress`/`settings`
  closable by seeding those domains too, which R2-F1 did not ask for — a named
  follow-up; `achievements` structural, not closable by seeding, per the §27
  amendment and fix-delta finding F-3). §27's claim that
  they are "named in the spec header and in §20's table" is true as of this round;
  §27 itself was not edited.
- **L1:** the false "statistics is left at its rulebook values on purpose" / "the one
  group the fixture does not move" claim was corrected in all three places (spec
  header bullet, the post-reload statistics assert **message**, and the §20 paragraph
  above): the seeded `creaturesUnlocked: 2` ≠ the F1-fresh `1` (§2.4's default row) at
  capture, and the fold moves the group again — it discriminates from BOTH the
  fixture and the fold. The §20 table row itself was outside the named scope and
  stands; its "see below" now resolves to the corrected paragraph.
- **L2:** the notices bound's comment now says what the code does — a repaired load
  and a no-store-error F1-fresh load carry `notice: null` (`save-service.ts:765`,
  `:728`; the settings F1-fresh arm `:1008` is null unconditionally), so the bound is
  belt-and-braces for this spec and the boot-class assert is the real guard.
- **L3:** every `12-save.md` LINE cite this round flagged was replaced with a house
  section-anchor cite (spec ×6, `validate.ts` ×3, `idb.ts` ×1), each verified against
  the section before writing. Two of the dispatch's suggested section names were
  wrong and the verified ones went in: the one-version note and the store inventory
  are §3.2's (§2.1 is D1 Currency), and the creaturesUnlocked derivation and the
  sorted/unique rules are §5.4 **table rows** (§5.1 carries only the type-sketch
  comment; §5.1's `lastSettledRunId` sketch line is the correct anchor for the "u32;
  0 = no run settled yet" cite, as the dispatch directed). The +4 drift arithmetic
  checked out line-for-line (:485→:489, :233→:237, :237–243→:241–247, :549→:553,
  :552→:556). Deliberately NOT touched: the runtime `rule:` strings in `validate.ts`
  (e.g. `"12-save.md:549 (05 §11.4)"`) — repair-report data asserted by the headless
  suite, and this round's `src/` edits are comment-only by mandate; other stale line
  cites elsewhere in `validate.ts` predate this round's named sites and stay.
  **Fix-delta review, finding F-4 (coordinator's written call), declares the same
  leftovers in `idb.ts`:** that file carries 29 `12-save.md:<line>` comment cites,
  measured 2026-11-06, of which the same +4 drift found above applies (spot-verified
  two of them that day: the one-version sentence cited as `12-save.md:233` from
  idb.ts:29/:47/:109/:115 now sits at `:237`; the store table cited as
  `12-save.md:237-243` from idb.ts:11/:66 now runs `:241-247` — the rows of the
  table whose header is at `:239-240`; the remaining cites were not individually
  re-measured this round). Full comment-cite conversion to house section anchors is
  **deferred to the save module's next functional touch** as a named follow-up:
  bulk comment churn at fix-round closure risks more than it fixes, and the hard
  requirements are met — zero live line cites in the spec, and the runtime `rule:`
  strings untouched.
- **L4:** the gate's journal coverage now ends where the test ends: the whole
  instrument is re-read once before the final `assertNoErrors` and held to the same
  exact map as the last bound (`committedTx {"profile+profile_backup": 1}`,
  `readwriteTxStarted 1`, `puts {profile: 1, profile_backup: 1}`), so a trailing read
  that triggers a same-key re-put reddens the gate instead of going uncounted. The
  write-on-read risk the bound closes is CORRUPT-record recovery, not a miss —
  fix-delta finding F-1 corrected this bullet's earlier draft, which claimed the
  F6-fresh arm "legitimately writes on a miss": on a miss `getCharacter` returns
  F1-fresh with `writeBack: false` and writes nothing (`save-service.ts:1195-1199`);
  the repaired write-back (`:1211-1213`) and the F6-fresh re-put (`:1292-1294`) fire
  only when a record exists but decodes bad with no good backup, and neither is
  legal on this clean path — the bound pins that no such write occurs. §23's "seven
  discrete event points" describes that round's pass and was not restated; this
  terminal bound is additional.
- **L5:** §23's "Nothing was removed" claim is scoped in place to the helper pass,
  with the one deliberate inversion disclosed and quoted — boot `profile`
  `"F1-fresh"` → `"loaded"`, correct because the fixture seeds that store; F1-fresh
  coverage lives in the two unseeded stores.

**Still true after this round:** the fixture's values are invented (§27), the region
capture evidences the lab not the game (§27), the blank-page control is a
`page.route` simulation (§25), and the exact journal maps — now including the terminal
bound — are a pin against today's write path: a future legitimate write must update
them in the same change, with the reason.

**This round's gates, verbatim, after every edit had landed (serial, single browser
runner, 2026-11-05).**

```
prettier --check (spec, this file, validate.ts, idb.ts):
  All matched files use Prettier code style!          exit 0
pnpm exec playwright test m8-save-reload:
  3 passed (3.0s)                                     exit 0
pnpm run test:browser   (run 1):
  11 passed (25.7s)                                   exit 0
pnpm run test:browser   (run 2):
  11 passed (25.8s)                                   exit 0
  — all seven M8 artifacts sha256-identical across the two runs
    (diff of the two per-file hash tables: empty; per-run table in the round-3
    worker report — byte-stability by design: fixed epoch stamps, per §20)
pnpm run typecheck:                                                     exit 0
pnpm exec vitest run tests/save:
  Test Files  30 passed (30)
       Tests  533 passed (533)                         exit 0
```
