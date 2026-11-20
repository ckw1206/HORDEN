/**
 * `InputPrompt` and every site that shows a key or a button (R-33.11, R-33.9; `08` §10.4).
 * Each site is rendered under both methods: the keycap under keyboard-mouse, the glyph
 * under gamepad, in the family the pad's id picks. A site that still wrote its own key
 * name would fail here.
 */
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEARTWOOD_EFFECTS } from "@/sim/heartwoods";
import { treeByClass } from "@/content/skill-trees";
import { CHARACTER_DEFS } from "@/content/creatures";
import { META_UPGRADE_DEFS } from "@/content/meta";
import type { SettingsModel } from "@/core/contracts";
import { ACTION_BINDINGS, ACTION_IDS, classifyPad } from "@/services/input";
import { buildCreatureCards } from "@/ui/hub";
import { CampView } from "@/ui/hub";
import { buildLabView, UpgradeLaboratoryView } from "@/ui/hub/lab";
import { buildTreeView, SkillTreeView } from "@/ui/hub/tree";
import { buildResultsView, createResultsActions, ResultsScreenView } from "@/ui/overlays";
import { ControlsList } from "@/ui/settings";
import { RunUiRoot } from "@/ui/root";
import { TopBar } from "@/ui/shell";
import { BootScreenView, StartScreen } from "@/ui/start";
import { glyphId, Hint, hintActionIds, hintPlain, InputPrompt, promptStrings } from "@/ui/root/kit";
import {
  createRunUiStore,
  createSettingsStore,
  patchInput,
  resetInputStore,
  type InputStoreState,
} from "@/ui/store";
import {
  fakeBridge,
  GEAR_PROFILE_FIELDS,
  levelUpProjection,
  projection,
  summary,
} from "./fixtures";

afterEach(() => resetInputStore());

const SETTINGS: SettingsModel = {
  camSensitivity: 1,
  invertY: false,
  uiScale: 1,
  shakeIntensity: 1,
  bloom: true,
  damageNumbers: true,
  cameraDistance: 1,
  reducedMotion: false,
  difficulty: "Normal",
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
};

const KB: Partial<InputStoreState> = { method: "keyboard-mouse" };
const PAD: Partial<InputStoreState> = { method: "gamepad", detectedFamily: "letters" };

function runRoot(over: Parameters<typeof projection>[0]): string {
  const store = createRunUiStore({ projection: projection(over) });
  return renderToString(
    <RunUiRoot
      store={store}
      bridge={fakeBridge()}
      settings={{ store: createSettingsStore(SETTINGS), port: {} as never }}
    />,
  );
}

/** One site: a render function, the keycap text it shows, and the glyph it shows. */
interface Site {
  readonly name: string;
  readonly render: () => string;
  readonly keycap: RegExp;
  readonly glyph: string;
  /** The test id that carries the prompt, when the site gives it one. */
  readonly testId?: string;
}

const cards = buildCreatureCards(CHARACTER_DEFS, ["emberling"]);
const labProfile = {
  essenceBalance: 1000,
  ...GEAR_PROFILE_FIELDS,
  ownedCreatureIds: ["sproutling"],
  bestRunScore: 0,
  metaLevels: { vitality: 10, power: 0, agility: 0, precision: 0, recovery: 0 },
  statistics: {
    totalRuns: 0,
    totalKills: 0,
    bossesDefeated: 0,
    stagesCompleted: 0,
    creaturesUnlocked: 1,
    totalPlaytimeS: 0,
    bestSurvivalTimeS: 0,
    bestRunScore: 0,
    totalEssenceEarned: 0,
  },
};
const MAGE = treeByClass("mage")!;
const heartwoods = Object.fromEntries(HEARTWOOD_EFFECTS.map((e) => [e.id, e]));
const noop = (): void => undefined;

const SITES: readonly Site[] = [
  {
    name: "the ultimate keycap on the dock",
    render: () => runRoot({}),
    testId: "hud-ultimate-key",
    keycap: /data-testid="hud-ultimate-key"[^>]*>R</,
    glyph: "rt",
  },
  {
    name: "level-up card shortcut",
    render: () => runRoot(levelUpProjection({ rerolls: 1, banishes: 1 }) as never),
    keycap: />1<\/kbd>/,
    glyph: "letters-bottom",
  },
  {
    name: "level-up reroll",
    render: () => runRoot(levelUpProjection({ rerolls: 1, banishes: 1 }) as never),
    keycap: /data-testid="level-up-reroll"[\s\S]*?>R<\/kbd>/,
    glyph: "letters-left",
  },
  {
    name: "level-up banish",
    render: () => runRoot(levelUpProjection({ rerolls: 1, banishes: 1 }) as never),
    keycap: /data-testid="level-up-banish"[\s\S]*?>B<\/kbd>/,
    glyph: "letters-top",
  },
  {
    name: "level-up skip",
    render: () => runRoot(levelUpProjection({ rerolls: 1, banishes: 1 }) as never),
    keycap: /data-testid="level-up-skip"[\s\S]*?>Esc<\/kbd>/,
    glyph: "letters-right",
  },
  {
    name: "pause menu Resume",
    render: () => runRoot({ phase: "PAUSED" }),
    keycap: /data-testid="pause-resume"[\s\S]*?>Esc<\/kbd>/,
    glyph: "start",
  },
  {
    name: "results keep progress",
    render: () =>
      renderToString(
        <ResultsScreenView
          view={buildResultsView(summary)}
          actions={createResultsActions(fakeBridge())}
          persistence={{ guest: true, saving: false, kept: false }}
        />,
      ),
    keycap: /data-testid="results-keep"[\s\S]*?>K<\/kbd>/,
    glyph: "letters-top",
  },
  {
    name: "results retry",
    render: () =>
      renderToString(
        <ResultsScreenView
          view={buildResultsView(summary)}
          actions={createResultsActions(fakeBridge())}
          persistence={{ guest: true, saving: false, kept: false }}
        />,
      ),
    keycap: /data-testid="results-restart"[\s\S]*?>R<\/kbd>/,
    glyph: "letters-left",
  },
  {
    name: "results Camp",
    render: () =>
      renderToString(
        <ResultsScreenView
          view={buildResultsView(summary)}
          actions={createResultsActions(fakeBridge())}
          persistence={{ guest: true, saving: false, kept: false }}
        />,
      ),
    keycap: /data-testid="results-main-menu"[\s\S]*?>Esc<\/kbd>/,
    glyph: "letters-right",
  },
  {
    name: "hub tab keys",
    render: () =>
      renderToString(<TopBar active="camp" essenceBalance={0} goldBalance={0} onTab={noop} />),
    testId: "tab-key-prev",
    keycap: /data-testid="tab-key-prev"[^>]*>Q</,
    glyph: "lb",
  },
  {
    name: "hub tab key next",
    render: () =>
      renderToString(<TopBar active="camp" essenceBalance={0} goldBalance={0} onTab={noop} />),
    testId: "tab-key-next",
    keycap: /data-testid="tab-key-next"[^>]*>E</,
    glyph: "rb",
  },
  {
    name: "Camp roster hint",
    render: () =>
      renderToStaticMarkup(
        <CampView
          cards={cards}
          selectedId="emberling"
          mode="classic"
          difficulty="Normal"
          regions={["A", "B", "C"]}
          onSelect={noop}
          onMode={noop}
          onDifficulty={noop}
          onChallenge={noop}
          onBegin={noop}
        />,
      ),
    keycap: /hz-roster-hint[\s\S]*?←<\/kbd><kbd[^>]*>→<\/kbd>/,
    glyph: "dpad-left",
  },
  {
    name: "Camp Begin run",
    render: () =>
      renderToStaticMarkup(
        <CampView
          cards={cards}
          selectedId="emberling"
          mode="classic"
          difficulty="Normal"
          regions={["A", "B", "C"]}
          onSelect={noop}
          onMode={noop}
          onDifficulty={noop}
          onChallenge={noop}
          onBegin={noop}
        />,
      ),
    keycap: /data-testid="begin-run"[\s\S]*?>Enter<\/kbd>/,
    glyph: "letters-bottom",
  },
  {
    name: "Start Play",
    render: () => renderToStaticMarkup(<StartScreen onPlay={noop} />),
    keycap: /data-testid="start-play"[\s\S]*?>Enter<\/kbd>/,
    glyph: "letters-bottom",
  },
  {
    name: "Boot Retry",
    render: () =>
      renderToStaticMarkup(
        <BootScreenView status="failed" message="x" onRetry={noop} onBack={noop} />,
      ),
    keycap: /data-testid="boot-retry"[\s\S]*?>Enter<\/kbd>/,
    glyph: "letters-bottom",
  },
  {
    name: "Boot Back",
    render: () =>
      renderToStaticMarkup(
        <BootScreenView status="loading" message="" onRetry={noop} onBack={noop} />,
      ),
    keycap: /data-testid="boot-back"[\s\S]*?>Esc<\/kbd>/,
    glyph: "letters-right",
  },
  {
    name: "Laboratory primary row",
    render: () =>
      renderToStaticMarkup(
        <UpgradeLaboratoryView
          view={buildLabView(labProfile)}
          toast={null}
          refusal={null}
          pending={false}
          onBuy={noop}
        />,
      ),
    testId: "lab-enter-power",
    keycap: /data-testid="lab-enter-power"[^>]*>Enter</,
    glyph: "letters-bottom",
  },
  {
    name: "Skill tree allocate",
    render: () =>
      renderToStaticMarkup(
        <SkillTreeView
          view={buildTreeView({
            tree: MAGE,
            allocated: {},
            spent: 0,
            essenceBalance: 1000,
            selectedId: "mage_pyreheart_t1",
            heartwoods,
          })}
          focusId="mage_pyreheart_t1"
          confirmingRespec={false}
          notice={null}
          onSelect={noop}
          onClass={noop}
          onAllocate={noop}
          onLane={noop}
          onRespecAsk={noop}
          onRespecCancel={noop}
          onRespecConfirm={noop}
        />,
      ),
    keycap: /data-testid="tree-allocate"[\s\S]*?>Enter<\/kbd>/,
    glyph: "letters-left",
  },
  {
    name: "Settings controls list, pad column",
    render: () => renderToStaticMarkup(<ControlsList />),
    keycap: /data-testid="control-ultimate"[\s\S]*?>R<\/kbd>/,
    glyph: "rt",
  },
];

describe("R-33.11 every key site switches live with the active method", () => {
  it.each(SITES)(
    "R-33.11: $name draws a keycap for keyboard-mouse and a glyph for gamepad",
    (site) => {
      patchInput(KB);
      const keys = site.render();
      expect(keys).toMatch(site.keycap);
      if (site.name !== "Settings controls list, pad column") {
        expect(keys).toContain('data-prompt="keyboard-mouse"');
      }

      patchInput(PAD);
      const pad = site.render();
      expect(pad).toContain(`data-glyph="${site.glyph}"`);
      expect(pad).toContain('data-prompt="gamepad"');
      if (site.name !== "Settings controls list, pad column") {
        expect(pad).not.toMatch(site.keycap);
      }

      patchInput(KB);
      expect(site.render()).toMatch(site.keycap); // and back, with no residue
    },
  );

  it("R-33.11: the Controls list shows both columns whatever the method", () => {
    for (const method of ["keyboard-mouse", "gamepad"] as const) {
      patchInput({ method });
      const html = renderToStaticMarkup(<ControlsList />);
      expect(html).toContain("Keyboard and mouse");
      expect(html).toContain("Controller");
      expect(html).toContain('data-testid="control-jump-pad"');
      expect(html).toContain('data-glyph="letters-bottom"');
      expect(html).toContain(">Space<");
    }
  });

  it("R-33.11: the level-up pad glyph on an unfocused card is hidden by the stylesheet, so one card reads as focused", () => {
    patchInput(PAD);
    const html = runRoot(levelUpProjection({}) as never);
    expect(html).toContain('data-focused="false"');
    expect(html).toContain('.hz-card[data-focused="false"] .hz-card-head>.hz-glyph{display:none}');
  });

  it("R-33.11: the dock and hub roots carry the active method for the cursor and the focus ring", () => {
    patchInput(PAD);
    expect(runRoot({})).toContain('data-input-method="gamepad"');
    patchInput(KB);
    expect(runRoot({})).toContain('data-input-method="keyboard-mouse"');
  });
});

describe("R-33.9 families follow the pad", () => {
  const FIRST_CARD = /data-testid="level-up-card-0"[\s\S]*?data-glyph="([a-z-]+)"/;
  const cardGlyph = (): string => FIRST_CARD.exec(runRoot(levelUpProjection({}) as never))![1]!;

  it("R-33.9: Sony-vendor pads draw plain dots, Nintendo swapped letters, Microsoft and unknown letters", () => {
    const family = (id: string) => classifyPad(id).family;
    patchInput({ method: "gamepad", detectedFamily: family("054c-09cc-Wireless Controller") });
    expect(cardGlyph()).toBe("plain-bottom");
    patchInput({ detectedFamily: family("57e-2009-Pro Controller") });
    expect(cardGlyph()).toBe("swapped-bottom");
    patchInput({ detectedFamily: family("Xbox 360 Controller (XInput STANDARD GAMEPAD)") });
    expect(cardGlyph()).toBe("letters-bottom");
    patchInput({ detectedFamily: family("junk") });
    expect(cardGlyph()).toBe("letters-bottom");
  });

  it("R-33.9: a chosen glyph style wins over the detected family, and Auto follows it again", () => {
    patchInput({ method: "gamepad", detectedFamily: "plain", glyphStyle: "letters" });
    expect(cardGlyph()).toBe("letters-bottom");
    patchInput({ glyphStyle: "swapped" });
    expect(cardGlyph()).toBe("swapped-bottom");
    patchInput({ glyphStyle: "auto" });
    expect(cardGlyph()).toBe("plain-bottom");
  });

  it("R-33.9: the face glyphs differ by position in every family, not by colour", () => {
    for (const family of ["letters", "swapped", "plain"] as const) {
      const ids = [0, 1, 2, 3].map((i) => glyphId(family, i));
      expect(new Set(ids).size).toBe(4);
    }
    expect(glyphId("letters", 99)).toBeNull();
  });
});

describe("R-33.11 InputPrompt behaviour", () => {
  const prompt = (props: Parameters<typeof InputPrompt>[0]): string =>
    renderToStaticMarkup(<InputPrompt {...props} />);

  it("R-33.11: every action draws something under both methods", () => {
    for (const action of ACTION_IDS) {
      patchInput(KB);
      expect(prompt({ action }), action).toMatch(/<kbd/);
      patchInput(PAD);
      expect(prompt({ action }), action).toContain("data-glyph=");
    }
  });

  it("R-33.11: a remapped action shows the remapped button and key", () => {
    patchInput({
      method: "gamepad",
      bindings: {
        ...ACTION_BINDINGS,
        dash: { keyboard: ["KeyF"], pad: [4] },
      },
    });
    expect(prompt({ action: "dash" })).toContain('data-glyph="lb"');
    patchInput(KB);
    expect(prompt({ action: "dash" })).toContain(">F</kbd>");
  });

  it("R-33.11: an unbound action draws a dash whose accessible name says not bound", () => {
    patchInput({
      method: "gamepad",
      bindings: { ...ACTION_BINDINGS, dash: { keyboard: [], pad: [] } },
    });
    const html = prompt({ action: "dash" });
    expect(html).toContain("—");
    expect(html).toContain("not bound");
    patchInput({ locale: "zh-Hant-TW" });
    expect(prompt({ action: "dash" })).toContain(promptStrings("zh-Hant-TW").notBound);
  });

  it("R-33.11: a glyph is aria-hidden and its name is spoken, in the locale", () => {
    patchInput(PAD);
    const html = prompt({ action: "ultimate" });
    expect(html).toContain('<svg viewBox="0 0 32 32" aria-hidden="true"');
    expect(html).toContain("right trigger");
    patchInput({ locale: "zh-Hant-TW" });
    expect(prompt({ action: "ultimate" })).toContain("右扳機");
    expect(prompt({ action: "ultimate", hidden: true })).not.toContain("右扳機");
  });

  it("R-33.11: the glyph follows the high-contrast style through currentColor and the UI scale through em sizing", async () => {
    const css = (await import("@/ui/root/kit")).WINDOW_CSS;
    expect(css).toMatch(/\.hz-glyph\{[^}]*width:calc\(var\(--hz-fs-11\)/);
    expect(css).toMatch(/\[data-high-contrast="true"\] \.hz-glyph\{/);
    const sprite = (await import("node:fs")).readFileSync("public/assets/input/glyphs.svg", "utf8");
    expect(sprite).toContain('stroke="currentColor"');
    expect(sprite).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });

  it("R-33.11: a card shortcut shows only for the first nine positions", () => {
    patchInput(KB);
    expect(prompt({ action: "cardPick", index: 2 })).toContain(">3</kbd>");
    expect(prompt({ action: "cardPick", index: 9 })).toBe("");
  });
});

describe("R-33.11 hints in strings", () => {
  const text = "{key:rosterPrev}{key:rosterNext} to switch";

  it("R-33.11: tokens render prompts in order around the words, for both methods", () => {
    patchInput(KB);
    expect(renderToStaticMarkup(<Hint text={text} />)).toMatch(
      /←<\/kbd><kbd[^>]*>→<\/kbd> to switch/,
    );
    patchInput(PAD);
    const html = renderToStaticMarkup(<Hint text={text} />);
    expect(html).toContain('data-glyph="dpad-left"');
    expect(html.indexOf("dpad-left")).toBeLessThan(html.indexOf("dpad-right"));
    expect(html).toContain("to switch");
  });

  it("R-33.11: a plain-text form of a hint reads the keyboard labels, for an attribute", () => {
    expect(hintPlain("arrows · {key:confirm} selects")).toBe("arrows · Enter selects");
    expect(hintActionIds("{key:confirm} and {key:back}")).toEqual(["confirm", "back"]);
  });

  it("R-33.11: every {key:…} token in every catalog names a real action, in both locales", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry)) files.push(path);
      }
    };
    walk("src/ui");
    const used: string[] = [];
    for (const file of files) {
      for (const id of hintActionIds(readFileSync(file, "utf8"))) used.push(`${file}:${id}`);
    }
    expect(used.length).toBeGreaterThanOrEqual(3);
    const unknown = used.filter(
      (u) => !(ACTION_IDS as readonly string[]).includes(u.split(":").pop()!),
    );
    expect(unknown).toEqual([]);
  });
});

void [vi, META_UPGRADE_DEFS];

describe("R-33.2 pad status in the UI", () => {
  it("R-33.2: the pause menu says a controller went away only after the active pad was lost", () => {
    patchInput(PAD);
    expect(runRoot({ phase: "PAUSED" })).not.toContain("pause-pad-lost");
    patchInput({ ...PAD, padLost: true });
    const html = runRoot({ phase: "PAUSED" });
    expect(html).toContain('data-testid="pause-pad-lost"');
    expect(html).toContain("Controller disconnected. Reconnect it");
    patchInput({ method: "keyboard-mouse", padLost: false });
    expect(runRoot({ phase: "PAUSED" })).not.toContain("pause-pad-lost");
  });

  it("R-33.2: the Controls list tells a player how to connect, names the active pad, and lists an unsupported one", () => {
    expect(renderToStaticMarkup(<ControlsList />)).toContain("Press any button on a controller");
    patchInput({ padName: "Wireless Controller", padConnected: true });
    expect(renderToStaticMarkup(<ControlsList />)).toContain("Controller: Wireless Controller");
    patchInput({ padName: null, padConnected: false, padUnsupported: true });
    expect(renderToStaticMarkup(<ControlsList />)).toContain("layout is not supported");
  });
});
