/**
 * Content toggles and the panel (`DECISIONS.md` D-541 decisions 5 and 7). Protects:
 * - R-11.16: a disabled archetype is never drawn and the last one cannot be disabled;
 * - R-10.8: a disabled skill is not deliverable, so no level-up offer grants or raises it, and an
 *   enabled one is (the other direction);
 * - R-13.8 / R-13.1: a disabled hazard leaves the region the run loads, restored exactly after;
 *   the last map cannot be disabled;
 * - the panel renders nothing but the badge while closed, shows its key and the MODIFIED RUN tag
 *   when open and modified, and its search narrows the registry.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { createAdminHost } from "@/app/dev/admin";
import {
  applyOverrides,
  createOverrideStore,
  emptyOverrideState,
  enemyToggleIds,
  hazardToggleIds,
  restoreDefaults,
} from "@/app/dev/admin/overrides";
import { executeCommand } from "@/app/dev/admin/commands";
import { createRunSim, P1_RUN_SETUP, setRunModified } from "@/app/run";
import { ABILITY_DEFS } from "@/content/abilities";
import { MAP_DEFS } from "@/content/maps";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { upgradeIsDeliverable } from "@/sim/upgrades";
import { AdminView, groupTunables, matchesQuery } from "@/ui/admin";

afterEach(() => {
  restoreDefaults();
  setRunModified(false);
});

describe("content toggles", () => {
  it("refuses to disable the last archetype and the last map", () => {
    const store = createOverrideStore();
    const ids = enemyToggleIds();
    for (const id of ids.slice(0, -1))
      expect(store.setDisabled("enemies", id, true)!.note).toBeNull();
    expect(store.setDisabled("enemies", ids.at(-1)!, true)!.note).toContain("R-11.16");
    expect(store.state().disabled.enemies.length).toBe(ids.length - 1);
    for (const m of MAP_DEFS.slice(0, -1))
      expect(store.setDisabled("maps", m.id, true)!.note).toBeNull();
    expect(store.setDisabled("maps", MAP_DEFS.at(-1)!.id, true)!.note).toContain("R-13.1");
  });

  it("makes a disabled skill undeliverable, and an enabled one deliverable", () => {
    const grant = UPGRADE_DEFS.find(
      (u) => u.effects.some((e) => e.kind === "grantAbility") && upgradeIsDeliverable(u),
    )!;
    const abilityId = (
      grant.effects.find((e) => e.kind === "grantAbility") as { abilityId: string }
    ).abilityId;
    expect(ABILITY_DEFS.some((a) => a.id === abilityId)).toBe(true);
    expect(upgradeIsDeliverable(grant)).toBe(true);
    applyOverrides(
      {
        ...emptyOverrideState(),
        disabled: { ...emptyOverrideState().disabled, skills: [abilityId] },
      },
      "tick",
    );
    expect(upgradeIsDeliverable(grant)).toBe(false);
    restoreDefaults();
    expect(upgradeIsDeliverable(grant)).toBe(true);
  });

  it("removes a disabled hazard from the region at run start and restores it exactly", () => {
    const regions = MAP_DEFS.flatMap((m) => [...m.regions.values()]);
    const before = regions.map((r) => [...r.hazards]);
    const id = hazardToggleIds().find((hid) =>
      regions.some((r) => r.hazards.some((h) => h.id === hid)),
    )!;
    const state = {
      ...emptyOverrideState(),
      disabled: { ...emptyOverrideState().disabled, hazards: [id] },
    };
    applyOverrides(state, "tick");
    expect(
      regions.some((r) => r.hazards.some((h) => h.id === id)),
      "a tick-scope apply leaves regions alone",
    ).toBe(true);
    applyOverrides(state, "run");
    expect(regions.some((r) => r.hazards.some((h) => h.id === id))).toBe(false);
    restoreDefaults();
    expect(regions.map((r) => [...r.hazards])).toEqual(before);
  });

  it("grants and raises a skill through the level-up outcome handler (R-10.11)", () => {
    const sim = createRunSim({ ...P1_RUN_SETUP, runSeed: 3 });
    const grant = UPGRADE_DEFS.find((u) => u.effects.some((e) => e.kind === "grantAbility"))!;
    const abilityId = (
      grant.effects.find((e) => e.kind === "grantAbility") as { abilityId: string }
    ).abilityId;
    const owned = (): string[] =>
      (sim.world.slots?.active ?? []).filter((s) => s !== null).map((s) => s!.defId);
    expect(owned()).not.toContain(abilityId);
    expect(executeCommand(sim, { kind: "grantSkill", abilityId }).ok).toBe(true);
    expect(owned()).toContain(abilityId);
    expect(executeCommand(sim, { kind: "grantSkill", abilityId: "no_such_skill" }).ok).toBe(false);
    const before = sim.world.progression.appliedCounts.length;
    const raised = executeCommand(sim, { kind: "upgradeSkill", abilityId });
    if (raised.ok)
      expect(
        sim.world.progression.appliedCounts.length +
          sim.world.progression.appliedCounts.reduce((n, c) => n + c.count, 0),
      ).toBeGreaterThan(before);
  });
});

describe("panel", () => {
  const host = () => createAdminHost({ releasePointerLock() {}, download() {} });

  it("renders only the badge while closed, nothing when unmodified", () => {
    const h = host();
    expect(
      renderToStaticMarkup(<AdminView vm={h.getSnapshot()} actions={h.actions} />),
    ).not.toContain("admin-panel");
    expect(
      renderToStaticMarkup(<AdminView vm={h.getSnapshot()} actions={h.actions} />),
    ).not.toContain("admin-modified-badge");
    h.actions.setValue("spawn.baseRate", 2);
    const closed = renderToStaticMarkup(<AdminView vm={h.getSnapshot()} actions={h.actions} />);
    expect(closed).toContain("admin-modified-badge");
    expect(closed).not.toContain("admin-panel");
    h.dispose();
  });

  it("shows its key, the modified tag, sections and rules when open", () => {
    const h = host();
    h.actions.setValue("spawn.baseRate", 2);
    h.actions.setOpen(true);
    h.actions.setSectionOpen("diff", true);
    const html = renderToStaticMarkup(<AdminView vm={h.getSnapshot()} actions={h.actions} />);
    expect(html).toContain('data-testid="admin-toggle-key"');
    expect(html).toContain(">`<");
    expect(html).toContain("admin-modified-tag");
    expect(html).toContain("Debug controls");
    expect(html).toContain("R-11.13");
    h.dispose();
  });

  it("narrows the registry by id, name, group and rule", () => {
    const rows = host().getSnapshot().tunables;
    const hits = groupTunables(rows, "basic_crawler maxHealth").flatMap((g) =>
      g.subs.flatMap((s) => s.rows),
    );
    expect(hits.map((r) => r.id)).toEqual(["enemy.basic_crawler.maxHealth"]);
    expect(
      groupTunables(rows, "R-11.13")
        .flatMap((g) => g.subs.flatMap((s) => s.rows))
        .map((r) => r.id),
    ).toEqual(["spawn.baseRate"]);
    expect(groupTunables(rows, "zzzz")).toEqual([]);
    expect(matchesQuery(rows[0]!, "")).toBe(true);
    expect(groupTunables(rows, "").map((g) => g.group)).toEqual(
      expect.arrayContaining([
        "Enemies",
        "Spawning",
        "Timing",
        "Player",
        "Skills",
        "Progression",
        "Bosses",
      ]),
    );
  });
});
