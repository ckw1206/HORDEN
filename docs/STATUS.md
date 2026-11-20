# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Measured 2026-11-20 on `dev` @ `8ee2f706`. Earlier
ships and their owner-to-confirm notes are in `DECISIONS.md` (D-480 to D-548) and git history.

## Shipped this session (all on `dev`, fast-forward)

| Item | Decision |
|---|---|
| Inherited reds fixed (M8 save-reload fixture, Umbral Tempest gallery cell); skill-tree Low findings closed | — |
| Archer keystone id `windwalker` renamed `thistledrift`, save step 1.4 → 1.5 | D-549 |
| Player moves on the physics engine's broad phase with the rulebook's exact contact | D-550 |
| Look-and-feel settings: shake intensity, bloom, camera distance, damage numbers | D-551 |
| Player model detail (fingers, eyes, clean shield, baked outline) | D-552 |
| Rigged horde enemies with instanced skinning | D-553 |
| World pass: denser arena props, sprite atlas that cannot bleed; stress pin re-recorded | D-554 |
| Gamepad phase 1: play by pad, input-method detection, per-input HUD glyphs, pad-driven in-run overlays | D-555 |
| Design gaps: `bulwark_tide` retired, player stun only from heavy boss moves with an immunity window, line of sight honours solid flags; `rich.bin` and the stress pin re-recorded on linux/amd64 | D-556 |
| Perf gate measures the URL-gated `13` §10 stress scene (`/?scene=stress`) | D-557 |
| CI on the self-hosted linux/amd64 runners in `node:26.13.0-slim`; `dev` runs are never cancelled; a push whose SHA already passed is skipped | D-558 |
| Flipbook reproduction check compares decoded scanlines (zlib bytes differ per platform) | D-559 |
| Loot holds still on hit-pause frames; the player model faces what it attacks, a dash or leap, or an aimed cast | D-560 |
| Reset progress in Settings (erases all progress and the quarantine, keeps settings) | D-561 |
| Hero names Bram 布蘭, Wren 芮恩, Maren 瑪倫, class kept as the role label | D-562 |
| Steam Deck pad: bumpers switch every tab strip, unmapped XInput pads read on Linux, trigger axes on the six-axis xpad shape, a controller readout in Settings > Controls | D-563 |

## Verification at `8ee2f706`

- **CI workflow on the reference platform (self-hosted linux/amd64):** static (typecheck, lint, build) and unit pass: 589 files, 7,860 tests, determinism included. The push to `dev` was skipped by the `verified` job against that run.
- **Browser, local macOS arm64, on the stacked tip:** chromium project 96 passed, 2 skipped, 1 failed (`gamepad-p1-overlays`, a stale expectation fixed in `8ee2f706` and re-run green); production project 18 passed, 2 failed (`p15-gate:252`, test race fixed in `7862e285` and passed 5 of 5 after; `p2-gate:818`, passed on re-run alone).
- **Browser workflow on the runner: red, inherited.** Plain `dev` @ `e397df16` fails the same tests there: `p15-gate:252` (banner box null), `p3-scene-exit:42` (30 s timeout), `p2-gate:453` (dash vs walk over wall-clock windows), `p2-gate:626` (level 2 not reached in 300 s). The runner is a 4-core handheld with software WebGL. Branch `fix/ci-slow-host-tests` (in progress, not on `dev`) makes them robust without lowering a threshold.
- Not verified: any gamepad behaviour on real hardware; GPU frame cost; the Browser workflow has never been green on the runner.

## Owner to confirm (coordinator rulings, each in its D-entry)

- D-549 to D-555: the rulings recorded there, including the gamepad design calls (no aim assist: 120 paired seeds, gap 0.83%, 95% CI −2.19% to 3.85%).
- D-556: the stun values and immunity window, `bulwark_tide` removal, line-of-sight rule.
- D-557: the stress scene writes no save and shows a notice; D-558: self-hosted only (restore the router from `1eed58aa` if GitHub billing is fixed).
- D-560: `ANIM_FACE_CAST_HOLD_S` 0.4 s, `ANIM_FACE_TURN_PER_S` 20; dash and leap face travel; aimed casts face the aim.
- D-561: the reset also clears the quarantine store and is refused, with a reason, on an unwritable save. Owner approved the design and D-562's names on 2026-11-20; hero names on the skill-tree tabs and Armory lines are a coordinator ruling.
- D-563: bumpers on the hub's Settings tab move the hub tabs; the fixed XInput order; the six-axis trigger rule and `PAD_TRIGGER_AXIS_REST` −0.9; the controller readout.

## Open

- **Steam Deck pad (owner hardware check):** stick and HUD already worked for a standard pad before D-563, so the owner's report is most likely the browser exposing no pad. After a redeploy, open Settings > Controls on the Deck and report the readout ("No controller detected" points at Flatpak device access).
- **Browser workflow red on the runner** (above). The runner host has `runner-3` stopped; `runner-4` should be stopped when idle: two runners suit four cores.
- **Follow-ups not started:** Low-tier near-detail cap back to 14 (regressed by D-542); play-bot ramp pinning (`rampBlocks`); bush outline hull inside open meshes; projectile count differing for 40 ticks with an equal state hash (hash coverage of projectiles); a default profile record written after a reset makes the next load "loaded", not first-launch; two `engine-mover-allocation` tests fail under emulated amd64 on `dev` too (classify on the runner); measure vitest `--maxWorkers`; merge or retire `fix/mouse-view`.
- **Left for the owner to delete (the coordinator was not permitted):** worktrees and merged branches `feat/design-gaps`, `wip/gamepad-deck-7e4e86`, `wip/loot-flicker-facing-507a7c`, `wip/reset-progress-names-9671ab`; remote `batch/fixes-1120` and the remote `wip/*` copies; branch `wip/design-gaps-proposal-0ead97`; scratch dirs under `/private/tmp/claude-501/` (`rv-amd64`, `rv-perf2-amd64`, `review-misc/wt`, `rerecord-d556`).
- **Owner-only:** playtests of the new art, facing, audio mix and reset flow; GPU timings; GitHub billing.

## Rules overridden this session (owner instruction)

- `AGENTS.md` §7: branches went to `dev` by fast-forward, without PRs; the coordinator shipped under the owner's standing "manage sessions and ship order" instruction.
- `AGENTS.md` §2.3: third (narrow) review rounds were run on the stress scene, gamepad and facing branches under "complete all the fix items"; the last small fixes on gamepad (six-axis trigger rule), facing (hit-pause span) and reset (load superseded by a reset) shipped with revert-checked tests and CI but without a further independent review.
- `AGENTS.md` §2.1: the coordinator resolved rebase conflicts in `DECISIONS.md` and `settings-panel.tsx` itself (keep-both merges).
