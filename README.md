# HORDEN

An original-IP, browser-first 3D action roguelite / survivor. The player controls a fantasy
creature in a 3D arena; equipped abilities attack nearby threats automatically while the player
moves to avoid attacks, collects experience and picks upgrades to build a run. A run escalates
through elites, regional guardians, portals and a final boss; between runs a persistent currency
unlocks creatures and permanent upgrades. The original intent and scope ceiling is
[`docs/horden_spec_and_development_plan_init.md`](docs/horden_spec_and_development_plan_init.md).

## Current state

**Playable in the production build.** P1 is complete-sim and browser-gated; P1.5, P2 and P3 are
partial (`docs/design/15-roadmap.md` §3). The build opens on the Start screen, then the Camp hub
(lab, collection, statistics, settings); a run is a full-window three.js scene: move with WASD
and the mouse, jump and dash, fight an auto-attacking horde, pick level-up cards, read the results
screen. Essence buys meta upgrades and unlocks between runs. Sound effects, menu sounds and stingers play from free CC0 files (`docs/design/09-presentation.md` §9); looping music is not built. The
deterministic simulation also runs headlessly and is well tested. Details, open questions and the
next milestones: **[`docs/STATUS.md`](docs/STATUS.md)**.

## Stack

TypeScript (strict) on Vite, Vitest for headless tests, Playwright for browser tests, `idb` for
IndexedDB saves. **three.js** (rendering, used directly), **React** (HUD and overlays) and
**Zustand** (UI view-model store) are in the tree. Rapier is adopted and migrating in phases
(`DECISIONS.md` D-527; not in the tick yet); Tailwind is deferred to the milestone that needs it. Source of truth:
[`DESIGN-CHARTER.md`](docs/design/DESIGN-CHARTER.md) §2.5.

## Commands

Package manager: pnpm 10.33.0 (if `pnpm` is not on PATH, use `npx -y pnpm@10.33.0 <args>`).

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Dev server | `pnpm run dev` (`http://localhost:5173/`) |
| Production build | `pnpm run build` (→ `dist/`) |
| Headless tests | `pnpm run test` (Vitest; excludes `tests/browser/**`) |
| Headless tests without the slow gates | `pnpm run test --project unit` (the `unit` vitest project: everything but `GATE_FILES` in `vitest.config.ts`) |
| Slow balance gates only | `pnpm run test --project gates` (the whole-run bot gates: difficulty calibration, economy pacing, the P2 bot gates, campaign driving, the aim-assist gap) |
| CI scope of a change | `git diff --name-only origin/main... \| bash tools/ci/scope.sh` (prints `code=` and `balance=`; `docs/design/DECISIONS.md` D-596) |
| Fast headless subset | `pnpm run test:fast` (skips `tests/headless/**` and the tick-heavy stage, spawn and movement files; use `pnpm run test` before reporting) |
| One test file | `pnpm exec vitest run <path>` (not `pnpm run test -- <path>`, which runs the whole suite) |
| Determinism gate | `pnpm run test:determinism` (replays `tests/fixtures/replays/golden.bin` and the long `rich.bin` run twice each, compares the `R-16.5` hash, plus mutated-tick controls) |
| Feel-harness exit test | `pnpm run test:feel` (needs headless Chromium) |
| Feel lab, headless capture | `pnpm feel --lab <lab>` (`tools/feel-lab.mjs`: drives the lab in headless Chromium, prints its numbers, writes the artifact, exits) |
| Balance / economy probes | `pnpm balance:probe [--seeds 10] [--ticks 18000] [--stop-round 5] [--mode idle\|kite] [--difficulty Easy\|Normal\|Hard] [--creature emberling] [--json]` (an idle player and a kiting bot), `pnpm balance:probe --mode bot [--seeds N] [--ticks 100000] [--difficulty Easy\|Normal\|Hard] [--build none\|mid] [--creature emberling] [--challenge <id>] [--diag] [--json]` (whole Classic runs by the gate bot: outcome, final-boss reach, `D` at each boss start, clamped-tick share; `--diag` adds per-segment damage, healing, spawn and kill figures; R-11.25 measures 80 seeds; the default is 10 in every mode), `pnpm economy:report [--run]` (headless bot runs; the numbers cited in `01` and `20`) |
| Feel lab, interactive | `pnpm feel:serve --lab <lab>` (dev server opened at `?feel=1&lab=<lab>`; default lab `damage`) |
| Rule-coverage report | `pnpm run rule-coverage` (every `01-core-rules.md` rule ID named by a test or listed as known-uncovered) |
| Perf smoke (headless) | `pnpm run test:perf:smoke` (the `13` §10 stress scene: the 10 s smoke and the ten wave pool cycles; sim timing harness: `node tools/perf-sim.mjs`) |
| Admin overlay browser spec | `pnpm exec playwright test tests/browser/admin-overlay.spec.ts --project=chromium` (dev build; writes `artifacts/admin-overlay/`) |
| Skill Tree screen spec | `pnpm exec playwright test tests/browser/skill-tree-ui.spec.ts --project=chromium` (dev build; every class at 1280×720 and a phone viewport, default, zoomed in with the detail panel and zoomed out, plus zoom limits, zh-Hant and the allocate, reload, reset round trip; writes `artifacts/skill-tree-ui/`, `01` §22) |
| Browser tests | `pnpm run test:browser` (Playwright; starts `pnpm run dev` itself); one milestone: `pnpm exec playwright test --grep "@M8"` |
| Browser tests on the CI runner, targeted | `gh workflow run browser.yml --ref <branch> -f filter="tests/browser/enemy-models.spec.ts:145 --grep=@EnemyModels" -f project=chromium` (one runner runs `playwright test <filter> --project=<project>` in place of the shards; `filter` is arguments for `playwright test`, split on whitespace with no quoting and no glob expansion: spec paths, each with an optional `:line`, and any option such as `--grep=<pattern>`; `project` defaults to `chromium`) |
| P1 and P1.5 gates | `pnpm exec playwright test --project=production` (builds and serves `dist/` itself; `@P1` and `@P15` write `artifacts/browser/`) |
| Output pipeline capture | `pnpm exec playwright test --project=chromium --grep "@P29-glow"` (forces the post chain on and off by `?post=`; writes `artifacts/browser/glow-AFTER-post-{on,off}.png` and `artifacts/perf/glow-cost-post-{on,off}.json`; GPU timing needs `?gputime=1` on a GPU machine, `01` §29) |
| Blank-frame evidence (GPU only) | `GPU_EVIDENCE=1 pnpm exec playwright test tests/browser/black-flicker.spec.ts --project=chromium --headed` (the Archer attacking for 320 frames, post on and off, no blank frame, `01` R-29.13; writes `artifacts/black-flicker/`; skipped without `GPU_EVIDENCE`, so `pnpm run test:browser` and CI skip it: SwiftShader passes it with or without the fix) |
| Skill-effect contact sheets | `pnpm exec playwright test --project=chromium --grep "@P32-sheets"` (one sheet per element, every skill at four moments; `SHEET_TAG=BEFORE` names the sheets of a checkout without the change; writes `artifacts/skill-effects/`, `01` §32) |
| P3 render counters | `pnpm exec playwright test --project production --grep "@P3-perf"` (production build; counts draw calls and triangles at the stress load, with two controls; writes `artifacts/perf/P3-render-counters.json`; takes several minutes on software GL) |
| P3 target-hardware timings (owner, GPU machine) | `P3_TARGET_HW=1 pnpm exec playwright test --project production --grep "@P3-perf" --headed` (also asserts rows A1 to A4 of `13` §12 over `13` §10's measured window from the frame last drawn when the spec's poll first sees the enemy lane at the cap (possibly a few frames after the first frame at the cap), and writes `artifacts/perf/P3-target-timings.json` with that window's load profile; fails at once on a software renderer) |
| Build the class models | `tools/models/build.sh <base dir> <outfits dir> <UAL1_Standard.glb> <weapons dir> [preview dir]` (Blender 5; `docs/design/23-model-standard.md` §8; writes `public/assets/models/characters/*.glb` and `loot/*.glb`) |
| Render the flipbook atlas | `blender --background --factory-startup --python tools/vfx/flipbook.py` (Blender 5, a few minutes on CPU; writes `src/render/effects/assets/flipbook/flipbook.png`, then update the pinned digest in `tests/render/vfx/flipbook.test.ts`, `01` R-32.1) |
| Typecheck | `pnpm run typecheck` |
| Lint | `pnpm run lint` (eslint incl. layer and comment rules, `pnpm run depcruise`, `prettier --check`) |
| Format check | `pnpm run format` |
| Import-graph check only | `pnpm run depcruise` |
| Resolve `DECISIONS.md` merge conflicts | `python3 tools/sortdec.py docs/design/DECISIONS.md` (keeps both sides of each conflict and sorts the sections by D-number) |

CI runs on push to and pull requests against `main`, in two workflows (`docs/design/DECISIONS.md` D-642).
`.github/workflows/ci.yml`: job `check` runs lint, typecheck, the build and the `unit` vitest
project (the determinism gate, `tests/determinism`, is in it) as one job; job `gates` runs the slow
bot-balance project; job `verdict` is the workflow's result. What runs follows the changed files
(D-596, `tools/ci/scope.sh`): a change confined to `docs/**` and `*.md` files runs lint and `unit`
only; any other change adds typecheck and build; a change in the balance scope (the sim, core,
content, app and services code, the test harness, the gate files, the config and dependency
files, `ci.yml` and `tools/ci/`) also runs `gates`. A pull request diffs against its base and a
dispatch of a branch against its merge-base with `main`; a push to `main`, a dispatch of `main`, an
unknown diff or `-f full=true` runs everything. `verdict` passes only when every job passed or was
skipped because the SHA already has a verdict run, and lists what each scope skipped.
`.github/workflows/browser.yml`: a pull request or a push to `main` runs one job, `browser (smoke)`,
the production-build specs. A manual dispatch (`gh workflow run browser.yml --ref <branch>`) runs
all six shards: `smoke`, the P2 gate, the P1.5 gate, the P3 render counters, and the two
dev-server shards `dev-long` and `dev` (the latter also runs the feel-harness test). Run the full
dispatch before a release or after a change to the bot gates or the dev-server UI specs. The
workflow skips a change confined to `docs/**` and `*.md` files, except
`docs/design/13-performance.md`, which the P3 render-counter spec reads. A push skips a workflow's
jobs when an earlier run on the same SHA is a verdict (D-564, "Verdict reuse"). Node version: `.nvmrc`.

### Switching CI back to GitHub-hosted runners

CI runs on the self-hosted arm64 runner while hosted runners are billing-blocked (`docs/design/DECISIONS.md` D-642: `CI_RUNNER_LABELS` and `CI_BROWSER_MAX_PARALLEL` are set); with the variables unset it runs on GitHub-hosted `ubuntu-latest` (D-605). `ci.yml` runs `check` and
`gates` as parallel jobs, the browser shards of a dispatch all run at once in software WebGL,
and a push to `main` no longer cancels the main run before it. The variables still work for a
future self-hosted runner.

Both workflows read their host from repository variables (`docs/design/DECISIONS.md` D-564):
`CI_RUNNER_LABELS` (a JSON list of runner labels, both workflows), `CI_BROWSER_MAX_PARALLEL`
(how many browser shards run at once), `CI_CONTAINER_OPTIONS` (extra `docker create` options for
the browser jobs, e.g. a render device) and `CI_BROWSER_GPU_ARGS` (Chromium GPU switches for the
browser jobs; unset, WebGL renders in software). Unset, the jobs run on `ubuntu-latest` with no
shard limit, no extra options and software WebGL. A dispatch with `-f runner=ubuntu-latest`
ignores all four. While `CI_RUNNER_LABELS` is set and no online runner has those labels, jobs
queue; they do not fail.

| Step | Command |
|---|---|
| List what is set | `gh variable list -R ckw1206/HORDEN` |
| Dry run on GitHub-hosted runners in software WebGL (the software-rendering check), variables untouched; while a variable is set its browser shards are marked `, host options`, so it is never the verdict for the configured host | `gh workflow run ci.yml --ref main -f runner=ubuntu-latest` and `gh workflow run browser.yml --ref main -f runner=ubuntu-latest` |
| Switch every run back | `gh variable delete <name> -R ckw1206/HORDEN` for each of `CI_RUNNER_LABELS`, `CI_BROWSER_MAX_PARALLEL`, `CI_CONTAINER_OPTIONS` and `CI_BROWSER_GPU_ARGS` that the list shows |

Before reporting, a session runs typecheck, lint, headless tests and the determinism gate
(`AGENTS.md` §6). Do not add a row for a command that was never run. Dev-only surfaces in the
dev server: `?debug=1` (sim overlay), `?feel=1&lab=damage` (feel-check lab), `?save=1` (save lab), and the admin overlay on a plain `/` page (below).

## Dev admin overlay

`DECISIONS.md` D-541. A dev-only panel for adjusting balance values, running debug commands and
toggling content while playing. It is in the dev server only: a production build does not contain
it (`tests/harness/admin-overlay-build.test.ts` builds both and greps).

- **Open it:** run `pnpm run dev`, open `http://localhost:5173/`, begin a run and press the
  backtick key (`` ` ``, shown in the panel header). Press it again or Escape to close. Dock it left
  or right; sections collapse; the search box filters values by id, name, group or rule. While it is
  closed it takes no input and no pointer lock. "Pause while open" (default on) holds the sim; with
  it off the sim keeps running and losing the pointer lock does not pause the game.
- **Balance values** come from one registry (`src/app/dev/admin/tunables.ts`) built from the content
  tables: each has a rulebook rule, a range, its rulebook default and when it takes effect (`live`,
  `next spawn`, or `next run`, which needs Restart run). Values past a rulebook range or cap are
  clamped and the log names the rule. Changes are remembered in this browser and re-applied at the next
  run start.
- **Modified run:** a run that has any value changed, content toggled, debug command used, debug
  flag on, time scale other than 1, or its seed, class or map overridden is a *modified run*. The
  MODIFIED RUN badge shows on the page, even with the panel closed. A modified run saves no rank,
  cannot Keep progress and unlocks nothing; its results screen says so. Reset all (or Restart run
  with everything reset) makes the next run unmodified.
- **Presets:** save named presets in the browser, or Export a file
  (`horden-admin-preset`, version 1). The file holds only the values that differ from the
  defaults, each with its default and the rulebook rule it belongs to, and the game commit.
  Import refuses a file with a newer version, an unknown id or a value out of range.
- **From a preset to the rulebook:** a preset is a proposal and the overlay never writes into the
  repo. To adopt one, open a change that, for each exported `rule`, edits the number in
  `docs/design/01-core-rules.md` and the single declaration site the rule names, with a measured
  reason (`AGENTS.md` §8: a change to a rulebook value is the owner's decision), then records it in
  `DECISIONS.md`. A value that cites a safety range (not a rule's own range) needs the rulebook to
  fix a valid range first.

## Docker

Two Compose files, both on `Dockerfile` (Node from `.nvmrc` on Debian 12, pnpm 10.33.0,
`pnpm install --frozen-lockfile`; amd64 and arm64):

- `compose.yml` runs the newest release: the `horden` service pulls
  `ghcr.io/ckw1206/horden:latest` (`pull_policy: always`) and serves the production bundle with
  `vite preview`. `HORDEN_IMAGE=ghcr.io/ckw1206/horden:0.1.0` pins a release. The image is private
  while the repository is: run `docker login ghcr.io` once with a token that has `read:packages`.
  The public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `.env` are applied when the
  container starts (`dist/runtime-config.js`), so the Google sign-in button appears after
  `docker compose up -d --force-recreate`, with no rebuild. Plain `--build` does nothing for this
  file: only `compose-dev.yml` builds an image.
- `compose-dev.yml`, layered on top, builds `horden` from the checkout instead (image
  `horden-preview`, with the `VITE_*` build settings from `.env`) and adds the hot-reload `dev`
  server and the CI services `check` and `browser`.

The `horden` and `dev` services use host networking (`network_mode: host`): they listen directly on
the host's ports, with no port mapping. Host networking needs Docker Engine on Linux: on Docker
Desktop (macOS, Windows) or rootless Docker the ports may not be reachable on `localhost`.

| Task | Command |
|---|---|
| Run the newest release | `docker compose up -d` (`http://localhost:4173/`) |
| Local build: production bundle and dev server | `docker compose -f compose.yml -f compose-dev.yml up -d --build` (`http://localhost:4173/` and, with hot reload, `http://localhost:5173/`; the source is bind-mounted into `dev`) |
| Dev server only | `docker compose -f compose.yml -f compose-dev.yml up -d --build dev` |
| CI `static` and `unit` jobs | `docker compose -f compose.yml -f compose-dev.yml run --rm --build check` (typecheck, lint, headless tests, determinism gate, build) |
| CI `browser` jobs, all shards | `docker compose -f compose.yml -f compose-dev.yml run --rm --build browser` (Playwright suite and `test:feel` in headless Chromium) |
| Stop | `docker compose down` (with `-f compose.yml -f compose-dev.yml` for a local build) |

`export COMPOSE_FILE=compose.yml:compose-dev.yml` (or the same line in `.env`) makes the local build
the default for every `docker compose` command in this directory.

- The servers listen on `127.0.0.1` by default. `HORDEN_HOST=0.0.0.0 docker compose up -d` listens
  on every host interface; the dev server is not meant to face a public network.
  `HORDEN_DEV_PORT` and `HORDEN_PREVIEW_PORT` change the ports. Both servers use `--strictPort`,
  so a busy port fails at start-up instead of moving.
- Behind a reverse proxy (for example Nginx Proxy Manager on the same host, forwarding to
  `127.0.0.1`), set `HORDEN_ALLOWED_HOSTS` to the comma-separated hostnames the proxy forwards as
  the `Host` header, e.g. `HORDEN_ALLOWED_HOSTS=horden.example.com docker compose up -d`.
  A leading `.` (`.example.com`) also allows every subdomain. Unset, Vite answers only
  `localhost`, `*.localhost` and IP addresses and returns 403 for any other host. The variable is
  read when the server starts: recreate the container after changing it. A local `horden` image
  needs a rebuild (`--build`) after a change to `vite.config.ts` or to the `VITE_*` values in `.env`.
- `dev` keeps the image's `node_modules` in the `dev_node_modules` volume, apart from the host's.
  After a dependency change, run `docker compose -f compose.yml -f compose-dev.yml down -v` and
  start it again with `--build`.
- `check` and `browser` run on a copy of the working tree taken at build time, untracked and
  uncommitted files included (`--build` picks up edits), so a pass there does not prove CI passes
  on the committed code. They stay on Compose's default network, so their own dev servers cannot collide
  with `dev` or `horden`. They belong to the `check` profile, so `up` and `build` skip them.

## Releases

`main` is the only long-lived branch: work branches from `main` and lands through a pull request
(D-684). The release pull request is the ship gate, and only the owner merges it.
`.github/workflows/release.yml` runs release-please on every push to `main` (config:
`release-please-config.json`, current version: `.release-please-manifest.json`). It keeps a release
pull request open that bumps the version and writes `CHANGELOG.md` from the conventional commits
(`feat:` a minor bump while the version is below 1.0, `fix:` a patch). Merging that pull request
tags `horden-vX.Y.Z`, publishes the GitHub release and pushes the image `ghcr.io/ckw1206/horden` as
`X.Y.Z`, `X.Y` and `latest`, for linux/amd64 and linux/arm64. Every other push to `main` pushes
`edge`, the image of main's newest commit, to try before a release
(`HORDEN_IMAGE=ghcr.io/ckw1206/horden:edge docker compose up -d`).

| Setting | Where | Needed for |
|---|---|---|
| Allow GitHub Actions to create and approve pull requests | Settings > Actions > General > Workflow permissions | release-please to open its release pull request |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (variables, optional) | Settings > Secrets and variables > Actions > Variables | cloud save in the released image; unset, it ships with cloud save off |

The image's build id (`VITE_BUILD_ID`) is the release commit's short sha. The same image is the
leaderboard verifier (`backend/verifier/docker-compose.yml`), so the verifier always checks runs
with the build id of the game it ships with. To rebuild the image of
an existing release, e.g. after changing those variables: `gh workflow run release.yml --ref main
-f tag=horden-v0.1.0 -f latest=true`.

## Build and deploy

`pnpm run build` writes a static site to `dist/`; any static host can serve it, and there is no
server component. On the production host, the nginx `proxy` service in `compose.yml` adds HTTPS,
the response headers of `19-client-security.md` §9 and a rate limit; `deploy/README.md` is the
hardening checklist for that host (Cloudflare, firewall, SSH, updates, alarms). Deploying to any
host the owner does not own needs the owner's approval first (`AGENTS.md` §7).

## Repository layout

```
src/
  core/      L0 contracts, math, RNG, IDs, events, time, input types
  content/   L1 data records and registries (abilities, enemies, bosses, maps, upgrades, …)
  sim/       L2 deterministic simulation (ecs, systems, combat, spawn, ai, boss, stage, session, …)
  services/  L3 clock, input, save (IndexedDB) and settings
  render/    L4 three.js run renderer and canvas shell (scene/), models, materials, world, shake,
             feel harness (harness/)
  ui/        L5 Start screen, Camp hub, HUD, overlays, settings, shell, UI kit (root/), store,
             dev debug overlay
  app/       L6 entry (main.tsx), the app shell (shell/), the hub port (hub/), the run driver
             (run/) and dev-only labs (dev/)
tests/       architecture, unit, headless, determinism, save, browser, fixtures, harness
tools/       feel-lab.mjs (`pnpm feel`), balance-probe.mjs and economy-report.mjs (`pnpm balance:probe`,
             `pnpm economy:report`), sortdec.py (DECISIONS.md conflict sorter)
docs/        STATUS.md, design/, the init brief
```

Imports go strictly downward (`core` → … → `app`), enforced by `pnpm run lint`.

## Docs map

| File | What it is |
|---|---|
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | How a developer sets up, works on and lands a change |
| [`AGENTS.md`](AGENTS.md) | General operating rules, roles and workflow for every agent session. Read first. |
| [`docs/MAINTAINING-AGENTS.md`](docs/MAINTAINING-AGENTS.md) | How to change `AGENTS.md` and related instructions |
| [`docs/STATUS.md`](docs/STATUS.md) | What works, what does not, open questions, next milestones |
| [`docs/design/DESIGN-CHARTER.md`](docs/design/DESIGN-CHARTER.md) | Binding decisions, stack, document index, owner requirements, project engineering rules (§6) |
| [`docs/design/01-core-rules.md`](docs/design/01-core-rules.md) | The rulebook: every number, with stable `R-*` IDs |
| `docs/design/02`…`14`, `16`, `19` | Subsystem designs (index in the charter §1) |
| [`docs/design/15-roadmap.md`](docs/design/15-roadmap.md) | Milestones, status, gates and commands |
| [`docs/design/ui-v2/spec-v2.md`](docs/design/ui-v2/spec-v2.md) | UI/UX v2: the interface's visual and layout layer (tokens, components C1–C17, screens, motion) |
| [`docs/design/localization-zh-hant.md`](docs/design/localization-zh-hant.md) | zh-Hant-TW glossary and the no-Simplified-Chinese guarantee |
| [`docs/design/RESEARCH-browser-platform-facts.md`](docs/design/RESEARCH-browser-platform-facts.md) | Researched browser and platform facts, with sources |
| [`docs/design/17-backend-and-services.md`](docs/design/17-backend-and-services.md) | Post-MVP backend design; not built |
| [`docs/design/23-model-standard.md`](docs/design/23-model-standard.md) | Character model standard: frame, named joints, poses, budgets, load-time validator, glTF tier |
| [`docs/design/DECISIONS.md`](docs/design/DECISIONS.md) | Decisions and their reasons |

## License and IP

`package.json` declares ISC. All creatures, abilities, environments, art, music and lore must be
original: no Pokémon, Nintendo or other franchise names, designs, sounds, maps or lore, and
nothing recognizably derivative.
