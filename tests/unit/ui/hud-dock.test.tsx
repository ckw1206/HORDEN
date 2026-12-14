/**
 * The Dock HUD (`08` §6.5, UI v2 §5.4) against fixture projections. Rules: R-5.15 (ultimate
 * cooldown, ready flag and default key), R-12.7 (persistent enrage tag), R-5.1 (slot cap),
 * `08` §6.2 H5 (objective verbatim; blank renders nothing), H13 (chips with stack counts),
 * `08` §6.6 (no threshold notches), `08` §10.7 (nothing focusable), UI v2 §8 (dock wraps at
 * UI scale ≥ 1.3).
 */
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SettingsModel, UiProjection } from "@/core/contracts";
import {
  buildBossBarView,
  buildUltimateView,
  HUD_CATALOG,
  HUD_CSS,
  BoonChipsView,
  StatusChipsView,
} from "@/ui/hud";
import { WINDOW_CSS } from "@/ui/root";
import { missingKeys, monogram } from "@/ui/root/kit";
import { CONTROL_BINDINGS } from "@/ui/overlays";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore, createSettingsStore } from "@/ui/store";
import { fakeBridge, plain, projection } from "./fixtures";

const SETTINGS: SettingsModel = {
  camSensitivity: 1,
  invertY: false,
  uiScale: 1,
  shakeIntensity: 1,
  bloom: true,
  damageNumbers: true,
  cameraDistance: 1,
  armorySeenUid: -1,
  bestiarySeen: [],
  keyBindings: {},
  graphicsQuality: "auto",
  threatMarkers: true,
  lowHealthWarning: true,
  reducedMotion: false,
  difficulty: "Normal",
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
};

function render(over: Partial<UiProjection>, settings?: Partial<SettingsModel>): string {
  const store = createRunUiStore({ projection: projection(over) });
  const settingsProp =
    settings === undefined
      ? {}
      : {
          settings: {
            store: createSettingsStore({ ...SETTINGS, ...settings }),
            port: {} as never,
          },
        };
  const html = plain(
    renderToString(<RunUiRoot store={store} bridge={fakeBridge()} {...settingsProp} />),
  );
  return html.replace(/<style>[\s\S]*?<\/style>/, "");
}

const ult = (over: Partial<UiProjection["ultimate"]> = {}): UiProjection["ultimate"] => ({
  abilityId: "pyre_cataclysm",
  cooldownLeft: 0,
  cooldownMax: 60,
  ready: true,
  ...over,
});

describe("C5 monogram (UI v2 §3.3)", () => {
  it("takes the initials of two words, or the first two letters of one", () => {
    expect(monogram("Cinder Bolt")).toBe("CB");
    expect(monogram("frost")).toBe("FR");
    expect(monogram("tide_lance")).toBe("TL");
  });
});

describe("H7 ultimate (R-5.15)", () => {
  it("reads ready from the projection's flag and sweeps cooldownLeft / cooldownMax otherwise", () => {
    expect(buildUltimateView(ult())).toMatchObject({ ready: true, cooldownPct: 0 });
    const cooling = buildUltimateView(ult({ ready: false, cooldownLeft: 15, cooldownMax: 60 }));
    expect(cooling).toMatchObject({ ready: false, cooldownPct: 25 });
  });

  it("shows its keycap from the binding table, not a hard-coded key (08 §10.2)", () => {
    const row = CONTROL_BINDINGS.find((b) => b.id === "ultimate");
    expect(row?.keys).toEqual([{ action: "ultimate" }]);
    expect(render({ ultimate: ult() })).toMatch(/data-testid="hud-ultimate-key"[^>]*>R</);
  });

  it("is gold and labelled ready only while ready", () => {
    const ready = render({ ultimate: ult() });
    expect(ready).toContain('data-testid="hud-ultimate" data-ready="true"');
    expect(ready).toMatch(/aria-label="Ultimate: [^"]*, Ready" data-testid="hud-ultimate"/);
    const cooling = render({ ultimate: ult({ ready: false, cooldownLeft: 30 }) });
    expect(cooling).toContain('data-ready="false"');
    expect(cooling).toContain("--hz-cooldown:50");
    expect(cooling).not.toContain(", Ready");
    expect(HUD_CSS).toMatch(
      /\.hz-ult\[data-ready="true"\] \.hz-slot-ult\{background:var\(--hz-gold\);[^}]*box-shadow:var\(--hz-glow-gold\)/,
    );
  });
});

describe("the ultimate's ready shine (UI v3)", () => {
  it("ends transparent, so the parked bar is not left beside the dock", () => {
    const keyframes = /@keyframes hz-ult-shine\{to\{([^}]*)\}\}/.exec(HUD_CSS);
    expect(keyframes?.[1]).toContain("translateX(120%)");
    expect(keyframes?.[1]).toContain("opacity:0");
  });
});

describe("HUD layout (08 §6.5, design system HudScreen)", () => {
  it("bottom-centre: HP over Lv/EXP, then the skill bar of abilities, ultimate and Flash", () => {
    const html = render({ activeAbilities: [] });
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    expect(at("hud-dock")).toBeGreaterThan(-1);
    expect(at("hud-health")).toBeGreaterThan(at("hud-dock"));
    expect(at("hud-xp")).toBeGreaterThan(at("hud-health"));
    expect(at("hud-skillbar")).toBeGreaterThan(at("hud-xp"));
    expect(at("hud-abilities")).toBeGreaterThan(at("hud-skillbar"));
    expect(at("hud-ultimate")).toBeGreaterThan(at("hud-abilities"));
    expect(at("hud-dash")).toBeGreaterThan(at("hud-ultimate"));
    expect(HUD_CSS).toMatch(/\.hz-dock\{position:absolute;left:50%;bottom:var\(--hz-safe\)/);
    expect(HUD_CSS).toMatch(/\.hz-skillbar\{[^}]*background:var\(--hz-hud-card\)/);
  });

  it("shows only the in-run pieces: no social, camp, equipment or skill-tree controls, no MP", () => {
    const html = render({ objective: "Survive", waveIndex: 2, regionIndex: 1 });
    for (const banned of [
      /\bMP\b/,
      /chat|party|guild|friend/i,
      /armory|equipment|skill-tree|skill tree|camp/i,
      /<button/,
    ]) {
      expect(html).not.toMatch(banned);
    }
    expect(html).not.toContain("hud-essence");
    expect(html).not.toContain("hud-gold");
  });

  it("draws each slot's icon from the def's iconId and names the ability only for assistive tech", () => {
    const html = render({
      activeAbilities: [
        { slotIndex: 0, abilityId: "cinder_bolt", level: 2, cooldownLeft: 0, cooldownMax: 1 },
      ],
    });
    const slot = html.slice(html.indexOf('data-testid="hud-ability-slot-0"'));
    expect(html).toMatch(/aria-label="[^"]+, Lv\. 2" data-testid="hud-ability-slot-0"/);
    // The Mage's skills have a v2 full-colour icon file (design system, Skill Icons) in the navy well.
    expect(slot.slice(0, slot.indexOf("</div>"))).toMatch(
      /<img[^>]*assets\/ui\/skills\/mage-cinder-bolt\.svg/,
    );
  });

  it("draws the Warrior and Archer v2 icon cards", () => {
    for (const [abilityId, file] of [
      ["swiftshot", "archer-swiftshot"],
      ["cleave", "warrior-cleave"],
    ] as const) {
      const html = render({
        activeAbilities: [{ slotIndex: 0, abilityId, level: 1, cooldownLeft: 0, cooldownMax: 1 }],
      });
      expect(html).toContain(`assets/ui/skills/${file}.svg`);
    }
  });

  it("keeps the game-icon (in ink, on its element tile) for an ability with no v2 icon yet", () => {
    const html = render({
      activeAbilities: [
        { slotIndex: 0, abilityId: "pyre_cataclysm", level: 1, cooldownLeft: 0, cooldownMax: 1 },
      ],
    });
    const slot = html.slice(html.indexOf('data-testid="hud-ability-slot-0"'));
    expect(slot.slice(0, slot.indexOf("</div>"))).toContain('data-icon="ico_pyre_cataclysm"');
    expect(html).not.toContain("hz-slot-name");
  });

  it("shows the ultimate's whole seconds left while it cools, and its keycap on the slot", () => {
    const cooling = render({
      ultimate: ult({ ready: false, cooldownLeft: 17.2, cooldownMax: 60 }),
    });
    expect(cooling).toMatch(/data-testid="hud-ultimate-seconds"[^>]*>18</);
    expect(buildUltimateView(ult()).secondsText).toBeNull();
    expect(render({ ultimate: ult() })).not.toContain("hud-ultimate-seconds");
    expect(cooling).toMatch(/class="hz-key hz-slot-key"[^>]*data-testid="hud-ultimate-key"/);
  });

  it("top-right: the timer pill under the minimap, then the objective card", () => {
    const store = createRunUiStore({
      projection: projection({ objective: "Hold the gate" }),
      minimap: { headingDeg: 0, northDeg: 0, walls: null, pins: [] },
    });
    const html = plain(renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />)).replace(
      /<style>[\s\S]*?<\/style>/,
      "",
    );
    const win = html.slice(html.indexOf("hz-hud-top-right"), html.indexOf("hz-hud-top-centre"));
    const at = (id: string) => win.indexOf(`data-testid="${id}"`);
    expect(at("hud-minimap")).toBeGreaterThan(-1);
    expect(at("hud-timer")).toBeGreaterThan(at("hud-minimap"));
    expect(at("hud-objective")).toBeGreaterThan(at("hud-timer"));
  });

  it("floats the portal prompt above the dock (H12)", () => {
    const html = render({ portal: { chargeTicks: 30, chargeTicksMax: 60 } });
    expect(html.indexOf('data-testid="hud-portal"')).toBeGreaterThan(
      html.indexOf('data-testid="hud-dock"'),
    );
    expect(HUD_CSS).toMatch(/\.hz-hud-portal\{position:absolute;bottom:calc\(100% \+/);
  });

  it("contains nothing focusable (08 §10.7)", () => {
    const html = render({
      objective: "Survive",
      boss: { handle: 1 as never, phase: 2, hp: 5, hpMax: 10, displayName: "", enraged: true },
      portal: { chargeTicks: 1, chargeTicksMax: 2 },
    });
    expect(html).not.toMatch(/<button|<a |<input|tabindex/i);
  });

  it("marks the dock to wrap at UI scale 1.5 and not at 1.25 or 1 (UI v2 §8)", () => {
    expect(render({}, { uiScale: 1.5 })).toContain('data-ui-wrap="true"');
    expect(render({}, { uiScale: 1.25 })).toContain('data-ui-wrap="false"');
    expect(render({}, { uiScale: 1.5 })).toContain("--hz-ui-scale:1.5");
    expect(render({})).toContain('data-ui-wrap="false"');
  });
});

describe("H5 objective (08 §6.2)", () => {
  it("renders the string verbatim in the top-right card and nothing for a blank one", () => {
    const html = render({ objective: "Defeat the elite wave" });
    expect(html).toMatch(
      /data-testid="hud-objective"><div class="hz-objective-head">Objective<\/div><ul><li>Defeat the elite wave<\/li>/,
    );
    expect(html.indexOf("hud-objective")).toBeGreaterThan(html.indexOf("hz-hud-top-right"));
    expect(render({ objective: "   " })).not.toContain("hud-objective");
  });
});

describe("H9/H10 boss bar (08 §6.6, R-12.7)", () => {
  const boss = (over: Partial<NonNullable<UiProjection["boss"]>> = {}) => ({
    handle: 1 as never,
    phase: 2,
    hp: 40,
    hpMax: 100,
    displayName: "",
    enraged: false,
    ...over,
  });

  it("labels the bar with the boss's name, falling back to the generic word", () => {
    expect(buildBossBarView(boss({ displayName: "Rootbeast" })).name).toBe("Rootbeast");
    expect(buildBossBarView(boss()).name).toBeNull();
    expect(render({ boss: boss({ displayName: "Rootbeast" }) })).toMatch(
      /data-testid="hud-boss-name">Rootbeast</,
    );
    expect(render({ boss: boss() })).toMatch(/data-testid="hud-boss-name">Boss</);
  });

  it("shows the Enraged tag only when the projection says so", () => {
    expect(render({ boss: boss({ enraged: true }) })).toContain('data-testid="hud-boss-enraged"');
    expect(render({ boss: boss({ enraged: false }) })).not.toContain("hud-boss-enraged");
    expect(render({ boss: boss() })).not.toContain("hud-boss-enraged");
  });

  it("draws no threshold notches: only the fill and the trailing ghost (08 §6.6)", () => {
    const html = render({ boss: boss() });
    const bar = html.slice(html.indexOf("hz-bar-boss"));
    const inner = bar.slice(0, bar.indexOf("</div></div>") + 12);
    expect(inner.match(/<div/g)).toHaveLength(2);
    expect(HUD_CSS).not.toMatch(/notch|threshold/i);
  });
});

describe("H13 status chips (08 §6.2 note)", () => {
  it("draws one chip per kind with ×n above one stack, and nothing for no chips", () => {
    const html = plain(
      renderToString(
        <StatusChipsView
          chips={[
            { kind: "Burn", stacks: 2 },
            { kind: "Slow", stacks: 1 },
          ]}
        />,
      ),
    );
    expect(html).toMatch(
      /data-testid="hud-status-Burn"[^>]*>.*data-icon="status_Burn".*<\/span>Burn ×2</,
    );
    expect(html).toMatch(/data-testid="hud-status-Slow"[^>]*>.*<\/span>Slow</);
    expect(renderToString(<StatusChipsView chips={[]} />)).toBe("");
  });
});

describe("H13 boon chips (R-19.14)", () => {
  it("R-19.14: draws each timed boon's effect and m:ss left, rounded up, named in its label", () => {
    const html = plain(
      renderToString(
        <BoonChipsView
          boons={[
            { id: "imp_fury", remainingS: 179.2 },
            { id: "imp_gale", remainingS: 5 },
          ]}
        />,
      ),
    );
    expect(html).toMatch(
      /data-testid="hud-boon-imp_fury"[^>]*aria-label="Gilded Fury: \+25% damage, 03:00"|aria-label="Gilded Fury: \+25% damage, 03:00"[^>]*data-testid="hud-boon-imp_fury"/,
    );
    expect(html).toContain('data-icon="ico_attr_damage"');
    expect(html).toMatch(/\+15% move, \+20% attack speed<span class="hz-boon-time">00:05<\/span>/);
    expect(renderToString(<BoonChipsView boons={[]} />)).toBe("");
  });
});

describe("HUD stylesheet", () => {
  it("names palette tokens only: no hex literal in the HUD sources", () => {
    const files = ["hud-css.ts", "hud.tsx", "ability-bar.tsx", "run-extras.tsx"];
    for (const f of files) {
      expect(readFileSync(`src/ui/hud/${f}`, "utf8"), f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it("gates bar motion, the ultimate shine and the banner behind reduced motion (UI v2 §7)", () => {
    const media = HUD_CSS.split("\n").find((l) => l.startsWith("@media (prefers-reduced-motion"));
    for (const sel of [
      ".hz-bar-fill",
      ".hz-bar-ghost",
      ".hz-event-banner",
      ".hz-slot-ult::after",
    ]) {
      expect(media).toContain(sel);
      expect(HUD_CSS).toContain(
        `.hz-root[data-reduce-motion="true"] ${sel.startsWith(".hz-slot") ? '.hz-ult[data-ready="true"] ' : ""}${sel}`,
      );
    }
  });
});

describe("settings applied to the HUD (08 §11.1, UI v2 §8, F9)", () => {
  it("hides the threat arrows and the low-health tint only when their settings are off (D-666)", () => {
    expect(render({}, { threatMarkers: false })).toContain('data-threat-markers="false"');
    expect(render({}, { lowHealthWarning: false })).toContain('data-low-health-warning="false"');
    expect(render({})).toContain('data-threat-markers="true"');
    expect(render({})).toContain('data-low-health-warning="true"');
    expect(HUD_CSS).toContain('.hz-root[data-threat-markers="false"] .hz-threats{display:none}');
    expect(HUD_CSS).toContain(
      '.hz-root[data-low-health-warning="false"] .hz-vignette-low{display:none}',
    );
  });

  it("marks the root high-contrast only while highContrastHud is on", () => {
    expect(render({}, { highContrastHud: true })).toContain('data-high-contrast="true"');
    expect(render({}, { highContrastHud: false })).toContain('data-high-contrast="false"');
    expect(render({})).toContain('data-high-contrast="false"');
    expect(HUD_CSS).toMatch(
      /\.hz-root\[data-high-contrast="true"\] \.hz-hud-glass,[^{]*\{background:var\(--hz-hud-card\);border-width:3px\}/,
    );
    expect(HUD_CSS).toMatch(
      /\.hz-root\[data-high-contrast="true"\] \.hz-wave-panel,[^{]*\{background:var\(--hz-cream\);border-width:3px\}/,
    );
    expect(HUD_CSS).toMatch(
      /\.hz-root\[data-high-contrast="true"\] \.hz-slot-sweep\{background:repeating-linear-gradient/,
    );
  });

  it("draws the HUD in the active locale, with its lang for the CJK font rule", () => {
    const zh = render({ objective: "x" }, { locale: "zh-Hant-TW" });
    expect(zh).toMatch(/class="hz-hud" lang="zh-Hant-TW"/);
    expect(zh).toContain('aria-label="生命"');
    expect(zh).not.toContain('aria-label="Health"');
    const en = render({});
    expect(en).toMatch(/lang="en-US"/);
    expect(en).toContain('aria-label="Health"');
  });

  it("has a zh-Hant-TW draft for every HUD key", () => {
    expect(missingKeys(HUD_CATALOG, "zh-Hant-TW")).toEqual([]);
  });
});

describe("HUD states (08 §6.11)", () => {
  const slot = (html: string, id: string): string =>
    new RegExp(`data-testid="${id}"[\\s\\S]*?data-cooling="(true|false)"`).exec(html)?.[1] ??
    "none";

  it("marks only a slot with time left to run as cooling (R-5.15, R-5.17)", () => {
    const row = (left: number) => [
      { slotIndex: 0, abilityId: "cinder_bolt", level: 1, cooldownLeft: left, cooldownMax: 1 },
    ];
    const cooling = render({
      activeAbilities: row(0.5),
      ultimate: ult({ ready: false, cooldownLeft: 30 }),
    });
    expect(cooling).toMatch(/data-cooling="true"[^>]*--hz-cooldown:50/);
    expect(slot(cooling, "hud-ultimate")).toBe("true");
    const ready = render({ activeAbilities: row(0), ultimate: ult() });
    expect(ready).not.toContain('data-cooling="true"');
    expect(slot(ready, "hud-ultimate")).toBe("false");
  });

  it("marks Flash cooling only with no charge left (R-3.16)", () => {
    const dash = (charges: number) => ({
      charges,
      chargesMax: 2,
      rechargeLeft: 1,
      rechargeMax: 2,
    });
    expect(slot(render({ dash: dash(0) }), "hud-dash")).toBe("true");
    expect(slot(render({ dash: dash(1) }), "hud-dash")).toBe("false");
  });

  it("veils and sweeps a cooling slot alone", () => {
    expect(HUD_CSS).toMatch(
      /\.hz-slot\[data-cooling="true"\] \.hz-slot-sweep\{background:conic-gradient\([^}]*78%[^}]*20%/,
    );
    expect(HUD_CSS).not.toMatch(/^\.hz-slot-sweep\{[^}]*background/m);
  });

  it("keeps the round banner between the corners only on a narrow HUD with no boss (R-1.22)", () => {
    expect(HUD_CSS).toMatch(
      /@container hz-hud \(960px <= width < 1243px\)\{\n\.hz-hud-top:not\(:has\(\.hz-boss\)\) \.hz-hud-top-centre\{position:absolute/,
    );
  });

  it("draws each key prompt on its own line over its slot, never inside it (R-33.11)", () => {
    const html = render({ dash: { charges: 1, chargesMax: 1, rechargeLeft: 0, rechargeMax: 2 } });
    for (const key of ["hud-ultimate-key", "hud-dash-key"]) {
      expect(html).toMatch(
        new RegExp(
          `<span class="hz-slot-prompt"><kbd[^>]*data-testid="${key}"[^>]*>[^<]*</kbd></span><div class="hz-slot `,
        ),
      );
    }
    expect(HUD_CSS).toMatch(/\.hz-ult,\.hz-flash\{[^}]*flex-direction:column[^}]*margin-top:-14px/);
    expect(HUD_CSS).toMatch(/\.hz-slot-prompt\{[^}]*height:14px;margin:0 -3px/);
    expect(HUD_CSS).not.toMatch(/\.hz-slot-key\{[^}]*position:absolute/);
  });

  it("gives kit controls a hover face and a focus ring, and the HUD no pointer (08 §10.7)", () => {
    expect(WINDOW_CSS).toContain(".hz-v2 .hz-icon-btn:hover:not(:disabled)");
    expect(WINDOW_CSS).toMatch(
      /:where\(\.hz-v2\) :where\([^)]*\[tabindex\]\):focus-visible\{outline:3px solid var\(--hz-focus\)/,
    );
    expect(HUD_CSS).toMatch(/\.hz-hud\{[^}]*pointer-events:none/);
    expect(HUD_CSS).not.toContain(":hover");
  });
});
