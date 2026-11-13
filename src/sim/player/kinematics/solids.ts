/**
 * `sim/player/kinematics/solids` — the player barrel's `solidsFor` name, routed to its
 * owner. The builder lives in `sim/world`, the module that owns region geometry; this
 * module keeps `sim/player`'s public surface pointing at it unchanged.
 */

export { solidsFor } from "@/sim/world";
