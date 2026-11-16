# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Measured 2026-11-15 on `dev` @ `3519e0a`: local
arm64 runs, browsers and `test:feel` inside the repo's own `horden-check` image. Older
notes: git history and `docs/handoff/notes-*` (archived, not maintained).

## Headline

- **PR #31 is merged** (`3519e0a`): input-frame plumbing (each latched frame's press edge is
  consumed once per tick, frames stamped with their tick) and physical-key bindings across
  the overlay screens (`event.code` rows; the hub's Q/E and arrows stay character-matched),
  plus `docs/design/08-ui-ux.md` realigned line-by-line with the shipped key behaviour
  (skip set, Tab, lock-exit pause edge, reserved-key inventory).
- **GitHub Actions free quota is exhausted.** Every job of every run still fails at
  preparation on every ref. The x64 verdict for `3519e0a` has NOT run. Owner action:
  disable the workflow files in the Actions UI until quota returns.
- x64 determinism carries by inheritance as far as the fold can: the local golden-hash
  fold was byte-identical across #31 (branch ≡ base at `8956383929555496797n`), and the
  fold is pinned to Linux x64 (`R-16.6`), so the x64 re-confirmation of the merged head
  remains outstanding until CI returns.
- Local replication at the merged head: typecheck and lint green; unit 3 failed | 5021
  passed and determinism 130 failed-matching 3 — the red names are exactly the arm64
  golden-hash platform trio that fails identically on the `dev` baseline; browser splits
  show only the known-flaky set below; `test:feel` green in-image.

## Where the ladder stands (`15-roadmap.md` §12)

| Milestone | Status |
|---|---|
| P1 walk, fight, level, die | complete-sim and browser-gated; owner playtest pending |
| P1.5 models, escalation, round events | PARTIAL: `p15-gate:248` still flakes; owner playtest pending |
| P2 a whole run | PARTIAL: Classic victory passes headless; `@P2` browser job green |
| P3 meta loop, feel, performance | PARTIAL: meta screens on `dev`; `p3-perf:240` flaky (bot dies mid-drive at the stress load; D-451 plausibly raises the flake rate — watch) |

## Browser reds (known-flaky set; all pass on rerun)

| Spec | Seen | Cause |
|---|---|---|
| `p15-gate.spec.ts:248` | most x64 runs; also local | bot dies mid-drive, framed peak below 30 |
| `p3-perf.spec.ts:240` | some runs | bot dies mid-drive at the stress load (`p15-bot.ts:673` error) |
| `p2-gate.spec.ts:756` survival | some runs pre-#30 | pinned-bot cause; #30's stuck-detector fix |
| `m0-controls.spec.ts:66` | occasional | Start button not stable within 30 s; flake, passes on rerun |

Read a red set by test name, never by count (`AGENTS.md` §6), and compare it with the base revision.

## Open PRs

None. (The session's PAT cannot close issues: **#28 landed via #31 but needs the owner to
close it**; #27 ship or drop `fix/mouse-view`; #29 rebalance the `production` browser job.)

## Open

- Input follow-ups noted in the #31 review, none blocking: the hub dispatcher
  `preventDefault()`s Q/E/arrows without a modifier guard (`hub-shell.tsx`, §10.8 territory);
  the shared `systemScratch.inputEdges` record consumes the whole press mask — a second
  consumer needs its own record; the zero-tick-frame latch case predates #31.
- **D-504 owner confirmations**: boss feeler length (4.0 m), commit time (30 ticks) and angles (`R-12.15`). Bosses now steer round blockers; fixtures re-recorded last on amd64.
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
- `08` Deferred item 15 still asks the owner: whether focus loss *while no pointer lock is
  held* should pause; live-and-locked focus loss already pauses through §10.3's lock edge.
- `hasLineOfSight: () => true` in `src/sim/systems/targeting-system.ts` is still a permissive
  stub.
- Owner-only: playtests of P1–P3, the M8 verdict, GPU frame timings (`README.md` commands
  table, "P3 target-hardware timings"), audio; disabling the seven CI workflow files in the
  Actions UI (a PAT cannot); closing #28.
- Local runs are not authoritative (arm64, no amd64 emulation — the golden-hash tests fail
  on every ref here). x64 CI is the verdict, and it is currently out of quota. Until it
  returns, browser checks run in the `horden-check` image — still arm64, so they classify
  a change against a same-image `dev` baseline, not against the x64 CI class.
