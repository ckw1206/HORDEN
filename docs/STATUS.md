# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Measured 2026-11-13 on `dev` @ `d3710a5` from x64 CI.
Older notes: git history, and `docs/HANDOFF.md` §2–§3 (owner GPU command, an unverified gap list).

## Headline

- **Headless gates are green on x64**: static (typecheck, lint, build), unit ×3 and determinism
  pass on every run since PR #20 reverted the world-collision movement change.
- **Browser gates are not green.** The remaining reds are the scripted browser bot dying mid-drive
  and wall-clock timing windows on slow runners (table below). None traces to game code so far.
- CI runs as parallel jobs (PR #22): about 13–15 min per run, down from about 24.

## Where the ladder stands (`15-roadmap.md` §12)

| Milestone | Status |
|---|---|
| P1 walk, fight, level, die | complete-sim and browser-gated; owner playtest pending |
| P1.5 models, escalation, round events | PARTIAL: `@P15` (`p15-gate:248`) fails on x64; owner playtest pending |
| P2 a whole run | PARTIAL: Classic victory passes headless; `@P2` survival and jump checks are flaky (below) |
| P3 meta loop, feel, performance | PARTIAL: meta screens on `dev`; `@P3-perf` passed once (PR #24's CI), not yet on `dev` |

## Browser reds on x64

| Spec | Seen | Cause |
|---|---|---|
| `p15-gate.spec.ts:248` | every run | bot dies mid-drive, or 30 framed demons not reached; undiagnosed |
| `p2-gate.spec.ts:756` survival | most runs | bot dies before the first Survival boss; undiagnosed |
| `p2-gate.spec.ts:408` jump/dash | some runs | fixed 1.4 s wall-clock jump window; slow runner, no bot involved |
| `p3-perf.spec.ts:240` | every run before PR #24 | bot pinned on solids; PR #24's slide made it pass once |
| `m0-controls.spec.ts:66` | 3 runs, then passed on rerun | Start button not stable within 30 s; flake, passes locally even cold |

Read a red set by test name, never by count (`AGENTS.md` §6), and compare it with the base revision.

## Shipped this session

| PR | What |
|---|---|
| #16, #17, #19 | stage completion at settle; per-gate CI verdicts; lane rule removed |
| #20 | revert of the world-collision movement change (made headless CI green) |
| #22 | CI split into static, unit ×3, determinism and browser ×3 jobs |
| #23 | `AGENTS.md`: Gate term, red-set and CI-verdict evidence rules, merge-not-rebase; citation test |
| #24 | browser bot slides off world solids that pin it (test harness only) |
| #15 | camera pitch clamp owned by `core/contracts`; R-5.6/R-5.7 rows name real files |
| #18 | m03 hit feel: hit-flash window, shake controller, knockback cue |

## In flight

- **Solid-aware enemy movement returns** (owner decision this session; branch `feat/enemy-world-sense`):
  re-apply the reverted change with a slam-dodging headless bot, re-recorded goldens under
  `14-testing.md` §6, the Guardian phase-3 `radiusM` fix, and a tick-cost measurement.

## Open

- Diagnose the remaining bot deaths (`p15-gate:248`, `p2-gate:756`) and replace the fixed
  wall-clock windows in browser specs with sim-time waits.
- PR #24 review follow-ups: key flicker near a diagonal can keep the stuck window from firing
  (Medium); the key-change reset has no test; the threshold comment should cite R-3.2.
- The `production` browser runner is the slowest CI job; rebalance it.
- `hasLineOfSight: () => true` in `src/sim/systems/targeting-system.ts` is still a permissive stub.
- `fix/m05-input-plumbing` holds rewritten, unpushed commits; publishing them needs a force-push,
  which needs the owner's explicit word.
- Owner-only: playtests of P1–P3, the M8 verdict, GPU frame timings (`docs/HANDOFF.md` §2), audio.
- Local runs on this laptop are not authoritative (Node now 26.13.1; arm64; shared-CPU contention).
  x64 CI is the verdict.
