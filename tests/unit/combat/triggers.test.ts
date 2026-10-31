/**
 * `R-5.14` — on-hit / on-kill trigger ordering (task 33).
 *
 * The rule, verbatim (`01-core-rules.md` R-5.14): *"After every damage instance
 * the pipeline emits, strictly in this order: 1. `DamageDealt` (fires defender
 * on-damaged triggers, vulnerability consumption where applicable), 2.
 * **attacker** on-hit triggers, 3. status-effect applications, 4. if the
 * defender reached 0 HP: `EntityDied` → **attacker** on-kill triggers, then
 * defender on-death effects …, then reward drops (R-9.3)."*
 *
 * A test that asserts only "a trigger fired" does not test ordering: these
 * assert the **sequence** the callbacks arrive in, with a context that records
 * each step into one shared array.
 */
import { describe, expect, it } from "vitest";
import { TriggerBus, runTriggerOrder, createDamageInstance } from "@/sim/combat";
import type { TriggerOrderContext } from "@/sim/combat";
import type { EntityHandle } from "@/core/ids";
import type { DamageInstance } from "@/sim/combat";

const ATTACKER = 1 as EntityHandle;
const DEFENDER = 2 as EntityHandle;

/** A context whose every step is recorded into `seq`, plus optional triggers. */
function recordingContext(seq: string[], opts: { attacker?: boolean; kill?: boolean } = {}) {
  const bus = new TriggerBus();
  const attacker = opts.attacker === false ? null : ATTACKER;
  bus.register(DEFENDER, { kind: "on_damaged", ownerSourceId: "u1", effectRef: "e1" }, () =>
    seq.push("on_damaged"),
  );
  if (attacker !== null) {
    bus.register(attacker, { kind: "on_hit", ownerSourceId: "u2", effectRef: "e2" }, () =>
      seq.push("on_hit"),
    );
    if (opts.kill !== false) {
      bus.register(attacker, { kind: "on_kill", ownerSourceId: "u3", effectRef: "e3" }, () =>
        seq.push("on_kill"),
      );
    }
  }
  bus.register(DEFENDER, { kind: "on_death", ownerSourceId: "u4", effectRef: "e4" }, () =>
    seq.push("on_death"),
  );
  const ctx: TriggerOrderContext = {
    bus,
    attackerHandle: attacker,
    defenderHandle: DEFENDER,
    defenderReachedZero: true,
    emitDamageDealt: () => seq.push("damage_dealt"),
    emitEntityDied: () => seq.push("entity_died"),
    applyStatuses: () => seq.push("status"),
    grantDrops: () => seq.push("drops"),
  };
  return ctx;
}

function instance(overkill = 0): DamageInstance {
  const inst = createDamageInstance();
  inst.sourceHandle = ATTACKER;
  inst.targetHandle = DEFENDER;
  inst.overkill = overkill;
  return inst;
}

describe("R-5.14 trigger ordering", () => {
  it("R-5.14: the steps arrive strictly in the rule's order (sequence, not just 'fired')", () => {
    const seq: string[] = [];
    const ctx = recordingContext(seq);
    runTriggerOrder(instance(), ctx);

    expect(seq).toEqual([
      "damage_dealt", // 1: DamageDealt
      "on_damaged", // 1: defender on-damaged
      "on_hit", // 2: attacker on-hit
      "status", // 3: status applications
      "entity_died", // 4: EntityDied
      "on_kill", // 4: attacker on-kill
      "on_death", // 4: defender on-death
      "drops", // 4: reward drops (R-9.3)
    ]);
  });

  it("R-5.14: a damage instance that does not kill stops after statuses — no death group", () => {
    const seq: string[] = [];
    const ctx = recordingContext(seq);
    ctx.defenderReachedZero = false;
    runTriggerOrder(instance(), ctx);

    expect(seq).toEqual(["damage_dealt", "on_damaged", "on_hit", "status"]);
    expect(seq).not.toContain("entity_died");
    expect(seq).not.toContain("on_kill");
  });

  it("R-5.14: a non-lethal overkill fires on-overkill at the on-hit step, before statuses", () => {
    const seq: string[] = [];
    const ctx = recordingContext(seq);
    ctx.defenderReachedZero = false;
    ctx.bus.register(ATTACKER, { kind: "on_overkill", ownerSourceId: "u5", effectRef: "e5" }, () =>
      seq.push("on_overkill"),
    );
    runTriggerOrder(instance(7), ctx);

    expect(seq).toEqual(["damage_dealt", "on_damaged", "on_hit", "on_overkill", "status"]);
  });

  it("R-5.14: a kill with no on-kill handler fires no on-kill event (the negative case)", () => {
    const seq: string[] = [];
    // No on_kill registration: a kill must not invent one.
    const ctx = recordingContext(seq, { kill: false });
    runTriggerOrder(instance(), ctx);

    expect(seq).toEqual([
      "damage_dealt",
      "on_damaged",
      "on_hit",
      "status",
      "entity_died",
      "on_death",
      "drops",
    ]);
    expect(seq).not.toContain("on_kill");
  });

  it("R-5.14: a second instance on an already-dead defender fires no second death group", () => {
    // "A second death" must not fire: the death group fires only when this
    // instance is the one that reached 0 HP (defenderReachedZero), so a second
    // observation fires nothing.
    const seq: string[] = [];
    const ctx = recordingContext(seq);
    runTriggerOrder(instance(), ctx); // first: kills
    seq.length = 0;
    ctx.defenderReachedZero = false; // second instance on the dying defender
    runTriggerOrder(instance(), ctx);

    expect(seq).toEqual(["damage_dealt", "on_damaged", "on_hit", "status"]);
    expect(seq.filter((s) => s === "entity_died")).toHaveLength(0);
  });

  it("R-5.14: many registered handlers dispatch per kind, and on_damaged fires even with no attacker", () => {
    // A hazard (attacker = null) still fires the defender's on-damaged triggers
    // at step 1, and step 2 is skipped — the ordering holds without an attacker.
    const seq: string[] = [];
    const ctx = recordingContext(seq, { attacker: false });
    runTriggerOrder(instance(), ctx);

    expect(seq).toEqual([
      "damage_dealt",
      "on_damaged",
      "status",
      "entity_died",
      "on_death",
      "drops",
    ]);
  });
});

describe("R-5.14 TriggerBus dispatch order", () => {
  it("R-5.14: handlers of one kind fire in ascending registration id (insertion order)", () => {
    const seq: string[] = [];
    const bus = new TriggerBus();
    bus.register(ATTACKER, { kind: "on_hit", ownerSourceId: "b", effectRef: "e" }, () =>
      seq.push("second"),
    );
    bus.register(ATTACKER, { kind: "on_hit", ownerSourceId: "a", effectRef: "e" }, () =>
      seq.push("first"),
    );
    // Registration order is the dispatch order (both inserted; first-in fires first).
    bus.fire("on_hit", ATTACKER, createDamageInstance());
    expect(seq).toEqual(["second", "first"]);
  });

  it("R-5.14: clearing an owner's registrations removes its handlers", () => {
    const seq: string[] = [];
    const bus = new TriggerBus();
    bus.register(ATTACKER, { kind: "on_kill", ownerSourceId: "a", effectRef: "e" }, () =>
      seq.push("kill"),
    );
    bus.clear(ATTACKER);
    bus.fire("on_kill", ATTACKER, createDamageInstance());
    expect(seq).toEqual([]);
  });
});
