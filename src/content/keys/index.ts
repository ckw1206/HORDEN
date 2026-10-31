/**
 * `content/keys` — the declared string-key unions and their registry maps
 * (`10-modules.md` §3.2, §8; L1). This is the *vocabulary*: the set of legal
 * `kind`s the sim and content agree on, declared once here so that a dispatch
 * table can key on it without a `switch` on a `kind` field (`10` §9, `AGENTS.md`
 * §3: *"No `switch` on a content `kind` outside its registry"*).
 *
 * **Append-only (`15` §5, `15` §6).** `content/keys` is shared with M3/M4, so a
 * milestone appends to a union and **never restructures it mid-flight**. Each
 * union is the declaration site the architecture test (`10` §9's "one consumer
 * map per union") holds to a single registry.
 *
 * Scope (task 24): this task adds the **status-effect key union** `EffectKind`,
 * the vocabulary the status effect dispatch table keys on
 * (`10` §8 R3, `10` §7.6's add-a-status-effect recipe step 3). The design names
 * the other key unions (`BehaviorKey`, `HazardKind`, `EVOLUTION_OVERRIDE_KEYS`)
 * but they belong to the milestones that first need them, and declaring them
 * here now would be the placeholder-module scaffolding `AGENTS.md` §5 forbids.
 */

/**
 * The status-effect key union (R-8.3's roster). Adding a status is a **new
 * effect module plus one registry entry plus one member here** — never an edit
 * to an existing system (`10` §7.6, `10` §8 R3). The members are the rulebook's
 * own effect names, not new vocabulary; they are identical to
 * `core/content-enums`' `StatusKind`, which the event payloads use, and this
 * union is the *dispatch* key the effect registry is keyed on.
 */
export type EffectKind = "Burn" | "Slow" | "Shock" | "Poison" | "Freeze" | "Vulnerability";

/**
 * The status-effect keys as a runtime list, in `R-8.3`'s roster order. A
 * `Record<EffectKind, …>`'s key set is what makes a registry total (a missing
 * member is a compile error, `10` §9 E2's spirit), and this list is the
 * enumerable form a test can iterate.
 */
export const EFFECT_KINDS: readonly EffectKind[] = [
  "Burn",
  "Slow",
  "Shock",
  "Poison",
  "Freeze",
  "Vulnerability",
];

/**
 * The projectile behaviour key union (`R-5.8`'s `behaviorKind`; `03` §7's
 * `ProjectileBehaviorKind`). The motion model is **registry-keyed factories** —
 * `straight`, `homing` and `ballistic` share one update family (`03` §7) and a
 * new motion kind is a new factory plus one entry, never a `switch` on the kind
 * outside the registry (`10` §9, `AGENTS.md` §3). The members are the rulebook's
 * own motion names (`04` §2.5's `motion` field values), not new vocabulary.
 *
 * Appended to this union rather than restructuring it (`15` §5, `15` §6,
 * "append-only"): M3/M4 share `content/keys`, so the projectile key is added at
 * the end and nothing above it moves.
 */
export type BehaviorKey = "straight" | "homing" | "ballistic";

/**
 * The behaviour keys as a runtime list, in `R-5.8`'s roster order. The
 * `Record<BehaviorKey, …>` key set is what makes the behaviour registry total (a
 * missing member is a compile error), and this list is the enumerable form a
 * test can iterate.
 */
export const BEHAVIOR_KEYS: readonly BehaviorKey[] = ["straight", "homing", "ballistic"];
