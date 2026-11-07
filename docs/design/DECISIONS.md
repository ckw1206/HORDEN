# HORDEN — Architectural decisions

**Status:** live, append-only. **Owner:** the repo owner (decisions taken by a session are provisional until the owner reviews them).
**Purpose:** one entry per durable architectural decision: what, why, when. IDs are permanent and never reused; some IDs are absent because their entries were process records, not architecture.
**Rule:** a decision that depended on research cites its source (`AGENTS.md` §10). A decision made from memory where research was required says so.

---

## D-11 — Dev surface is gated by a build-time flag plus a URL parameter; one Vite input

- **Date:** 2026-10-31.
- **Decision:** There is no separate `dev` entry point and no second Vite input. Dev-only surfaces (the debug overlay, feel/fight labs, the save lab) are reached through a **dynamic `import()` inside an `import.meta.env.DEV` guard** in `src/app/main.tsx`. Vite replaces the flag with `false` in a production build, so the guarded block and everything it imports are removed. Within dev, each surface is opt-in through an exact URL parameter (for example `?debug=1`), so a normal dev page carries nothing it did not ask for. `package.json`'s `dev` script is plain `vite`.
- **Why:** The build-time flag is what makes the dev surface tree-shakeable from the shipped bundle; the URL parameter keeps it opt-in in dev. Adding a second Vite input later is an additive build-config edit, not a protocol change.
- **Open half:** whether a _shipped_ build should carry any dev surface at all is a product decision and belongs to the owner. Until it is answered, the rule is that none does. Source comments refer to this open half as `Q-17`.
- **Reversal:** the owner electing a separate dev entry point or a shipped dev panel; this entry is then superseded.

## D-12 — Entity handle generation is extracted by division, not by `>>> 32`

- **Date:** 2026-10-31.
- **Decision:** `02-simulation.md` §4.1's `gen(h)` uses real division (`Math.floor(h / 2**32)`). `h >>> 32` is wrong: a JavaScript shift masks its count to 5 bits, so `>>> 32` is a no-op and returns the index, identical to `idx(h)`.
- **Why:** `R-16.7` detects a stale handle by generation mismatch. With `gen(h)` returning the index, every handle's generation compares equal to the stored one, no stale handle is ever detected, and a recycled slot can be addressed through a dead handle. The implementation in `src/core/ecs/index.ts` already used correct arithmetic with a test that fails without it; the doc snippet was the defect.
- **Research:** not required; verified by execution (`(7 << 32) | 3` evaluates with index 3, generation 7 only under division).

## D-14 — Presentation stack: three.js + React + Zustand now; Rapier and Tailwind deferred

- **Date:** 2026-11-07 (owner decision).
- **Decision:**
  - Rendering is **three.js**; menus, HUD and screens are **React**; the UI reads the sim through a **Zustand UI view-model store** fed by a render-layer snapshot published at most once per frame (`AGENTS.md` §3, §4). These are adopted and planned for the first-playable milestone.
  - The current renderer, `src/render/game/renderer.ts` (raw WebGL2), is an **interim** implementation, not the target.
  - **Rapier** (physics) and **Tailwind** (styling) are **deferred** until a milestone needs them.
- **State of the repo at the time of the decision:** `package.json` has one runtime dependency, `idb`; `react`, `three`, `zustand`, `rapier` and `tailwind` are not installed. Design documents that describe them describe the plan, not the tree.
- **Why:** The design set was written for this stack, and the owner confirmed it. Deferring Rapier and Tailwind follows `AGENTS.md` §5 (no later phases early, no placeholder modules) and §4 with `DESIGN-CHARTER.md` §6.4 (physics only where it earns its cost: the player character and environment). Not installing a determinism-adjacent dependency until it is used also keeps the `R-16.5` state-hash surface small (see `19-client-security.md` §2).
- **Undecided:** whether three.js is used through `@react-three/fiber`/`drei` or directly (owner).
- **Consequence:** any text in the design set that presupposes Rapier or WASM (for example a CSP `wasm-unsafe-eval` token) is conditional on that dependency being adopted.
- **Note, 2026-11-07 (after P1; the decision above stands as written):** the planned stack is now in the tree. `three`, `react`, `react-dom` and `zustand` are installed and pinned (D-18); three.js is used directly, which answers the "Undecided" line above; `src/render/game/` (the interim raw-WebGL2 renderer) is gone, replaced by `src/render/scene/`; `src/render/harness/` keeps its own raw-WebGL2 lab renderer. Rapier and Tailwind remain deferred.

## D-15 — Working process: cap, review rounds, status file

- **Date:** 2026-11-07 (owner decision).
- **Decision:** The model server has **4** lanes; the coordinator holds one, so at most **3** teammates (delegated working sessions) run at once, counting every delegation mechanism (`AGENTS.md` §2.2). A review round ends when it produces no Blocker and no High finding, and review is capped at **2 rounds**. `docs/STATUS.md` is overwritten at the end of each session and replaces handoff, kickoff and closure files. Code comments carry no ticket or round narration.
- **Why:** The model server serves 4 lanes, and one stays free for the coordinator. Process narrative in docs and comments rotted faster than the code it described; one status file stays true.

## D-16 — Process documents are removed; git is the archive

- **Date:** 2026-11-07 (owner decision).
- **Decision:** Plans, evidence write-ups, review registers, handoffs and open-question ledgers are not kept in the tree. History is read with `git show <rev>:<path>`. Still-open items live in `docs/STATUS.md`; `Q-n` identifiers cited in design docs and source comments stay permanent: open ones are listed in `docs/STATUS.md`; resolved ones live in git history (`dev` before 2026-11-07), and code states the resolved fact directly.
- **Why:** The design set describes the current contract; history belongs in version control.


## D-17 — Survival reads region index 0 as region 1 for the R-9.1 XP multiplier (provisional)

- **Date:** 2026-11-07.
- **Status:** provisional; the owner is to confirm or replace it.
- **Decision:** `xpRegionIndex` in `src/sim/systems/reward-system.ts` maps the stage machine's `regionIndex` to the index R-9.1's region XP multiplier is computed from. Survival's stage index is `0` (it has no regions), and `xpRegionIndex` reads it as region 1, so a Survival orb carries the region-1 multiplier (no region scaling). Classic indices 1–3 pass through unchanged.
- **Why:** The rulebook is silent. R-9.1's multiplier is written over `regionIndex − 1` and names no Survival case; taken literally, index `0` gives a multiplier below the region-1 value, which shrinks every Survival orb. R-11.5's Survival value of `1.0` covers only the difficulty scalar's region factor, not R-9.1, so it does not settle this either. Reading `0` as region 1 is the smallest reversible option (`AGENTS.md` §8): one clamp in one function, no schema or rulebook change.
- **Open:** whether R-9.1 should state a Survival case (and which value). Until the owner rules, the clamp stands and is the only place to change.
- **Reversal:** an R-9.1 amendment naming Survival's multiplier; `xpRegionIndex` then follows it.

## D-18 — P1 dependencies pinned; three.js used directly, no `@react-three/*` (provisional)

- **Date:** 2026-11-07.
- **Status:** the versions are pinned by research (below). "three.js used directly" is provisional: the smallest reversible option, **owner to confirm**.
- **Decision:** `package.json` pins, with no ranges:

  | Package | Version | Published | Section |
  |---|---|---|---|
  | `three` | 0.186.1 | 2026-09-24 | dependencies |
  | `@types/three` | 0.186.0 | 2026-09-11 | devDependencies |
  | `react` | 19.3.1 | 2026-10-14 | dependencies |
  | `react-dom` | 19.3.1 | 2026-10-14 | dependencies |
  | `@types/react` | 19.3.0 | 2026-09-09 | devDependencies |
  | `@types/react-dom` | 19.3.0 | 2026-09-09 | devDependencies |
  | `zustand` | 5.0.16 | 2026-10-22 | dependencies |

  Selection rule: the newest release that is stable (no alpha, beta or rc, not deprecated) and at least two weeks old on 2026-11-07. Two newer releases were skipped on age: `three` 0.187.0 (2026-10-30) and `zustand` 5.1.0 (2026-11-06). `three` 0.186.1 and `@types/three` 0.186.0 share a minor, which is how the type package tracks the library.
- **Three.js is used directly.** D-14 left open whether it is reached through `@react-three/fiber`/`drei`. `render` calls three.js itself, inside the single frame loop `09` §1 specifies; `@react-three/*` is not installed. R3F would add a second render loop and a React reconciler over the scene, and the sim's snapshot already gives `render` everything it draws (`AGENTS.md` §3, charter §6.4: React owns menus and HUD, never entities). Adding R3F later is additive. Removing it after the scene is built on it would not be.
- **No `@vitejs/plugin-react`.** Vite 8.3.5 compiles TSX itself. `tsconfig.json` gained `"jsx": "react-jsx"`; a throwaway `.tsx` component built with `vite build` and no plugin emitted `jsx(...)` calls from `react/jsx-runtime` and no `React.createElement`. Fast refresh in `pnpm run dev` is the one thing the plugin would add; it is not needed for a gate.
- **Transitive dependency to know about.** `@types/three` depends on `@dimforge/rapier3d-compat`, so pnpm installs that package into `node_modules/.pnpm`. Nothing imports it, Rapier remains deferred (D-14), and `sim-no-browser-libs` bans only the deterministic build `R-2.9` requires. If Rapier is adopted in P2, that is a separate, researched pin.
- **Research:** `npm view <package> dist-tags`, `time` and `deprecated` on 2026-11-07 against the npm registry documents https://registry.npmjs.org/three, https://registry.npmjs.org/@types/three, https://registry.npmjs.org/react, https://registry.npmjs.org/react-dom, https://registry.npmjs.org/@types/react, https://registry.npmjs.org/@types/react-dom and https://registry.npmjs.org/zustand. The JSX behaviour was verified by building, not read from memory.
- **Reversal:** the owner choosing `@react-three/fiber`; `render` then adapts the scene to it behind the same `RunRenderer` seam (D-19).

## D-19 — P1 seams frozen as types, each in the layer that owns it

- **Date:** 2026-11-07.
- **Status:** provisional where it says so; the owner is to confirm.
- **Decision:** the interfaces the P1 sessions build against are declared once, as types only:

  | Seam | Declaration | Layer |
  |---|---|---|
  | UI projection (HUD fields, level-up offer list, session phase) | `UiProjection` in `src/core/contracts/index.ts`, owned by `02` §9.2; unchanged | L0 |
  | Run-end figures for the results screen | `RunResultSummary` in `src/core/contracts/run-result-summary.ts` | L0 |
  | UI → run commands (select, skip, reroll, banish, pause, resume, abandon, restart) | `RunUiBridge` in `src/core/contracts/run-ui-bridge.ts`, designed in `08` §3.4 | L0 |
  | Input service producing the per-frame `InputFrame` | `InputService`, `InputServiceDeps`, `CreateInputService` in `src/services/input/types.ts` | L3 |
  | Renderer mounted on a host element | `RunRenderer`, `CreateRunRenderer` in `src/render/scene/run-renderer.ts` | L4 |

- **Why these layers:** `ui` may not import `sim` (IR-5) or `app`, so any type the UI reads or calls through must sit at or below `ui` (`10` §11 rule 1, charter §6.2). `InputFrame` already lives in `core/input`. The input service and the renderer are each consumed by `app` only, so each is declared with its producer.
- **Provisional: `RunResultSummary` is a subset of `RunResult`.** `RunResult` is a `sim` type (`05` §6), so `ui` cannot name it. The smallest reversible option is a `core` view-model whose fields carry the same names and types as `RunResult`'s, limited to what the minimal results screen needs (`mode`, `outcome`, `runTimeS`, `playerLevel`, `totalKills`, `essenceEarned`). A `RunResult` is assignable to it with no mapping, and `app/run`, the one layer that imports both, holds the assignment. The alternative is moving `RunResult` itself into `core` and re-exporting it from `sim`, which needs edits under `src/sim/`. The owner is to choose; the subset can grow by adding same-named fields.
- **Not added to the projection.** `08` Deferred item 11 names fields `UiProjection` lacks (build summary, run counters, status set) and says no implementer may invent them. None was added; the UI reduces events for them as `08` §6.2 and §8.1 already specify.
- **Reversal:** a `02` §9.2 amendment moving a field into `UiProjection`, or the `RunResult` hoist above.
