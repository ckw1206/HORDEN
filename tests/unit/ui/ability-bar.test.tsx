/**
 * The ability bar (`08` §6.2 H6) against fixture projections. Rules: R-5.1 (slot cap, empty
 * sockets), R-5.17 (cooldown carried by the projection), `08` §6.2 H6 (never a fake ability).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { abilityName, buildAbilityBarView } from "@/ui/hud";
import { createRunUiStore } from "@/ui/store";
import { RunUiRoot } from "@/ui/root";
import { fakeBridge, plain, projection } from "./fixtures";

const row = (slotIndex: number, abilityId: string, level: number, left = 0, max = 0) => ({
  slotIndex,
  abilityId,
  level,
  cooldownLeft: left,
  cooldownMax: max,
});

function rootHtml(rows: ReturnType<typeof row>[]): string {
  const store = createRunUiStore({ projection: projection({ activeAbilities: rows }) });
  return plain(renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />));
}

describe("buildAbilityBarView — R-5.1", () => {
  it("makes one slot per cap entry: a filled slot per row and an empty socket for the rest", () => {
    const slots = buildAbilityBarView([row(0, "cinder_bolt", 2), row(2, "tide_lance", 1)], 4);
    expect(slots.map((s) => s.state)).toEqual(["filled", "empty", "filled", "empty"]);
    expect(slots[0]).toMatchObject({ abilityId: "cinder_bolt", level: 2 });
    expect(slots[1]).toMatchObject({ abilityId: "", name: "", level: 0 });
  });

  it("names an ability from its content record and falls back to the id, so a gap shows", () => {
    expect(abilityName("cinder_bolt")).not.toBe("cinder_bolt");
    expect(abilityName("no_such_ability")).toBe("no_such_ability");
  });

  it("reads the cooldown sweep as left over max, clamped, and zero when ready or unset (R-5.17)", () => {
    const [a, b, c, d] = buildAbilityBarView(
      [row(0, "x", 1, 1, 4), row(1, "y", 1, 0, 4), row(2, "z", 1, 9, 4), row(3, "w", 1, 2, 0)],
      4,
    );
    expect(a!.cooldownPct).toBe(25);
    expect(b!.cooldownPct).toBe(0);
    expect(c!.cooldownPct).toBe(100);
    expect(d!.cooldownPct).toBe(0);
  });

  it("does not draw a row whose slot index is outside the bar", () => {
    const slots = buildAbilityBarView([row(7, "x", 1)], 4);
    expect(slots.every((s) => s.state === "empty")).toBe(true);
  });
});

describe("ability bar markup — 08 §6.2 H6", () => {
  it("renders a socket per slot up to the cap, none of them a fake ability", () => {
    const html = rootHtml([]);
    for (let i = 0; i < SLOTS_ACTIVE_MAX; i += 1) {
      expect(html).toContain(`data-testid="hud-ability-slot-${i}" data-state="empty"`);
    }
    expect(html).not.toContain('data-state="filled"');
  });

  it("shows the ability's name, its level and its id, and changes when the level changes", () => {
    const one = rootHtml([row(0, "cinder_bolt", 1)]);
    expect(one).toContain('data-state="filled"');
    expect(one).toContain('data-ability-id="cinder_bolt"');
    expect(one).toContain('data-level="1"');
    expect(one).toContain(abilityName("cinder_bolt"));
    const two = rootHtml([row(0, "cinder_bolt", 2), row(1, "tide_lance", 1)]);
    expect(two).toContain('data-level="2"');
    expect(two.match(/data-state="filled"/g)).toHaveLength(2);
  });

  it("is not focusable: a read-only display (08 §10.7)", () => {
    const html = rootHtml([row(0, "cinder_bolt", 1)]);
    const bar = html.slice(html.indexOf('data-testid="hud-abilities"'));
    expect(bar.slice(0, bar.indexOf("</div></div>"))).not.toMatch(/tabindex|<button/);
  });
});
