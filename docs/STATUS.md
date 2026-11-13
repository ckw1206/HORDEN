# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Measured 2026-11-13 on `dev` @ `7ca6791` from x64 CI.
Older notes: git history and `docs/handoff/notes-*` (archived, not maintained).

## Headline

- **Headless gates are green on x64**: static (typecheck, lint, build), unit ×3 and determinism.
- **Browser gates: one red left on `dev`**, `p15-gate.spec.ts:248`. Its root cause is found (the
  browser bot's stuck detector never fires at CI frame rates) and the fix is PR #30.
- CI runs as parallel jobs: about 13–15 min per run; the `production` browser job sets the pace (#29).

## Where the ladder stands (`15-roadmap.md` §12)

| Milestone | Status |
|---|---|
| P1 walk, fight, level, die | complete-sim and browser-gated; owner playtest pending |
| P1.5 models, escalation, round events | PARTIAL: `@P15` (`p15-gate:248`) red on x64 until PR #30; owner playtest pending |
| P2 a whole run | PARTIAL: Classic victory passes headless; `@P2` browser job green on `dev` since PR #25 |
| P3 meta loop, feel, performance | PARTIAL: meta screens on `dev`; `@P3-perf` (`p3-perf:240`) flaky on x64 |

## Browser reds on x64

| Spec | Seen | Cause |
|---|---|---|
| `p15-gate.spec.ts:248` | every run | bot pinned on a world solid, then killed; stuck detector needs a 360 ms sample span but keeps < 286 ms at ~7 fps. Fix: PR #30 |
| `p2-gate.spec.ts:756` survival | some runs | same pinned-bot cause; PR #30 |
| `p3-perf.spec.ts:240` | some runs | bot pinned on solids at the stress load; likely the same cause, unconfirmed |
| `m0-controls.spec.ts:66` | occasional | Start button not stable within 30 s; flake, passes on rerun |

Read a red set by test name, never by count (`AGENTS.md` §6), and compare it with the base revision.

## Open PRs (each body has "How to pick this up" and "When finished, sweep")

| PR | What | State |
|---|---|---|
| #26 | Solid-aware enemy movement re-landed as a rule change (D-451), goldens re-recorded | `unit (1)` red: `tests/headless/control-tape.test.ts` "SEEKING tape" (undiagnosed); owner to confirm D-451's obstacle-only enemy solids |
| #30 | Browser bot stuck detector fires at low frame rates (test-only) | needs 2 green x64 runs of `p15-gate:248` and `p2-gate:756`; merge after #26 |
| #31 | m05 input plumbing, rewritten (draft) | old base: merge `dev` in, then review; replaces `fix/m05-input-plumbing` (#28) |

## Open

Known gaps, re-checked against `7ca6791` (the Nov 7 list; two items were fixed and are dropped):

- Gameplay: Verdant Maw taunt not built; no player stun source (R-8.9, R-3.11); `bulwark_tide`
  grants no shield while `04` and its doc comment still say it does; Bramble `stunChance` is never
  rolled; Frost Shard has no L4 track entry; the headless Classic win is seed-pinned (seed 4).
- Determinism/perf: ability zones not in the R-16.5 fold; `poolGrowthEvents` has no producer;
  `DamageQueue` is a plain array, bounded only by its pool.
- Docs and contracts: `13` §10 says the boss comes at 60 s, but R-1.12 says 180 s; render snapshot
  and boss fields are still optional (`regionIndex`, `portal`, `telegraphs`, `bossIntro`,
  `displayName`, `enraged`); only the lowest-slot boss is projected.
- Unconfirmed: whether XP orbs saturate the 768 pool between waves; the Survival director's real
  alive count (was 5–12); how much of `world.budget` the hash folds; A5 sim p95 (last ~19 ms).

- Issues: #27 ship or drop `fix/mouse-view` (mouse look convention, D-446); #28 the m05 branches;
  #29 rebalance the `production` browser job.
- `hasLineOfSight: () => true` in `src/sim/systems/targeting-system.ts` is still a permissive stub.
- Owner-only: playtests of P1–P3, the M8 verdict, GPU frame timings (`README.md` commands table,
  "P3 target-hardware timings"), audio.
- Local runs on a laptop are not authoritative (arm64, shared CPU). x64 CI is the verdict.
