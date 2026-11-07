/**
 * Results screen (`08` §8.3, §8.4, §8.5). Rules: R-1.11 (outcome vocabulary), R-1.15
 * (run time), R-9.6 (level), R-15.4 (Essence earned).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RunResultSummary } from "@/core/contracts";
import {
  buildResultsView,
  createResultsActions,
  OUTCOME_HEADLINES,
  ResultsScreenView,
} from "@/ui/overlays";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore } from "@/ui/store";
import { byTestId, fakeBridge, plain, projection, summary } from "./fixtures";

const rootHtml = (store: ReturnType<typeof createRunUiStore>) =>
  plain(renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />));

describe("results visibility (08 §8.3)", () => {
  it("opens on RUN_RESULTS with every summary field", () => {
    const html = rootHtml(
      createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }), result: summary }),
    );
    expect(html).toContain('data-testid="results-screen"');
    expect(html).toContain("Defeated");
    expect(html).toContain("Classic");
    expect(html).toContain("02:05");
    expect(html).toContain(">7<");
    expect(html).toContain(">143<");
    expect(html).toContain(">31<");
    expect(html).toContain("Retry");
  });

  it("stays closed in every other phase, even with a summary held", () => {
    for (const phase of ["RUN_ACTIVE", "LEVEL_UP", "PAUSED", "BOOTSTRAP"] as const) {
      const html = rootHtml(
        createRunUiStore({ projection: projection({ phase }), result: summary }),
      );
      expect(html, phase).not.toContain("results-screen");
    }
  });

  it("opens with the restart action and no figures when no summary has arrived", () => {
    const html = rootHtml(createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }) }));
    expect(html).toContain("results-screen");
    expect(html).toContain("Run ended");
    expect(html).toContain("results-restart");
    expect(html).not.toContain("results-stats");
  });
});

describe("headline and rows (08 §8.4 step 1)", () => {
  it("maps each outcome to its headline and labels an abandoned run", () => {
    const outcomes = ["victory", "failure", "abandoned"] as const;
    const headlines = outcomes.map((outcome) => buildResultsView({ ...summary, outcome }).headline);
    expect(headlines).toEqual(["Region Cleared", "Defeated", "Run Abandoned"]);
    expect(new Set(headlines).size).toBe(3);
    expect(OUTCOME_HEADLINES.abandoned).toBe("Run Abandoned");
    expect(buildResultsView({ ...summary, outcome: "abandoned" }).abandoned).toBe(true);
    expect(buildResultsView({ ...summary, outcome: "failure" }).abandoned).toBe(false);
  });

  it("shows the summary fields verbatim and computes nothing", () => {
    const survival: RunResultSummary = {
      ...summary,
      mode: "survival",
      totalKills: 12,
      essenceEarned: 5,
    };
    const rows = Object.fromEntries(buildResultsView(survival).rows.map((r) => [r.id, r.value]));
    expect(rows).toEqual({
      mode: "Survival",
      "run-time": "02:05",
      level: "7",
      kills: "12",
      essence: "5",
    });
  });

  it("prints a real kill count, zero included, and never a negative one (08 §8.4)", () => {
    const killsOf = (totalKills: number): string | undefined =>
      buildResultsView({ ...summary, totalKills }).rows.find((row) => row.id === "kills")?.value;
    expect(killsOf(143)).toBe("143");
    expect(killsOf(0)).toBe("0");
    for (const negative of [-1, -50, Number.NEGATIVE_INFINITY]) {
      expect(killsOf(negative), `totalKills ${negative}`).toBe("—");
    }
    const html = plain(
      renderToString(
        <ResultsScreenView
          view={buildResultsView({ ...summary, totalKills: -1 })}
          actions={createResultsActions(fakeBridge())}
        />,
      ),
    );
    expect(html).not.toContain(">-1<");
    expect(html).toContain(">—<");
  });
});

describe("restart (08 §8.5)", () => {
  it("clicking the button the screen wires calls bridge.restartRun", () => {
    const bridge = fakeBridge();
    const tree = ResultsScreenView({
      view: buildResultsView(summary),
      actions: createResultsActions(bridge),
    });
    const [button] = byTestId(tree, "results-restart");
    expect(button).toBeDefined();
    (button?.props["onClick"] as () => void)();
    expect(bridge.restartRun).toHaveBeenCalledTimes(1);
    expect(bridge.abandonRun).not.toHaveBeenCalled();
  });

  it("a held Enter that repeats click restarts once", () => {
    const bridge = fakeBridge();
    const actions = createResultsActions(bridge);
    actions.restart();
    actions.restart();
    actions.restart();
    expect(bridge.restartRun).toHaveBeenCalledTimes(1);
  });

  it("a fresh results screen can restart again", () => {
    const bridge = fakeBridge();
    createResultsActions(bridge).restart();
    createResultsActions(bridge).restart();
    expect(bridge.restartRun).toHaveBeenCalledTimes(2);
  });
});
