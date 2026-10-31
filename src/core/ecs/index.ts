/**
 * `core/ecs` — entity handle packing, free-list allocator, `SparseSet`
 * (10-modules.md §3.2). Handle widths come from charter §2.2 / R-16.7:
 * `{ index: uint32, generation: uint16 }`, packed.
 *
 * Packing is `generation * 2**32 + index`. The high part is recovered with
 * arithmetic (`Math.floor(h / 2**32)`), not `h >>> 32`: JS bitwise operators
 * coerce to Uint32 and mask the shift count mod 32, so `>>> 32` is a no-op and
 * would return the index as the generation. See the task report's concerns.
 *
 * Generation semantics follow `02` §4.2: a slot is packed at the generation it
 * currently holds; the generation increments on free/reclaim, so a stale handle
 * can never match a recycled slot.
 */

/** Opaque packed entity handle: 32-bit index in the low bits, 16-bit generation above. */
export type EntityHandle = number & { readonly __brand: "EntityHandle" };

/** The reserved handle meaning "no entity". Index 0, generation 0. */
export const NULL_HANDLE: EntityHandle = 0 as EntityHandle;

const GENERATION_SHIFT = 2 ** 32;

/** Extract the slot index (low 32 bits) from a packed handle. */
export function idx(h: EntityHandle): number {
  return h >>> 0;
}

/** Extract the generation (high bits) from a packed handle. */
export function gen(h: EntityHandle): number {
  return Math.floor(h / GENERATION_SHIFT);
}

/** Pack `index` at the generation the slot currently holds into a fresh handle. */
export function allocHandle(index: number, currentGeneration: number): EntityHandle {
  return (index + currentGeneration * GENERATION_SHIFT) as EntityHandle;
}

/** Bump a handle's generation, so a stale reference can never match it again. */
export function freeHandle(h: EntityHandle): EntityHandle {
  return (idx(h) + (gen(h) + 1) * GENERATION_SHIFT) as EntityHandle;
}