# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Written 2026-11-30, after five pull requests landed and the repository's branches were cleaned up. Earlier ships are in `DECISIONS.md` and git history.

## Start here (next session)

`dev` is at `a2089600`. Landed this session, each with its tree equal to the CI-tested head:

| PR | On `dev` | What | Decision |
|---|---|---|---|
| [#47](https://github.com/ckw1206/HORDEN/pull/47) | `3fe2a4ea` | `DamageDealt` for enemy hits on the player, null ability id (R-6.12) | D-599 |
| [#50](https://github.com/ckw1206/HORDEN/pull/50) | `fc5f2351` | the play bot fights in reach for a melee class; Warrior basic-attack speed 0.30; cleave knockback 3 (R-20.2, R-21.11, R-15.8) | D-604 |
| [#49](https://github.com/ckw1206/HORDEN/pull/49) | `d81677f9` | elites from region 2 on carry two modifiers (R-11.26) | D-601 |
| [#52](https://github.com/ckw1206/HORDEN/pull/52) | `0c7d331b` | below the run-start viewport floor, Begin run and Retry refuse with a notice over the hub (R-1.22, 08 §13) | D-602 |
| [#53](https://github.com/ckw1206/HORDEN/pull/53) | `a2089600` | the review findings on `9fb64194`: R-20.8's per-hit clause in order, D-594's DPS wording, `class-table.test.ts`'s variable; p15's `HORDEN_DRIVE_GRID=long` drives carry long-grid timeouts and state measured rates (R-20.8, D-594, R-1.12) | — |

In order:

1. **Confirm** D-601, D-602 and D-604 (Owner to confirm, below).
2. **Repo merge settings:** the API now reads `allow_merge_commit: false`, `allow_rebase_merge: true`, `allow_squash_merge: true`. Squash merging is still enabled, and whether `dev` requires linear history is unknown (the session's token cannot read branch protection). Once squash is off and linear history is required, record land-by-push in `README.md` and D-603.

Decision IDs: D-603 is reserved for the merge-settings write-up. The next free decision ID is **D-655**.

## Skill hit sync and crowd impact budget (D-654)

- Melee arcs, ground lines and ground zones deal damage on the firing tick; their number, flash and impact now wait `castS + travelS` of their set (`render/effects/hit-lag`), so they land with the drawn effect. Projectiles, layered skills and ultimates are unchanged. Per-target impact effects start at most 16 a frame with a thin crowd, down to 4 at 240 enemies drawn (`impact-budget`); crits and bosses are exempt.
- Render-side only: no sim change, so no golden hash or balance value moves.
- Measured (P3 stress scene, software GL, 263 enemies): steady 73–76 draw calls with or without the change. The first two frames at the cap peak at 104 and 112 calls with an 11 s frame on the baseline too; the cause is not identified (one program, 2070-char vertex shader, links after the precompiled set). Frame times on software GL are not evidence.
- Not done: particle counts for max-level AoE and lights were not changed; no crowded-fight before/after screenshots; the budget values await owner confirmation (D-654).

## Run-start viewport floor (#52)

- R-1.22 holds the floor (960 × 540, 08 §13's value). A run is refused strictly below it in either dimension.
- Begin run refuses and the hub stays on Camp. Retry on the results screen is guarded too: a refused Retry ends the run the way the Camp button does.
- Scripted entries (stress and scenario) and the admin restart are exempt.
- The message uses the notices strip (en and zh-Hant). A refusal replaces the standing floor notice instead of stacking. The strip now starts below the hub top bar (`HUB_TOPBAR_HEIGHT_PX`), so it no longer covers the tabs.
- `hud-currency-fit` and `pause-settings-layout` start their run at 1280 × 720, then resize.
- Evidence: unit tests (`app-flow.test.ts`, `notices.test.ts`) and `tests/browser/run-start-floor.spec.ts`, green in CI's Browser `dev` shard on `e9a49a60` and again on `0c7d331b`. The browser spec cannot run on this host (missing `libatk-1.0.so.0`).

## Measured this session (linux arm64, `tools/balance-probe.mjs --mode bot`)

- R-11.25, Maren, seeds 1–80, before → with dual elites: Normal none 3 → 0, Normal mid 25 → 29, Easy none 28 → 33, Easy/Hard mid 77/20 → 74/17, Brutal paired drop 12 → 19, Swarm 19 → 20. Every target holds.
- Warrior Normal mid: 6/80 before → 15/80 with the melee bot → 20/80 with speed 0.30 (42/160) → with dual elites 37/160 = 0.231 → with cleave knockback 3 **43/160 = 0.269** (21/80 without dual elites). No build (Normal, Easy, Hard): 0/80.
- Cleave candidates with dual elites, seeds 1–80: knockback 0/1/2/3 → 14/16/18/21; range 2.9 → 13; baseDamage above 28.13 breaks R-20.5's per-hit row (D-594).
- Fragility: three `Math.hypot` → `Math.sqrt` swaps in the bot moved 13 seeds (19/80), so they were not kept. No gate checks the Warrior's band.
- R-33.15 on the 0.30 Warrior: mean gap 1.041%, interval [-1.747%, 3.829%] → no assist.
- No second-platform (D-582) run for any of these. Probe outputs are local only, in `rec-out/` (untracked).

## Verification

- CI and Browser were green on each landed head; on `dev` itself at `0c7d331b` both workflows passed. One `p15` failure on #49's earlier head passed on re-run (the known flake).
- Run one full suite at a time on this 4-core host: two suites, or a suite beside a probe, produce timeout reds (Swarm calibration gate, economy ledger, mover allocation) that pass when re-run alone.
- A worktree whose `node_modules` is a symlink to the main checkout fails `no-history-comments › eslint-plugin resolves…`; base fails it the same way. `git worktree remove` refuses such a worktree because the symlink is untracked; check `git status` shows only `node_modules`, then use `--force`.
- The main checkout had 1,484 root-owned files; the owner ran `chown -R opc:opc /opt/HORDEN`. If git reports "Permission denied" on a ref or leaves files at an old revision after a switch, check ownership first.

## Branch cleanup

- With the owner's OK, 55 merged or abandoned remote branches were deleted. GitHub now has only `dev` and `measure/archer-attribute-balance`.
- Each deleted tip is kept as a local ref under `refs/archive/remote/…` (local branches under `refs/archive/local/…`) in the main checkout; the list is in `rec-out/archived-branches-2026-11-30.txt` (untracked). The other harness's uncommitted floor work is saved in `rec-out/archive/`.

## Owner to confirm

- D-601: R-11.26's derived second modifier uses R-11.3's draw list; regions 2 and 3 only; Survival excluded; HUD unchanged.
- D-602: Retry guarded and ending the run; scripted entries and the admin restart exempt; the notices strip as the surface, below the top bar.
- D-604: Warrior speed 0.30; R-15.8 binds a record's own values; the Warrior uses R-11.25's mid band; cleave knockback 3.
- D-569: per-region wave clock; SPAWN_BASE_RATE 0.5; Easy ×0.5; TREE_COST_STEP 32 and GOLD_UPGRADE_BASE 14; R-11.25's challenge target narrowed to Brutal and Swarm.
- D-587, D-591, D-592, D-594 (Mage slower, heavier hits), D-598 (Brutal 1.75), D-595, D-596, D-597.

## Open items

- Resizing below R-1.22's floor during a live run does nothing; the design is silent on it.
- 08 §13's "Below minimum" banner ("Best played at 1280×720 or larger") is in the design but not in the code.
- The notices strip's "Dismiss" button is English in every locale.
- Whether to add a gate for the Warrior's mid band (D-604).
- Long-grid p15 rates (`HORDEN_DRIVE_GRID=long`, 72 cells each): gather 67 of 72, lap 69 of 72, push passes. Vitest hides a passing test's `console.log` here unless run with `--reporter=verbose`.
- Nobody has played the slower Mage, the 1.75× Brutal, the faster Warrior, dual elites or the floor notice.
- Wave 5: Warrior rebuild and upgrade glow; needs three Quaternius packs (Universal Base Characters, `UAL1_Standard.glb`, Medieval Weapons), which also let `archer.glb` be rebuilt and the D-595 fix-up removed.
- Ice arrow attribute: measure at Hard.
- HUD boss bar shows only the lowest-slot boss when two bosses are alive (no design yet: the projection holds one boss).
- Prove scope-based CI with three probe dispatches (D-596); set `timeout-minutes` to 1.5× the measured unit job.
- Two GitHub runs from 2026-11-11 on `tmp/tape-x64-record` (43098022129, 43098022116) stay queued and cannot be cancelled (HTTP 403).
- The session's token cannot read branch protection or change repo settings (HTTP 403); those need the owner.
- Carried over: area-effect glow audit; nobody has listened to the attack or forge sounds (D-700 set their levels by measurement, not by ear); engine-mover allocation flake.
