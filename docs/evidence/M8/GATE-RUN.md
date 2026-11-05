# M8 Gate Run — mechanical evidence capture

**Runner:** m8-storage (gate runner per coordinator dispatch 2026-11-05 ~08:26 MST;
mechanical capture only — zero code edits, zero file edits other than this artifact).
**Purpose:** AGENTS.md §7.1.1 requires milestone-gate evidence "produced by the exact command
in the milestone table", with the table row captured VERBATIM and run VERBATIM. Every step
below records the exact command line, the full captured tail, and the exit code. No
paraphrase, no synthesis (§6). Outputs are pasted from files captured at run time
(`/tmp/gaterun/`), not retyped.

## 0. The milestone table row, VERBATIM

From `docs/design/15-roadmap.md` §5, "### M8 — Persistence and meta" (section begins line 1277),
the Exit-gate fenced block — command at **line 1304**:

````markdown
### M8 — Persistence and meta
…
**Exit gate.**
```
<pm> run test -- save
```
````

`<pm>` is this repo's package manager: **pnpm** (`AGENTS.md` §10 command table; `pnpm-lock.yaml`
present). Substituting, the verbatim gate command is `pnpm run test -- save` — identical to the
default named in the dispatch. Both that command (step 2) and the narrower
`pnpm exec vitest run tests/save` (step 2b) are run and labelled; `AGENTS.md` §10 warns the
former bypasses the path filter — what each command ACTUALLY ran is disclosed from its own output.

## 1. Environment

$ git rev-parse HEAD
e0c51aa7dda42b533da85428359f6ed9bd8e4d01
exit=0
$ git branch --show-current
dev
$ git status --porcelain -uall | grep -v scratch | head -60
 M package.json
 M pnpm-lock.yaml
 M src/core/contracts/index.ts
 M src/services/index.ts
 M src/sim/index.ts
?? src/services/save/__fixtures__/profile_v1_0.json
?? src/services/save/__fixtures__/profile_v1_1.json
?? src/services/save/canonical.ts
?? src/services/save/defaults.ts
?? src/services/save/envelope.ts
?? src/services/save/idb.ts
?? src/services/save/index.ts
?? src/services/save/integrity.ts
?? src/services/save/meta.ts
?? src/services/save/migrations/index.ts
?? src/services/save/migrations/step-1_0_to_1_1.ts
?? src/services/save/quarantine.ts
?? src/services/save/save-service.ts
?? src/services/save/settle.ts
?? src/services/save/stats.ts
?? src/services/save/storage.ts
?? src/services/save/types.ts
?? src/services/save/unlocks.ts
?? src/services/save/validate.ts
?? tests/save/format/canonical.test.ts
?? tests/save/format/defaults.test.ts
?? tests/save/format/envelope.test.ts
?? tests/save/format/integrity.test.ts
?? tests/save/meta/fixtures.ts
?? tests/save/meta/meta.test.ts
?? tests/save/meta/settle.test.ts
?? tests/save/meta/stats.test.ts
?? tests/save/meta/unlocks.test.ts
?? tests/save/schema/chain.test.ts
?? tests/save/schema/migration-step-1_0_to_1_1.test.ts
?? tests/save/schema/validate.test.ts
?? tests/save/service/d8.test.ts
?? tests/save/service/env.ts
?? tests/save/service/f-classes.test.ts
?? tests/save/service/lane-d.test.ts
?? tests/save/service/purchase.test.ts
?? tests/save/service/quarantine-copy.test.ts
?? tests/save/service/queue.test.ts
?? tests/save/service/settings.test.ts
?? tests/save/service/settle.test.ts
?? tests/save/storage/db-env.ts
?? tests/save/storage/quarantine.test.ts
?? tests/save/storage/records.test.ts
?? tests/save/storage/rotation.test.ts
?? tests/save/storage/schema.test.ts
?? tests/save/storage/transactions.test.ts
exit=0
$ node --version
v25.8.0
$ date
Thu Nov  5 08:30:18 MST 2026

Notes: HEAD matches the expected `e0c51aa` on `dev`. The entire M8 save tree is
**deliberately UNTRACKED pending owner acceptance** (51 porcelain lines minus `scratch/` —
all save sources/tests untracked `??`; nothing staged; no git operations performed by this
runner). `node --version` v25.8.0. Concurrency disclosure for the handoff §4 "no full suite
while another session is active" rule: the dispatch explicitly ordered the full runs;
`list_agents` at 08:36 showed all builder workers **inactive** — only `m8-rev-storage`
(a read-only R2 reviewer of the storage slice) and the lead were running.

## 2. Milestone gate command — VERBATIM: `pnpm run test -- save`

> **Pointer (coordinator addendum, 2026-11-05 08:57):** the save-tree counts in this §2 (and §8
> note 3) PREDATE the landing of `tests/save/gate/**`; §9 POST-GATE-SUITE ADDENDUM SUPERSEDES
> them. The §0-§6 protocol capture below stands unmodified as the record of the earlier run.

Measured outcome — this command ran the **FULL suite**, not a filtered subset: 227 test files,
2316 tests, including `scratch/**` probes (e.g. `scratch/tape-fix/probe-seeds.test.ts`, 91 s of
its own). This is exactly the `AGENTS.md` §10 warning ("`pnpm run test -- <path>` … runs the
whole suite") observed live. **Also measured:** `tests/save/gate/**` **does not exist** on this
tree (`ls tests/save/gate` → No such file or directory) — the T6 gate-suite files named in the
roadmap gate (field-level/hash-level equality, post-refusal raw re-read) are not present, so
this run cannot show them; reported plainly, not fixed (gate-runner scope).

$ pnpm run test -- save   # 15-roadmap.md §5 M8 exit-gate block (fence :1302-:1305, command :1304) "<pm> run test -- save" with <pm>=pnpm
 ✓ tests/save/meta/unlocks.test.ts (11 tests) 6ms
 ✓ tests/unit/build/level-up-fsm.test.ts (7 tests) 6ms
 ✓ tests/harness/tick-assert.test.ts (7 tests) 6ms
 ✓ tests/unit/core/ecs.test.ts (7 tests) 5ms
 ✓ tests/unit/render/harness-gate.test.ts (3 tests) 5ms
 ✓ tests/harness/clock-fixture.test.ts (6 tests) 3ms
 ✓ tests/unit/core/errors.test.ts (3 tests) 5ms
 ✓ tests/unit/content/registry.test.ts (5 tests) 3ms
 ✓ tests/unit/core/event-kind-collision.test.ts (4 tests) 3ms
 ✓ tests/unit/sim/snapshot-camera.test.ts (1 test) 2ms
 ✓ tests/unit/spawn/enemy-registration.test.ts (5 tests) 3ms
 ↓ scratch/gate-fix/repro-toggled-true.test.ts (1 test | 1 skipped)
 ↓ scratch/gate-hang/probe-a-trace.test.ts (1 test | 1 skipped)
 ↓ scratch/gate-hang/probe-b-args.test.ts (1 test | 1 skipped)
 ↓ scratch/gate-hang/repro-minimal.test.ts (1 test | 1 skipped)
stdout | scratch/tape-fix/probe-seeds.test.ts > seed sweep: Normal + re-clocked tape
[sweep 0xc1a551c0] death=6467 end=6539 maxRegion=1 sawGate=false
[sweep 0x01010101] death=5200 end=5272 maxRegion=1 sawGate=false
[sweep 0xa551c0c1] death=4631 end=4703 maxRegion=1 sawGate=false
[sweep 0x5eed0001] death=6378 end=6450 maxRegion=1 sawGate=false
[sweep 0x12345678] death=7043 end=7115 maxRegion=1 sawGate=false
[sweep 0xabcd1234] death=5534 end=5606 maxRegion=1 sawGate=false
[sweep 0xd00dcafe] death=6716 end=6788 maxRegion=1 sawGate=false
[sweep 0xbeef1234] death=5292 end=5364 maxRegion=1 sawGate=false
[sweep 0x0badf00d] death=-1 end=-1 maxRegion=2 sawGate=true
[sweep 0x77e777e7] death=6704 end=6776 maxRegion=1 sawGate=false
[sweep 0x0f0f0f0f] death=-1 end=-1 maxRegion=2 sawGate=true
[sweep 0x24681357] death=5162 end=5234 maxRegion=1 sawGate=false
[sweep 0x99a3b7c1] death=7068 end=7140 maxRegion=1 sawGate=false
[sweep 0x3c3c3c3c] death=7141 end=7213 maxRegion=1 sawGate=false
[sweep 0x5a5aa5a5] death=5050 end=5122 maxRegion=1 sawGate=false

 ✓ scratch/tape-fix/probe-seeds.test.ts (1 test) 91312ms
   ✓ seed sweep: Normal + re-clocked tape  91311ms

 Test Files  223 passed | 4 skipped (227)
      Tests  2312 passed | 4 skipped (2316)
   Start at  08:30:42
   Duration  92.37s (transform 8.94s, setup 0ms, import 50.78s, tests 565.22s, environment 23ms)

exit=0
elapsed=93s

## 3. FULL suite once: `pnpm run test` (script = `vitest run`)

Same 227 files / 2316 tests as step 2 (identical population — confirming the gate command's
filter was inert). The seed-sweep probe under `scratch/` shows large run-to-run variance
(91 s vs 161 s here) — it is a live seed sweep, not a regression; every test still passes.
`scratch/**` is included by this command (vitest only excludes `tests/browser/**`, `.agents/**`,
`.pnpm-store/**`) — disclosed; the runner did not touch `scratch/`.

$ pnpm run test   # FULL suite once — script is "vitest run"; vitest.config.ts excludes tests/browser/**, .agents/**, .pnpm-store/** only; scratch/** probes ARE included
 ✓ tests/unit/spawn/spawn-ordering.test.ts (5 tests) 3ms
 ↓ scratch/gate-fix/repro-toggled-true.test.ts (1 test | 1 skipped)
 ↓ scratch/gate-hang/probe-a-trace.test.ts (1 test | 1 skipped)
 ↓ scratch/gate-hang/probe-b-args.test.ts (1 test | 1 skipped)
 ↓ scratch/gate-hang/repro-minimal.test.ts (1 test | 1 skipped)
stdout | scratch/tape-fix/probe-seeds.test.ts > seed sweep: Normal + re-clocked tape
[sweep 0xc1a551c0] death=6467 end=6539 maxRegion=1 sawGate=false
[sweep 0x01010101] death=5200 end=5272 maxRegion=1 sawGate=false
[sweep 0xa551c0c1] death=4631 end=4703 maxRegion=1 sawGate=false
[sweep 0x5eed0001] death=6378 end=6450 maxRegion=1 sawGate=false
[sweep 0x12345678] death=7043 end=7115 maxRegion=1 sawGate=false
[sweep 0xabcd1234] death=5534 end=5606 maxRegion=1 sawGate=false
[sweep 0xd00dcafe] death=6716 end=6788 maxRegion=1 sawGate=false
[sweep 0xbeef1234] death=5292 end=5364 maxRegion=1 sawGate=false
[sweep 0x0badf00d] death=-1 end=-1 maxRegion=2 sawGate=true
[sweep 0x77e777e7] death=6704 end=6776 maxRegion=1 sawGate=false
[sweep 0x0f0f0f0f] death=-1 end=-1 maxRegion=2 sawGate=true
[sweep 0x24681357] death=5162 end=5234 maxRegion=1 sawGate=false
[sweep 0x99a3b7c1] death=7068 end=7140 maxRegion=1 sawGate=false
[sweep 0x3c3c3c3c] death=7141 end=7213 maxRegion=1 sawGate=false
[sweep 0x5a5aa5a5] death=5050 end=5122 maxRegion=1 sawGate=false

 ✓ scratch/tape-fix/probe-seeds.test.ts (1 test) 161222ms
   ✓ seed sweep: Normal + re-clocked tape  161221ms

 Test Files  223 passed | 4 skipped (227)
      Tests  2312 passed | 4 skipped (2316)
   Start at  08:32:32
   Duration  165.30s (transform 30.43s, setup 0ms, import 82.28s, tests 1184.03s, environment 29ms)

exit=0
elapsed=167s

## 4. Architecture: `pnpm exec vitest run tests/architecture`

$ pnpm exec vitest run tests/architecture
     ✓ rejects the evasion: whole-object pass-through  722ms
     ✓ rejects the evasion: alias through a local  446ms
     ✓ rejects the evasion: read via a helper in another file  658ms
     ✓ does not reject the legitimate write path (the over-broad direction)  392ms
     ✓ pins the real Sim.perf to the write-only sink (the type Sim actually exposes)  2009ms
 ✓ tests/architecture/perf-evasion-table.test.ts (11 tests) 3647ms
     ✓ the compiler rejects a direct read through the real sink type  3640ms
 ✓ tests/architecture/negative.test.ts (2 tests) 6672ms
     ✓ architecture layer check flags the planted violation, and is clean without it  5716ms
     ✓ dependency-cruiser rejects the planted violation, and is clean without it  954ms
 ✓ tests/architecture/plant-lock.test.ts (1 test) 6928ms
     ✓ never lets two critical sections overlap  6927ms

 Test Files  12 passed (12)
      Tests  64 passed (64)
   Start at  08:35:32
   Duration  7.16s (transform 3.00s, setup 0ms, import 5.92s, tests 31.50s, environment 1ms)

exit=0

Note on step 4 exit code: the block above shows `exit=$?` from `tail` (always 0). The
harness exit code was re-measured separately with `pnpm exec vitest run tests/architecture`
→ **exit=0** (recorded live in this session).

## 5a. Typecheck: `pnpm run typecheck` (= `tsc --noEmit`)

$ pnpm run typecheck   # = tsc --noEmit

> horden@1.0.0 typecheck /Users/kylewang/projects/HORDEN
> tsc --noEmit

exit=0

`tsc --noEmit` printed no diagnostics; harness exit code re-measured live → **exit=0** (clean).
Note: an earlier task in this session observed project-wide tsc red ONLY from another worker's
canonical.ts; at this HEAD/worktree state it is clean.

## 5b. Lint: `pnpm run lint` (= eslint && depcruise && `prettier --check .`)

Exit code (re-measured without the `tail` pipe) = **1**, caused solely by `prettier --check .`
flagging **23 pre-existing files, none under `save/**`**. The eslint and depcruise sub-steps
passed inside the run. The 23 flagged files (verbatim from output):

[warn] scratch/fixround/death-probe.test.ts
[warn] scratch/gate-hang/DIAGNOSIS.md
[warn] scratch/gate-hang/probe-a-trace.test.ts
[warn] scratch/gate-hang/probe-b-args.test.ts
[warn] scratch/probes/region1/probe-death.test.ts
[warn] scratch/probes/region1/probe-driven.test.ts
[warn] scratch/probes/region1/probe-minkill.test.ts
[warn] scratch/probes/region1/REPORT.md
[warn] scratch/probes/task9/deathtrace.test.ts
[warn] scratch/probes/task9/surv.test.ts
[warn] scratch/probes/task9/zeroztape.test.ts
[warn] scratch/tape-fix/probe-easy.test.ts
[warn] scratch/tape-fix/probe-geom.test.ts
[warn] scratch/tape-fix/probe-hangexact.test.ts
[warn] scratch/tape-fix/probe-hangloc.test.ts
[warn] scratch/tape-fix/probe-inst.test.ts
[warn] scratch/tape-fix/probe-real.test.ts
[warn] scratch/tape-fix/probe-seeds.test.ts
[warn] src/sim/boss/boss-store.ts
[warn] tests/headless/campaign-driving.test.ts
[warn] tests/headless/control-tape.test.ts
[warn] tests/unit/boss/gate-tick-recycling.test.ts
[warn] tests/unit/combat/store-class-guard.test.ts
[warn] Code style issues found in 23 files. Run Prettier with --write to fix.

All 23 are outside `save/**`: 18 under `scratch/**`, plus
`src/sim/boss/boss-store.ts`, `tests/headless/campaign-driving.test.ts`,
`tests/headless/control-tape.test.ts`, `tests/unit/boss/gate-tick-recycling.test.ts`,
`tests/unit/combat/store-class-guard.test.ts`. These are pre-existing formatting reds in
other milestones' territory / scratch probes; not this runner's scope and not fixed.


## 5c. Boundary check: `pnpm run depcruise` (standalone, exit code in-block = depcruise's own)

$ pnpm run depcruise   # standalone


✔ no dependency violations found (320 modules, 1249 dependencies cruised)

depcruise exit=0

## 5d. Scoped Prettier (the save tree): `pnpm exec prettier --check src/services/save tests/save`

This is the SCOPED check the dispatch required — it is clean, proving the 23 reds in §5b are
all outside the save milestone's tree.

$ pnpm exec prettier --check src/services/save tests/save   # SCOPED check (save tree)
Checking formatting...
All matched files use Prettier code style!
exit=0

## 6. Targeted evidence — the two headline laws

### 6a. `pnpm exec vitest run tests/save/service` (expected 52)

F4/quarantine/non-overwrite + single-writer + settle-on-reload slice.

$ pnpm exec vitest run tests/save/service   # headline law: F4/quarantine/settle/service slice

 RUN  v4.1.12 /Users/kylewang/projects/HORDEN

 ✓ tests/save/service/quarantine-copy.test.ts (6 tests) 12ms
 ✓ tests/save/service/purchase.test.ts (3 tests) 17ms
 ✓ tests/save/service/lane-d.test.ts (4 tests) 19ms
 ✓ tests/save/service/queue.test.ts (4 tests) 19ms
 ✓ tests/save/service/d8.test.ts (5 tests) 25ms
 ✓ tests/save/service/settle.test.ts (8 tests) 31ms
 ✓ tests/save/service/f-classes.test.ts (16 tests) 35ms
 ✓ tests/save/service/settings.test.ts (6 tests) 120ms

 Test Files  8 passed (8)
      Tests  52 passed (52)
   Start at  08:36:57
   Duration  534ms (transform 852ms, setup 0ms, import 1.54s, tests 277ms, environment 0ms)

exit=0

### 6b. `pnpm exec vitest run tests/save/storage` (expected 56)

Storage adapter slice (7 stores, one-deep rotation, quarantine FIFO, multi-store tx atomicity).

$ pnpm exec vitest run tests/save/storage   # headline law: storage adapter slice

 RUN  v4.1.12 /Users/kylewang/projects/HORDEN

 ✓ tests/save/storage/schema.test.ts (7 tests) 9ms
 ✓ tests/save/storage/rotation.test.ts (7 tests) 15ms
 ✓ tests/save/storage/transactions.test.ts (11 tests) 18ms
 ✓ tests/save/storage/quarantine.test.ts (18 tests) 24ms
 ✓ tests/save/storage/records.test.ts (13 tests) 25ms

 Test Files  5 passed (5)
      Tests  56 passed (56)
   Start at  08:37:10
   Duration  217ms (transform 135ms, setup 0ms, import 275ms, tests 91ms, environment 0ms)

exit=0

## 7. Verdict table (one line per step)

| # | Step | Command | Result | Exit |
|---|------|---------|--------|------|
| 1 | env | `git rev-parse HEAD` / `git status` / `node --version` / `date` | HEAD `e0c51aa` on `dev` (as expected); save tree untracked (deliberate, pending owner acceptance); node v25.8.0 | 0 |
| 2 | gate command VERBATIM | `pnpm run test -- save` | 2312 passed / 4 skipped (2316) — ACTUALLY ran the full suite incl. `scratch/**`; `tests/save/gate/**` absent | 0 |
| 2b | narrow comparator | `pnpm exec vitest run tests/save` | run at 05:50 this session: 466 passed / 0 failed, with 2→1 unhandled `forced-write-failure(test)` rejections from task-13's harness (since fixed — no recurrence in any 08:30+ run of this capture) | 0 |
| 3 | full suite | `pnpm run test` | 2312 passed / 4 skipped (2316), 165.30 s | 0 |
| 4 | architecture | `pnpm exec vitest run tests/architecture` | 64 passed (64) | 0 |
| 5a | typecheck | `pnpm run typecheck` | no diagnostics | 0 |
| 5b | lint (repo-wide) | `pnpm run lint` | eslint ✔ + depcruise ✔ + prettier --check . ✘ 23 PRE-EXISTING files (0 in save/**) | 1 |
| 5c | depcruise | `pnpm run depcruise` | no violations (320 modules, 1249 deps) | 0 |
| 5d | scoped prettier | `pnpm exec prettier --check src/services/save tests/save` | all files conform | 0 |
| 6a | headline law: service | `pnpm exec vitest run tests/save/service` | 52 passed (52), zero unhandled errors | 0 |
| 6b | headline law: storage | `pnpm exec vitest run tests/save/storage` | 56 passed (56) | 0 |

## 8. Runner observations (mechanical, not fixes)

1. **No FAILs.** Every suite green; the only non-zero exit is `pnpm run lint`, attributable
   file-by-file (listed in §5b) to pre-existing prettier reds outside `save/**`.
2. **The §10 warning is live truth:** `pnpm run test -- save` ran the WHOLE suite (the `save`
   positional did not filter; population identical to `pnpm run test`). Evidence in §2 vs §3.
3. **`tests/save/gate/**` does not exist** at this tree state — the roadmap gate's named
   deliverable tests (schema-driven field equality, byte-identical hash round-trip, post-refusal
   RAW re-read, forward-only migration, essence-survives-reload) are not present to run. The
   underlying behaviours ARE covered piecemeal (52 service + 56 storage + schema/format suites,
   all green), but the single gate-suite artifact the table names is missing. Reported, not built.
4. **`scratch/**` probes are included** by both full-suite commands and add most of the wall
   time (§3). Earlier unhandled-rejection leak from a task-13 harness (seen 05:50) did NOT
   recur in any run of this gate capture (tails contain no `Errors` line).
5. **Milestone push-eligibility is NOT asserted here** — §7.1.3 (browser evidence) and §7.1.4
   (review round closure) are the coordinator's/owner's calls; this artifact covers §7.1.1's
   exact-command evidence only.
6. No git operations; `scratch/`, `docs/design/**`, and all source/test files untouched.

## 9. POST-GATE-SUITE ADDENDUM (coordinator addendum dispatch, 2026-11-05 08:57)

**Numbering note:** the dispatch requested "§7" with the title below; §7 (verdict table) and
§8 (observations) were already in this artifact and §0-§6 were not to be rewritten, so the
addendum continues the sequence as §9, title unchanged. Same protocol as before: exact command
line, full tail, exit code; captures at `/tmp/gaterun2/`, pasted not retyped. Trigger:
`tests/save/gate/**` has landed (task-18 authored; lead-verified 3 files / 9 tests). This
section SUPERSEDES the save-tree counts of §2/§3/§8-note-3 (which correctly recorded the tree
as it was at 08:30-08:37, when the gate suite did not yet exist).

### 9.1 Environment

$ git rev-parse HEAD
e0c51aa7dda42b533da85428359f6ed9bd8e4d01
exit=0
$ git branch --show-current
dev
$ node --version
v25.8.0
$ date
Thu Nov  5 08:58:36 MST 2026
$ ls tests/save/gate
total 56
-rw-------@ 1 kylewang  staff  7380 Nov  5 08:55 durability.test.ts
-rw-------@ 1 kylewang  staff  7462 Nov  5 08:54 migration.test.ts
-rw-------@ 1 kylewang  staff  9038 Nov  5 08:55 round-trip.test.ts

HEAD unchanged (`e0c51aa` @ `dev`); the gate suite exists, untracked like the rest of the save
tree (3 files, mtimes 08:54–08:55). Runner performed zero code edits and no git operations in
this addendum either.

### 9.2 Milestone gate command — VERBATIM once: `pnpm run test -- save`

Population moved 227→230 files, 2316→2325 tests (+3 files / +9 tests — exactly the gate suite;
identical disclosure as §2: this command runs the FULL suite incl. `scratch/**`; the seed-sweep
probe wall-time varies with load: 91 s / 161 s / 193 s across the three observations).

$ pnpm run test -- save   # VERBATIM 15-roadmap.md:1304 (<pm>=pnpm) — post-gate-suite re-run
[sweep 0xa551c0c1] death=4631 end=4703 maxRegion=1 sawGate=false
[sweep 0x5eed0001] death=6378 end=6450 maxRegion=1 sawGate=false
[sweep 0x12345678] death=7043 end=7115 maxRegion=1 sawGate=false
[sweep 0xabcd1234] death=5534 end=5606 maxRegion=1 sawGate=false
[sweep 0xd00dcafe] death=6716 end=6788 maxRegion=1 sawGate=false
[sweep 0xbeef1234] death=5292 end=5364 maxRegion=1 sawGate=false
[sweep 0x0badf00d] death=-1 end=-1 maxRegion=2 sawGate=true
[sweep 0x77e777e7] death=6704 end=6776 maxRegion=1 sawGate=false
[sweep 0x0f0f0f0f] death=-1 end=-1 maxRegion=2 sawGate=true
[sweep 0x24681357] death=5162 end=5234 maxRegion=1 sawGate=false
[sweep 0x99a3b7c1] death=7068 end=7140 maxRegion=1 sawGate=false
[sweep 0x3c3c3c3c] death=7141 end=7213 maxRegion=1 sawGate=false
[sweep 0x5a5aa5a5] death=5050 end=5122 maxRegion=1 sawGate=false

 ✓ scratch/tape-fix/probe-seeds.test.ts (1 test) 192927ms
   ✓ seed sweep: Normal + re-clocked tape  192926ms

 Test Files  226 passed | 4 skipped (230)
      Tests  2321 passed | 4 skipped (2325)
   Start at  08:58:43
   Duration  194.04s (transform 9.90s, setup 0ms, import 90.51s, tests 1285.51s, environment 122ms)

exit=0
elapsed=194s

### 9.3 Whole save tree: `pnpm exec vitest run tests/save`

Expected 27 files / 487 — **measured 27 passed (27) / 487 passed (487), exit 0**. Zero unhandled
errors in this tree now (the §2b-era forced-write leak is gone).

$ pnpm exec vitest run tests/save   # whole save tree (expected 27 files / 487)

 ✓ tests/save/storage/records.test.ts (13 tests) 35ms
 ✓ tests/save/storage/quarantine.test.ts (18 tests) 36ms
 ✓ tests/save/format/integrity.test.ts (26 tests) 223ms
 ✓ tests/save/gate/round-trip.test.ts (4 tests) 31ms
 ✓ tests/save/service/lane-d.test.ts (4 tests) 31ms
 ✓ tests/save/service/queue.test.ts (4 tests) 42ms
 ✓ tests/save/service/f-classes.test.ts (16 tests) 75ms
 ✓ tests/save/service/purchase.test.ts (3 tests) 28ms
 ✓ tests/save/service/settle.test.ts (8 tests) 127ms
 ✓ tests/save/service/settings.test.ts (6 tests) 139ms
 ✓ tests/save/service/d8.test.ts (5 tests) 48ms
 ✓ tests/save/service/quarantine-copy.test.ts (6 tests) 65ms
 ✓ tests/save/schema/validate.test.ts (54 tests) 18ms
 ✓ tests/save/schema/chain.test.ts (23 tests) 8ms
 ✓ tests/save/storage/transactions.test.ts (11 tests) 76ms
 ✓ tests/save/format/canonical.test.ts (68 tests) 12ms
 ✓ tests/save/storage/rotation.test.ts (7 tests) 59ms
 ✓ tests/save/format/envelope.test.ts (110 tests) 18ms
 ✓ tests/save/gate/durability.test.ts (2 tests) 25ms
 ✓ tests/save/gate/migration.test.ts (3 tests) 15ms
 ✓ tests/save/meta/meta.test.ts (14 tests) 6ms
 ✓ tests/save/format/defaults.test.ts (11 tests) 8ms
 ✓ tests/save/storage/schema.test.ts (7 tests) 18ms
 ✓ tests/save/meta/stats.test.ts (11 tests) 4ms
 ✓ tests/save/meta/settle.test.ts (18 tests) 6ms
 ✓ tests/save/schema/migration-step-1_0_to_1_1.test.ts (24 tests) 5ms
 ✓ tests/save/meta/unlocks.test.ts (11 tests) 4ms

 Test Files  27 passed (27)
      Tests  487 passed (487)
   Start at  09:02:06
   Duration  1.31s (transform 1.90s, setup 0ms, import 3.88s, tests 1.16s, environment 2ms)

exit=0

### 9.4 The roadmap-named gate suite: `pnpm exec vitest run tests/save/gate`

Expected 9 — **measured 3 files / 9 passed (9), exit 0**. Coverage read from the suite's own
headers/assertions (read-only): field-level equality for `ProfileDoc` and `SettingsDoc` against
the RAW re-read on every key (gate :1315), hash-level equality — digest written vs digest on
disk compared byte-identically (`round-trip.test.ts:109-122`, gate :1318), §6.8 clean load =
ZERO puts / ZERO lane-D events, migration forward-only, durability/F-classes re-read evidence.
One transparency note for the coordinator: the suite ASSERTS the two hashes and the byte
comparison but prints no hash VALUES to stdout; the roadmap's "paste the two hashes" evidence
duty therefore sits with the suite's author/evidence report (`docs/evidence/M8/M8-REPORT.md`,
task-7), not with this gate-runner, who is barred from instrumenting code to make it speak.

$ pnpm exec vitest run tests/save/gate   # the roadmap-named gate suite (expected 9)

 RUN  v4.1.12 /Users/kylewang/projects/HORDEN

 ✓ tests/save/gate/migration.test.ts (3 tests) 9ms
 ✓ tests/save/gate/durability.test.ts (2 tests) 13ms
 ✓ tests/save/gate/round-trip.test.ts (4 tests) 16ms

 Test Files  3 passed (3)
      Tests  9 passed (9)
   Start at  09:02:07
   Duration  394ms (transform 521ms, setup 0ms, import 730ms, tests 39ms, environment 0ms)

exit=0
### 9.5 Addendum verdict lines + read-back

| Step | Command | Result | Exit |
|------|---------|--------|------|
| A1 | env | HEAD e0c51aa @ dev; gate suite on disk (3 files); node v25.8.0; 08:58 MST | 0 |
| A2 | `pnpm run test -- save` VERBATIM | 2321 passed / 4 skipped (2325), 230 files | 0 |
| A3 | `pnpm exec vitest run tests/save` | **487 passed (487), 27 files** (expected ✔) | 0 |
| A4 | `pnpm exec vitest run tests/save/gate` | **9 passed (9), 3 files** (expected ✔) | 0 |

No FAILs in any addendum run. Final `wc -l docs/evidence/M8/GATE-RUN.md` read-back immediately
below (appended as captured):

```
$ wc -l docs/evidence/M8/GATE-RUN.md
     529 docs/evidence/M8/GATE-RUN.md   # re-measured AFTER the final in-place edit; this block is now line-count-stable
```
