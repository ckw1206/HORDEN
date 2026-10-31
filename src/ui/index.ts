// `ui` layer barrel (10-modules.md §4.1, L5). UI reads a render-layer view-model,
// never the sim directly (IR-5; the sole carve-out is `ui/sim-bridge`, IR-5a).
// Empty for now — M0 freezes the layer model; the UI subtrees land with their
// milestone (15-roadmap.md §5 M1 owns `ui/debug/**`, M7 owns `src/ui/**`).
export {};
