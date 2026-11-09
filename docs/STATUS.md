# HORDEN status

Overwritten each session (`AGENTS.md` §2). Measured 2026-11-09 on branch `feat/ui-v2` (UI/UX v2
redesign, PR to `dev`). Where older work lives: `docs/HANDOFF.md`.

## Where the ladder stands (`15-roadmap.md` §12)

| Milestone | Status |
|---|---|
| P1 walk, fight, level, die | complete-sim and browser-gated (`@P1` passes on `feat/ui-v2`); owner playtest pending |
| P1.5 models, escalation, round events, round-end choice | complete; `@P15` passes; owner playtest pending |
| P2 a whole run | `@P2` flow, survival and save gates pass on `feat/ui-v2`; P2 review round still not run (`docs/HANDOFF.md` §3) |
| P3 meta loop, feel, performance | Laboratory, Statistics and Collection screens are on `dev`; P3 perf gates not run this session |

## UI/UX v2 redesign (this session)

- Spec: `docs/design/ui-v2/spec-v2.md` (full transcription of the handoff, §1–§11) with the
  original HTML beside it; 08 amended per spec §10; decisions D-440–D-443.
- Built: kit (tokens, C1–C17 under `src/ui/root/kit/`, self-hosted OFL fonts), Start with Boot
  inline, Camp hub with tabs (Camp, Collection, Laboratory, Statistics, Settings), Dock HUD,
  Level-up / Pause / Results, F1 (last loadout), F2 (build inspector, run stats), F3 (compare
  row), F5 (picks recap), F9 (en-US / zh-Hant-TW catalogs, language menu), High-contrast HUD.
- Deferred as Later-shelf entries (owner): F4 Bestiary, F6 threat markers, F7 low-HP pulse.
- Measured on `feat/ui-v2` at 754d0e9: `pnpm run typecheck` 0; `pnpm run lint` 0;
  `pnpm run test` 4779/4779; `pnpm run test:determinism` 129/129; `pnpm run build` 0;
  `@UIv2` browser specs 5/5; `@P1|@P15|@P2` production gates 11/11; keyboard e2e capture
  `artifacts/ui-v2/e2e/` (12 frames). The three determinism tests earlier listed red now pass on
  `dev` and on this branch.
- Review: round 1 (three reviewers) raised two Highs (hub tabs ignored the locale; run tally
  published every frame) and five Mediums; all fixed with failing-first tests. Round 2 on the
  fix diff: see the PR.

## Open questions for the owner

- zh-Hant-TW strings everywhere are drafts for review.
- Save version: `locale` and `highContrastHud` were added to `SettingsDoc` without a
  `saveVersion` bump (12 §5.2 A5, Deferred item 16); confirm or reverse.
- Lab refusal copy: 08's "Insufficient Essence — need N" kept over the spec's "NEED ◆ N MORE".
- The sim never emits WaveStarted/WaveCompleted, RunStarted or EntitySpawned; the UI reads the
  wave from the projection and the app supplies the player handle and seed.
- Input (pre-existing, outside this change): Esc pauses only by releasing pointer lock, so before
  the first canvas click Esc does nothing; the Controls list says "Esc (or P)" but no P binding
  exists.
- Earlier items still open: delegated decisions in `docs/design/DECISIONS.md`, playtests and the
  M8 verdict, GPU timings (`docs/HANDOFF.md` §2), no audio, bot balance against the Guardian.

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
