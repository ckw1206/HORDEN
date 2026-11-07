// `render/scene` barrel (10-modules.md §4.1, §3.1). The canvas host's public
// surface. M0 ships the blank canvas that proves the shell boots; M6 fills the
// root scene graph (15-roadmap.md §5 M0/M6).
export { mountCanvas, BACKGROUND_COLOR } from "./canvas-host";
export type { CanvasHost } from "./canvas-host";
export type { CreateRunRenderer, RunRenderer } from "./run-renderer";
