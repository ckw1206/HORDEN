/**
 * `core/contracts/unlock` — the unlock id shared across layers (`05` §10.1; `R-15.7`).
 *
 * Declared here, in the lowest layer that produces it, so `content` (the records) and the
 * layers above import one definition (`AGENTS.md` §3). Types only.
 */

/** `R-15.7` — an unlock record's id, `unlock_<creatureId>` (`05` §10.1). */
export type UnlockId = `unlock_${string}`;
