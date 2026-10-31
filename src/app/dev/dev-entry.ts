/**
 * `app/dev/dev-entry` — the dev entry: it decides whether the overlay mounts
 * and, if so, wires it to a {@link DevDebugHost} (`15-roadmap.md` §3.2, §5 M1
 * T9; `DECISIONS-REGISTER.md` `D-11`).
 *
 * **Gating is `D-11`'s mechanism, verbatim.** `D-11`: *"the build-time flag for
 * heavy instrumentation plus a narrow read-only overlay behind a URL parameter"*,
 * with **no second Vite input** — `vite.config.ts` declares one input and
 * `package.json`'s `dev` is plain `vite`. This file therefore gates on
 * `import.meta.env.DEV` (the build-time flag) **and** the URL parameter
 * `?debug=1`, and adds no Vite input.
 *
 * **Why both.** The build-time flag is what makes the overlay *tree-shakeable*
 * from a production build — Vite replaces `import.meta.env.DEV` with `false`
 * there, and the guarded block below becomes dead code, which the bundler
 * removes. The URL parameter makes it *opt-in in dev* so a normal dev page is
 * not carrying a panel it did not ask for. `15` §5 M1's exit gate greps the
 * built output for {@link DEV_OVERLAY_MARKER}; the production build must not
 * contain it.
 *
 * **`Q-17` is the owner's and is not answered here.** Whether a *shipped* build
 * carries any dev surface is a product decision (`15` §3.2; `D-11`'s deferred
 * half). This file builds the mechanism; the product call stays open.
 */

import { renderDebugOverlay, DEV_OVERLAY_MARKER, DEV_OVERLAY_PARAM } from "@/ui/debug";
import { createDebugHost, DEV_STEP_TICKS, type DevDebugHost } from "./debug-host";

/**
 * Whether the URL asks for the overlay. Pure over a `URLSearchParams`, so it is
 * testable without a DOM. The value `1` is required (not mere presence), so a
 * bare `?debug` does not enable it.
 */
export function urlRequestsOverlay(search: URLSearchParams): boolean {
  return search.get(DEV_OVERLAY_PARAM) === "1";
}

/** Whether the build-time flag allows the overlay at all (`D-11`). */
export function buildAllowsOverlay(dev: boolean | undefined): boolean {
  // `import.meta.env.DEV` is `boolean` in Vite; the parameter is widened to
  // `undefined` so a non-Vite caller (a unit test) can prove the default is off.
  return dev === true;
}

/**
 * Mount the dev overlay into `root` when both gates pass; otherwise do nothing.
 * Returns `true` when an overlay was mounted, so a caller (or a test) can assert
 * the gate's decision without inspecting the DOM.
 *
 * `isDev` is passed in rather than read from `import.meta.env` here, for two
 * reasons: it keeps this module loadable outside Vite, and it makes the gate's
 * input an explicit parameter a test can vary in both directions (`AGENTS.md`
 * §6: test both directions).
 */
export function mountDevOverlay(
  root: HTMLElement,
  isDev: boolean | undefined,
  search: URLSearchParams,
): boolean {
  if (!buildAllowsOverlay(isDev) || !urlRequestsOverlay(search)) return false;

  const host = createDebugHost();
  // A dedicated panel container is the overlay's render root. `renderDebugOverlay`
  // replaces ITS children on each render, so the controls bar (appended to the
  // outer `root`) survives every re-render.
  const panel = root.ownerDocument.createElement("div");
  panel.className = `${DEV_OVERLAY_MARKER}__panel`;
  root.appendChild(panel);

  renderDebugOverlay(panel, host.current());
  attachControls(root, panel, host);
  return true;
}

/**
 * Attach the overlay's step/pause/advance controls. Each writes a fresh render
 * into `panel`; none mutates sim state (`15` §3.2). The controls are real DOM
 * buttons with handlers, not labels that do nothing (`AGENTS.md` §5).
 */
function attachControls(root: HTMLElement, panel: HTMLElement, host: DevDebugHost): void {
  const bar = root.ownerDocument.createElement("div");
  bar.className = `${DEV_OVERLAY_MARKER}__controls`;

  const rerender = (): void => {
    renderDebugOverlay(panel, host.current());
  };

  const button = (label: string, onClick: () => void): void => {
    const el = root.ownerDocument.createElement("button");
    el.textContent = label;
    el.addEventListener("click", () => {
      onClick();
      rerender();
    });
    bar.appendChild(el);
  };

  button("advance 1 tick", () => host.step(1));
  button(`advance ${DEV_STEP_TICKS} ticks`, () => host.step(DEV_STEP_TICKS));
  button("pause", () => host.pause());
  button("resume", () => host.resume());
  button("capture baseline", () => host.captureBaseline());

  root.appendChild(bar);
}
