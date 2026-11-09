/**
 * The F2 build and run-stat reducers (`08` §8.1, UI v2 F2/F5). Rules: R-6.12 (damage split on
 * the player handle), R-10.12 (evolution output), NS-1 (dispatch through a table).
 */
import { describe, expect, it } from "vitest";
import type { GameEvent } from "@/core/events";
import type { AbilityDefId, EntityHandle, UpgradeDefId } from "@/core/ids";
import { renderToString } from "react-dom/server";
import {
  createRunTally,
  createRunUiStore,
  EMPTY_RUN_TALLY,
  selectTally,
  type RunTallySnapshot,
} from "@/ui/store";
import { RunUiRoot } from "@/ui/root";
import { fakeBridge, projection } from "./fixtures";

const PLAYER = 7 as EntityHandle;
const ENEMY = 12 as EntityHandle;
const ab = (s: string) => s as AbilityDefId;

function applied(id: string, category: "Attribute" | "Passive" | "NewAbility", newLevel = 1) {
  return {
    kind: "UpgradeApplied",
    tick: 1,
    upgradeDefId: id as UpgradeDefId,
    newLevel,
    category,
  } satisfies GameEvent<"UpgradeApplied">;
}
function dmg(target: EntityHandle, amount: number): GameEvent<"DamageDealt"> {
  return {
    kind: "DamageDealt",
    tick: 1,
    sourceHandle: ENEMY,
    targetHandle: target,
    amount,
    overkill: 0,
    element: "Physical" as GameEvent<"DamageDealt">["element"],
    wasCrit: false,
    abilityId: ab("x"),
  };
}
function died(handle: EntityHandle): GameEvent<"EntityDied"> {
  return { kind: "EntityDied", tick: 1, handle, sourceHandle: PLAYER };
}
const ended: GameEvent<"RunEnded"> = { kind: "RunEnded", tick: 9, outcome: "failure", runTimeS: 3 };

describe("run tally (F2)", () => {
  it("keeps picks in pick order and records evolutions", () => {
    const t = createRunTally(PLAYER);
    t.ingest(applied("tempered-force", "Attribute"));
    t.ingest(applied("light-step", "Passive"));
    t.ingest(applied("tempered-force", "Attribute", 2));
    t.ingest({
      kind: "AbilityEvolved",
      tick: 2,
      abilityDefId: ab("flame-nova"),
      ingredientIds: [],
      outputId: ab("inferno"),
    });
    const s = t.snapshot();
    expect(s.picks.map((p) => `${p.upgradeDefId}@${p.newLevel}`)).toEqual([
      "tempered-force@1",
      "light-step@1",
      "tempered-force@2",
    ]);
    expect(s.evolutions).toEqual([{ abilityDefId: "flame-nova", outputId: "inferno" }]);
  });

  it("splits damage on the player handle and counts non-player deaths (R-6.12)", () => {
    const t = createRunTally(PLAYER);
    t.ingest(dmg(ENEMY, 30));
    t.ingest(dmg(ENEMY, 12));
    t.ingest(dmg(PLAYER, 5));
    t.ingest(died(ENEMY));
    t.ingest(died(13 as EntityHandle));
    t.ingest(died(PLAYER));
    const s = t.snapshot();
    expect([s.damageDealt, s.damageTaken, s.kills]).toEqual([42, 5, 2]);
  });

  it("freezes at RunEnded so the F5 recap reads the build as it ended", () => {
    const t = createRunTally(PLAYER);
    t.ingest(applied("a", "Passive"));
    t.ingest(ended);
    t.ingest(applied("b", "Passive"));
    t.ingest(dmg(ENEMY, 99));
    const s = t.snapshot();
    expect(s.frozen).toBe(true);
    expect(s.picks.map((p) => p.upgradeDefId)).toEqual(["a"]);
    expect(s.damageDealt).toBe(0);
  });

  it("ignores unhandled events and returns the same snapshot until a change", () => {
    const t = createRunTally(PLAYER);
    const first = t.snapshot();
    expect(first).toBe(EMPTY_RUN_TALLY);
    t.ingest({ kind: "LevelReached", tick: 1, level: 2 });
    expect(t.snapshot()).toBe(first);
    t.ingest(dmg(ENEMY, 1));
    const second = t.snapshot();
    expect(second).not.toBe(first);
    expect(t.snapshot()).toBe(second);
  });

  it("reset empties everything and unfreezes for the next run", () => {
    const t = createRunTally(PLAYER);
    t.ingest(applied("a", "Passive"));
    t.ingest(ended);
    t.reset(ENEMY, 0xa3f2);
    expect(t.snapshot()).toEqual({ ...EMPTY_RUN_TALLY, runSeed: 0xa3f2 });
    t.ingest(dmg(ENEMY, 4));
    expect(t.snapshot().damageTaken).toBe(4);
  });

  it("the store holds the published snapshot and reset clears it", () => {
    const store = createRunUiStore();
    const t = createRunTally(PLAYER);
    t.ingest(died(ENEMY));
    store.getState().setTally(t.snapshot());
    expect(selectTally(store.getState()).kills).toBe(1);
    store.getState().reset();
    expect(selectTally(store.getState())).toBe(EMPTY_RUN_TALLY);
  });
});

describe("run tally: H13 status counts (08 §6.2 note, R-8.3)", () => {
  const applied = (target: EntityHandle, statusKind: "Burn" | "Slow" | "Poison") =>
    ({
      kind: "StatusApplied",
      tick: 1,
      targetHandle: target,
      statusKind,
      stacks: 3,
      sourceHandle: ENEMY,
    }) satisfies GameEvent<"StatusApplied">;
  const expired = (target: EntityHandle, statusKind: "Burn" | "Slow" | "Poison") =>
    ({
      kind: "StatusExpired",
      tick: 2,
      targetHandle: target,
      statusKind,
    }) satisfies GameEvent<"StatusExpired">;

  it("counts live instances on the player per kind, in roster order, ignoring other targets", () => {
    const t = createRunTally(PLAYER);
    t.ingest(applied(PLAYER, "Poison"));
    t.ingest(applied(PLAYER, "Burn"));
    t.ingest(applied(PLAYER, "Burn"));
    t.ingest(applied(ENEMY, "Slow"));
    expect(t.snapshot().statuses).toEqual([
      { kind: "Burn", stacks: 2 },
      { kind: "Poison", stacks: 1 },
    ]);
  });

  it("an expiry removes one instance; the chip leaves with the last, and never goes negative", () => {
    const t = createRunTally(PLAYER);
    t.ingest(applied(PLAYER, "Burn"));
    t.ingest(applied(PLAYER, "Burn"));
    t.ingest(expired(PLAYER, "Burn"));
    expect(t.snapshot().statuses).toEqual([{ kind: "Burn", stacks: 1 }]);
    t.ingest(expired(PLAYER, "Burn"));
    t.ingest(expired(PLAYER, "Burn"));
    expect(t.snapshot().statuses).toEqual([]);
    t.ingest(applied(PLAYER, "Burn"));
    expect(t.snapshot().statuses).toEqual([{ kind: "Burn", stacks: 1 }]);
  });

  it("damage between snapshots keeps the statuses and build arrays; a status event rebuilds only the statuses", () => {
    const t = createRunTally(PLAYER);
    t.ingest(applied(PLAYER, "Burn"));
    const first = t.snapshot();
    const seen = new Set<unknown>([first.statuses]);
    for (let frame = 0; frame < 60; frame += 1) {
      t.ingest({
        kind: "DamageDealt",
        tick: frame,
        sourceHandle: PLAYER,
        targetHandle: ENEMY,
        amount: 1,
        overkill: 0,
        element: "Fire",
        wasCrit: false,
        abilityId: null,
      } as unknown as GameEvent<"DamageDealt">);
      const snap = t.snapshot();
      seen.add(snap.statuses);
      expect(snap.picks).toBe(first.picks);
    }
    expect(seen.size).toBe(1);
    t.ingest(expired(PLAYER, "Burn"));
    const after = t.snapshot();
    expect(after.statuses).not.toBe(first.statuses);
    expect(after.picks).toBe(first.picks);
  });

  it("reset clears the statuses", () => {
    const t = createRunTally(PLAYER);
    t.ingest(applied(PLAYER, "Slow"));
    t.reset(PLAYER, 1);
    expect(t.snapshot().statuses).toEqual([]);
  });
});

describe("H13 chips reach the HUD from the tally (08 §6.2)", () => {
  it("the connected HUD draws one chip per live status kind, and none without", () => {
    const html = (statuses: RunTallySnapshot["statuses"]) =>
      renderToString(
        <RunUiRoot
          store={createRunUiStore({
            projection: projection(),
            tally: { ...EMPTY_RUN_TALLY, statuses },
          })}
          bridge={fakeBridge()}
        />,
      );
    const burning = html([{ kind: "Burn", stacks: 2 }]);
    expect(burning).toContain('data-testid="hud-status-Burn"');
    expect(burning).toContain('data-stacks="2"');
    expect(html([])).not.toContain('data-testid="hud-status"');
  });
});
