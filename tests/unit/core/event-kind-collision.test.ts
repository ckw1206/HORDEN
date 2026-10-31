/**
 * `tests/unit/core/event-kind-collision` — the check `02` §8.2's catalogue never
 * had (task 36, D1/Q-23). Four payload rows previously declared their own `kind`
 * field, which `GameEvent` intersects with the envelope's discriminant `kind`
 * (`02` line 523: `type GameEvent<K extends EventKind = EventKind> = { kind: K;
 * tick: number } & EventPayload<K>`). Two rows (`StatusApplied`, `StatusExpired`)
 * failed loudly (`never`); **two failed silently** (`EntitySpawned`,
 * `TelegraphStarted`) because the intersection still compiled — the field then
 * meant two things and the discriminant no longer narrowed a `switch`.
 *
 * For each of the four rows this asserts both halves the acceptance criterion
 * names: the event is **constructible** with the renamed payload field, and the
 * discriminant **narrows** — a `switch (e.kind)` over the row's own
 * `GameEvent<"<Row>">` reaches the case and the payload field is reachable there.
 * The narrowing assertions are the ones that make the silent rows impossible to
 * reintroduce: `tsc --noEmit` compiles this file, so a payload that reintroduced
 * `kind` would make the discriminant `never` (or widen it past the case) and the
 * payload field unreachable, failing the typecheck rather than only a runtime
 * `expect`.
 *
 * Each helper is typed on the row's specific envelope, never the full union, so
 * the check is about that row's narrowing and not about another event's case.
 */

import { describe, expect, it } from "vitest";
import type { EntityKind, StatusKind } from "@/core/content-enums";
import type { EntityHandle } from "@/core/ids";
import type { GameEvent } from "@/core/events";

const HANDLE = 1 as EntityHandle;

/** A switch over `EntitySpawned`'s own envelope; returns its payload field. */
export function narrowEntitySpawned(e: GameEvent<"EntitySpawned">): string {
  switch (e.kind) {
    case "EntitySpawned":
      return e.entityKind;
    default:
      return "unreached";
  }
}

/** A switch over `StatusApplied`'s own envelope; returns its payload field. */
export function narrowStatusApplied(e: GameEvent<"StatusApplied">): string {
  switch (e.kind) {
    case "StatusApplied":
      return e.statusKind;
    default:
      return "unreached";
  }
}

/** A switch over `StatusExpired`'s own envelope; returns its payload field. */
export function narrowStatusExpired(e: GameEvent<"StatusExpired">): string {
  switch (e.kind) {
    case "StatusExpired":
      return e.statusKind;
    default:
      return "unreached";
  }
}

/** A switch over `TelegraphStarted`'s own envelope; returns its payload field. */
export function narrowTelegraphStarted(e: GameEvent<"TelegraphStarted">): string {
  switch (e.kind) {
    case "TelegraphStarted":
      return e.telegraphKind;
    default:
      return "unreached";
  }
}

describe("02 §8.2: renamed payload fields construct and narrow (D1/Q-23)", () => {
  it("EntitySpawned: constructible and its discriminant narrows to the row", () => {
    const e: GameEvent<"EntitySpawned"> = {
      kind: "EntitySpawned",
      tick: 3,
      handle: HANDLE,
      entityKind: "Enemy" as EntityKind,
    };
    expect(narrowEntitySpawned(e)).toBe("Enemy");
  });

  it("StatusApplied: constructible and its discriminant narrows to the row", () => {
    const e: GameEvent<"StatusApplied"> = {
      kind: "StatusApplied",
      tick: 3,
      targetHandle: HANDLE,
      statusKind: "Burn" as StatusKind,
      stacks: 1,
      sourceHandle: HANDLE,
    };
    expect(narrowStatusApplied(e)).toBe("Burn");
  });

  it("StatusExpired: constructible and its discriminant narrows to the row", () => {
    const e: GameEvent<"StatusExpired"> = {
      kind: "StatusExpired",
      tick: 3,
      targetHandle: HANDLE,
      statusKind: "Burn" as StatusKind,
    };
    expect(narrowStatusExpired(e)).toBe("Burn");
  });

  it("TelegraphStarted: constructible and its discriminant narrows to the row", () => {
    const e: GameEvent<"TelegraphStarted"> = {
      kind: "TelegraphStarted",
      tick: 3,
      handle: HANDLE,
      telegraphKind: "slam",
      windupTicks: 20,
    };
    expect(narrowTelegraphStarted(e)).toBe("slam");
  });
});
