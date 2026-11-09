# HORDEN status

Overwritten each session (`AGENTS.md` §2). Measured 2026-11-07 on `dev` at the pause for the
machine move. Where work lives and what is left in detail: `docs/HANDOFF.md`.

## Where the ladder stands

The owner's milestone list replaced the old M-ladder for the remaining work (`15-roadmap.md` §12).

| Milestone | Status |
|---|---|
| P1 walk, fight, level, die (full window) | complete-sim and browser-gated; owner playtest pending |
| P1.5 procedural models, demon escalation, round events, round-end choice | complete; two review rounds closed; owner playtest pending |
| P2 a whole run | implemented on `dev`; `@P2` browser gate unfinished (branch `p2-t13`); review round not run — **complete-sim / unverified-render** |
| P3 meta loop, feel, performance | in progress on `p3-int` / `p3-ll` / `p3-lm`; not on `dev` |

## Works today (on `dev`)

- Main menu and hub (start screen, creature select, settings panel), run, pause menu, results with
  the nine-way Essence split, settle into the save profile.
- Three creatures differing by starter ability and ultimate; eight abilities with all seven
  delivery kinds, ultimates and upgrade tracks.
- Custom player kinematics (jump, dash with charges and i-frames, swept AABB against obstacles);
  no physics engine (R-2.9 amendment, D-90).
- Three Classic regions with bosses (moves deal damage, slide along obstacles, enrage), portal,
  final boss and a Classic victory; Survival mode with its boss clock.
- Procedural cel-shaded models with LOD, round banner, round events, round-end choice.
- Deterministic sim with the R-16.5 hash (difficulty, reduce motion, creature tags folded in);
  golden replays.
- Headless whole-run bot: wins Classic on Normal with seed 12 (and 4); dies on seeds 1–3.
- Measured at the pause, on `dev`: `pnpm run typecheck` exit 0; `pnpm run lint` exit 0;
  `pnpm run test` 4420/4427 before the golden re-record; after re-recording `golden.bin` and
  `rich.bin` for the R-16.5 difficulty fold, `pnpm run test:determinism` 122/125 — the three red
  tests are listed below.

## Does not work / not evidenced

- **Three red determinism tests on `dev`** (first job on the next machine):
  `rich-replay` "reaches combat, spawning, XP, a level-up and a boss" — with the difficulty folded
  into the hash seed the rich scenario's run changes and the player dies before the boss (phase
  `RUN_RESULTS`, expected `RUN_ACTIVE`): retune `tests/determinism/rich-scenario.ts`, then
  `WRITE_RICH=1` re-record. `lab-recording` damage and status: re-record the M2 lab JSONs with
  `FEEL_EVIDENCE_DIR=tests/fixtures/evidence pnpm feel --lab damage` (and `--lab status`), which
  needs a headless Chromium.
- No `@P2` browser gate run; P2 user flow not evidenced in a browser on this commit.
- P2 review round not run; P2 review items queued in `docs/HANDOFF.md` §3.
- P3 meta loop (Laboratory purchases, Statistics, Collection, meta stat pool) is not on `dev`.
- No audio (volume sliders disabled "not in this phase").
- Bot dies to the Guardian on most seeds; no owner balance pass yet.

## Open questions for the owner

- Review the delegated decisions in `docs/design/DECISIONS.md` ("decided by coordinator under owner
  delegation 2026-11-07").
- Playtests and the M8 verdict; GPU frame timings via the P3 command in `docs/HANDOFF.md` §2.

## Roguelike research program (branch `research/roguelike-rpg`, measured 2026-11-09)

- Works: nine documents under `docs/research/roguelike-rpg/` — seven lane studies (01–07), the
  cross-study overview (00) and the consolidation with the owner-decision register D1–D18 (08).
  Docs only; no code touched. `pnpm run typecheck` and `pnpm run lint` exit 0 at the branch
  tip (re-run at every pushed tip);
  two independent review rounds ran, the second closing with zero Blockers and zero Highs.
- Pushed to `origin/research/roguelike-rpg` and merged into `dev` on 2026-11-08 under the
  owner's explicit instruction (an owner instruction overrides the standing "owner merges"
  branch policy; that policy still governs the p2/p3 code branches).
- All four review residuals (Medium/Low, adjudicated) are fixed: 03 §4.4 now quotes the
  verified about-text "It can be played solo or with up to four players in co-op" (appdetails)
  as [P] store copy, labels the "solo or in co-op with up to 4 players" line as news-feed copy,
  and cites the syndicated press wording "A fairy-tale fusion of Diablo and Hades action"
  (PCGamesN, `is_external_url`) [3P]; 05 §21.1 anchors re-pointed to §1/§5 (tail §7.3);
  08 §5 coverage line now names the two pack-09 §4 items and where they live (05 §4, §7).
  The PoE2 "$29.99" point was corroborated independently (SteamSpy price 2999, appdetails
  `is_free:false`).
- Evidence deviations, disclosed in the docs: the harness `web_search` returned 401 all days, so
  discovery ran through DDG-HTML routes; 05 §21 player voices are thin by necessity (direct
  review-text routes unreachable from this host; attempts recorded in its §19/S20 ledgers).
- Open for the owner: the register at 08 §5 — engine spike authorization (D10), co-op scope and
  topology (D9), run-length bands (D5/D12), pause/hit-stop (D8), and the owner-side inputs
  D15–D18 (team size, budget band, total-length target, available infrastructure).
