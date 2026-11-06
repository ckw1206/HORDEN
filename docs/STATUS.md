# HORDEN status

Overwritten at the end of each session (`AGENTS.md` §2). **Measured 2026-11-07 on the integration
branch.** "Measured" = run in this session; "review" = measured by the 2026-11-07 review and not
re-run here.

## Where the ladder stands

M0 and M1 DONE; M2 DONE (headless), feel captures not taken; M3 Complete-sim, owner-accepted; M4 DONE
(headless); M5 BLOCKED-AND-DOCUMENTED; M6 and **M7 (first playable) PARTIAL**; M7.5 DONE (headless);
M8 Complete-sim, owner-accepted 2026-11-05; M8.1 DONE; M8.2 (run and results UI) scoped, no code landed. Per-milestone gates: `15-roadmap.md` §3, §5.
**There is no playable game.** Next: the owner confirms the proposed P1–P3 below.

## Works today

- Headless deterministic sim; Classic and Survival runs reach a terminal `RunResult` in
  `tests/headless/**`. `pnpm run test:determinism`: 9 files / 54 tests pass (measured).
- Layer rules enforced by eslint-boundaries + dependency-cruiser, tested both directions (review).
- Save service on IndexedDB (`src/services/save/**`): envelope, digest, migration 1.0 → 1.1,
  quarantine. Survives a reload in the dev save lab; `@M8` browser specs pass (review). Profile and
  settings writes are refused from service start until a load that read the record installs, and
  after an F1 read failure, F4, F5 or an F2 with an unreadable backup, until a later load reads it
  (`12` §6.4, §7.3, §9.3). Unguarded: the F2 backup-loss bullet below, and character records.
- Dev-only surfaces (absent from the production bundle): `?debug=1` overlay, `?feel=1&lab=damage`
  and `lab=status` labs, `?save=1` save lab (review). `lab=fight` and `lab=stress` boot and step
  headless (`tests/unit/app/fight-lab.test.ts`); not yet seen in a browser.
- Review: typecheck and lint clean; Vitest green except feel-exit (`pnpm run test:feel`); Playwright 11/11.

## Does not work

- **No player input:** no keyboard, pointer or gamepad handler anywhere in `src/`.
- **Production build is a blank canvas** (`src/app/main.tsx` mounts only the canvas shell).
- **`src/ui` is debug-only:** no menus, HUD, level-up overlay or results screen;
  `deliverLevelUpSelection` (`src/sim/progression/run-progression.ts`) has no UI caller.
- **Interim raw-WebGL2 renderer** (`src/render/game/`), mounted only by a test; three.js in P1.
- **Meta upgrades are inert:** every caller passes `metaStats: {}`; no essence ledger; region-clear,
  completion and Survival Essence are dropped (`src/sim/systems/stage-system.ts`).
- **Kills award no XP:** nothing writes `RewardSystem`'s `pending.claims`, so no orbs or level-ups.
- **Rule defects pinned by `it.fails` tests:** `DamageQueue.drain` drops damage enqueued during the
  drain (R-18.6); `JUMP_APEX_HEIGHT_M` is 1.2, not R-3.6's 1.80.
- **Not wired:** Shock amplifies only boss targets; the Shock arc hook is stubbed to `null`;
  `enrageSpeedMult()` has no caller; R-18.2 input edges reach every tick of a frame; R-18.5 unbuilt.
- **Smaller:** `spawnXpOrbs` allocates per orb; F2 recovery's next write promotes the corrupt
  primary into `profile_backup`; spatial-hash `cells` only grows; no audio module.

## Design gaps found by the review (owner decisions)

- **B2: jump, dash, dash i-frames and player physics (`R-2.9`, `R-3.5`–`R-3.9`) are MVP (init
  brief §20.1) but assigned to no milestone.** Proposed for P2.
- Creature identity: no `R-15.8` creature records or passive traits; only one evolution exists.
- Standard-ability count: `R-10.15` excludes starters, `04` and its test count them (pool 3 short).
- Boss HP under the compound difficulty scalar (`R-11.5` × `R-12.11`) suspected far too high.

## Open questions (folded from the deleted `OPEN-QUESTIONS.md`)

- Q-2: can `R-10.13`'s tags express three elemental identities? (`01`; non-blocking)
- Q-3: should `01` mint clause IDs for `R-1.11` (a)/(b)/(c)? (`01`)
- Q-4: does a selected skin persist, and does `12` need a field for it? (`12` or owner)
- Q-5: are skin/equipment records cosmetic-only or stat-bearing? (owner)
- Q-6: is artifact existence a machine-checkable precondition of done for capture-only gates? (owner)
- Q-10: who owns the i18n layer the owner asked for? (unassigned)
- Q-11: post-MVP backend shutdown, hosting, registry, domain/TLS (`17` E8–E11; owner, live-system)
- Q-12: `14` §15.5 vs `15` §11.5 on M7's artifacts, and when the reload scenario runs (`15`)
- Q-13/Q-14: the transcendental ban (`AGENTS.md` §4, charter §6.3) vs `R-16.6`; the `Array.sort` ban has no `R-*` ID
- Q-17: may a shipped build carry any dev surface? (owner)
- `08` §11.2 item 14 (final arrangement of the C1–C6 strings) and `09` §4.3's boot-error contract
  (owner; carried from the M8.2 handoff).

## Proposed next milestones (proposed, owner to confirm)

Full text: `15-roadmap.md` §12. Each is gated by Playwright on the production build.

- **P1 Walk, fight, level, die:** composition root, input service, three.js renderer, React HUD and
  level-up overlay, death → results → restart; a "world changes" liveness test.
- **P2 A whole run:** menus, character and mode select, Classic regions 1→3 with bosses, Survival
  to its first boss, results with Essence through the existing save service; jump, dash and
  i-frames (B2), with Rapier decided here.
- **P3 Meta loop, feel and performance:** permanent-upgrade and unlock screens with `metaStats`
  wired, tuning from play sessions, budgets measured on target hardware.
- M8.2's scope overlaps P1 and P2; whether it folds into them is the owner's call.
