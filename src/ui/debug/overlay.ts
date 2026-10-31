/**
 * `ui/debug/overlay` — the dev overlay's DOM render path (`15-roadmap.md` §3.2,
 * §5 M1 T9). L5. **DOM/HTML, not R3F** (`15` §5 M1's Non-goals): "the dev overlay
 * is DOM/HTML, not R3F, precisely so it can exist five milestones before the
 * renderer does." No `three`, no `react-three-fiber`, no React.
 *
 * The render function is a pure-ish DOM builder: given a root element and a
 * {@link DebugViewModel}, it replaces the root's children with the overlay's
 * current contents. It reads the view-model and writes DOM; it never touches
 * the sim (`IR-5`). Its input is the **view-model**, never sim state.
 *
 * **Testable without a browser.** `14` §15.5's M1 row records no browser
 * evidence for M1, and `14` §15.6 states M1's gate is headless by construction.
 * The render path therefore talks to a narrow DOM surface ({@link DebugDomRoot})
 * rather than the global `document`: the browser passes the real `document`, and
 * the unit test passes a minimal in-memory stand-in. The rendered path is the
 * same code either way.
 */

import type { DebugViewModel } from "./debug-view-model";

/**
 * The overlay's marker string. It is the flag `15` §5 M1's exit gate greps the
 * built `dist/` for: "assert by grepping the built output for the flag". It is
 * a module-level constant so the production build's absence of the overlay is
 * observable as the absence of this exact string.
 */
export const DEV_OVERLAY_MARKER = "horden-dev-overlay";

/** The URL query parameter that reveals the overlay (`D-11`: "a narrow read-only overlay behind a URL parameter"). */
export const DEV_OVERLAY_PARAM = "debug";

/** The element a debug overlay is identified by, for tests and for the gate's grep. */
export interface DebugOverlayElement {
  /** Set the element's text content. */
  textContent: string | null;
  /** Append a child element. */
  appendChild(child: DebugOverlayElement): void;
  /** Set an attribute. */
  setAttribute(name: string, value: string): void;
  /** The element's class list, as a space-separated string. */
  className: string;
  /** Remove every child (the overlay is re-rendered whole each frame). */
  replaceChildren(): void;
  /** The element's child elements, for the test's structural assertions. */
  readonly children: ArrayLike<DebugOverlayElement>;
}

/**
 * The narrow DOM surface the overlay renders through. `Document` structurally
 * satisfies it (`ownerDocument`), and so does the test's minimal stand-in. No
 * `document` global is referenced, so the module loads headlessly.
 */
export interface DebugDomRoot {
  /** The document that owns the root, used to create elements. */
  readonly ownerDocument: {
    createElement(tag: string): DebugOverlayElement;
  };
}

/** Format a number to a fixed 2-decimal string without a locale (deterministic). */
function fixed2(n: number): string {
  return n.toFixed(2);
}

/** Build a `<section>` with a heading and one line per row. */
function panel(root: DebugDomRoot, title: string, rows: readonly string[]): DebugOverlayElement {
  const doc = root.ownerDocument;
  const section = doc.createElement("section");
  section.className = `${DEV_OVERLAY_MARKER}__panel`;
  const heading = doc.createElement("h3");
  heading.textContent = title;
  section.appendChild(heading);
  // An empty list gets an explicit note row rather than a bare header, so an
  // affordance with nothing behind it is *labelled*, not silently blank
  // (AGENTS.md §5). M1 registers no gameplay systems, so this is the systems
  // panel's normal state — not an error.
  const lines = rows.length === 0 ? ["(none)"] : rows;
  for (const row of lines) {
    const line = doc.createElement("div");
    line.textContent = row;
    section.appendChild(line);
  }
  return section;
}

/**
 * Render the overlay into `root`, replacing any previous contents. Returns the
 * overlay element (so a caller can assert the marker without re-querying).
 *
 * Every field of the {@link DebugViewModel} gets a panel; nothing is read from
 * the sim and no state is mutated. A view-model with an empty list renders the
 * panel header and no rows rather than omitting the section, so an empty panel
 * is visible rather than silent (`AGENTS.md` §5: an unfinished affordance is
 * labelled, not hidden).
 */
export function renderDebugOverlay(root: DebugDomRoot, vm: DebugViewModel): DebugOverlayElement {
  const doc = root.ownerDocument;
  const container = doc.createElement("div");
  container.className = DEV_OVERLAY_MARKER;
  container.setAttribute("data-horden-dev-overlay", "true");

  container.appendChild(panel(root, "tick / hash", [`tick ${vm.tick}`, `hash ${vm.stateHash}`]));

  container.appendChild(
    panel(
      root,
      "rng streams (R-16.1)",
      vm.streamStates.map((s) => `${s.name} ${s.state}`),
    ),
  );

  container.appendChild(
    panel(
      root,
      "systems vs budget (13 §2.1)",
      vm.systems.map((s) => `${s.name} ${fixed2(s.ms)}/${fixed2(s.budgetMs)} ms`),
    ),
  );

  container.appendChild(
    panel(
      root,
      "entities vs caps (13 §3)",
      vm.entities.map((e) =>
        e.cap > 0 ? `${e.kind} ${e.count}/${e.cap}` : `${e.kind} ${e.count}`,
      ),
    ),
  );

  container.appendChild(
    panel(
      root,
      "pools live/capacity (13 §5.1)",
      vm.pools.map((p) => `${p.kind} ${p.live}/${p.capacity}`),
    ),
  );

  const diffRows =
    vm.diff === null
      ? ["no divergence"]
      : [
          `first diverging field: ${vm.diff.path}`,
          `system: ${vm.diff.system}`,
          `a ${vm.diff.a}`,
          `b ${vm.diff.b}`,
        ];
  container.appendChild(panel(root, "hash diff (15 §3.2)", diffRows));

  // Replace the root's children so a re-render never accumulates stale panels.
  const liveRoot = root as unknown as DebugOverlayElement;
  liveRoot.replaceChildren();
  liveRoot.appendChild(container);
  return container;
}
