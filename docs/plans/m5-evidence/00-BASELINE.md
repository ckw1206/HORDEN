# M5 baseline evidence — measured at session start

**Measured by:** the M5 seat, 2026-11-01.
**Baseline revision:** `8132e95c3c9e97fd0c856b4900ce8e6eb90170e4` (dev).
**M4 implementation commit:** `a5f7f1f`.

## Working tree state at start

```
$ git status --porcelain
(empty — clean)
$ git branch --show-current
dev
$ git log --oneline -3
8132e95 Coordinator: M4 closure decision, M5 kickoff and completion contract
a5f7f1f M4: spawn director, caps, enemy AI and boss FSM
2f9ac20 M0.5-7: serialise the two architecture planters on a cross-process lock
```

`git diff --stat a5f7f1f..8132e95` touches **12 files, all under `docs/plans/`** — the M4
closure documents. **No `src/` or `tests/` change between the M4 commit and the M5 start
revision**, so the M4 implementation under review is exactly `a5f7f1f`'s.

## Baseline commands and output

| Command | Result |
|---|---|
| `pnpm run test` | **145 files passed (145) / 1373 tests passed (1373)** |
| `pnpm run test:determinism` | **9 files passed (9) / 53 tests passed (53)** |
| `pnpm run lint` | clean — `no dependency violations found (238 modules, 908 dependencies cruised)`; prettier clean |
| `pnpm run typecheck` | clean (`tsc --noEmit`, no output) |

## The kickoff's own verification command — and a discrepancy

`M5-KICKOFF.md` §3 instructs:

```
$ grep -c 'SpawnSystem' src/sim/systems/registry.ts     # expect 1
$ git log --oneline -1                                  # expect a5f7f1f (the M4 commit)
```

**Measured:**

```
$ grep -c 'SpawnSystem' src/sim/systems/registry.ts
2
```

The two matches are the import and the `REGISTRY` table entry:

```
src/sim/systems/registry.ts:43   import { SpawnSystem } from "./spawn-system";
src/sim/systems/registry.ts:157  SpawnSystem,
```

**The kickoff's expected value of `1` is wrong** — it is an off-by-one in the *expectation*, not in
the tree. Two occurrences is the correct and necessary count for an imported-and-registered system
(a single occurrence would mean the system is imported but never registered, or registered without
an import). **M5's premise — that the spawn director is landed and registered — holds; the
kickoff's stated expectation does not.** Recorded here rather than silently conformed to
(`AGENTS.md` §6; this is the same class as the M4 seam-list staleness `M5-KICKOFF.md` §5A warns
about).

`git log --oneline -1` returned `8132e95`, not `a5f7f1f` — correctly, because the coordinator
committed its own docs after M4's commit. **The M4 baseline is `a5f7f1f`; the M5 start revision is
`8132e95`.** Both are stated in the kickoff consistently; the second command's expectation simply
did not anticipate the coordinator's own commit.

## Scope directories — all missing, M5 is greenfield

```
MISSING: src/sim/world
MISSING: src/sim/session
MISSING: src/sim/stage
MISSING: src/content/maps/verdant_wilds
MISSING: src/content/hazards
```

(Measured with `for d in ...; do [ -d "$d" ] && echo EXISTS || echo MISSING; done`.)

## F1 verified independently, exactly as `M5-KICKOFF.md` §6A describes

```
$ grep -rn 'BossStore' src/ tests/
(no output — the type does not exist anywhere)

src/sim/hash/hashed-fields.ts:65   Boss: ["phaseFsmState","phaseIndex","moveIndex","telegraphPhase"],
src/sim/hash/store-order.ts:38     "Boss",
src/sim/combat/component-stores.ts:183-186  builds only Health, Projectile, StatusEffects, Summon
src/sim/hash/state-hash.ts:284     if (store === undefined) continue;      ← SILENT
src/sim/boss/boss-system.ts:229    const ENCOUNTERS_BY_WORLD = new WeakMap<object, BossEncounter[]>()
```

**Confirmed.** `Boss` is declared hashed and ordered, no store is built, and the fold skips it
without a word. This is the milestone's most valuable inherited defect and M5's gate forces it.

## `src/content/balance/**` — confirmed as the L1 declaration site for Survival constants

Per `M5-KICKOFF.md` §5A item 2, the Survival cadence constants **already exist**:

```
src/content/balance/wave-constants.ts:42  export const SURVIVAL_ELITE_PERIOD_S = 60;
src/content/balance/wave-constants.ts:45  export const SURVIVAL_ELITE_BUDGET_MULT = 2.0;
src/content/balance/wave-constants.ts:48  export const SURVIVAL_ELITE_WINDOW_S = 10;
src/content/balance/wave-constants.ts:51  export const SURVIVAL_BOSS_PERIOD_S = 180;
src/content/balance/wave-constants.ts:58  export const SURVIVAL_BOSS_CYCLE = ["guardian_rootbeast","finalboss_rootheart"] as const;
```

All four values match `01` R-1.12 exactly. **M5's Survival work is therefore wiring, not new
constants** — the values are declared once at L1 and read downward (`AGENTS.md` §3). Any new
Survival number M5 needs appends here; **none of these four is restated.**