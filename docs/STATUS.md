# HORDEN status

Overwritten each session (`AGENTS.md` §2). **Measured 2026-11-07 on the integration branch**;
"review" = measured by the 2026-11-07 review, not re-run.

## Where the ladder stands

M0 and M1 DONE; M2 DONE (headless), feel captures not taken; M3 Complete-sim, owner-accepted; M4 DONE
(headless); M5 BLOCKED-AND-DOCUMENTED; M6 and **M7 (first playable) PARTIAL**; M7.5 DONE (headless);
M8 Complete-sim, owner-accepted 2026-11-05; M8.1 DONE; M8.2 (run and results UI) scoped, no code landed. Per-milestone gates: `15-roadmap.md` §3, §5.
**There is no playable game.** Next: the owner confirms the proposed P1–P3 below.

## Works today

- Headless deterministic sim; Classic and Survival runs reach a terminal `RunResult` in
  `tests/headless/**`. `pnpm run test:determinism`: 10 files / 62 tests pass (measured).
- Layer rules enforced by eslint-boundaries + dependency-cruiser, tested both directions (review).
- Save service on IndexedDB (`src/services/save/**`): envelope, digest, migration 1.0 → 1.1,
  quarantine. Survives a reload in the dev save lab; `@M8` browser specs pass (review). Profile and
  settings writes are refused from service start until a load that read the record installs, and
  after an F1 read failure, F4, F5 or an F2 with an unreadable backup, until a later load reads it
  (`12` §6.4, §7.3, §9.3). A backup promote copies only an intact record (`12` §9.2).
- Kills grant XP orbs, Essence and level-ups from the dying enemy's record (R-5.14, R-9.1, R-9.3);
  Shock amplifies every defender and arcs (R-8.7, R-8.3); mid-drain damage carries (R-18.6).
- Dev-only surfaces (absent from the production bundle): `?debug=1` overlay, `?feel=1&lab=damage`
  and `lab=status` labs, `?save=1` save lab (review). `lab=fight` and `lab=stress` boot and step
  headless (`tests/unit/app/fight-lab.test.ts`); not yet seen in a browser.
- Measured: typecheck, lint, Vitest 3037/3037, determinism, Playwright 11/11, feel 2/2, build.

## Does not work

- **No player input:** no keyboard, pointer or gamepad handler anywhere in `src/`.
- **Production build is a blank canvas** (`src/app/main.tsx` mounts only the canvas shell).
- **`src/ui` is debug-only:** no menus, HUD, level-up overlay or results screen. Kills open level-up
  screens and nothing in `src/` calls `deliverLevelUpSelection`, so a run waits there forever
  (headless tests answer through the harness's `answerLevelUps`).
- **Interim raw-WebGL2 renderer** (`src/render/game/`), mounted only by a test; three.js in P1.
- **Meta upgrades are inert:** every caller passes `metaStats: {}`; no essence ledger; region-clear,
  completion and Survival Essence are dropped (`src/sim/systems/stage-system.ts`).
- **Not wired:** `enrageSpeedMult()` (R-12.7; bosses have no movement code); R-18.2 input edges; R-18.5;
  the orb soft cap (`13` §3 row 7): past 768 live orbs XP is dropped (measured peak 28).
- **Smaller:** damage instances are not pooled; `positionOf` allocates per kill; the R-16.5 hash
  omits `queues`, which now carry R-18.6 damage; 5 player lookups use a bare slot index (fine while
  it holds slot 0); `no-handle-number-cast` matches one spelling only; no audio module.

## Design gaps found by the review (owner decisions)

- **B2: jump, dash, dash i-frames and player physics (`R-2.9`, `R-3.5`–`R-3.9`) are MVP (init
  brief §20.1) but assigned to no milestone.** Proposed for P2.
- Creature identity: no `R-15.8` creature records or passive traits; only one evolution exists.
- Standard-ability count: `R-10.15` excludes starters, `04` and its test count them (pool 3 short).
- Boss HP under the compound difficulty scalar (`R-11.5` × `R-12.11`) suspected far too high.
- Confirm `D-17` (Survival's region 0 reads as region 1 for R-9.1 XP). Boss XP: R-9.1 lists it,
  R-12.13 omits it, none drops. R-8.3's arc "nearest enemy" does not say whose enemy.

## Open questions (folded from the deleted `OPEN-QUESTIONS.md`)

- Q-2: can `R-10.13`'s tags express three elemental identities? Q-3: should `01` mint clause IDs
  for `R-1.11` (a)/(b)/(c)? (`01`)
- Q-4/Q-5: does a selected skin persist (`12` field?), and are skins/equipment stat-bearing? (owner)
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
- **P2 A whole run:** menus, character/mode select, Classic regions 1→3 with bosses, Survival to its
  first boss, results with Essence via the save service; jump, dash, i-frames (B2), Rapier decided.
- **P3 Meta loop, feel and performance:** permanent-upgrade and unlock screens with `metaStats`
  wired, tuning from play sessions, budgets measured on target hardware.
- M8.2's scope overlaps P1 and P2; whether it folds into them is the owner's call.
