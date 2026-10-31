/**
 * `sim/combat/status-effects/registry` — the status-effect dispatch table
 * (`10-modules.md` §8 R3, §9 E1, §7.6's add-a-status-effect recipe step 2;
 * task 24).
 *
 * This is **the single place a status kind is bound to behaviour**. The
 * container (`../status`) resolves an application through
 * `STATUS_EFFECT_REGISTRY[kind]` and never compares a `kind` itself, so adding a
 * status is a new effect module, one line here, and one `EffectKind` member —
 * **no existing system file is edited** (`AGENTS.md` §3, `10` §9 NS-1;
 * requirement 5 of the task brief proves this with a seventh-status probe).
 *
 * The map is `Readonly<Record<EffectKind, StatusEffectDef>>`, so the type system
 * makes it **total**: a new `EffectKind` member without a registry entry is a
 * compile error, and a missing runtime key is impossible without a cast.
 */

import type { EffectKind } from "@/content/keys";
import type { StatusEffectDef } from "./def";
import { BurnEffect } from "./burn";
import { FreezeEffect } from "./freeze";
import { PoisonEffect } from "./poison";
import { ShockEffect } from "./shock";
import { SlowEffect } from "./slow";
import { VulnerabilityEffect } from "./vulnerability";

/** The effect descriptor for one `EffectKind` (`R-8.3`–`R-8.7`). */
export const STATUS_EFFECT_REGISTRY: Readonly<Record<EffectKind, StatusEffectDef>> = Object.freeze({
  Burn: BurnEffect,
  Slow: SlowEffect,
  Shock: ShockEffect,
  Poison: PoisonEffect,
  Freeze: FreezeEffect,
  Vulnerability: VulnerabilityEffect,
});

/** Resolve the descriptor for a kind (`10` §9 E1: the one sanctioned dispatch). */
export function statusEffectDef(kind: EffectKind): StatusEffectDef {
  return STATUS_EFFECT_REGISTRY[kind];
}
