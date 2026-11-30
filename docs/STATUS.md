# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Written 2026-11-30, after three pull requests landed and with the run-start viewport floor in its review fix round. Earlier ships are in `DECISIONS.md` and git history.

## Start here (next session)

`dev` is at `d81677f9`. Landed this session, each with its tree equal to the CI-tested head:

| PR | On `dev` | What | Decision |
|---|---|---|---|
| [#47](https://github.com/ckw1206/HORDEN/pull/47) | `3fe2a4ea` | `DamageDealt` for enemy hits on the player, null ability id (R-6.12) | D-599 |
| [#50](https://github.com/ckw1206/HORDEN/pull/50) | `fc5f2351` | the play bot fights in reach for a melee class; Warrior basic-attack speed 0.30; cleave knockback 3 (R-20.2, R-21.11, R-15.8) | D-604 |
| [#49](https://github.com/ckw1206/HORDEN/pull/49) | `d81677f9` | elites from region 2 on carry two modifiers (R-11.26) | D-601 |

In order:

1. **Run-start viewport floor** (08 §13, R-1.22, D-602): built by the other harness, ported onto `dev` in `scratchpad/wt-floor` (branch `feat/run-start-floor-review`), reviewed once. The review found a Blocker (two browser specs start a run at 1000×470 and would fail in CI) and three Highs (refusal strands the page on an unstyled notice; Results → Retry bypasses the check; the controller refusal has no test). A fix round is applying them: refusal returns to a live hub with the notice over it, Retry is guarded, dev/stress/admin entries are exempt (coordinator's choices, owner to confirm in D-602). Then the full suite, a second review, and a PR; the browser specs only run in CI (this host lacks `libatk-1.0.so.0`). The other harness's own worktree `scratchpad/wt-run-start-floor` (on `ee503b53`) is superseded by `wt-floor` and can be removed once that PR is open.
2. **Confirm** D-601 (R-11.26: the derived second modifier uses R-11.3's draw list; regions 2 and 3 only; Survival excluded; HUD unchanged) and D-604 (Warrior speed 0.30; R-15.8 binds a record's own values; the Warrior uses R-11.25's mid band by owner decision; cleave knockback 3 is the coordinator's choice).
3. **Repo merge settings:** #50 landed as a squash, so squash merging is still enabled; the API reads `allow_merge_commit: true`, `allow_squash_merge: true`. Once Settings → General → Pull Requests is set (rebase only) and `dev` requires linear history, record land-by-push in `README.md` and D-603.

Decision IDs: D-602 is used on the floor branch and D-603 is reserved for the merge-settings write-up. The next free decision ID is **D-605**.

## Measured this session (linux arm64, `tools/balance-probe.mjs --mode bot`)

- R-11.25, Emberling, seeds 1–80, before → with dual elites: Normal none 3 → 0, Normal mid 25 → 29, Easy none 28 → 33, Easy/Hard mid 77/20 → 74/17, Brutal paired drop 12 → 19, Swarm 19 → 20. Every target holds.
- Warrior Normal mid: 6/80 before → 15/80 with the melee bot → 20/80 with speed 0.30 (42/160) → with dual elites 37/160 = 0.231 → with cleave knockback 3 **43/160 = 0.269** (21/80 without dual elites). No build (Normal, Easy, Hard): 0/80.
- Cleave candidates with dual elites, seeds 1–80: knockback 0/1/2/3 → 14/16/18/21; range 2.9 → 13; baseDamage above 28.13 breaks R-20.5's per-hit row (D-594).
- Fragility: three `Math.hypot` → `Math.sqrt` swaps in the bot moved 13 seeds (19/80), so they were not kept. No gate checks the Warrior's band.
- R-33.15 on the 0.30 Warrior: mean gap 1.041%, interval [-1.747%, 3.829%] → no assist.
- No second-platform (D-582) run for any of these. Probe outputs are local only, in `rec-out/` (untracked).

## Verification

- CI and Browser were green on each landed head (`8e8149d6`, `2876e125`, `b738bba0`); one `p15` failure on #49's earlier head passed on re-run (the known flake).
- Run one full suite at a time on this 4-core host: two suites, or a suite beside a probe, produce timeout reds (Swarm calibration gate, economy ledger, mover allocation) that pass when re-run alone.
- A worktree whose `node_modules` is a symlink to the main checkout fails `no-history-comments › eslint-plugin resolves…`; base fails it the same way.
- The main checkout had 1,484 root-owned files (git could not update them or write `.git/refs/remotes`); the owner ran `chown -R opc:opc /opt/HORDEN`. If git reports "Permission denied" on a ref or leaves files at an old revision after a switch, check ownership first.

## Owner to confirm

- D-601, D-602 (once its PR is up) and D-604 (above).
- D-569: per-region wave clock; SPAWN_BASE_RATE 0.5; Easy ×0.5; TREE_COST_STEP 32 and GOLD_UPGRADE_BASE 14; R-11.25's challenge target narrowed to Brutal and Swarm.
- D-587, D-591, D-592, D-594 (Mage slower, heavier hits), D-598 (Brutal 1.75), D-595, D-596, D-597.

## Open items

- Whether to add a gate for the Warrior's mid band (D-604).
- 08 §13's "Below minimum" banner ("Best played at 1280×720 or larger") is in the design but not in the code.
- Review findings on `9fb64194`, open: Medium, `p15-gate-bot.test.ts` comments state an earlier build's measurement; Low, the variable `tied` in `class-table.test.ts`; Low, D-594's "keeps" DPS wording; re-check the R-20.8 "greatsword > Mage" Low against R-20.8's current text.
- Nobody has played the slower Mage, the 1.75× Brutal, the faster Warrior or dual elites.
- Wave 5: Warrior rebuild and upgrade glow; needs three Quaternius packs (Universal Base Characters, `UAL1_Standard.glb`, Medieval Weapons), which also let `archer.glb` be rebuilt and the D-595 fix-up removed.
- Ice arrow attribute: measure at Hard.
- HUD boss bar shows only the lowest-slot boss when two bosses are alive (no design yet: the projection holds one boss).
- Prove scope-based CI with three probe dispatches (D-596); set `timeout-minutes` to 1.5× the measured unit job.
- Two GitHub runs from 2026-11-11 on `tmp/tape-x64-record` (43098022129, 43098022116) stay queued and cannot be cancelled (HTTP 403).
- The session's token cannot read branch protection or change repo settings (HTTP 403); those need the owner.
- Carried over: area-effect glow audit; nobody has listened to the attack or forge sounds; engine-mover allocation flake; roughly 50 old feature branches on GitHub (deleting them needs the owner's OK).
