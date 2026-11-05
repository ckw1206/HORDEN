# TAPE-RECLOCK — M7.5 region-1 drive failure: tape re-cycle + fixture concession

**Question.** `pnpm exec vitest run tests/headless/campaign-driving.test.ts` fails test 1 with
"only region 1 was reached — the tape never stood in a portal radius" (expected 1 ≥ 2).
Can the fix live entirely in `tests/harness/driving-tape.ts` +
`tests/headless/campaign-driving.test.ts`, per the attribution below?

**Attribution pointer.** `docs/plans/M7.5-HANDOFF-region1-attribution.md` (CORRECTION section)
and `scratch/probes/region1/REPORT.md` (E3/E4/E7): production is sound (portal spawns 9901 on
the pure wave clock; charge/transition 46/46 unit-green; control tape reaches region 2);
the tape's 11,800-tick FIGHT leg drags the player through the swarm and it dies of melee at
tick 6467 (58 kills attributed to the player first — firing is automatic, `firing.ts:157`;
fire input is NOT the fix), ending the run at 6539 (`R-7.8` lockout) before any ANCHOR leg.
Fix shape: re-cycle an ANCHOR leg inside cycle 1 just after 9901, **and** grant survival to
~9901 via the smallest legal fixture-side concession.

---

## E1 — Baseline (HEAD `dad3b31`, clean tree), the invariant batch

Command: `pnpm exec vitest run tests/headless/campaign-driving.test.ts tests/headless/control-tape.test.ts tests/headless/classic-death-driving.test.ts tests/unit/session/run-termination.test.ts`

```
 ✓ tests/unit/session/run-termination.test.ts (16 tests) 64ms
 ✓ tests/headless/classic-death-driving.test.ts (1 test) 1203ms
 ✓ tests/headless/control-tape.test.ts (2 tests) 4603ms
[control-tape] SEEKING: peakTick=9990 peakStage=PORTAL_CHARGING maxCharge=89 distanceToAnchor=2.292561 endRegion=2
 ❯ tests/headless/campaign-driving.test.ts (4 tests | 1 failed) 5160ms
     × 1 — input advances a Classic run through regions into a gate encounter 1133ms
     ✓ 2 — the same seed driven by the same tape replays to one state hash  2681ms
     ✓ 3 — control: the zero tape advances no region  411ms
     ✓ 4 — player death terminates a Classic run  934ms
AssertionError: only region 1 was reached — the tape never stood in a portal radius: expected 1 to be greater than or equal to 2
 Test Files  1 failed | 3 passed (4)  Tests  1 failed | 22 passed (23)
```

## E2 — Change 1 applied: tape re-clock (`DRIVE_FIGHT_TICKS` 11800 → 9600)

The ANCHOR leg now covers 9,601–10,100 of every cycle — it straddles the 9,901 spawn inside
cycle 1. Chosen so the whole measured death window (ticks ≤ 9,000, `classic-death-driving`'s
watch window) stays inside the FIGHT leg, keeping that invariant file's Normal-difficulty
death replay bit-identical. `DRIVE_TICKS` became 4 cycles (4 × 10,100 = 40,400 ticks) so the
budget still spans the gate (~20,050 after a ~10,150 region-2 entry).

## E3 — Concession probe (a): `difficulty: "Easy"` — REJECTED by measurement

Command: `pnpm exec vitest run scratch/tape-fix/probe-easy.test.ts` (fixture =
`campaign-driving` test 1's, seed `0xc1a551c0`, re-clocked tape, 4 cycles; then Normal, 9k)

```
[probe Easy] ticks driven=6539 death=6467 end=6539 phase=RUN_RESULTS maxRegion=1 sawGate=false cycle=10100
[probe Normal] ticks driven=6539 death=6467 end=6539 phase=RUN_RESULTS maxRegion=1 sawGate=false cycle=10100
```

Measured: Easy is **not** a survivability concession here — the player dies at tick 6,467
identically to Normal (the 0.8 setting scalar does not change the 6.5k-tick death replay on
this seed). Option (a) is rejected; per dispatch, try (b) a seed with later measured death.

## E4 — Concession probe (b): 15-seed sweep, Normal, re-clocked tape

Command: `pnpm exec vitest run scratch/tape-fix/probe-seeds.test.ts`

```
[sweep 0xc1a551c0] death=6467 end=6539 maxRegion=1 sawGate=false
[sweep 0x01010101] death=5200 end=5272 maxRegion=1 sawGate=false
[sweep 0xa551c0c1] death=4631 end=4703 maxRegion=1 sawGate=false
[sweep 0x5eed0001] death=6378 end=6450 maxRegion=1 sawGate=false
[sweep 0x12345678] death=7077 end=7149 maxRegion=1 sawGate=false
[sweep 0xabcd1234] death=5534 end=5606 maxRegion=1 sawGate=false
[sweep 0xd00dcafe] death=6716 end=6788 maxRegion=1 sawGate=false
[sweep 0xbeef1234] death=5292 end=5364 maxRegion=1 sawGate=false
[sweep 0x0badf00d] death=7706 end=7778 maxRegion=1 sawGate=false
[sweep 0x77e777e7] death=6704 end=6776 maxRegion=1 sawGate=false
[sweep 0x0f0f0f0f] death=10566 end=10638 maxRegion=2 sawGate=false   ← the outlier
[sweep 0x24681357] death=5162 end=5234 maxRegion=1 sawGate=false
[sweep 0x99a3b7c1] death=7108 end=7180 maxRegion=1 sawGate=false
[sweep 0x3c3c3c3c] death=7076 end=7148 maxRegion=1 sawGate=false
[sweep 0x5a5aa5a5] death=5050 end=5122 maxRegion=1 sawGate=false
```

Measured:
- Seed `0x0f0f0f0f` survives to **death 10,566 / end 10,638 and reaches region 2** — the
  re-clocked ANCHOR leg did its job: charge lands inside cycle 1 (~10,001–10,100 window),
  region 2 by ~10,150. `sawGate=false` because the run dies 1 tick into region 2's *second*
  FIGHT leg (10,566 < 12,101), where the same pure-approach pattern repeats.
- 14 of 15 seeds die at 4.6k–7.7k in region 1: the re-clock is necessary but not sufficient
  alone on a typical seed.

## E5 — Concession probe (c) + geometry decision

Rejected (a) `difficulty: Easy` — measured in E3: death is bit-identical (6,467), so the
setting scalar is not a survival lever here. Rejected (c) pure loop-extension: death is
geometric (11.8k-tick approach walk), not clock-based.

The attribution's measured killer — "the 11,800-tick FIGHT leg walks the player through the
swarm" — is reproducible, so the fix makes the legs **anchor-heavy** (the survivability
concession is therefore in the tape's leg ratio + the seed, not the rulebook):

- `DRIVE_FIGHT_TICKS` 11,800 → 7,000; `DRIVE_ANCHOR_TICKS` 500 → 5,000.
  First ANCHOR leg 7,001–12,000 straddles the 9,901 spawn; holding the anchor lets the
  player's automatic fire kill what approaches (the SEEKING control tape proves anchor-holding
  is survivable: 12k ticks alive).
- Seed concession (dispatch option (b)): fixture `SEED` `0xc1a551c0` → `0x0f0f0f0f`
  (E4: death 10,566 / region 2 reached / end 10,638). `classic-death-driving` keeps
  `0xc1a551c0` and the first 7,000 ticks of FIGHT geometry are bit-identical for it.
- Test-file budget: `DRIVE_TICKS = 4 × DRIVE_CYCLE_TICKS` (4 × 12,000 = 48,000 ticks — spans
  region-2 entry ~10k plus its ~9,901-tick wave clock to the gate). Test 4's watch window
  `DEATH_WATCH_TICKS` 9,000 → 13,000 (measured new-seed death 10,566).

## E6 — Instrumented progress probe (file-append, 15k ticks)

Command: `pnpm exec vitest run scratch/tape-fix/probe-progress.test.ts`
(config: seed 0x0f0f0f0f, Normal, anchor-heavy tape — the exact final config of test 1)

```
tick=1000 last1k_ms=60 region=1 state=WAVE_ACTIVE pos=0.6,17.6
tick=5000 last1k_ms=185 region=1 state=WAVE_ACTIVE pos=4.1,-11.3
tick=8000 last1k_ms=373 region=1 state=WAVE_ACTIVE pos=24.8,-23.0
tick=10000 last1k_ms=492 region=2 state=WAVE_ACTIVE pos=24.5,-23.3   ← REGION 2 inside cycle 1
tick=12000 last1k_ms=561 region=2 state=WAVE_ACTIVE pos=-49.9,-51.7
tick=15000 last1k_ms=731 region=2 state=WAVE_ACTIVE pos=-1.9,-3.7
probe done tick=15000
```

Measured: the run is not stuck (each 1k-tick block advances), region 2 is reached at tick
~10,001 — the re-clock's objective (`docs/plans/M7.5-HANDOFF-region1-attribution.md` CORRECTION)
is met. Per-tick cost grows with enemy accumulation (~0.06→0.75 ms/tick by tick 15k), which is
the whole explanation for the earlier "hanging" batch runs: surviving runs pay real per-tick
work for 48k ticks (~2–4 minutes), where the pre-fix run died at 6,539 and ended cheaply.

## E7 — Test-4 correction discovered from E6

E6 measured the new survival seed alive at tick 15,000 — so test 4's death watch on the
same fixture would never see a natural death inside its window. Test 4 pins the *termination
rule*, not the campaign geometry, so it now drives `DEATH_SEED = 0xc1a551c0` (the
`classic-death-driving` basis: FIGHT ticks 1–7,000 are bit-identical to the old tape, death
6,467, `RUN_RESULTS` 6,539 — measured green in E1's batch), while tests 1–3 drive the
survival seed `0x0f0f0f0f`. `DEATH_WATCH_TICKS` returns to 9,000.

This also settles the replay concern: test 2 drives one cycle of the new tape on the
survival seed and compares two hashes; the tape remains pure `seq % CYCLE` geometry with no
per-run mutable state, so replays cannot diverge.

## E8 — The stop: the driven run HANGS on the tick that enters GATE_ENCOUNTER (production path)

Commands: `pnpm exec vitest run scratch/tape-fix/probe-cliff.test.ts` then
`... run scratch/tape-fix/probe-hangexact.test.ts` (per-step `appendFileSync` locator,
config = seed 0x0f0f0f0f, Normal, re-clocked tape = test 1's exact drive).

```
tick=18500 per500_ms=323 region=2 state=WAVE_ACTIVE phase=RUN_ACTIVE
tick=19000 per500_ms=291 region=2 state=WAVE_ACTIVE phase=RUN_ACTIVE
tick=19500 per500_ms=235 region=2 state=WAVE_ACTIVE phase=RUN_ACTIVE
--- hangexact locator ---
entering step tick=19890 state=WAVE_COMPLETE
entering step tick=19891 state=REGION_COMPLETE
entering step tick=19892 state=GATE_ENCOUNTER      ← last line written; this step never returns
```

Measured, with the run otherwise alive and healthy (region 2 reached at tick ~10,010, per
tick ~0.3 ms throughout): the step whose state is `GATE_ENCOUNTER` on entry (region 2's
`wave_gate` wave clock expiring at tick 19,891) **never returns from `stepSimulation`** — 13+
minutes of wall time, zero further ticks, no exception. The cliff probe shows the same: ~19.5k
ticks in ~10 s, then silence. So the earlier 55-minute "slow batch" was this hang, not tick cost.

What was ruled out as the cause of the hang (all inside `src/sim/systems/stage-system.ts` /
`src/sim/spawn`, read-only here): `stepGateEncounter` itself is bounded (one
`gateBossDefeated` read, then `openPortal`). The loop candidates in tick range
(`spawn-director.ts:305` while-loop, `boss-materialisation.ts`'s documented "skip and retry")
are production code I must not edit. This is the gate-materialisation path M7.5 Job 1 landed
(`src/sim/spawn/boss-materialisation.ts`) — **it is being exercised alive for the first time
by any test**, because every pre-fix run died at 6,467 before region 2's wave clock could expire.

## Conclusion — ESCALATED, per dispatch rule "if the fix needs `src/**`, STOP and return it"

The in-scope fix did its job: with `DRIVE_FIGHT_TICKS = 7000`/`DRIVE_ANCHOR_TICKS = 5000` and
the seed concession, test 1's assertion `reachedRegion >= 2` is now satisfiable (region 2 at
tick ~10,010 — E6). But test 1's second assertion (`sawGate`) needs a live `GATE_ENCOUNTER`,
and the sim process **hangs inside production `stepSimulation`** on the tick that enters it.
No tape-geometry, seed, or fixture choice inside `tests/**` can avoid that boundary and still
assert a gate encounter. This needs a `src/**` diagnosis of the gate-encounter tick — returned
to the coordinator with this measurement.

**Invariant state at stop (last completed batch, `scratch/tape-fix/batch-final.log`):**
control-tape 2/2 ✓, classic-death-driving 1/1 ✓ (death replay bit-identical), run-termination
16/16 ✓, and the campaign-driving file could not complete because of the hang above.
`classic-run.test.ts` 1/1 ✓; `survival-run.test.ts` 2 failures (its own "fails today by design"
H1 markers, mid-rewrite M7.5 files — not touched).
