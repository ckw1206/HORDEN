# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Measured 2026-11-14 on `dev` @ `1a58dbc` from a
full local replication of the CI jobs (arm64 host; browsers inside the repo's own
`horden-check` image). Older notes: git history and `docs/handoff/notes-*` (archived, not
maintained).

## Headline

- **PR #26 is merged** (`1a58dbc`): solid-aware enemy movement re-landed as rule change
  D-451, replay goldens re-recorded on the pinned x64 engine, and the control-tape fixture
  fixed — its SEEKING case was the `unit (1)` red; the pre-fix comment had invented a
  daemon-contact charge reset (no such mechanism exists; a contested passive approach gets
  its player killed, `R-7.8`, which freezes the stage, `R-14.3`, freezing the charge).
- **GitHub Actions free quota is exhausted.** Since 2026-11-13 23:17 UTC every job of every
  run fails at preparation (`steps=0`, ~3 s) on every ref. x64 verification of `1a58dbc`
  has therefore NOT run. Owner action: disable the seven workflow files in the Actions UI
  until quota returns.
- The x64 determinism verdict carries to `1a58dbc` by inheritance: `src/`,
  `tests/fixtures/replays/` and `tests/determinism/` are byte-identical to `ed48baa`, whose
  determinism job was green (run 43521854314; R-16.6 pins the fold to Linux x64).
- Local replication at the merged head: static green; unit suite 3 failed | 5007 passed —
  the three are the arm64 golden-hash platform reds that fail identically on the `dev`
  baseline; the browser splits and `test:feel` are green in-image (branch red set empty;
  the same-image `dev` baseline still reds `p15-gate.spec.ts:248` and `p3-perf.spec.ts:240`).

## Where the ladder stands (`15-roadmap.md` §12)

| Milestone | Status |
|---|---|
| P1 walk, fight, level, die | complete-sim and browser-gated; owner playtest pending |
| P1.5 models, escalation, round events | PARTIAL: `p15-gate:248` still flakes after #30 (red on the 11-14 local baseline run, peak framed 19); owner playtest pending |
| P2 a whole run | PARTIAL: Classic victory passes headless; `@P2` browser job green |
| P3 meta loop, feel, performance | PARTIAL: meta screens on `dev`; `p3-perf:240` flaky (bot dies mid-drive at the stress load; D-451 plausibly raises the flake rate — watch) |

## Browser reds

| Spec | Seen | Cause |
|---|---|---|
| `p15-gate.spec.ts:248` | most x64 runs; red again locally 11-14 despite #30 | bot dies mid-drive, framed peak below 30 (peak 19 locally) |
| `p3-perf.spec.ts:240` | some runs | bot dies mid-drive at the stress load (`p15-bot.ts:673` error) |
| `p2-gate.spec.ts:756` survival | some runs pre-#30 | pinned-bot cause; #30's stuck-detector fix |
| `m0-controls.spec.ts:66` | occasional | Start button not stable within 30 s; flake, passes on rerun |

Read a red set by test name, never by count (`AGENTS.md` §6), and compare it with the base revision.

## Open PRs (each body has "How to pick this up" and "When finished, sweep")

| PR | What | State |
|---|---|---|
| #31 | m05 input plumbing, rewritten (draft) | old base: merge `dev` in, then review; replaces `fix/m05-input-plumbing` (#28) |

## Open

Known gaps, carried from `7ca6791` (not re-checked against `1a58dbc`):

- **D-451 owner confirmations**: the obstacle-only enemy solid set versus ramp traversal
  with pathfinding; and whether a contested handoff deserves a rule note (a zero-input
  approach into a live region is terminal — measured: death at tick 10,190, charge frozen
  at 63 of 90, zero resets).
- Gameplay: Verdant Maw taunt not built; no player stun source (R-8.9, R-3.11); `bulwark_tide`
  grants no shield while `04` and its doc comment still say it does; Bramble `stunChance` is
  never rolled; Frost Shard has no L4 track entry; the headless Classic win is seed-pinned
  (seed 4).
- Determinism/perf: ability zones not in the R-16.5 fold; `poolGrowthEvents` has no producer;
  `DamageQueue` is a plain array, bounded only by its pool.
- Docs and contracts: `13` §10 says the boss comes at 60 s, but R-1.12 says 180 s; render
  snapshot and boss fields are still optional (`regionIndex`, `portal`, `telegraphs`,
  `bossIntro`, `displayName`, `enraged`); only the lowest-slot boss is projected.
- Unconfirmed: whether XP orbs saturate the 768 pool between waves; the Survival director's
  real alive count (was 5–12); how much of `world.budget` the hash folds; A5 sim p95 (last
  ~19 ms).
- Issues: #27 ship or drop `fix/mouse-view` (mouse look convention, D-446); #28 the m05
  branches; #29 rebalance the `production` browser job.
- `hasLineOfSight: () => true` in `src/sim/systems/targeting-system.ts` is still a permissive
  stub.
- Owner-only: playtests of P1–P3, the M8 verdict, GPU frame timings (`README.md` commands
  table, "P3 target-hardware timings"), audio; disabling the seven CI workflow files in the
  Actions UI (a PAT cannot).
- Local runs are not authoritative (arm64, no amd64 emulation — the golden-hash tests fail
  on every ref here). x64 CI is the verdict, and it is currently out of quota. Until it
  returns, browser checks run in the `horden-check` image — still arm64, so they classify
  a change against a same-image `dev` baseline, not against the x64 CI class.
