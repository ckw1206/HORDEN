/**
 * The P2 HUD elements against fixture projections (`08` §6.2 H4, H9, H10, H11, H12, H14,
 * §6.6, §6.7). Rules: R-1.6 (waves per region), R-1.9 (portal charge), R-12.1 and R-12.3
 * (boss bar and phases), R-13.1 (region names), R-3.16 (dash recharge).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WAVES_PER_WAVE_REGION } from "@/content/balance";
import { BOSS_PHASE_COUNT } from "@/content/bosses";
import type { UiProjection } from "@/core/contracts";
import { buildDashView, buildWaveSegments, regionDisplayName } from "@/ui/hud";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore } from "@/ui/store";
import { fakeBridge, plain, projection } from "./fixtures";

function render(over: Partial<UiProjection>): string {
  const store = createRunUiStore({ projection: projection(over) });
  const html = plain(renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />));
  return html.replace(/<style>[\s\S]*?<\/style>/, "");
}

const boss = (phase: number, hp = 600, hpMax = 1000) => ({
  handle: 1 as unknown as NonNullable<UiProjection["boss"]>["handle"],
  phase,
  hp,
  hpMax,
  displayName: "",
  enraged: false,
});

describe("H4 region name (R-13.1)", () => {
  it("resolves regionNameKey to the region's display name", () => {
    const html = render({ regionNameKey: "region_verdant_deep" });
    expect(html).toContain('data-testid="hud-region-name"');
    expect(html).toContain(regionDisplayName("region_verdant_deep") ?? "MISSING");
    expect(regionDisplayName("region_verdant_deep")).toBe("The Deeper Grove");
  });
  it("hides for an empty or unknown key", () => {
    expect(render({ regionNameKey: "" })).not.toContain("hud-region-name");
    expect(render({ regionNameKey: "region_nowhere" })).not.toContain("hud-region-name");
  });
});

describe("H11 wave strip (R-1.6)", () => {
  it("draws WAVES_PER_WAVE_REGION segments with done/current/pending states, and the elite mark only on the elite wave (R-1.7)", () => {
    const html = render({ waveIndex: 3 });
    expect(html).toContain('data-testid="hud-wave-strip"');
    expect(html.match(/data-testid="hud-wave-seg-\d+"/g)).toHaveLength(WAVES_PER_WAVE_REGION);
    expect(html).toContain('data-testid="hud-wave-seg-1" data-state="done"');
    expect(html).toContain('data-testid="hud-wave-seg-2" data-state="done"');
    expect(html).toContain('data-testid="hud-wave-seg-3" data-state="current"');
    expect(html).toContain('data-testid="hud-wave-seg-4" data-state="pending"');
    expect(html).toMatch(/class="hz-wave-count" data-testid="hud-wave-count">Wave <b>3 \/ 5<\/b>/);
    expect(html).not.toContain("hud-wave-elite");
    expect(render({ waveIndex: 5 })).toMatch(/aria-label="Elite"[^>]*data-testid="hud-wave-elite"/);
    expect(buildWaveSegments(5).filter((s) => s.elite)).toHaveLength(1);
  });
  it("hides when waveIndex is absent", () => {
    expect(render({ regionNameKey: "region_rootheart_sanctum" })).not.toContain("hud-wave-strip");
  });
});

describe("H9/H10 boss bar (R-12.1, R-12.3)", () => {
  it("is shown iff boss is set", () => {
    expect(render({ boss: boss(1) })).toContain('data-testid="hud-boss"');
    expect(render({})).not.toContain("hud-boss");
  });
  it("lights pips 1..phase of BOSS_PHASE_COUNT and prints the hp text", () => {
    for (let phase = 1; phase <= BOSS_PHASE_COUNT; phase += 1) {
      const html = render({ boss: boss(phase) });
      expect(html.match(/data-testid="hud-boss-pip-\d+"/g)).toHaveLength(BOSS_PHASE_COUNT);
      expect(html.match(/data-lit="true"/g)).toHaveLength(phase);
      expect(html).toContain(`Phase ${phase} / ${BOSS_PHASE_COUNT}`);
    }
    expect(render({ boss: boss(2, 600, 1000) })).toContain("600 / 1000");
  });
  it("fills the bar by hp / hpMax", () => {
    expect(render({ boss: boss(1, 250, 1000) })).toContain("width:25%");
  });
});

describe("H12 portal prompt (R-1.9)", () => {
  it("shows the prompt and the charge, and hides without portal", () => {
    const html = render({ portal: { chargeTicks: 30, chargeTicksMax: 120 } });
    expect(html).toContain('data-testid="hud-portal"');
    expect(html).toContain("Hold position to activate");
    expect(html).toContain("--hz-charge:25");
    expect(html).toContain("25%");
    expect(render({})).not.toContain("hud-portal");
  });
});

describe("H14 dash pips (R-3.16)", () => {
  it("lights charges of chargesMax and sweeps the next pip while recharging", () => {
    const html = render({ dash: { charges: 1, chargesMax: 3, rechargeLeft: 0.5, rechargeMax: 2 } });
    expect(html).toContain('data-testid="hud-dash-pip-1" data-state="lit"');
    expect(html).toContain('data-testid="hud-dash-pip-2" data-state="recharging"');
    expect(html).toContain("--hz-recharge:25");
    expect(html).toContain('data-testid="hud-dash-pip-3" data-state="empty"');
  });
  it("shows every pip lit and no sweep when ready", () => {
    const html = render({ dash: { charges: 2, chargesMax: 2, rechargeLeft: 0, rechargeMax: 2 } });
    expect(html.match(/data-state="lit"/g)).toHaveLength(2);
    expect(html).not.toContain("recharging");
    expect(
      buildDashView({ charges: 2, chargesMax: 2, rechargeLeft: 1, rechargeMax: 2 }).rechargeLeftPct,
    ).toBe(0);
  });
});

describe("existing HUD is intact beside the additions", () => {
  it("keeps health, XP, timer and ability bar when every element is present", () => {
    const html = render({
      regionNameKey: "region_verdant_outer",
      waveIndex: 1,
      boss: boss(1),
      portal: { chargeTicks: 0, chargeTicksMax: 120 },
    });
    for (const id of ["hud-health", "hud-xp", "hud-timer", "hud-abilities", "hud-dash"]) {
      expect(html).toContain(`data-testid="${id}"`);
    }
  });
});

describe("IR-5: the HUD imports no sim module", () => {
  it("has no sim import under src/ui/hud", () => {
    const dir = join(process.cwd(), "src/ui/hud");
    for (const file of readdirSync(dir)) {
      const text = readFileSync(join(dir, file), "utf8");
      expect(text, file).not.toMatch(/from\s+["']@\/sim/);
    }
  });
});
