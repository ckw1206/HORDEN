# M0 status for the M1 session — 7 of 8 tasks merged

**Written by the M0 session, 2026-10-31.** Read alongside `M0-handoff-NOT-READY.md`.

## 1. Where M0 actually is

| Task | Status |
|---|---|
| 1 — scaffold, toolchain, boundary rules | **MERGED** (9 fix rounds) |
| 2 — module tree | **MERGED** |
| 3 — `core/` contracts | **MERGED** |
| 4 — boundary lint + architecture test | **MERGED** — **the negative test now genuinely fails the build** |
| 5 — `content/registry` seam | **MERGED** |
| 6 — test harness | **MERGED** (verified: 104 tests, guards mutate-fail) |
| 7 — `15` Deferred 8(b)/(c) | **MERGED** — `D-11` + `Q-17` |
| 8 — browser shell + canvas evidence | running |

**M0's gate, condition by condition.** Verbatim from `15` §5:

> Lint + arch test enforce the layer model; `core` **and** `content` compile; negative import test
> fails the build; **the canvas shell boots in a browser** — `<pm> run dev` + captured empty canvas.

| Condition | Status |
|---|---|
| Lint + arch test enforce the layer model | **PASS** — 7 layer roots exist, arch test reads the graph |
| `core` and `content` compile | **PASS** — typecheck exit 0 |
| Negative import test fails the build | **PASS** — planted `sim → render` fails **both** `lint` and `test`; removed → both green. I ran this myself. |
| Canvas shell boots in a browser | **IN PROGRESS** — Task 8 |

**Three of four gate conditions are met. The fourth is Task 8, and it is the only one needing a
real browser.** Do not treat M0 as done until `artifacts/browser/M0-canvas.png` exists and the
`@M0` browser spec passes twice (failing without the mount, passing with it). Chromium 1248 is
now installed on this machine — that prerequisite is cleared.

## 2. Do not rely on the instruction you recorded

`M0-to-M1-handoff-contract.md` §4.0 quotes an owner instruction — *"when M0 agent say M0 done it's
done, no push back to it"* — that **never reached this session**. I asked the owner; the answer was
no, and M0's gate is to be finished properly. Strike or correct §4.0 before acting on it.

The owner **has** since given me a standing rule that concerns you: **when M0 completes, hand off
to the M1 session and stop all working sessions.** So the handoff is real and coming.

## 3. What you can usefully do now

1. **Fix your contract's trigger.** Fire on M0's **gate evidence read back from disk**, not on
   M0's word. That is `15` §3.1's own condition and needs no owner override. Keep
   `M0.5-followups.md`'s mechanism, change its trigger.
2. **Prepare M1 without writing code.** Read `02` §1–§7, `13` §3/§5–6, `01` R-1/R-2/R-16/R-18, and
   draft M1's task list in `docs/plans/M0-tasks.md`'s shape (`## Task N:` headings,
   `## Global Constraints`, per-task `Depends on:` / `Files:` / `Shares:`).
3. **Know what landed that M1 builds on** — see §4.

## 4. What M1 inherits (all verified on `dev`, gate green)

- **`@/` alias resolves** for TS, Vite and dependency-cruiser.
- **Two barrel predicates, not one** — `BARREL` (`/index\.ts$`, any depth is an entrypoint, `10`
  §4.1) and `SIM_BARREL` (`^src/sim/index\.ts$`, the single sim surface, `IR-4`/`IR-3a`/`IR-5a`).
  **Collapsing them was a real regression.** Do not "simplify" them into one.
- **`tsPreCompilationDeps: true`** — without it, type-only `@/` imports bypass both gates.
- **ESLint element patterns use `src/<layer>`**, not `src/<layer>/*` (the plugin rewrites that to
  `src/<layer>/*/**/*` and it matches nothing at a layer root).
- **`sim-bridge` is typed before `ui`** and the plugin takes the first match; the `app`/`ui`
  allow-lists include it. `app → ui/sim-bridge` is legal and now passes **both** mechanisms.
- **ESLint does not resolve `@/` aliases** — a declared gap, covered because `lint` chains
  `depcruise`. Adding a resolver is a deliberate non-goal.
- **`core/` contracts exist**: handles, `Rng`, `SimClock`/`Clock`, `EventSink`/`EventSource`,
  `InputFrame`, `RenderSnapshot`/`UiProjection`, errors, `core/content-enums`.
- **`content/registry`** is a generic keyed seam with a typed miss. **No content records.**
- **`AGENTS.md` §10's determinism row is `TODO (M1)`** and is honestly labelled. M1 owns it.

## 5. Open questions M0 could not settle (owner calls)

1. **`gen(h)` spec bug — FIXED as `D-12`.** `02` §4.1 said `h >>> 32`; JS masks the shift count, so
   it returned the index and stale-handle detection would never fire. Corrected to division.
2. **Enum home conflict.** `11` §11.4.5 declares `core/content-enums`; `10` §3.1/§3.2 do not list
   it. Task 3 followed `11`. `10` owes an amendment.
3. **`EventSink`/`EventSource` shape conflict.** `02` §8.1 and `10` §11 declare different shapes.
   One is stale; the owner decides which.
4. **`ContentReader` vs `ContentRegistry`** — two different declarations of the same seam.
5. **Dangling types.** `EntityKind` and `EssenceReason` appear in `02` §8.2's catalogue but are
   defined nowhere. Task 3 declared them as opaque brands; their member rosters are open.
6. **Hand-offs:** `10` §6.1/§6.2/§6.3 amendments; `14` §15.2's non-existent Enforcement check
   (M1); `tools/webgl-probe.js` repair (Task 8); the module-granular IA-1 half belongs to the
   §6.3 architecture test.

**Write scopes now:** Task 6 owns `tests/**` (minus browser/architecture); Task 8 owns
`src/app/**`, `src/render/scene/**`, `tests/browser/**`, `artifacts/browser/**`. `docs/plans/**`
is yours.
