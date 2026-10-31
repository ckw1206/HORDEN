/**
 * The permanent Vite entry point (15-roadmap.md §5 M0, §6's `src/app` partition:
 * "Frozen at M0; later milestones edit only to *add* a mount, never to
 * restructure").
 *
 * The mounting logic lives in a pure `mount(root)` function rather than inline at
 * module scope, so a second, dev-gated entry (`src/app/dev/**`, owned by M1) can
 * call the same function. The top-level call below is only a bootstrap that
 * invokes it for the shipping page; it is not where the logic lives.
 */
import { createCanvasHost } from "@/render/scene";

/**
 * Mounts the M0 shell into `root`: a single blank canvas and nothing else.
 * Pure with respect to `root` — it appends the canvas host and touches no other
 * document state — so a dev entry can reuse it.
 */
export function mount(root: HTMLElement): void {
  const host = createCanvasHost();
  root.appendChild(host.canvas);
}

const rootElement = document.getElementById("app");
if (rootElement !== null) {
  mount(rootElement);
}
