# HORDEN

An original-IP, browser-first 3D action roguelite / survivor. The player controls a fantasy
creature in a 3D arena; equipped abilities attack nearby threats automatically while the player
moves to avoid attacks, collects experience and picks upgrades to build a run. A run escalates
through elites, regional guardians, portals and a final boss; between runs a persistent currency
unlocks creatures and permanent upgrades. The original intent and scope ceiling is
[`docs/horden_spec_and_development_plan_init.md`](docs/horden_spec_and_development_plan_init.md).

## Current state

**Not playable yet.** The deterministic simulation runs headlessly and is well tested; the
production build shows a blank canvas, and there is no player input, HUD or menu. Details, open
questions and the proposed next milestones: **[`docs/STATUS.md`](docs/STATUS.md)**.

## Stack

TypeScript (strict) on Vite, Vitest for headless tests, Playwright for browser tests, `idb` for
IndexedDB saves. Rendering today is an interim raw-WebGL2 renderer; **three.js** (rendering),
**React** (menus and HUD) and **Zustand** (UI view-model store) are adopted for the first-playable
milestone. Rapier and Tailwind are deferred to the milestone that needs them. Source of truth:
[`DESIGN-CHARTER.md`](docs/design/DESIGN-CHARTER.md) §2.5.

## Commands

Package manager: pnpm 10.33.0 (if `pnpm` is not on PATH, use `npx -y pnpm@10.33.0 <args>`).

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Dev server | `pnpm run dev` (`http://localhost:5173/`) |
| Production build | `pnpm run build` (→ `dist/`) |
| Headless tests | `pnpm run test` (Vitest; excludes `tests/browser/**`) |
| Fast headless subset | `pnpm run test:fast` (skips `tests/headless/**` and the tick-heavy stage, spawn and movement files; use `pnpm run test` before reporting) |
| One test file | `pnpm exec vitest run <path>` (not `pnpm run test -- <path>`, which runs the whole suite) |
| Determinism gate | `pnpm run test:determinism` (replays `tests/fixtures/replays/golden.bin` and the long `rich.bin` run twice each, compares the `R-16.5` hash, plus mutated-tick controls) |
| Feel-harness exit test | `pnpm run test:feel` (needs headless Chromium) |
| Browser tests | `pnpm run test:browser` (Playwright; starts `pnpm run dev` itself); one milestone: `pnpm exec playwright test --grep "@M8"` |
| Typecheck | `pnpm run typecheck` |
| Lint | `pnpm run lint` (eslint incl. layer and comment rules, `pnpm run depcruise`, `prettier --check`) |
| Format check | `pnpm run format` |
| Import-graph check only | `pnpm run depcruise` |

CI (`.github/workflows/ci.yml`, on push to and pull requests against `dev`): job `check` runs typecheck,
lint, headless tests, the determinism gate and the build; job `browser` then runs the Playwright
suite and the feel-harness test. Node version: `.nvmrc`.

Before reporting, a session runs typecheck, lint, headless tests and the determinism gate
(`AGENTS.md` §6). Do not add a row for a command that was never run. Dev-only surfaces in the
dev server: `?debug=1` (sim overlay), `?feel=1&lab=damage` (feel-check lab), `?save=1` (save lab).

## Build and deploy

`pnpm run build` writes a static site to `dist/`; any static host can serve it, and there is no
server component. Content-Security-Policy and other response headers are deferred until hosting
is decided (`19-client-security.md` holds the intended policy). Deploying to any host the owner
does not own needs the owner's approval first (`AGENTS.md` §7).

## Repository layout

```
src/
  core/      L0 contracts, math, RNG, IDs, events, time, input types
  content/   L1 data records and registries (abilities, enemies, bosses, maps, upgrades, …)
  sim/       L2 deterministic simulation (ecs, systems, combat, spawn, ai, boss, stage, session, …)
  services/  L3 clock and save (IndexedDB)
  render/    L4 canvas shell (scene/), interim WebGL2 renderer (game/), feel harness (harness/)
  ui/        L5 debug overlay only
  app/       L6 entry (main.tsx) and dev-only labs (dev/)
tests/       architecture, unit, headless, determinism, save, browser, fixtures, harness
tools/       feel-lab.mjs (the `pnpm feel` launcher)
docs/        STATUS.md, design/, the init brief
```

Imports go strictly downward (`core` → … → `app`), enforced by `pnpm run lint`.

## Docs map

| File | What it is |
|---|---|
| [`AGENTS.md`](AGENTS.md) | General operating rules, roles and workflow for every agent session. Read first. |
| [`docs/MAINTAINING-AGENTS.md`](docs/MAINTAINING-AGENTS.md) | How to change `AGENTS.md` and related instructions |
| [`docs/STATUS.md`](docs/STATUS.md) | What works, what does not, open questions, next milestones |
| [`docs/design/DESIGN-CHARTER.md`](docs/design/DESIGN-CHARTER.md) | Binding decisions, stack, document index, owner requirements, project engineering rules (§6) |
| [`docs/design/01-core-rules.md`](docs/design/01-core-rules.md) | The rulebook: every number, with stable `R-*` IDs |
| `docs/design/02`…`14`, `16`, `19` | Subsystem designs (index in the charter §1) |
| [`docs/design/15-roadmap.md`](docs/design/15-roadmap.md) | Milestones, status, gates and commands |
| [`docs/design/17-backend-and-services.md`](docs/design/17-backend-and-services.md) | Post-MVP backend design; not built |
| [`docs/design/DECISIONS.md`](docs/design/DECISIONS.md) | Decisions and their reasons |

## License and IP

`package.json` declares ISC. All creatures, abilities, environments, art, music and lore must be
original: no Pokémon, Nintendo or other franchise names, designs, sounds, maps or lore, and
nothing recognizably derivative.
