/**
 * `content/player` module barrel (`10-modules.md` §4.1: a module's entrypoint is
 * the `index.ts` at its directory root, and `no-deep-import-into-content` requires
 * a cross-module import to terminate here).
 *
 * M6-CAPABILITY: this subtree owns the player's base stat record. `sim/combat`
 * and `sim/player` read it through this barrel, never by deep path — the direction
 * `AGENTS.md` §3 permits (`sim` L2 imports `content` L1), which is why the
 * rulebook's `PLAYER_BASE_HEALTH` literal is declared here and re-exported by
 * `sim/combat/health`.
 */

export { PLAYER_BASE_HEALTH, PLAYER_BASE_STATS } from "./base-stats";
export type { PlayerBaseStats } from "./base-stats";
