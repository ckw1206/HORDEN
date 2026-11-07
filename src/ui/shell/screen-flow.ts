/**
 * `ui/shell/screen-flow` — the screen graph this shell routes, as data (`08` §2.2, §2.3).
 * Each edge names the store action that takes it and the control that triggers it; the
 * Back edges follow `BACK_TARGET`, which the store enforces.
 */

import type { ShellScreen } from "../store/hub-store";

export interface ScreenEdge {
  readonly from: ShellScreen;
  readonly to: ShellScreen;
  /** The control that takes the edge, as it names itself in the `08` §2.2 table. */
  readonly trigger: string;
}

/** Every edge between the nodes this shell owns, forward edges first. */
export const SCREEN_EDGES: readonly ScreenEdge[] = [
  { from: "start", to: "boot", trigger: "Play" },
  { from: "boot", to: "mainMenu", trigger: "content and profile loaded" },
  { from: "mainMenu", to: "characterSelect", trigger: "Play" },
  { from: "mainMenu", to: "settings", trigger: "Settings" },
  { from: "mainMenu", to: "collection", trigger: "Creature Collection" },
  { from: "mainMenu", to: "laboratory", trigger: "Upgrade Laboratory" },
  { from: "mainMenu", to: "statistics", trigger: "Statistics" },
  { from: "characterSelect", to: "modeRegionSelect", trigger: "Select" },
  { from: "modeRegionSelect", to: "run", trigger: "Begin run" },
  { from: "run", to: "mainMenu", trigger: "run ended" },
  { from: "boot", to: "start", trigger: "Back" },
  { from: "characterSelect", to: "mainMenu", trigger: "Back" },
  { from: "modeRegionSelect", to: "characterSelect", trigger: "Back" },
  { from: "settings", to: "mainMenu", trigger: "Back" },
  { from: "collection", to: "mainMenu", trigger: "Back" },
  { from: "laboratory", to: "mainMenu", trigger: "Back" },
  { from: "statistics", to: "mainMenu", trigger: "Back" },
];

/** The nodes with at least one outgoing edge: the no-dead-ends rule (`08` §2.3). */
export function screensWithExit(): ReadonlySet<ShellScreen> {
  const out = new Set<ShellScreen>();
  for (const edge of SCREEN_EDGES) out.add(edge.from);
  return out;
}
