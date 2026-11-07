# HORDEN handoff book

Written 2026-11-07, when work paused on the first machine so it could continue on another.
Read this after `AGENTS.md` and `docs/STATUS.md`. It says where every piece of work is, what is
left, and how to resume.

## 1. Branch map (all on `origin`)

| Branch | What it holds | State |
|---|---|---|
| `dev` | P1 + P1.5 (both review rounds closed) + all of P2's implementation (T0–T15) + the finished part of P2 T13 (stale specs brought to the P2 rules, doc corrections, R-16.5 difficulty append). | typecheck and lint green; goldens re-recorded for the R-16.5 difficulty fold; **3 determinism tests red** (rich scenario no longer reaches the boss; M2 lab JSONs need a browser re-record) — see `docs/STATUS.md`. P2 browser gate and P2 review round **not done**. |
| `p2-t13` | `dev` + one WIP commit: `tests/browser/p2-gate.spec.ts` (573 lines) — the `@P2` browser gate. | Unfinished, never run. Finish it, run it, merge into `dev`. |
| `p3-int` | P3 integration branch: P3 design (D-300..D-312, R-15.13), T0 contracts, L-A content, L-B save, L-C meta stats + unlock eval, L-G Laboratory, L-H Collection, L-I Statistics, L-J economy pacing, L-K headless perf harness. | Based on an **older** P2 (`d839045`): lacks P2 stage fix, T15 boss moves and T13. Must merge `dev` in before T-INT. |
| `p3-ll` | `p3-int` + L-L: Laboratory, Statistics and Collection routes wired into the app shell, run `metaStats` built from profile levels, header reflow, decisions recorded. | Done and self-verified (typecheck, lint, build, targeted tests green; D-410..D-413; one plumbing edit outside scope in `run-lifecycle.ts`, accepted). Full suite: 11 tests in 7 files fail the same with its change neutralised — inherited from `p3-int`'s old P2 base: golden/replay tapes (5 determinism files), `kill-xp-rewards` (438 vs 430) and `p2-classic-victory` (both already fixed on `dev` by T13/T15). Merge into `p3-int`, then merge `dev` in, then re-record goldens. Browser flow not run. |
| `p3-lm` | `p3-int` (older head) + L-M WIP: `tests/browser/p3-perf.spec.ts`, `p3-perf-capture.ts`, `playwright.config.ts`, README and DECISIONS edits. | Unfinished, never run. |

Branches are local task branches merged in order; only the five above matter. Every older task
branch is already merged into one of them.

## 2. Milestones

| Milestone | State | What is left |
|---|---|---|
| P1 walk/fight/level/die, full screen | Complete; review round closed. | Owner playtest. |
| P1.5 procedural cel-shaded models, demon escalation, round events, round-end choice | Complete; two review rounds; round-2 Highs fixed and verified by the gate (crowd capture 39 framed demons). | Owner playtest. |
| P2 a whole run (hub, creatures, kinematics, bosses, results, settings) | Implemented and merged on `dev`. | (1) fix the 3 red determinism tests (`docs/STATUS.md`); (2) finish + run `@P2` browser gate (`p2-t13`, rebase it on `dev`); (3) P2 review round (fresh reviewers on `dev`), adjudicate, fix round; (4) rebuild dev/preview containers. |
| P3 meta loop, feel, performance | 10 lanes merged on `p3-int`; L-L on `p3-ll`; L-M WIP on `p3-lm`. | Merge `p3-ll`; finish L-M; merge `dev` into `p3-int`; T-INT; P3 review + fix round; merge into `dev`. |

### P3 T-INT checklist (from `docs/handoff/p3-plan.md` §3 T-INT, plus items found on the way)

- Merge `dev` into `p3-int` first (resolve `DECISIONS.md` with `docs/handoff/sortdec.py`).
- Re-record goldens once (`golden.bin`, `rich.bin`, M2 lab JSONs), reason in the commit.
- Add a `test:perf:smoke` package script (L-K decision).
- Remove the second `META_UPGRADE_LEVEL_MAX` in `src/services/save/validate.ts`; re-export from `@/content/meta`.
- `tests/headless/economy-pacing.test.ts`: read prices from `priceOf`, not hardcoded R-15.5 numbers.
- Record the `metaStats` `foldWhen` (skip-when-empty) hash decision as a D entry.
- Record the 1 MiB L3 heap allowance decision as a D entry.
- `tests/browser/p3-meta-loop.spec.ts` (`@P3`), M8 capture, artifacts listed in the plan.
- Owner command for GPU frame timings (as drafted on `p3-lm`'s README row): `P3_TARGET_HW=1 pnpm exec playwright test --project production --grep "@P3-perf" --headed`.

## 3. Known gaps to triage in the P2/P3 review rounds

Gameplay: Verdant Maw taunt not built (description text removed); no player stun source (R-8.9/R-3.11);
XP-orb pool never drains between waves (saturates 768); `bulwark_tide` shield amount missing;
Bramble `stunChance` unused; Frost Shard L4 homing not applied; Survival director holds only 5–12
enemies; bot wins Classic on Normal only on some seeds (12 and 4 — Guardian slams kill a bot that
does not dodge).

Determinism/perf: ability zone pool not folded into the R-16.5 hash; `world.budget` partially hashed;
damage instances unpooled with an unbounded queue; `poolGrowthEvents` has no producer (A10 vacuous);
A5 sim p95 about 19 ms on the loaded 4-CPU host (bimodal; investigate staggered AI cohorts).

Docs: `13` §10 boss time 60 s vs R-1.12 180 s; boss-system `REDUCE_MOTION_FROM_WORLD` constant;
sensitivity bounds declared twice (ui/settings and services/input); new RenderSnapshot/boss fields
optional where they should be required; only the lowest-slot boss telegraphs.

Human-only (report, never fake): owner playtests of P1/P1.5/P2/P3, the M8 verdict
(`artifacts/playtest/M8-verdict.md`), GPU frame timings.

## 4. How the work was run

- Process: `AGENTS.md`. Coordinator plans and adjudicates; implementers work one task per branch in
  their own worktree; the coordinator merges into the integration branch (`dev` for P2 now,
  `p3-int` for P3) and verifies.
- The owner delegated all design decisions on 2026-11-07. Each one is a D-entry in
  `docs/design/DECISIONS.md` marked "decided by coordinator under owner delegation 2026-11-07";
  the owner may review them.
- Owner answers already given: P2 — custom kinematics (no Rapier), creatures differ only by starter
  ability + ultimate, boss damage coefficient 0.35, keep 8 abilities and prove offers never empty.
  P3 — meta is a separate last stat pool capped +25% per stat; cheapest upgrade affordable after one
  median failed Normal region-1 run; Collection uses a 2D silhouette chip; the owner runs one
  Playwright command on a GPU PC for frame timings.
- `DECISIONS.md` merge conflicts: `python3 docs/handoff/sortdec.py docs/design/DECISIONS.md` keeps
  both sides and sorts sections by D-number.
- Coordinator notes per milestone (task-by-task log, TODOs handed between tasks):
  `docs/handoff/p15-notes.md`, `docs/handoff/p2-plan.md`, `docs/handoff/p3-plan.md`.
- Commits: no `Co-Authored-By`, no AI/agent mentions, no franchise names. Push only with the owner.

## 5. Commands

Install and checks (exact list in `README.md`):

```bash
pnpm install --frozen-lockfile
pnpm run typecheck && pnpm run lint && pnpm run test && pnpm run test:determinism
```

Browser gates in Docker (no host browser libraries needed); prune the build cache after, each
build leaves about 1.5 GB:

```bash
docker build -f Dockerfile --target check -t horden-check .
docker run --rm --shm-size=1g -v "$PWD/artifacts:/app/artifacts" horden-check sh -c 'pnpm run test:browser'
docker image rm horden-check && docker builder prune -f
```

Dev/preview containers: `docker compose up -d --build` (see `README.md` Docker section and
`.env.example`). If the dev container lacks packages, recreate its `node_modules` volume.

## 6. Kick-off message for the next session

> You are the coordinator for HORDEN. Read `AGENTS.md`, `docs/STATUS.md`, then `docs/HANDOFF.md`.
> The owner has delegated design decisions to you (record each in `DECISIONS.md`), but never push
> without the owner. Goal: finish P2 (first the three red determinism tests named in `docs/STATUS.md`, then its `@P2` browser gate on branch `p2-t13`, then an
> independent review round and fix round), then P3 (merge `p3-ll`, finish L-M on `p3-lm`, merge
> `dev` into `p3-int`, run T-INT per `docs/handoff/p3-plan.md`, then review and fix), then merge
> everything into `dev` and overwrite `docs/STATUS.md`. Use one task per branch and worktree, verify
> every report against the branch, and clean up finished worktrees and Docker build cache as you go.
