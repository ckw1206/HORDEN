/**
 * D-704: while a run's models load, before its first frame, the run UI shows the loading window
 * (the `loading` hold) in the kit's window and loading bar; any other hold shows none.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore } from "@/ui/store";
import { fakeBridge } from "./fixtures";

const html = (hold: "loading" | "none"): string =>
  renderToString(<RunUiRoot store={createRunUiStore({ hold })} bridge={fakeBridge()} />);

describe("D-704 run loading window", () => {
  it("shows a kit window with the indeterminate loading bar while the models load", () => {
    const loading = html("loading");
    expect(loading).toContain('data-testid="run-loading"');
    expect(loading).toMatch(/class="hz-window"/);
    expect(loading).toMatch(/<progress class="hz-boot-progress" aria-label="Loading the world…"/);
  });

  it("shows nothing once the run has begun", () => {
    expect(html("none")).not.toContain('data-testid="run-loading"');
  });
});
