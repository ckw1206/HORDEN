import { describe, expect, it } from "vitest";
import type { SessionPhase } from "@/core/content-enums";
import type { InputFrame } from "@/core/input";
import type { Sim } from "@/sim";
import {
  ORDER_GAP,
  SESSION_PHASE_BIT,
  createSystemRegistry,
  phaseMask,
  sortSystems,
  validateRegistry,
  type SystemDef,
} from "@/sim/systems/registry";

// (02 §5.1/§5.2/§5.6, charter §2.4, R-16.4): the SystemRegistry is
// data-driven -- a table of SystemDef descriptors sorted by integer order key.
// The order must be total and stable so execution order is byte-identical
// across runs of the same seed; ties break on ascending id lexicographic.
// Validation is a load-time check that names the offending id on failure.

/** A no-op run body; the registry tests never inspect sim state. */
const noopRun = (): void => {};

/** Build a minimal SystemDef for a test. */
function def(id: string, order: number, phaseMaskValue: number): SystemDef {
  return { id, order, phaseMask: phaseMaskValue, needsRender: false, run: noopRun };
}

/** A sim stub carrying the live phase the registry re-checks (R-19.11). */
function liveSim(): Sim {
  return { world: { run: { phase: "RUN_ACTIVE" } } } as unknown as Sim;
}

// R-14.3's column set, used to build masks in these fixtures.
const RUN_ACTIVE = SESSION_PHASE_BIT.RUN_ACTIVE;

describe("phaseMask (R-14.3)", () => {
  it("gives every SessionPhase its own single bit", () => {
    const phases: readonly SessionPhase[] = [
      "BOOTSTRAP",
      "RUN_ACTIVE",
      "LEVEL_UP",
      "PAUSED",
      "BOSS_INTRO",
      "REGION_TRANSITION",
      "RUN_RESULTS",
    ];
    const bits = phases.map((p) => SESSION_PHASE_BIT[p]);
    // Each phase is a distinct power of two.
    for (const bit of bits) {
      expect(bit).toBeGreaterThan(0);
      expect(bit & (bit - 1)).toBe(0);
    }
    expect(new Set(bits).size).toBe(phases.length);
  });

  it("ORs the named phases into a mask and omits the unnamed ones", () => {
    const mask = phaseMask("RUN_ACTIVE", "BOSS_INTRO");
    expect(mask & SESSION_PHASE_BIT.RUN_ACTIVE).not.toBe(0);
    expect(mask & SESSION_PHASE_BIT.BOSS_INTRO).not.toBe(0);
    expect(mask & SESSION_PHASE_BIT.PAUSED).toBe(0);
    expect(mask & SESSION_PHASE_BIT.RUN_RESULTS).toBe(0);
  });
});

describe("order keys spaced by 100 (02 §5.2)", () => {
  it("exposes a gap that leaves room for an insertion between two systems", () => {
    expect(ORDER_GAP).toBe(100);
    // The documented insertion example: 300, then 350, then 400.
    expect((300 + 400) / 2).toBe(350);
    expect(350 % ORDER_GAP).not.toBe(0);
  });
});

describe("sortSystems (R-16.4)", () => {
  it("orders by ascending order key", () => {
    const sorted = sortSystems([def("b", 300, RUN_ACTIVE), def("a", 100, RUN_ACTIVE)]);
    expect(sorted.map((d) => d.id)).toEqual(["a", "b"]);
  });

  it("breaks an order tie on ascending id lexicographic", () => {
    const sorted = sortSystems([
      def("PlayerMovementSystem", 300, RUN_ACTIVE),
      def("CleanupSystem", 300, RUN_ACTIVE),
    ]);
    expect(sorted.map((d) => d.id)).toEqual(["CleanupSystem", "PlayerMovementSystem"]);
  });

  it("is stable and total: the same input always yields the same order", () => {
    const input = [
      def("z", 200, RUN_ACTIVE),
      def("a", 100, RUN_ACTIVE),
      def("m", 200, RUN_ACTIVE),
      def("b", 100, RUN_ACTIVE),
    ];
    const first = sortSystems(input).map((d) => d.id);
    const second = sortSystems(input).map((d) => d.id);
    expect(first).toEqual(["a", "b", "m", "z"]);
    expect(second).toEqual(first);
  });

  it("does not mutate the input array", () => {
    const input = [def("b", 200, RUN_ACTIVE), def("a", 100, RUN_ACTIVE)];
    sortSystems(input);
    expect(input.map((d) => d.id)).toEqual(["b", "a"]);
  });
});

describe("validateRegistry (02 §5.2)", () => {
  it("accepts a registry with unique orders and unique ids", () => {
    expect(() =>
      validateRegistry([def("a", 100, RUN_ACTIVE), def("b", 200, RUN_ACTIVE)]),
    ).not.toThrow();
  });

  it("rejects two systems sharing an order and names both ids", () => {
    expect(() =>
      validateRegistry([def("first", 100, RUN_ACTIVE), def("second", 100, RUN_ACTIVE)]),
    ).toThrowError(/first/);
    expect(() =>
      validateRegistry([def("first", 100, RUN_ACTIVE), def("second", 100, RUN_ACTIVE)]),
    ).toThrowError(/second/);
  });

  it("rejects a duplicated SystemId and names it", () => {
    expect(() =>
      validateRegistry([def("dup", 100, RUN_ACTIVE), def("dup", 200, RUN_ACTIVE)]),
    ).toThrowError(/dup/);
  });

  it("names the offending order in a duplicate-order failure", () => {
    expect(() =>
      validateRegistry([def("first", 500, RUN_ACTIVE), def("second", 500, RUN_ACTIVE)]),
    ).toThrowError(/500/);
  });

  it("rejects an empty phaseMask and names the offending SystemId (02 §5.6)", () => {
    expect(() => validateRegistry([def("NeverRunsSystem", 100, 0)])).toThrowError(
      /NeverRunsSystem/,
    );
  });

  it("cites 02 §5.6 in the empty-phaseMask failure", () => {
    expect(() => validateRegistry([def("NeverRunsSystem", 100, 0)])).toThrowError(/02 §5\.6/);
  });
});

describe("createSystemRegistry (02 §5.6)", () => {
  it("validates then returns the systems in ascending order", () => {
    const registry = createSystemRegistry([
      def("late", 300, RUN_ACTIVE),
      def("early", 100, RUN_ACTIVE),
    ]);
    expect(registry.defs.map((d) => d.id)).toEqual(["early", "late"]);
  });

  it("throws when the input is invalid", () => {
    expect(() =>
      createSystemRegistry([def("a", 100, RUN_ACTIVE), def("b", 100, RUN_ACTIVE)]),
    ).toThrowError(/100/);
  });

  it("runs only the systems whose phaseMask has the current phase's bit", () => {
    const ran: string[] = [];
    const tracker = (id: string, mask: number): SystemDef => ({
      id,
      order: id === "runs" ? 100 : 200,
      phaseMask: mask,
      needsRender: false,
      run: () => {
        ran.push(id);
      },
    });
    const registry = createSystemRegistry([
      tracker("runs", phaseMask("RUN_ACTIVE")),
      tracker("skips", phaseMask("PAUSED")),
    ]);
    registry.run(liveSim(), {} as InputFrame, "RUN_ACTIVE");
    expect(ran).toEqual(["runs"]);
  });

  it("preserves ascending order when several systems run", () => {
    const ran: string[] = [];
    const tracker = (id: string, order: number): SystemDef => ({
      id,
      order,
      phaseMask: phaseMask("RUN_ACTIVE"),
      needsRender: false,
      run: () => {
        ran.push(id);
      },
    });
    const registry = createSystemRegistry([
      tracker("third", 300),
      tracker("first", 100),
      tracker("second", 200),
    ]);
    registry.run(liveSim(), {} as InputFrame, "RUN_ACTIVE");
    expect(ran).toEqual(["first", "second", "third"]);
  });

  it("exposes an immutable, ordered def list", () => {
    const registry = createSystemRegistry([def("a", 100, RUN_ACTIVE)]);
    expect(Object.isFrozen(registry.defs)).toBe(true);
    const first = registry.defs[0];
    expect(first?.id).toBe("a");
  });
});
