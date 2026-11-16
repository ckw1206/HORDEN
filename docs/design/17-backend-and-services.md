# 17 — Backend and services (post-MVP, not built)

**Status:** No backend exists and none is in the MVP. This document is a stub: it records the seams the client keeps open and what is deferred. It authorises nothing.
**Owner:** the repo owner. Owns no layer, module, type or rule.
**Depends on:** `01-core-rules.md` (rule IDs cited, never restated), `10-modules.md` §11 (`SaveBoundary`), `12-save.md`, `19-client-security.md`, `docs/horden_spec_and_development_plan_init.md` §20 (MVP ceiling).

## 1. Position

HORDEN is a static client. There is no server, no account, no network call from the game, no hosting decision and no telemetry. The sim runs in the player's tab. The only persistence is local IndexedDB, written by `services/save` as the single writer (`R-18.8`). Anything that needs a server is outside the MVP (init brief §20) and must not be built early (`AGENTS.md` §5).

## 2. Seams the client keeps open

These are properties of the existing client that would let a backend be added later without rewriting the sim. Each was checked against the repo; none is a backend feature.

| Seam                           | What exists                                                                                                                                                                           | Where                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Versioned save envelope        | The save is a versioned envelope (`saveVersion`, per-domain versions, an integrity field) with a migration chain; the format is defined in `12-save.md` §4 and §6.                    | `src/services/save/envelope.ts`, `12-save.md`                |
| Single save boundary           | `SaveService` (`services/save`) is the single writer; `SaveBoundary` covers load/save/settle, and purchase, settings and character reads are concrete `SaveService` methods. A remote implementation would replace `SaveService`; today it is local only. | `src/services/save/save-service.ts`                          |
| Content version tag            | The content registry exposes a `contentVersion` fingerprint, folded into the replay hash seed (`R-16.8`).                                                                             | `src/content/registry/registry.ts`                           |
| Seeded deterministic sim       | Fixed timestep, seeded RNG streams, no wall clock in sim (`R-16.1`, `R-16.3`), and a replay state hash (`R-16.5`). The same seed and input sequence produce the same hash (`R-14.8`). | `src/core/rng/`, `tests/determinism/`                        |
| Replay tape                    | A recorded input sequence can be replayed headlessly and its hash compared; a golden tape is committed.                                                                               | `tests/harness/tape.ts`, `tests/fixtures/replays/golden.bin` |
| `RunResult` as a frozen record | A run's only output into durable storage is a `RunResult` computed once at run end and frozen (`R-14.10`). A server could accept or verify the same record.                           | `src/sim/progression/run-result.ts`                          |
| Branded identifiers            | Content and entity ids are nominal types (`EntityHandle`, `*DefId`); entity handles are stable under recycling (`R-16.7`).                                                            | `src/core/ids/index.ts`                                      |
| Layer boundary                 | `sim` imports nothing from `render`, `ui` or `app`, so it can run outside a browser tab (`AGENTS.md` §3).                                                                             | `pnpm run depcruise`                                         |

The save envelope's integrity field is a corruption check, not authentication; see `19-client-security.md`. Nothing in the client is authoritative against a determined player.

## 3. Post-MVP (not designed, not scheduled)

- Accounts and cloud save (`12-save.md` §12.3).
- Leaderboards and server-side run verification by replay.
- Multiplayer or co-op (§2 records the seams that keep this possible; nothing here designs it).
- Telemetry and analytics.

If any of these is started, it begins with a design amendment and an owner decision; this stub is not a starting point for implementation.
