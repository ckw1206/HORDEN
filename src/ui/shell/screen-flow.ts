/**
 * `ui/shell/screen-flow` — the screen graph this shell routes, as data (`08` §2.2, §2.3;
 * UI v2 §5.0). Each edge names the control or key that takes it. The tab edges are every
 * ordered pair of hub tabs; the Esc edges follow `BACK_TARGET`, which the store enforces.
 */

import { BACK_TARGET, HUB_TABS, type ShellScreen } from "../store/hub-store";

export interface ScreenEdge {
  readonly from: ShellScreen;
  readonly to: ShellScreen;
  /** The control or key that takes the edge, as the `08` §2.2 table names it. */
  readonly trigger: string;
}

const TAB_EDGES: readonly ScreenEdge[] = HUB_TABS.flatMap((from) =>
  HUB_TABS.filter((to) => to !== from).map((to) => ({ from, to, trigger: "tab" })),
);

const ESC_EDGES: readonly ScreenEdge[] = HUB_TABS.flatMap((from) => {
  const to = BACK_TARGET[from];
  return to === null ? [] : [{ from, to, trigger: "Esc" }];
});

/** Every edge between the nodes this shell owns, forward edges first. */
export const SCREEN_EDGES: readonly ScreenEdge[] = [
  { from: "start", to: "boot", trigger: "Play" },
  { from: "boot", to: "camp", trigger: "content and profile loaded" },
  { from: "camp", to: "run", trigger: "Begin run" },
  { from: "run", to: "camp", trigger: "run ended" },
  { from: "boot", to: "start", trigger: "Back" },
  ...TAB_EDGES,
  ...ESC_EDGES,
];

/** The nodes with at least one outgoing edge: the no-dead-ends rule (`08` §2.3). */
export function screensWithExit(): ReadonlySet<ShellScreen> {
  return new Set(SCREEN_EDGES.map((edge) => edge.from));
}
