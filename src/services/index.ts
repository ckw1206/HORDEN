// `services` layer barrel (10-modules.md §4.1, L3). The browser boundary injected
// into sim (IR-3). Empty for now — M0 freezes the layer model; the first service
// subtree lands with its milestone (15-roadmap.md §5 M1 owns `services/clock/**`,
// M6 owns `services/assets|audio/**`, M7 `services/input|settings/**`, M8
// `services/save/**`). No `services/sim-bridge/` exists (10 §2.3, LAY-1): the
// projection push is at L5 `ui/sim-bridge/`.
export {};
export { SaveService, type SaveBoundary, type SettleResult } from "./save"; // one-line append pointing at the reserved M8 subtree above (owner-approved 2026-11-05)
