# Contributing to HORDEN

This guide gets a human developer from a fresh clone to a change that can land. It is short on
purpose and links to the documents that own each rule. The full operating manual, written for
agent sessions but binding on every change, is [`AGENTS.md`](AGENTS.md).

Before your first change, read [`docs/STATUS.md`](docs/STATUS.md): the game is playable from the
production build, and STATUS says what works, what does not and which questions are open.

## Setup

1. **Node**: the version in [`.nvmrc`](.nvmrc) (`nvm use` picks it up). `package.json` `engines`
   requires at least that major.
2. **pnpm**: the version pinned in `package.json` `packageManager`. If `pnpm` is not on your
   PATH, use `npx -y pnpm@10.33.0 <args>` (see the README).
3. **Dependencies**, exactly as locked:

   ```bash
   pnpm install --frozen-lockfile
   ```

4. **Playwright browser**, for `test:browser` and `test:feel`. CI runs:

   ```bash
   pnpm exec playwright install --with-deps chromium
   ```

   `--with-deps` also installs system libraries and needs root. Leave it off if your machine
   already has them.

Adding, removing or re-pinning a dependency is a decision for the owner: open an issue or ask
first, with the reason (`AGENTS.md` §7, §10).

## Commands

The full table, with notes on each command, is the **Commands** section of
[`README.md`](README.md#commands). The ones you will use every day:

| Task                                      | Command                     |
| ----------------------------------------- | --------------------------- |
| Typecheck                                 | `pnpm run typecheck`        |
| Lint (eslint, layer rules, comment rules) | `pnpm run lint`             |
| Headless tests                            | `pnpm run test`             |
| Determinism gate                          | `pnpm run test:determinism` |
| Browser tests (Playwright)                | `pnpm run test:browser`     |
| Feel-harness test                         | `pnpm run test:feel`        |
| Production build                          | `pnpm run build`            |
| Dev server                                | `pnpm run dev`              |

`pnpm run test:fast` runs a quicker subset while you iterate; run the full `pnpm run test` before
you push. To run one test file, use `pnpm exec vitest run <path>`.

### Docker Compose

If you would rather not install Node and Chromium on the host, [`compose-dev.yml`](compose-dev.yml)
on top of [`compose.yml`](compose.yml) builds everything from [`Dockerfile`](Dockerfile).
`compose.yml` alone runs the newest release image. The **Docker** section of
[`README.md`](README.md#docker) is the reference; the short version (with
`export COMPOSE_FILE=compose.yml:compose-dev.yml`, a plain `docker compose` does the same):

| Task                               | Command                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------- |
| Build and start bundle, dev server | `docker compose -f compose.yml -f compose-dev.yml up -d --build`            |
| Dev server only, hot reload        | `docker compose -f compose.yml -f compose-dev.yml up -d --build dev`        |
| The CI `static` + `unit` jobs      | `docker compose -f compose.yml -f compose-dev.yml run --rm --build check`   |
| The CI `browser` job               | `docker compose -f compose.yml -f compose-dev.yml run --rm --build browser` |
| Run the newest release             | `docker compose up -d`                                                      |
| Stop                               | `docker compose -f compose.yml -f compose-dev.yml down`                     |

The `horden` and `dev` services use host networking and listen on `127.0.0.1` unless you set
`HORDEN_HOST=0.0.0.0`. Read the README section before exposing them.

## Branches and git

- `main` is the only long-lived branch. Never work on it directly: branch from `main` and open a
  pull request against it. The release pull request is merged only by the owner.
- Never force-push `main`. To bring a feature branch up to date, rebase it onto `main` and push with
  `git push --force-with-lease` (`AGENTS.md` §7).
- Keep commit messages and PR text about the change. Do not add `Co-Authored-By` lines or
  mention AI tools or agents (`AGENTS.md` §7).
- Pushing to `main` and anything that touches a live system (a deploy, a shared environment) needs
  the owner's approval (`AGENTS.md` §7; [charter §6.6](docs/design/DESIGN-CHARTER.md)).

**CI** runs on every push to `main` and every pull request against it, in two workflows (the
`README.md` commands table section describes the split and the docs-only skips):

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): job `check` (lint, typecheck, build and
  the `unit` Vitest project, determinism gate included) and job `gates` (the slow bot gates, only
  when the balance scope changes);
- [`.github/workflows/browser.yml`](.github/workflows/browser.yml): job `browser (smoke)` (the
  production-build specs) on every pull request and push; the P2, P1.5, P3 and dev-server shards
  run on a manual dispatch.

## Project rules, in short

Each rule below is a summary. The linked section is the binding text; when they differ, the
linked section wins.

- **Layered modules.** `src/` is split into layers, lowest first: `core` → `content` → `sim` →
  `services` → `render` → `ui` → `app`. Import downward only, through a module's `index.ts`;
  no deep imports, and `import type` obeys the same rule. `pnpm run lint` enforces this. See
  [charter §6.2](docs/design/DESIGN-CHARTER.md) and [`10-modules.md`](docs/design/10-modules.md).
- **Content is data plus a registry.** Adding an ability, enemy or upgrade is one new record and
  one registry entry. Never `switch` on a content kind outside its registry.
- **Deterministic core.** `src/sim/**` must give identical results for the same seed and
  inputs: no clock, no `Math.random` (use the seeded RNG streams), no `Map`/`Set`/object-key
  iteration that affects an outcome, no transcendentals or `Array.sort` for gameplay results.
  The sim runs headless. See [charter §6.3](docs/design/DESIGN-CHARTER.md) and the `R-16.*`
  rules.
- **The rulebook owns every number.** [`01-core-rules.md`](docs/design/01-core-rules.md) gives
  each number, formula and state machine a permanent `R-*` ID. In docs and comments, cite the ID;
  never copy the value. A value with no ID is a rulebook gap: raise it, do not invent one. Caps
  are rulebook values and are never raised in code.
- **Pools, and no allocation on hot paths.** High-churn objects (enemies, projectiles, orbs,
  damage numbers, particles) are pooled with an explicit capacity and a full reset on release,
  and each pool has an invariant test. Code reached from the fixed-timestep update or the render
  loop allocates nothing: no `new`, object or array literals, closures or `.map`/`.filter`. See
  [charter §6.4](docs/design/DESIGN-CHARTER.md).
- **Tests protect rules.** A test names the rule ID it protects, and it must fail if the
  implementation is deleted. Rule logic is tested headless. If you change behaviour, change its
  test in the same change. See [`14-testing.md`](docs/design/14-testing.md).
- **Comments describe the code as it is now.** The lint rule `horden/no-history-comments` fails
  on history narration: ticket or task IDs, review rounds, dates, numbered fixes and
  `file.ts:123` citations. Rule IDs and `§` anchors are fine. Git holds the history.
- **Scope.** Work in roadmap order ([`15-roadmap.md`](docs/design/15-roadmap.md)), one milestone
  at a time; the [init brief](docs/horden_spec_and_development_plan_init.md) is the scope
  ceiling. No placeholder modules for later milestones, no extra features "while you're here".
- **No fake functionality.** Never ship a button, screen or flag that looks like it works but
  does not. A partial feature is either not shipped or visibly disabled and labelled "not in
  this phase".
- **Original IP only.** No franchise names, designs, sounds, maps or lore.
- **Docs follow the code.** If your change alters a design decision or shows a doc is wrong,
  amend the doc in the same change. If the design is silent or contradicts itself, ask rather
  than guess (`AGENTS.md` §8).

## Before a change lands

Each of these must exit 0 on your branch:

```bash
pnpm run typecheck
```

```bash
pnpm run lint
```

```bash
pnpm run test
```

```bash
pnpm run test:determinism
```

```bash
pnpm run build
```

If the change is visible in the running app, also run `pnpm run test:browser` (and
`pnpm run test:feel` if it touches the feel harness), and attach a screenshot or short capture
with the command that produced it.

The pull request should then:

- say what changed and which rule IDs it implements or touches;
- paste the commands you ran and the tail of their output, and say what you could not verify;
- include the doc amendments the change needs;
- pass CI and an independent review, with every finding fixed or answered in writing
  (`AGENTS.md` §2.3, §9).

A milestone counts as done only under the status words in
[charter §6.5](docs/design/DESIGN-CHARTER.md); a passing headless suite alone is not "done".

## Where to read next

| Read                                                             | For                                                      |
| ---------------------------------------------------------------- | -------------------------------------------------------- |
| [`docs/STATUS.md`](docs/STATUS.md)                               | What works today, what does not, open questions          |
| [`docs/design/DESIGN-CHARTER.md`](docs/design/DESIGN-CHARTER.md) | Binding decisions, stack, project engineering rules (§6) |
| [`docs/design/01-core-rules.md`](docs/design/01-core-rules.md)   | The rulebook: every number, with its `R-*` ID            |
| [`docs/design/10-modules.md`](docs/design/10-modules.md)         | Module map, layer rules and how they are enforced        |
| [`docs/design/15-roadmap.md`](docs/design/15-roadmap.md)         | Milestones, their gates and gate commands                |
| [`docs/design/DECISIONS.md`](docs/design/DECISIONS.md)           | Decisions taken, with reasons and sources                |
| [`AGENTS.md`](AGENTS.md)                                         | The full operating rules, roles and review workflow      |
