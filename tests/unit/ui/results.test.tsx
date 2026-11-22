/**
 * Results screen (`08` §8.3, §8.4, §8.5, §2.5.5). Rules: R-1.11 (outcome vocabulary),
 * R-1.13 (score), R-1.15 (run time), R-9.6 (level), R-15.4 (Essence earned and its split).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RunResultSummary } from "@/core/contracts";
import {
  buildResultsView,
  ConnectedResults,
  createResultsActions,
  finishedReveal,
  initialReveal,
  nextReveal,
  overlayStrings,
  revealDelayMs,
  revealEssenceTotal,
  RESULTS_EXTRA_STRINGS,
  ResultsScreenView,
  type ResultsPersistence,
  type RevealState,
} from "@/ui/overlays";
import { resultsStrings } from "@/ui/overlays/results/results-strings";
import {
  handleResultsKey,
  handleResultsPad,
  type ResultsKeyEvent,
} from "@/ui/overlays/results/results-actions";
import { buildResultsKeyContext } from "@/ui/overlays/results/results-screen";
import { PAD_BUTTON } from "@/services/input";
import type { BuildPick } from "@/ui/store";
import { createRunUiStore, RunUiProvider } from "@/ui/store";
import { byTestId, fakeBridge, plain, projection, summary } from "./fixtures";

const rootHtml = (store: ReturnType<typeof createRunUiStore>, reduceMotion = true) =>
  plain(
    renderToString(
      <RunUiProvider store={store} bridge={fakeBridge()}>
        <ConnectedResults reduceMotion={reduceMotion} />
      </RunUiProvider>,
    ),
  );

const GUEST: ResultsPersistence = { guest: true, saving: false, kept: false };

function screen(
  over: Partial<RunResultSummary> = {},
  opts: {
    reveal?: RevealState;
    persistence?: ResultsPersistence;
    keepRequested?: boolean;
    bridge?: ReturnType<typeof fakeBridge>;
  } = {},
) {
  const view = buildResultsView({ ...summary, ...over });
  const bridge = opts.bridge ?? fakeBridge();
  const props = {
    view,
    actions: createResultsActions(bridge),
    ...(opts.reveal ? { reveal: opts.reveal } : {}),
    ...(opts.persistence ? { persistence: opts.persistence } : {}),
    ...(opts.keepRequested ? { keepRequested: true } : {}),
  };
  return { props, bridge, html: plain(renderToString(<ResultsScreenView {...props} />)), view };
}

const SUMMARY_FULL: RunResultSummary = {
  ...summary,
  mode: "survival",
  outcome: "victory",
  regionsCleared: 3,
  bossesDefeated: 2,
  damageDealt: 1234,
  damageTaken: 321,
  score: 4567,
  totalKills: 150,
  killsByTier: { ...summary.killsByTier, basic: 140, guardian: 2, finalboss: 1, elite: 7 },
  unlocksEarned: ["aquafin"],
};

describe("results visibility (08 §8.3)", () => {
  it("opens on RUN_RESULTS with every summary field", () => {
    const html = rootHtml(
      createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }), result: SUMMARY_FULL }),
    );
    expect(html).toContain('data-testid="results-screen"');
    for (const text of [
      "Region Cleared",
      "Survival",
      "Survival time",
      "02:05",
      "Regions cleared",
      ">Bosses<",
      "Damage dealt",
      ">1,234<",
      "Damage taken",
      ">321<",
      "Score",
      ">4,567<",
      "Final boss",
      "Guardian",
      "Seed",
      "Content version",
      "fixture",
      "Wren", // the unlocked creature shows its class's hero name (R-20.1)
      "Retry",
      "Camp",
    ]) {
      expect(html, text).toContain(text);
    }
  });

  it("stays closed in every other phase, even with a summary held", () => {
    for (const phase of ["RUN_ACTIVE", "LEVEL_UP", "PAUSED", "BOOTSTRAP"] as const) {
      const html = rootHtml(
        createRunUiStore({ projection: projection({ phase }), result: summary }),
      );
      expect(html, phase).not.toContain("results-screen");
    }
  });

  it("opens with the exit actions and no figures when no summary has arrived", () => {
    const html = rootHtml(createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }) }));
    expect(html).toContain("results-screen");
    expect(html).toContain("Run ended");
    expect(html).toContain("results-restart");
    expect(html).toContain("results-main-menu");
    expect(html).not.toContain("results-stats");
    expect(html).not.toContain("results-essence-section");
  });

  it("shows the score in Survival only, never beside a Classic run (R-1.13)", () => {
    const ids = (mode: "classic" | "survival") => {
      const v = buildResultsView({ ...summary, mode, score: 99 });
      return [...v.cells, ...v.details].map((r) => r.id);
    };
    expect(ids("survival")).toContain("score");
    expect(ids("survival")).toContain("survival-time");
    expect(ids("classic")).not.toContain("score");
    expect(ids("classic")).not.toContain("survival-time");
  });

  it("This run holds six stat cells in both modes (UI v2 §5.7)", () => {
    for (const mode of ["classic", "survival"] as const) {
      const cells = buildResultsView({ ...summary, mode }).cells.map((c) => c.id);
      expect(cells).toHaveLength(6);
      expect(cells).toEqual(
        expect.arrayContaining(["run-time", "level", "kills", "regions", "bosses"]),
      );
    }
  });
});

describe("headline and rows (08 §8.4 step 1)", () => {
  it("maps each outcome to its headline and labels an abandoned run", () => {
    const outcomes = ["victory", "failure", "abandoned"] as const;
    const headlines = outcomes.map((outcome) => buildResultsView({ ...summary, outcome }).headline);
    expect(headlines).toEqual(["Region Cleared", "Defeated", "Run Abandoned"]);
    expect(new Set(headlines).size).toBe(3);
    expect(overlayStrings("en-US").outcomeAbandoned).toBe("Run Abandoned");
    expect(buildResultsView({ ...summary, outcome: "abandoned" }).abandoned).toBe(true);
    expect(buildResultsView({ ...summary, outcome: "failure" }).abandoned).toBe(false);
  });

  it("an abandoned result and a dead result render differently (R-1.11)", () => {
    const dead = screen({ outcome: "failure" });
    const left = screen({ outcome: "abandoned" });
    expect(dead.html).not.toBe(left.html);
    expect(dead.html).toContain('data-outcome="failure"');
    expect(left.html).toContain('data-outcome="abandoned"');
    expect(dead.html).toContain("Defeated");
    expect(left.html).toContain("Run Abandoned");
    expect(dead.view.subline).not.toBe(left.view.subline);
    expect(left.html).not.toContain("Defeated");
    expect(dead.html).not.toContain("Run Abandoned");
  });

  it("shows the summary fields as given and computes nothing", () => {
    const rows = Object.fromEntries(
      [
        ...buildResultsView({ ...summary, mode: "survival", totalKills: 12 }).cells,
        ...buildResultsView({ ...summary, mode: "survival", totalKills: 12 }).details,
      ].map((r) => [r.id, r.value]),
    );
    expect(rows).toMatchObject({
      mode: "Survival",
      "run-time": "02:05",
      "survival-time": "02:05",
      level: "7",
      regions: "1",
      kills: "12",
      bosses: "0",
    });
  });

  it("prints a real kill count, zero included, and never a negative one (08 §8.3)", () => {
    const killsOf = (totalKills: number): string | undefined =>
      buildResultsView({ ...summary, totalKills }).cells.find((row) => row.id === "kills")?.value;
    expect(killsOf(143)).toBe("143");
    expect(killsOf(0)).toBe("0");
    for (const negative of [-1, -50, Number.NEGATIVE_INFINITY]) {
      expect(killsOf(negative), `totalKills ${negative}`).toBe("—");
    }
    const { html } = screen({ totalKills: -1, damageDealt: -1 });
    expect(html).not.toContain(">-1<");
    expect(html).toContain(">—<");
  });

  it("lists all nine tiers in the kills table", () => {
    const view = buildResultsView(SUMMARY_FULL);
    expect(view.kills).toHaveLength(9);
    expect(view.kills.find((r) => r.id === "kills-basic")?.value).toBe("140");
    expect(view.kills.find((r) => r.id === "kills-finalboss")?.value).toBe("1");
  });
});

describe("Essence split (R-15.4, 08 §8.3)", () => {
  it("the breakdown rows sum to the total earned", () => {
    const view = buildResultsView(summary);
    const sum = view.essenceRows.reduce((acc, row) => acc + Number(row.value), 0);
    expect(sum).toBe(summary.essenceEarned);
    expect(view.essenceTotal).toBe(String(summary.essenceEarned));
  });

  it("R-15.4: a fractional total shows floor(essenceEarned), the amount the settle adds", () => {
    expect(buildResultsView({ ...summary, essenceEarned: 742.7 }).essenceTotal).toBe("742");
  });

  it("R-15.4: rows keep their true amounts with at most one decimal; the reveal ends at the settled total and never passes it", () => {
    const fractional: RunResultSummary = {
      ...summary,
      essenceBySource: {
        kill: 700.04,
        elite: 0,
        boss: 0,
        regionClear: 0,
        skip: 0,
        xpCap: 42.56,
        runComplete: 0,
        survivalScore: 0,
        roundEvent: 0,
      },
      essenceEarned: 742.6,
    };
    const view = buildResultsView(fractional);
    expect(view.essenceRows.map((r) => r.value)).toEqual(["700", "42.6"]);
    expect(view.essenceTotal).toBe("742");
    const total = (tick: number) =>
      plain(
        renderToString(
          <ResultsScreenView
            view={view}
            actions={createResultsActions(fakeBridge())}
            reveal={{ stage: 2, tick }}
          />,
        ),
      ).match(/results-essence-total">([\d.,]+)</)?.[1];
    expect([0, 1, 2].map(total)).toEqual(["0", "700", "742"]);
    // The rows sum to 742.6; the running total stops at the settled 742, never 742.6 or 743.
    expect(revealEssenceTotal(view, 2)).toBe("742");
    expect(revealEssenceTotal({ ...view, essenceSettled: 741 }, 2)).toBe("741");
  });

  it("shows every one of the nine sources that earned something, with its label", () => {
    const nine: RunResultSummary = {
      ...summary,
      essenceBySource: {
        kill: 1,
        elite: 2,
        boss: 3,
        regionClear: 4,
        skip: 5,
        xpCap: 6,
        runComplete: 7,
        survivalScore: 8,
        roundEvent: 9,
      },
      essenceEarned: 45,
    };
    const view = buildResultsView(nine);
    expect(view.essenceRows.map((r) => r.label)).toEqual([
      "Kills",
      "Elites",
      "Bosses",
      "Regions cleared",
      "Level-up skips",
      "Extra XP",
      "Run completion",
      "Survival score",
      "Round events",
    ]);
    expect(view.essenceRows.reduce((a, r) => a + Number(r.value), 0)).toBe(45);
  });

  it("a run that earned nothing says so and totals zero", () => {
    const zero = {
      kill: 0,
      elite: 0,
      boss: 0,
      regionClear: 0,
      skip: 0,
      xpCap: 0,
      runComplete: 0,
      survivalScore: 0,
      roundEvent: 0,
    };
    const { html } = screen({ essenceBySource: zero, essenceEarned: 0 });
    expect(html).toContain("results-essence-none");
    expect(plain(html)).toContain('data-testid="results-essence-total">0<');
  });
});

describe("reveal sequence (08 §8.4, §12)", () => {
  const rows = buildResultsView(summary).essenceRows.length;

  it("reduced motion opens finished: totals and actions show instantly", () => {
    expect(initialReveal(true, rows)).toEqual(finishedReveal(rows));
    const html = rootHtml(
      createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }), result: SUMMARY_FULL }),
      true,
    );
    expect(html).toContain('data-stage="4"');
    expect(html).toContain(`results-essence-total">${SUMMARY_FULL.essenceEarned}<`);
    expect(html).toContain("results-unlocks");
  });

  it("without reduced motion it opens at the headline, with the exit buttons already live", () => {
    expect(initialReveal(false, rows)).toEqual({ stage: 0, tick: 0 });
    const html = rootHtml(
      createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }), result: SUMMARY_FULL }),
      false,
    );
    expect(html).toContain('data-stage="0"');
    expect(html).not.toContain("results-stats");
    expect(html).not.toContain("results-essence-total");
    expect(html).toContain("results-restart");
    expect(html).toContain("results-main-menu");
  });

  it("steps through headline, stats, ticking Essence, unlocks, actions and then stops", () => {
    const n = 3;
    let state: RevealState = { stage: 0, tick: 0 };
    const seen: string[] = [];
    for (let i = 0; i < 20 && revealDelayMs(state, n) !== null; i += 1) {
      seen.push(`${state.stage}:${state.tick}`);
      state = nextReveal(state, n);
    }
    expect(seen).toEqual(["0:0", "1:0", "2:0", "2:1", "2:2", "2:3"].concat(["3:3"]));
    expect(state).toEqual(finishedReveal(n));
    expect(nextReveal(state, n)).toEqual(state);
  });

  it("ticks the Essence rows in and shows a partial total until they are all in", () => {
    const withRows = { ...summary, essenceBySource: { ...summary.essenceBySource } };
    const view = buildResultsView(withRows);
    const total = (tick: number) =>
      plain(
        renderToString(
          <ResultsScreenView
            view={view}
            actions={createResultsActions(fakeBridge())}
            reveal={{ stage: 2, tick }}
          />,
        ),
      ).match(/results-essence-total">(\d+)</)?.[1];
    expect(total(0)).toBe("0");
    expect(total(1)).toBe(view.essenceRows[0]?.value);
    expect(total(view.essenceRows.length)).toBe(String(summary.essenceEarned));
  });
});

describe("actions (08 §8.4 step 5, §8.5)", () => {
  it("Retry calls bridge.restartRun once, even on a held Enter", () => {
    const { props, bridge } = screen();
    const tree = ResultsScreenView(props);
    const [button] = byTestId(tree, "results-restart");
    (button?.props["onClick"] as () => void)();
    props.actions.restart();
    props.actions.restart();
    expect(bridge.restartRun).toHaveBeenCalledTimes(1);
    expect(bridge.quitToMenu).not.toHaveBeenCalled();
  });

  it("Camp (formerly Main Menu) calls bridge.quitToMenu once and keeps nothing", () => {
    const { props, bridge, html } = screen();
    expect(html).toContain("Camp");
    expect(html).not.toContain("Main Menu");
    const [button] = byTestId(ResultsScreenView(props), "results-main-menu");
    (button?.props["onClick"] as () => void)();
    props.actions.mainMenu();
    expect(bridge.quitToMenu).toHaveBeenCalledTimes(1);
    expect(bridge.keepProgress).not.toHaveBeenCalled();
  });

  it("a fresh results screen can restart again", () => {
    const bridge = fakeBridge();
    createResultsActions(bridge).restart();
    createResultsActions(bridge).restart();
    expect(bridge.restartRun).toHaveBeenCalledTimes(2);
  });
});

describe("guest path (08 §2.5.5, §8.4)", () => {
  it("offers Keep progress? and calls the bridge exactly once", () => {
    const { props, bridge, html } = screen({}, { persistence: GUEST });
    expect(html).toContain("Keep progress?");
    const [button] = byTestId(ResultsScreenView(props), "results-keep");
    (button?.props["onClick"] as () => void)();
    props.actions.keepProgress();
    props.actions.keepProgress();
    expect(bridge.keepProgress).toHaveBeenCalledTimes(1);
  });

  it("never offers Keep progress? on the profile path", () => {
    const { html } = screen();
    expect(html).not.toContain("results-keep");
    expect(html).not.toContain("Keep progress?");
  });

  it("shows the C3 and C4 notices beside the actions, and no Saving chip", () => {
    const { html } = screen({ unlocksEarned: ["aquafin"] }, { persistence: GUEST });
    expect(html).toContain("Your character&#x27;s rank was kept on this device.");
    expect(html).toContain(
      "Unlocks and Essence from this run are kept only if you choose Keep progress.",
    );
    expect(html).not.toContain("Saving…");
    expect(html).not.toContain("results-saving");
    expect(html).toContain("Earned, not kept yet");
    // UI v3 §5.8: the unkept unlock card is dashed; once kept it is not.
    expect(html).toContain('data-state="unkept">');
    const kept = screen(
      { unlocksEarned: ["aquafin"] },
      { persistence: { guest: true, saving: false, kept: true } },
    ).html;
    expect(kept).not.toContain('data-state="unkept">');
  });

  it("the profile path shows neither notice", () => {
    const { html } = screen();
    expect(html).not.toContain("results-rank-kept");
    expect(html).not.toContain("results-unbanked");
  });

  it("once requested the button is disabled and a Saving chip shows only while in flight", () => {
    const requested = screen({}, { persistence: GUEST, keepRequested: true });
    expect(requested.html).toContain("Saving…");
    const [button] = byTestId(ResultsScreenView(requested.props), "results-keep");
    expect(button?.props["disabled"]).toBe(true);
    expect(button?.props["onClick"]).toBeUndefined();

    const kept = screen(
      { unlocksEarned: ["aquafin"] },
      { persistence: { ...GUEST, kept: true }, keepRequested: true },
    );
    expect(kept.html).not.toContain("Saving…");
    expect(kept.html).toContain(RESULTS_EXTRA_STRINGS.kept);
    expect(kept.html).not.toContain("results-unbanked");
    expect(kept.html).not.toContain('results-keep"');
  });

  it("the stress scene says nothing was saved, offers no Keep progress? and never claims the rank was kept (D-557)", () => {
    const { html } = screen({}, { persistence: { ...GUEST, stressScene: true } });
    expect(html).toContain("results-modified");
    expect(html).toContain("Stress scene: no progress from this run was saved.");
    expect(html).not.toContain("results-keep");
    expect(html).not.toContain("results-rank-kept");
    expect(html).not.toContain("results-unbanked");
    expect(html).not.toContain("kept on this device");
    expect(resultsStrings("zh-Hant-TW").stressSceneNotice).not.toBe(
      resultsStrings("en-US").stressSceneNotice,
    );
  });

  it("the key and pad context offers Keep progress only outside the stress scene (D-557)", () => {
    const keep = (persistence: ResultsPersistence, how: "key" | "pad") => {
      const bridge = fakeBridge();
      const ctx = buildResultsKeyContext(
        persistence,
        false,
        true,
        createResultsActions(bridge),
        () => {},
      );
      if (how === "pad") handleResultsPad(PAD_BUTTON.TOP, ctx);
      else
        handleResultsKey(
          {
            key: "k",
            code: "KeyK",
            repeat: false,
            ctrlKey: false,
            altKey: false,
            metaKey: false,
            onButton: false,
            preventDefault() {},
          },
          ctx,
        );
      return bridge.keepProgress;
    };
    for (const how of ["key", "pad"] as const) {
      expect(keep({ ...GUEST, stressScene: true }, how)).not.toHaveBeenCalled();
      expect(keep({ ...GUEST, stressScene: false }, how)).toHaveBeenCalledTimes(1);
    }
  });

  it("Keep progress? is the one primary on the guest path; Retry is on the profile path", () => {
    const variant = (html: string, id: string) =>
      new RegExp(`data-variant="(\\w+)"[^>]*data-testid="${id}"`).exec(html)?.[1];
    const guest = screen({}, { persistence: GUEST }).html;
    expect(variant(guest, "results-keep")).toBe("primary");
    expect(variant(guest, "results-restart")).toBe("secondary");
    expect(variant(screen().html, "results-restart")).toBe("primary");
  });

  it("the exits stay live whether or not Keep progress? is pressed", () => {
    const { props, bridge } = screen({}, { persistence: GUEST });
    props.actions.restart();
    props.actions.mainMenu();
    expect(bridge.restartRun).toHaveBeenCalledTimes(1);
    expect(bridge.quitToMenu).toHaveBeenCalledTimes(1);
    expect(bridge.keepProgress).not.toHaveBeenCalled();
  });
});

describe("profile path settle chip (08 §8.4)", () => {
  it("shows Saving… only while a settle write is in flight", () => {
    const flight = screen({}, { persistence: { guest: false, saving: true, kept: false } });
    expect(flight.html).toContain("Saving…");
    expect(screen().html).not.toContain("Saving…");
  });

  it("shows the committed balance once it arrived, on the profile path and after a guest conversion", () => {
    const kept = screen(
      {},
      { persistence: { guest: false, saving: false, kept: true, balance: 1344 } },
    );
    expect(kept.html).toContain("Progress kept · balance ◆ 1,344");
    const converted = screen(
      {},
      { persistence: { guest: true, saving: false, kept: true, balance: 77 } },
    );
    expect(converted.html).toContain("results-balance");
    expect(converted.html).toContain("Progress kept · balance ◆ 77");
    expect(screen().html).not.toContain("results-balance");
    const savingGuest = screen({}, { persistence: { guest: true, saving: true, kept: false } });
    expect(savingGuest.html).not.toContain("results-balance");
  });
});

describe("Essence ledger collapse (R-15.4, UI v2 §5.7)", () => {
  it("lists the non-zero sources in ledger order and folds the zero ones into one line", () => {
    const view = buildResultsView({
      ...summary,
      essenceBySource: {
        kill: 42,
        elite: 12,
        boss: 30,
        regionClear: 20,
        skip: 0,
        xpCap: 0,
        runComplete: 0,
        survivalScore: 0,
        roundEvent: 0,
      },
      essenceEarned: 104,
    });
    expect(view.essenceRows.map((r) => r.id)).toEqual([
      "essence-kill",
      "essence-elite",
      "essence-boss",
      "essence-regionClear",
    ]);
    expect(view.essenceZeroCount).toBe(5);
    const html = plain(
      renderToString(
        <ResultsScreenView view={view} actions={createResultsActions(fakeBridge())} />,
      ),
    );
    expect(html).toContain("5 sources at zero");
  });
});

describe("F5 recap (UI v2 §5.7)", () => {
  const pick = (id: string) => ({
    upgradeDefId: id as BuildPick["upgradeDefId"],
    category: "Passive" as const,
    newLevel: 1,
  });
  const copy = (id: string) =>
    ({ a: "Cinder Bolt", b: "Flame Nova", c: "tempered force" })[id] === undefined
      ? undefined
      : {
          name:
            ({ a: "Cinder Bolt", b: "Flame Nova", c: "tempered force" } as Record<string, string>)[
              id
            ] ?? "",
          description: "",
          category: "Passive" as const,
          ability: null,
          replaces: [],
        };

  it("marks the picks in order and folds those past five into +N", () => {
    const picks = ["a", "b", "c", "a", "b", "c", "a"].map(pick);
    const view = buildResultsView(summary, picks, copy);
    expect(view.recap.map((p) => p.mark)).toEqual(["CB", "FN", "TF", "CB", "FN"]);
    expect(view.recapMore).toBe(2);
    expect(view.recap[0]?.name).toBe("Cinder Bolt");
  });

  it("an empty build says so", () => {
    const html = plain(
      renderToString(
        <ResultsScreenView
          view={buildResultsView(summary)}
          actions={createResultsActions(fakeBridge())}
        />,
      ),
    );
    expect(html).toContain("No picks this run");
  });
});

describe("keys (UI v2 §6, 08 §10.2)", () => {
  const codeFor = (key: string): string =>
    key === " " ? "Space" : key.length === 1 ? `Key${key.toUpperCase()}` : key;
  const ev = (key: string, over: Partial<ResultsKeyEvent> = {}) => {
    let prevented = false;
    const e: ResultsKeyEvent = {
      key,
      code: codeFor(key),
      repeat: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      onButton: false,
      preventDefault: () => {
        prevented = true;
      },
      ...over,
    };
    return { e, prevented: () => prevented };
  };
  function ctx(finished: boolean, canKeep = false) {
    const bridge = fakeBridge();
    let skipped = 0;
    return {
      bridge,
      skipped: () => skipped,
      ctx: {
        finished,
        canKeep,
        actions: createResultsActions(bridge),
        skip: () => {
          skipped += 1;
        },
      },
    };
  }

  it("while revealing, any key only advances; R never retries (advancing never activates)", () => {
    const c = ctx(false, true);
    for (const key of ["r", "k", "Escape", "x"]) handleResultsKey(ev(key).e, c.ctx);
    expect(c.skipped()).toBe(4);
    expect(c.bridge.restartRun).not.toHaveBeenCalled();
    expect(c.bridge.keepProgress).not.toHaveBeenCalled();
    expect(c.bridge.quitToMenu).not.toHaveBeenCalled();
  });

  it("while revealing, Enter on a focused button stays that button's activation", () => {
    const c = ctx(false);
    expect(handleResultsKey(ev("Enter", { onButton: true }).e, c.ctx)).toBe(false);
    expect(c.skipped()).toBe(0);
  });

  it("once finished, R retries, K keeps (guest only) and Esc goes to Camp", () => {
    const c = ctx(true, true);
    handleResultsKey(ev("R").e, c.ctx);
    handleResultsKey(ev("k").e, c.ctx);
    handleResultsKey(ev("Escape").e, c.ctx);
    expect(c.bridge.restartRun).toHaveBeenCalledTimes(1);
    expect(c.bridge.keepProgress).toHaveBeenCalledTimes(1);
    expect(c.bridge.quitToMenu).toHaveBeenCalledTimes(1);
    const profile = ctx(true, false);
    const k = ev("k");
    expect(handleResultsKey(k.e, profile.ctx)).toBe(false);
    expect(k.prevented()).toBe(false);
    expect(profile.bridge.keepProgress).not.toHaveBeenCalled();
  });

  it("drops repeats, chords and Tab", () => {
    const c = ctx(true, true);
    for (const e of [
      ev("r", { repeat: true }).e,
      ev("r", { ctrlKey: true }).e,
      ev("r", { metaKey: true }).e,
      ev("Tab").e,
    ]) {
      expect(handleResultsKey(e, c.ctx)).toBe(false);
    }
    expect(c.bridge.restartRun).not.toHaveBeenCalled();
  });

  it("matches the physical position, not the produced character (`08` §10.2)", () => {
    const c = ctx(true, true);
    expect(handleResultsKey(ev("c", { code: "KeyR" }).e, c.ctx)).toBe(true);
    expect(c.bridge.restartRun).toHaveBeenCalledTimes(1);
    const stray = ev("r", { code: "KeyC" });
    expect(handleResultsKey(stray.e, c.ctx)).toBe(false);
    expect(stray.prevented()).toBe(false);
    expect(c.bridge.restartRun).toHaveBeenCalledTimes(1);
  });

  it("no Numpad key fires a result action", () => {
    const c = ctx(true, true);
    for (const { e } of [
      ev("3", { code: "Numpad3" }),
      ev("5", { code: "Numpad5" }),
      ev("Enter", { code: "NumpadEnter" }),
    ]) {
      expect(handleResultsKey(e, c.ctx)).toBe(false);
    }
    expect(c.bridge.restartRun).not.toHaveBeenCalled();
    expect(c.bridge.keepProgress).not.toHaveBeenCalled();
    expect(c.bridge.quitToMenu).not.toHaveBeenCalled();
    const revealing = ctx(false, true);
    const guard = ev("Enter", { code: "NumpadEnter", onButton: true });
    expect(handleResultsKey(guard.e, revealing.ctx)).toBe(false);
    expect(revealing.skipped()).toBe(0);
  });
});
