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
