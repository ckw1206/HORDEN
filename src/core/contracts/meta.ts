/**
 * `core/contracts/meta` — the permanent-upgrade vocabulary shared across layers
 * (`05` §9.1, §9.5, §10.1; `R-15.5`, `R-15.13`).
 *
 * Declared here, in the lowest layer that produces them, so `content` (the records),
 * `services/save` (the durable levels), `sim` (the run's `metaStats`), `app` (the hub port)
 * and `ui` (the Laboratory) import one definition each (`AGENTS.md` §3). Types only.
 */

/** `R-15.5` — the five permanent upgrades; the keys of the durable D2 `levels` record (`12` §2.2). */
export type MetaUpgradeId = "vitality" | "power" | "agility" | "precision" | "recovery";

/**
 * `R-15.13` — the five meta stat keys a run carries. Each is an additive fraction: `0.04` is
 * +4% (never a multiplier such as `1.04`). The key fixes whether the stat takes its term as a
 * scale or as an addend (`R-15.13`).
 */
export type MetaStatKey =
  "maxHealthPct" | "damagePct" | "moveSpeedPct" | "critChance" | "healingEffectivenessPct";

/**
 * `R-15.13` — the run constant `RunConfig.metaStats`: the clamped (`R-15.9`) sum per key.
 * A key left out reads as zero, so an empty record is a fresh profile.
 */
export type MetaStats = Readonly<Partial<Record<MetaStatKey, number>>>;

/** `R-15.7` — an unlock record's id, `unlock_<creatureId>` (`05` §10.1). */
export type UnlockId = `unlock_${string}`;
