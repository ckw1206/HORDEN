/**
 * `sim/hash/record-fold` — the mechanism that turns a **hand-written field list**
 * for a record into a manifest keyed by the record type, so adding a field to the
 * record is a **compile error** until it is classified (task 55, Fix 2; the T49
 * mechanism applied to records).
 *
 * **The defect this closes.** `RUN_PROGRESSION_PLACEMENT.modifiers` (task 54)
 * folded each `StatModifier` with a hand-written list of field names:
 *
 * ```ts
 * run.modifiers.flatMap((m) => [ m.id, m.sourceKind, … m.expiresAtTick ?? null ])
 * ```
 *
 * A hand-written list **cannot fail when a field is added**: reviewer 98 added
 * `StatModifier.probe98a` to a record nested inside the already-folded
 * `RunProgression.modifiers` and both `typecheck` and the coverage test stayed
 * green — two worlds differing only in that field hashed identically. T54's
 * `satisfies Record<keyof RunProgression, …>` catches a new field on
 * `RunProgression`; it cannot see inside `StatModifier`.
 *
 * **The mechanism.** A {@link RecordFold} pairs an **explicit ordered field
 * list** ({@link RecordFold.order} — the fold order, never `Object.keys`, so
 * `AGENTS.md` §4's ban on object-key order is honoured: Fix 3) with a
 * per-field `=hashed` decision keyed by the record's keys
 * ({@link RecordFold.fields}, typed `Record<keyof T, …>`, so a missing field is
 * a type error). {@link defineRecordFold} additionally makes the ordered list
 * **exhaustive** at compile time: a field absent from the list makes the
 * `order` argument `never`, so the call fails to compile. A new record field
 * therefore cannot reach the fold unfolded.
 *
 * A field is either hashed (with a `read` projecting it to a foldable value) or
 * explicitly excluded with a reason — the same two-arm union
 * `RUN_PROGRESSION_PLACEMENT` uses, so a genuinely derived field is *declared*,
 * not hidden.
 */

/**
 * The `=hashed` decision for one field of a record: the value the fold folds
 * (via `read`), or an explicit exclusion carrying its reason.
 */
export type RecordFieldFold<T> =
  | { readonly hashed: true; readonly read: (record: T) => unknown }
  | { readonly hashed: false; readonly excluded: string };

/**
 * An ordered, exhaustive fold specification for a record type `T`. `order` is the
 * fold order (a literal tuple, never key iteration); `fields` is the `=hashed`
 * decision for every key of `T`.
 */
export interface RecordFold<T> {
  /** The explicit fold order. A literal tuple, never `Object.keys`. */
  readonly order: readonly (keyof T)[];
  /** The `=hashed` decision for every field of `T` (`Record<keyof T, …>`). */
  readonly fields: Record<keyof T, RecordFieldFold<T>>;
}

/**
 * Build a {@link RecordFold}, enforcing at the call site that the ordered list is
 * **exhaustive over `T`'s keys**.
 *
 * The `order` parameter's type is `O & (keyof T extends O[number] ? unknown :
 * never)`. When every key of `T` appears in the literal `O`, the conditional is
 * `unknown` and the parameter is just `O`; when a key is missing, the conditional
 * is `never`, the parameter becomes `never`, and the call cannot compile. This is
 * the store-manifest trick (`BuiltStoresAreFoldOrdered`,
 * `sim/combat/component-stores`) applied to a record's field list.
 */
export function defineRecordFold<T, const O extends readonly (keyof T)[]>(
  order: O & (keyof T extends O[number] ? unknown : never),
  fields: Record<keyof T, RecordFieldFold<T>>,
): RecordFold<T> {
  return { order, fields };
}

/**
 * The curried form of {@link defineRecordFold} for the common case where the
 * record type `T` is stated explicitly (`recordFoldFor<StatModifier>()(…)`).
 * Stating `T` first stops TypeScript inferring it from the `fields` object —
 * which would infer the *record-shape* projection (`{ id: unknown; … }`) rather
 * than the declared record type — while the returned function still infers the
 * order tuple as a literal, keeping the exhaustiveness check live.
 */
export function recordFoldFor<T>() {
  return function <const O extends readonly (keyof T)[]>(
    order: O & (keyof T extends O[number] ? unknown : never),
    fields: Record<keyof T, RecordFieldFold<T>>,
  ): RecordFold<T> {
    return { order, fields };
  };
}

/**
 * Fold one record field-wise, in the spec's explicit order: for every field in
 * {@link RecordFold.order} that is classified hashed, append its `read` value.
 * Excluded fields contribute nothing. The output is a flat primitive array whose
 * element order is the spec's, so it is foldable by `state-hash`'s `foldValue`
 * and cannot depend on object-key order.
 */
export function foldRecordFields<T>(record: T, fold: RecordFold<T>): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < fold.order.length; i += 1) {
    const field = fold.order[i]!;
    const placement = fold.fields[field];
    if (placement.hashed) out.push(placement.read(record));
  }
  return out;
}
