# M8 — Persistence and meta: milestone evidence report

Prepared by a reviewer session (m8-rev-storage) that authored none of the subject matter;
transcribed from the coordinator's adjudicated ledger, with every file/line/doc citation
re-checked against disk. Items the author of this document could not verify are marked
**[recorded — not independently verified]**. Measured on 2026-11-05 08:32–08:36 MST at the
working tree of this session; the tree was quiescent for the files in this milestone's scope
(one parallel worker was writing `docs/evidence/M8/GATE-RUN.md` and task-6's
`tests/save/gate/**` — neither was opened, edited, nor included in the measurements below
beyond what the suite runner itself picked up).

## 1. Status

**complete-sim / unverified-render.**

***[corrected 2026-11-05, fix round — the sentence this replaces was false.]* The status is unchanged; the *reason* it was resting on was not. `14-testing.md` §15.5 **does** have an M8 row (`:938`): `pnpm test:browser -- --grep "@M8"`, the §8 reload scenario end-to-end (deep-equal across `page.reload()`, no double-credit, one durable write per event, zero console errors), and **four named artifacts** — `artifacts/browser/M8-before-reload.png`, `M8-after-reload.png`, `M8-saved-before.json`, `M8-saved-after.json`, PASS only if the JSONs deep-equal and both PNGs exist. §15.6's no-browser milestone is **M1**, and it says so in terms: *"exactly **one** milestone has no browser surface: **M1**"* (`:948`), *"**The boundary this section draws is M1, and it is the only milestone in it.**"* (`:950`). Citing `:923`/`:946` for "no surface in this milestone" therefore mis-read the table it was quoting.

**The route the status actually rests on is `14` §15.1 `:858`**, verbatim: *"**When the browser half is impossible** — no display, no headless Chromium, or a milestone whose surface is not yet mounted — the status is **"complete-sim / unverified-render"**, in those words, and it is left to the owner to accept. It is **never** called done."* The half is unexecutable **in this session** for measured reasons, not by design: the save surface is not mounted (`grep -rn 'SaveService\|SaveBoundary' src/app src/ui src/render` → **0 hits**; the only namers in `src/` are `core/contracts`, `core/events`, the `services` barrel and the save module itself), so there is no reload flow for a browser test to drive; what that flow should persist is still the owner's open guest-suppression call (`08-ui-ux.md:165-172`, recorded as "not yet dispatched" at `docs/plans/M8-GRILL-ADJUDICATION.md:60/:62`); and this is a headless session with no display.

**The mechanical duty is open and this document discharges none of it:** mount the save surface in the app, write the `@M8` Playwright spec, produce the four `:938` artifacts under `artifacts/browser/`. Measured as absent: `grep -rn "@M8" tests/browser` → **0 files**, and `ls artifacts/browser | grep -c M8` → **0** (the directory exists and holds only M0's two artifacts). Tracked as **M8.1**; it also sits outside this milestone's declared write scope — `15-roadmap.md:1287` gives M8 `src/services/save/**`, `src/content/schemas/**` (validators only) and `tests/save/**`, with no `src/app` and no `tests/browser`.

Per AGENTS §6 the status is stated in `14`'s exact words — **complete-sim / unverified-render** — left to owner acceptance, and this document still never calls M8 "done": the correction changes *why*, not *what*.

## 2. Gate evidence

**Milestone gate (`15-roadmap.md` §3.1, `:169`):** "Essence survives reload; a v1 fixture
migrates forward to the current version."

**Cross-reference:** `docs/evidence/M8/GATE-RUN.md` — **now on disk (first read 377 lines,
measured `wc -l`; final 529 lines with the §9 post-suite addendum — see the note below)**, written by the parallel gate-runner worker. This report cites it for two facts
and does not duplicate its tails: (i) the verbatim milestone gate command disclosure
(GATE-RUN §2) and (ii) the lint decomposition — `pnpm run lint` exits **1** solely because
`prettier --check .` flags **23 pre-existing files, none under `save/**`** (18 under
`scratch/**` + 5 in other milestones' territory); eslint and depcruise passed inside the run,
and the scoped check `pnpm exec prettier --check src/services/save tests/save` is clean
(GATE-RUN §5b/§5d). This author's own scoped-prettier re-run lands with the final tails
below.

**FINAL (post-gate-suite).** The dedicated gate integration suite **landed and was verified
by this author** on the coordinator's land-signal, 2026-11-05 08:57 MST:
`tests/save/gate/` = 3 files / **9 tests green** — `migration.test.ts` (3),
`round-trip.test.ts` (4), `durability.test.ts` (2). Whole save module: **27 files / 487
tests green**. Timeline recorded honestly: the suite did **not** exist at this document's
first measurement pass (08:32–08:36 MST — same absence independently measured and reported by
the gate runner, GATE-RUN §2); every volume figure below is from the re-run against the
post-landing tree. One §2 note per the coordinator: **GATE-RUN.md's §2/§6 tails are marked
"pre-gate-suite" — the post-landing addendum lives in **GATE-RUN.md §9** (`:383`,
"POST-GATE-SUITE ADDENDUM", confirmed by grep). GATE-RUN.md was 377 lines (§0–§8) at this
author's first read and now measures **529 lines**: §§0–§6 preserved, §9 appended. §9's
population figures (2321/2325 whole-suite, 27/487 save tree, 3/9 gate suite, +3/+9 delta)
were read by this author and **agree exactly with this author's independent re-runs** below;
the file was not edited by this author and its capture formatting remains the runner's to
vouch for.

Commands run **by this document's author** against the post-landing tree, 08:57–08:59 MST,
tails pasted verbatim:

1. `pnpm run test -- save` (the verbatim milestone gate command) → per AGENTS §10's own
   warning this **runs the whole suite** (the filter is bypassed; same live disclosure with
   its pre-gate tail in GATE-RUN §2); measured tail, **exit 0**:

   ```
    Test Files  226 passed | 4 skipped (230)
         Tests  2321 passed | 4 skipped (2325)
      Duration  191.95s
   ```

   Post-gate population: 227→230 files, 2316→2325 tests — the +3 files / +9 tests are
   exactly the gate suite (§2 FINAL above), a consistent delta. (The scratch/ probes inside
   the run — see §7.)

2. `pnpm exec vitest run tests/save/gate` (the gate suite, per-file):

   ```
    ✓ tests/save/gate/migration.test.ts (3 tests) 9ms
    ✓ tests/save/gate/durability.test.ts (2 tests) 12ms
    ✓ tests/save/gate/round-trip.test.ts (4 tests) 14ms
    Test Files  3 passed (3)
         Tests  9 passed (9)
   ```

3. `pnpm exec vitest run tests/save` (the save module):

   ```
    Test Files  27 passed (27)
         Tests  487 passed (487)
   ```

   Breakdown: gate 9 (migration 3 + round-trip 4 + durability 2), format 215 (integrity 26 +
   envelope 110 + canonical 68 + defaults 11), schema 101 (validate 54 + chain 23 +
   migration-step 24), storage 56 (quarantine 18 + records 13 + transactions 11 + schema 7 +
   rotation 7), service 52 (f-classes 16 + settle 8 + quarantine-copy 6 + settings 6 + d8 5 +
   queue 4 + lane-d 4 + purchase 3), meta 54 (settle 18 + meta 14 + stats 11 + unlocks 11).

4. `pnpm run typecheck` → `tsc --noEmit`, **exit 0** (clean), re-measured post-landing
   08:59 MST (also 08:22 MST pre-landing — clean both passes).

5. `pnpm run depcruise` → **`✔ no dependency violations found (320 modules, 1249
   dependencies cruised)`**, exit 0, re-measured post-landing.

6. `pnpm exec prettier --check src/services/save tests/save` → **`All matched files use
   Prettier code style!`** (the scoped save-tree check; the 23 repo-wide reds cited from
   GATE-RUN §5b are outside this tree and untouched by M8).

7. **The roadmap exit-gate's "paste the two hashes" duty.** The gate suite asserts digest
   equality silently, so the digests are pasted here from **this author's own recompute over
   the fixture bytes using the production functions** — not copied from any header. Exact
   reproducible command (probe written to `scratch/reports/`, run, deleted — same scratch
   disclosure as §7):

   ```
   $ mkdir -p scratch/reports && cat > scratch/reports/m8-digest-paste.test.ts <<'EOF'
     import { canonicalPayload } from "@/services/save/canonical";
     import { fnv1a64Hex } from "@/services/save/integrity";
     import v10 from "@/services/save/__fixtures__/profile_v1_0.json";
     import v11 from "@/services/save/__fixtures__/profile_v1_1.json";
     // one it(): d = fnv1a64Hex(canonicalPayload(fixture.payload)) for each fixture;
     // console.log(d, fixture.integrity.value); expect(d).toBe(fixture.integrity.value)
   EOF
   $ pnpm exec vitest run scratch/reports/m8-digest-paste.test.ts
     RECOMPUTED v1_0 = fc0473c27696cea2 | fixture literal = fc0473c27696cea2
     RECOMPUTED v1_1 = 53ad3e1f8885690b | fixture literal = 53ad3e1f8885690b
         Tests  1 passed (1)
   $ rm scratch/reports/m8-digest-paste.test.ts && rmdir scratch/reports
   ```

   **The two gate digests, VERBATIM — recomputed values equal both fixture literals
   (agreement; no stop-condition triggered):** v1.0 `fc0473c27696cea2`, v1.1
   `53ad3e1f8885690b`. (Independently corroborated this session: the chain golden test
   recomputes under the same functions, and an earlier hand-written JCS+FNV implementation
   of mine produced the same pair.)

**Delivered files, measured `wc -l`** (all under `src/services/save/` unless stated):

| file | lines | | file | lines |
|---|---|---|---|---|
| `types.ts` | 311 | | `stats.ts` | 150 |
| `canonical.ts` | 230 | | `settle.ts` | 184 |
| `integrity.ts` | 151 | | `meta.ts` | 172 |
| `envelope.ts` | 517 | | `unlocks.ts` | 80 |
| `defaults.ts` | 106 | | `quarantine.ts` | 167 |
| `validate.ts` | 1044 | | `index.ts` | 43 |
| `migrations/index.ts` | 193 | | `__fixtures__/profile_v1_0.json` | 25 |
| `migrations/step-1_0_to_1_1.ts` | 194 | | `__fixtures__/profile_v1_1.json` | 36 |
| `idb.ts` | 146 | | `save-service.ts` | 1706 |
| `storage.ts` | 548 | | **save module total** | **6003** |

Adjacent touched files (each verified at the cited line): `src/sim/index.ts` — 39 lines
total, the ONE approved added line `export type { RunResult } from "./progression/run-result";`
at `:39`; `src/core/contracts/index.ts` — 132 lines, the one-line placement record at `:132`;
`src/services/index.ts` — 8 lines (approved barrel append). Test tree: 24 files / 478 tests
(§2.2). **[recorded — not independently verified]** that `src/sim/index.ts` contains
*exactly* one M8-sourced line and nothing else changed in sim/content: verified the approved
line exists and no `src/content` file is in this milestone's write scopes; the "nothing else"
half rests on the board task scopes (tasks 1–17 record no other sim/content scope).

## 3. Decision log

Coordinator's adjudicated record, transcribed; the **verified** column marks what this
document's author re-checked against disk or primary rule text this session.

| # | Decision | Ruling + date | Reasoning (as adjudicated) | Citation | Verified |
|---|---|---|---|---|---|
| (a) | Canonical encoding = **RFC 8785 (JCS)** | coordinator ruling 2026-11-04 | JCS is the spec-defined canonical JSON form; lone surrogates, NaN/±Infinity and non-JSON-domain values MUST error — implemented as throws; exotic objects (Date/Map/Set/class/wrappers) refused via a prototype guard; the RFC's `toJSON` path is deliberately NOT implemented (§8-minimal) | <https://www.rfc-editor.org/rfc/rfc8785.txt>; `canonical.ts:29-30` (§3.2.2.2/.3 notes), `:90-104` (surrogate throws), `:113/:133` (exotic-object refusal), `:118-119` (null-prototype stays legal input); no code path invokes `toJSON` — the only textual mentions are the decision comment itself (`canonical.ts:210-230`; 4 mentions, at `:217`/`:221`/`:226`/`:228`, all prose and none a call site) | code ✓; URL as recorded, not fetched |
| (b) | Digest = **FNV-1a-64 over the canonical payload**, 16-hex lowercase | coordinator ruling | The 16-hex lowercase render matches §4.3's own example spelling; JCS-forever implication recorded (a scheme change would break every stored record's integrity — ruled §8-minimal); parse side stays permissive, construct side strict (REV-02) | `12-save.md` §4.2/§4.3, example digest line `:404` (`"value": "9f2c41ab77de0031"`); `integrity.ts:86` parse `/^[0-9a-fA-F]{16}$/` vs `:100` render `/^[0-9a-f]{16}$/`; `envelope.ts:62/:279` construct uses `isRenderedIntegrityValueHex` | ✓ |
| (c) | `SAVE_VERSION = "1.1"`; **CHAIN exactly one step** 1.0→1.1 | coordinator ruling 2026-11-04 (§13.3 + 15 §5 rationale, board task-2 text) | Chain gate is string-equality (`migrations/index.ts:155`) while classification is numeric (`compareSaveVersions`); they agree because the write side stamps canonical versions only (`MAJOR_MINOR_WRITE` + safe-integer components, REV-03/task-10) | `migrations/index.ts:64/:91-100/:155`; `chain.test.ts` "CHAIN ships exactly one step"; reviewer re-runs this round: string→numeric gate flip non-discriminating (101/101), padding unreachable via `parseEnvelope` | ✓ (reviewed first-hand) |
| (d) | Deps: `idb@8.0.4` (dep) + `fake-indexeddb@6.2.7` (dev), **exact pins** | **owner-approved 2026-11-04 22:52**; pins from registry manifests fetched that hour | Only persistence deps; no caret ranges; pkg/lockfile diff is the accepted cost of the approval — no other package.json edits | `package.json:53` `"idb": "8.0.4"` (dependencies), `:45` `"fake-indexeddb": "6.2.7"` (devDependencies); package URLs: <https://registry.npmjs.org/idb/8.0.4>, <https://registry.npmjs.org/fake-indexeddb/6.2.7> | pins ✓ in package.json; manifest fetch = coordinator's act **[recorded]** |
| (e) | Validator home = `services/save`; **recoverable, never throws** | coordinator ruling | "a save validation failure is repaired, never thrown, except where repair is impossible (F2/F4/F5/F6)" vs content validation, which fails loudly — save is user data | `12-save.md:882`; `validate.ts:290-307` guard wrapper; reviewer probe this round: 99 hostile inputs × typed outcomes, 0 throws | ✓ |
| (f) | **SaveBoundary = exactly three members** per `10` §11 | **owner-approved 2026-11-04 22:52** (shape); placement recorded 2026-11-04/05 | Owner-of-artifact wins (AGENTS §1): `10` §11 owns the interface, no widening; core cannot import `ProfileDoc` (L3) / `RunResult` (L2), so the declaration **lives in `services/save/save-service.ts:238`** with a one-line record at `core/contracts/index.ts:132` — a deviation from the 22:52 one-line approval summary's "declare it in core/contracts", **adopted and recorded here**; `12` §12.1's six-member echo (`12-save.md:1131-1143`: loadProfile/settleRun/purchase/loadSettings/saveSettings/subscribeProfileChange) stays **open for `10`'s owner (F-3)**, recorded-not-fixed | `10-modules.md:1448-1451` (three members: loadProfile/saveProfile/settleRun); `save-service.ts:235-238/:509`; `core/contracts/index.ts:132` | ✓ |
| (g) | `src/sim/index.ts` gains **one line** exporting `RunResult` | owner-approved one-liner | The only sim/content change in M8; the settle needs the type, not the module | `src/sim/index.ts:39` | line ✓; "only change" half **[recorded]** |
| (h) | `CharacterDoc` = **`12`'s four fields** | owner answer (INTAKE F-1) | bestRunScore / bestSurvivalTimeS / runsCompleted / tier — §5.1 shape, not the richer 05 §16 list; the 05 §16.5 dispute stays doc-side | `12-save.md:489-493`; `05-progression-meta.md:1085` (§16.5) | ✓ |
| (i) | §6.5 `createdAt` back-fill from the **input envelope's `updatedAt`**, no clock | coordinator ruling | Prose `:715` followed over the after-JSON example's `:693` value (`1793000000000` ≠ the record's `updatedAt`) — the JSON is the slip, escalated for the doc owner; the step reads its input only, never a clock (R-16.3); golden follows prose | `12-save.md:715` vs `:693`; `step-1_0_to_1_1.ts` header finding + back-fill branch; reviewer: golden diff measured — `createdAt = 1793040000000` = input `updatedAt` | ✓ |
| (j) | **T5 zero-fires in MVP** | design-stated, adopted as ruling | "in the MVP's normal flow, T5 fires zero times, because every D8 mutation is produced by a settle and therefore rides T1" — T5 named only for a future D8-without-profile change; R-18.8 keeps the event set to four | `12-save.md:909-920` (§8.1.1, `:920` quote); `01-core-rules.md:1115` (R-18.8, four events) | ✓ |
| (k) | Quarantine reason literals: **exactly one doc-named, four doc-silent** | coordinator §8 smallest-reversible + amend-queue | `migration_failed` is named by the doc; `integrity_mismatch`, `envelope_decode_failed`, `newer_than_build`, `content_id_unresolved` are flagged doc-silent — smallest reversible strings, queued as `12` amendments, vocabulary stays open (any string legal) | `12-save.md:657` (names `migration_failed` — grep-verified on the line); `quarantine.ts:13/:53-61` (one doc-named + four flagged) | ✓ |
| (l) | **fake-indexeddb preserves array own props** | coordinator probe, falsification rejected in writing | Node probe against `node_modules/fake-indexeddb/build/cjs/index.js`: a planted `[{decoy:1}]` with `record/reason/at` as own props returns isArray:true with the fields — so the `!Array.isArray` guard is load-bearing in test, belt-and-braces under spec browsers; the discriminating fixture re-pins the premise via the raw door every run | task-12 board record; `quarantine.test.ts` "array-guard OBSERVABLE"; reviewer re-run this round: delete ONLY `!Array.isArray` → that fixture RED, legal-elements fixture stays GREEN | ✓ (re-run first-hand) |
| (m) | **No `DECISIONS-REGISTER.md` exists** in this repo | measured | Decisions are recorded in this report instead — a named gap, not an oversight | `ls DECISIONS-REGISTER.md` → No such file or directory (this session) | ✓ |

## 4. Review ledger

Five review rounds on frozen revisions (AGENTS §2 batch-review method). Dispositions are the
coordinator's adjudicated record; where the fix left an artifact this session could inspect,
it is marked. Findings are closed per AGENTS §9: fixed, or rejected in writing, or explicitly
dispositioned (owner question / doc queue / no-action-with-condition) — none outstanding by
silence.

| Round | Finding | Disposition | Evidence / mechanism |
|---|---|---|---|
| **R1 — format** | REV-01 HIGH (digest not covering `firstCompletedAt` leaves) | **fixed** | two ProfileDoc leaf mutators added + length pin 19→21; discrimination: `firstCompletedAt` skip-break → RED → cmp-restore (board task-9) |
| | REV-02 MED (integrity case split) | **fixed** | construct-side lowercase-only `/^[0-9a-f]{16}$/`; permissive parse kept; both directions tested — this session verified `integrity.ts:86/:100` + `envelope.ts:279` render-form use |
| | REV-03 MED (write-side version grammar) | **fixed** (coordinator §8 ruling + task-10 supplement) | `MAJOR_MINOR_WRITE` no-leading-zero + `Number.isSafeInteger` components on both `saveVersion` and every `domainSchemas` value; parse side permissive, asymmetry pinned |
| | REV-04 MED (exotic objects encoded silently) | **fixed** | prototype guard throws naming the constructor / "exotic object" (`canonical.ts:113/:133`); null-prototype stays legal (`:118-119`) |
| | REV-05 LOW (safe-integer stamps) | **fixed** | construct-side only, parse unchanged |
| | REV-06 LOW (cap-value restatement in `types.ts`) | **fixed** | comment cites R-15.5 by ID only |
| | REV-07 LOW (superseded comment block) | **fixed** | deleted, second block kept |
| | R1 re-review (this reviewer's format slice): all REV items **PASS**; new findings **R2-F-1** (outer `parseEnvelope` catch-all unexercised) + **R2-F-2** (three stale comment citations) | **fixed** via board task-14 | throwing-own-key getter fixture present (`envelope.test.ts:350-368`); citations re-anchored at doc source |
| **R2 — storage** | F-1 HIGH (`await tx.done` resolve-after-commit unpinned) | **fixed** | discriminating blocked-version test + remove-await→RED proof (board task-8) |
| | F-2 MED (§8.3 `:939` step-2 literal vs §9.2 "immediately previous") | **owner question** — code correct, doc amendment queued | `12-save.md:939` vs `:1012` — both lines verified this session; see §5 |
| | F-3 LOW (hard-coded DB name in test) | **fixed** | `db-env.ts` imports `SAVE_DB_NAME` |
| | F-4 LOW (`value as QuarantineEntry` laundering) | **fixed** | `checkQuarantineEntry` read gate + both-direction test (`storage.ts:464-489`) |
| | F-5 MED (§3.2 `:233` lazy-create-on-first-write vs read doors opening the DB) | **owner question** — semantics untouched per ruling | `12-save.md:233` verified this session; see §5 |
| | REV2-01 MED (per-axis conjunction unpinned) | **fixed**, with one twist recorded: the axis-4 (array) fixture as first written was **falsified — then the falsification was REJECTED by measurement** (coordinator probe: fake-indexeddb preserves array own props) and the corrected own-props fixture discriminates | per-axis fixtures + delete-one-clause→RED proofs; **re-run first-hand by this session 2026-11-05: reason-clause delete → its fixture RED; finite-at delete → its fixture RED; `!Array.isArray` delete → own-props RED, legal-elements GREEN** |
| | REV2-02 MED (refuse-all vs skip-and-annotate on list poison) | **owner question** — list semantics left as built | see §5 |
| | REV2-03 LOW (got-diagnostic unpinned) | **fixed** | exact phrases "is an object without the { record, reason, at } shape," / "is a string," / "is an array," / "is null," pinned — present on disk, verified this session |
| | REV2-04/05 (test-hygiene items) | **fixed/recorded** per board tasks 11–12 | storage suite 18/18 quarantine, 56/56 module, re-run this session |
| | R2 round closure | **closed by the reviewer's own re-runs** (no blocker, no High outstanding) | final-slice re-runs 2026-11-05, all cmp-restored |
| **R3 — service** | REV3-01 MED (failed-write rollback clobbered shared pendingEmits/cache) | **fixed + verified — recorded as the epoch half alone** per the delta audit (the fix's discriminating suite landed with the epoch; later rounds re-confirmed) | board task-13 §1 |
| | REV3-02 MED (debounce test lacked the yield — control didn't vary) | **fixed** | yield inserted; delete-debounce→RED proof (board task-13 §3) |
| | REV3-03 MED (bypass write sites outside serialized tails) | **code-correct with the check landed later, via REV5-01** | serialization routed in task-13; the observable pin is `d8.test.ts:168` `maxConcurrent("characters") === 1` — present on disk, verified this session |
| | REV3-04 LOW (contentVersion mismatch log unpinned) | **fixed** | both-direction mismatch-log tests (board task-13 §4) |
| | REV3-05 LOW (settings failed-write permanent no-op) | **fixed** | §8.4 failed-write rollback/re-attempt text — now `12-save.md:953` (the task text cited ":955"; the line has shifted) — rollback + re-attempt test |
| | REV3-06 LOW (no validate-at-write gate at write sites) | **recorded, no action pending first caller** | this session confirmed: no `validate-at-write` seam in `save-service.ts` and **no consumer wires SaveService yet** (§7) — condition stands, see §5 |
| | REV3-07 (doc-side item) | **doc queue** | §5 |
| **R4 — meta** | REV4-01 MED (`applyPurchase` aliased five input sub-objects) | **fixed + discriminated** | fresh-copy mirror of settle's pattern; non-aliasing test; revert-to-aliasing→RED proof (board task-15 §1) |
| | REV4-02 | **coordinator break-list methodology — accepted** (no code) | break-lists must vary the axis they claim to vary (AGENTS §6) |
| | REV4-03 LOW (starter id spelled in three places) | **single-sourced** | `STARTER_CREATURE_ID` defined `unlocks.ts:47`; `validate.ts:92` + `defaults.ts` import it (verified this session); simultaneous-RED proof across defaults/validate/unlocks suites on transient rename (board task-15 §2) |
| | REV4-04 | **doc-queue items** (i: 05 §11.2 counter source; ii = E-1 — see §5) | — |
| **R5 — delta** | REV5-01 MED (§8.4 `:952` routing law had zero test signal) | **fixed** | characters-overlap test + break A3a→RED proof (board task-17 §1); pin at `d8.test.ts:168` on disk |
| | REV5-02 LOW (dedupe-scan catch swallowed silently) | **fixed** | injectable log port + fail-open copy test |
| | REV5-03 LOW (`WriteSpy.reset()` cleared hooks) | **fixed** | reset-pinning assertion |
| | REV5-04 LOW (`unlocks.ts` stale NOTE after single-sourcing) | **fixed** | rewritten to current truth (board task-16 §2) |
| | REV5-05 LOW (meta.ts cited a banner line for the cap) | **fixed** | re-pointed to the declaration `validate.ts:158` (board task-16 §3) |
| | REV5-06 (cap-value restatements from the final schema review — **F-S1-1**, this reviewer: `validate.ts:373` + test title restated "0..10") | **fixed** | ID/constant citations only; declaration `= 10` stays as the single legitimate site (board task-16 §1) |
| | R5 round closure | no blocker, no High | suite + gates re-run this session (§2) |

**Enforcement mechanisms named (AGENTS preamble requirement):** §3 layering — `pnpm run
depcruise` (0 violations, 320/1249, this session) **and** `tests/architecture/**` (**64 tests
green, 12 files**, measured this session: import-graph, determinism/float/clock lint tests);
§6 test law — mandated per-task vacuity RED/GREEN break pairs recorded on each fix task +
fresh-reviewer re-runs of the discriminating breaks (this session re-ran the REV2 axis trio
and the slice-1 sort/starter/throw/gate breaks first-hand); §2 independence — board task
write-scopes + reviews dispatched as batches on frozen revisions by sessions that did not
author the slice. **[recorded — not independently verified]**: the RED-proof transcripts for
rounds this author did not review (R1 originals, R3, R4 originals, R5 originals) rest on the
board task records and the landed tests, which this session re-ran green in aggregate (§2).

## 5. Owner open questions

The only items needing a human decision (AGENTS §8 — workers cannot reach the owner; the
coordinator escalates). None blocks the headless gate; each is recorded with its citation.

| # | Question | Citation |
|---|---|---|
| F-2 | §8.3 step-2 literal vs §9.2: on a write whose commit succeeds, §9.2 promises the backup holds the "immediately previous committed profile" — F-2 asks whether §8.3's in-transaction promotion literal fully states that promise, or the doc is stale (code judged correct at R2; **doc amendment owner call**) | `12-save.md:939` (put into `profile_backup`) vs `:1012` ("immediately previous committed profile"); `:945` interruption semantics — both lines verified |
| F-5 | §3.2 says the DB is "created lazily on first write," yet the read doors (`readRaw`, list/count) can open the database — is read-time opening sanctioned by the doc, or must reads stay closed-until-write? (code behavior kept per R2 ruling; **owner call**) | `12-save.md:233` — line verified this session |
| REV2-02 | `quarantineList` on a foreign planted entry: **refuse the whole list** (current behavior — one poison entry throws for every reader) vs **skip-and-annotate** (return the readable entries plus a defect note). Recoverability trade-off is a product call | `storage.ts:464-489` (read gate) + `quarantine.test.ts` refuse-all fixtures |
| E-1 / REV4-04-ii | `stagesCompleted` source-of-truth: 05 §11.2:777 credits it at settle as `+= 1` iff `outcome === 'victory'`; 12 §2.5 `:125`/§5.4 `:550` define it as **derived** (`count(progress.stages where completed)`) and repair recomputes **from the set, never the reverse**. The two are reconcilable only if victory always writes the stage entry in the same settle — which needs a `StageId` in `RunResult` (05's to add) **or** 05 §11.2 drops the row. MVP status quo: the chain golden pins the repair `1→0` (derived wins). **Owner/doc call** | `05-progression-meta.md:777` vs `12-save.md:125` and `:550` — all three lines verified |
| E-3 | Lane-D envelope carries the structurally-required `tick` field; the save side publishes the sentinel `-1` for "no valid tick" per the existing convention. The honest fix is retyping `GameEvent` to make `tick` absent for lane-D — that retype belongs to the **`core/events` owner**, not to M8 | `settle.ts:101` (sentinel), `save-service.ts:782` (published untouched), `core/events/index.ts:94-95/:169` (lane-D carries no tick) — verified |
| §6.5 slip | The §6.5 after-JSON example (`:693`) shows `createdAt: 1793000000000`, contradicting its own prose (`:715`: back-filled from `updatedAt` = 1793040000000). Prose followed; golden follows prose; **the JSON example needs the owner's edit** | `12-save.md:693` vs `:715`; `step-1_0_to_1_1.ts` header finding |
| R-15.5 arithmetic | `01-core-rules.md:808`: "total cost to max one upgrade = `Σ_{l=0..8} base × (l+1)` = `base × 45`" — with cap 10 the legal ladder is `0…9`, and the doc's own cost column sums to `base × 55`. **Rulebook line is arithmetically stale** (rulebook wins on numbers, AGENTS §1 — but this is the rulebook disagreeing with itself); code follows the cost column | `01-core-rules.md:808` (×45 literal verified) vs cost-column rows `:803-807`; `meta.ts:27` ("THAT range is 55") + ladder `:72-73` over `0 … META_UPGRADE_LEVEL_MAX - 1` |
| F-3 | `12` §12.1 echoes `SaveBoundary` with six members; `10` §11 — the owner — declares three. Recorded-not-fixed; **`10`'s owner** decides whether §12.1's echo narrows or the boundary widens (widening needs a new owner ruling) | `12-save.md:1131-1143` vs `10-modules.md:1448-1451`; `core/contracts/index.ts:132` record |
| §10.2 notice copy | The settings-corruption path's player-visible "notice" wording in `12` §10.2 is UX copy `08` owns — whether the current phrasing is invented or conforms is **08's call** | `12-save.md:1083` (§10.2, heading verified); copy-ownership class: AGENTS §1 owner-of-artifact |
| F-1 (05) | The `CharacterDoc` field-set dispute: `05` §16.5's adopted list vs `12` §5.1's four fields — settled for code by the owner's answer (§3(h)); **the doc-side reconciliation stays open in 05's document** | `05-progression-meta.md:1085` (§16.5 exists, verified); `types.ts:287-300` carries the dispute note |
| Gate suite (task-6/18) | The dedicated gate integration suite **landed and was measured green by this author** at 08:57 MST: 3 files / 9 tests; whole-save 27/487 (§2). Test-name-level coverage mirrors the 15 §5 exit gate verbatim — field-level equality on EVERY key of ProfileDoc and SettingsDoc, hash-level byte identity across write→reload, post-refusal BYTE-IDENTICAL raw re-read (F4), v1.0-fixture-plant → forward migration + golden identity, exactly-one-step / zero-steps, §6.8 clean-load zero-write; the two headline properties are named tests ("balance persists from the BALANCE-owning store" / "migrates it forward"). Assertion internals are the authoring worker's artifact — this author ran the suite green and read test names, not every assertion body | `tests/save/gate/{migration,round-trip,durability}.test.ts` (9 `it(` titles grepped); board task-6 (in_progress at writing time) + task-18 per coordinator steer; tails in §2 |
| Browser-IDB fidelity | fake-indexeddb ≠ spec browsers (own-props cloning, transaction-settling habits, quota behavior). Headless cannot settle this; the browser-real evidence is an owner acceptance item | 14 §15.5/§15.6; §3(l) ruling |
| REV3-06 condition | **The first SaveService caller must add the validate-at-write gate** (no write-site validation seam exists today, by design-accepted deferral; the seam's absence is verified and there is no caller today — this is a live condition on future wiring, not a defect now) | `save-service.ts` (grep: no such seam — measured); consumer grep empty (§7) |
| Commit/push | **PENDING owner acceptance** — AGENTS §7.1 condition 3 (browser evidence) is satisfied only by the owner accepting complete-sim / unverified-render; no commits/pushes were made or are proposed by this document | AGENTS §7/§7.1; §1 above |

## 6. Worker escalations held as smallest-reversible

Condensed from the T4 report §8 (coordinator's record; each was resolved by the smallest
reversible option with the design-doc amendment queued, AGENTS §8):

- **Resolver identity** — which resolver "owns" a settled write's promise chain across a
  failure; held to the narrowest honest contract rather than a redesign.
- **F6-without-backup** — the F6 path proceeds with no backup slot content available;
  accepted as spec'd, no invented backup.
- **Settings/character records: equality-gate, no chain** — D6/D8 records carry no migration
  chain (single-version records); the equality gate decides write-back, matching §6.3.5's
  zero-step rule for current records.
- **`contentVersion` carried verbatim** — the service never rewrites the stamp on read/repair
  (mismatch is logged, not silently re-stamped).
- **Collision-merge unreachable** — the §6.6.1 key-collision merge branch has no reachable
  input today (single-key stores); kept as total-function defense, escalation recorded.
- **Failed-write caller-retry** — retries are trigger-driven (§8.4), not service-driven loops;
  callers re-attempt via the next trigger.
- **Listener-throw isolation** — a throwing lane-D listener must not poison the emit loop;
  isolated per listener, recorded.

## 7. Verified / assumed / not verified

| Verified (this session, commands + tails above or on the board) | Assumed (coordinator's record / rulings, not re-derived here) | Not verified by this headless session |
|---|---|---|
| Post-gate FINAL: save module **27 files / 487 tests**, gate suite **3 files / 9 tests**, verbatim gate command (full suite) **2321 passed / 4 skipped (2325), exit 0** — all re-measured first-hand 08:57–08:59 MST; pre-gate pass (24/478, 2312/2316) also measured and kept for the timeline; architecture 64; tsc exit 0 both passes; depcruise 0 violations (320/1249) both passes; scoped save-tree prettier clean; the REV2 axis-trio and slice-1 discriminating breaks re-run first-hand; every doc/code line citation in §§2–5 re-read from disk; 6003-line save-module inventory measured; no `SaveService` consumer wires it yet (app/ui/render grep empty); no validate-at-write seam (condition §5); `DECISIONS-REGISTER.md` absent; pins exact in `package.json`; both gate digests recomputed from fixture bytes with the production functions (§2.7) and equal to the fixture literals; GATE-RUN.md read at §§2/5b/5c/5d and §9 (final 529 L; §9's populations agree with my own re-runs) | owner approvals (2026-11-04 22:52; F-1 answer); registry-manifest fetch; RED-proof transcripts of rounds this author did not review; "exactly one line changed in sim" beyond the verified export line; the R4/R5 finding narratives as adjudicated; the gate suite's assertion internals (this author ran it green and read the test names — the field-by-field assertion audit was the coordinator's independent verification) | **real-browser IndexedDB behavior** (clone semantics, transaction settling); **quota/private-mode behavior** (degradation path §8.4 unexercised against a real quota); **no consumer wires SaveService** — integration behavior is unexercised by construction; **scratch/** probes run inside the full suite** (seed-sweep evidence probes — e.g. `scratch/tape-fix/probe-seeds.test.ts` — inflate suite time and counts until pruned; disclosed in GATE-RUN §2); **GATE-RUN.md §9 addendum** (its population figures read and cross-checked against this author's own re-runs — agreement; the raw tails themselves remain the runner's capture, not this author's); browser flow (the §1 status sentence) |

---

*Report prepared by m8-rev-storage (reviewer session; authored none of the reported code).
Board note: task-7 claim rejected by the board at claim time because task-6 is still
`in_progress`; this report was produced on the coordinator's direct instruction and marks
task-6's artifacts as pending throughout. No repo files other than this report were created
or modified; no git operations performed.*
