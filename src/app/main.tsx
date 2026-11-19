/**
 * The permanent Vite entry point (15-roadmap.md §6's `src/app` partition:
 * edited only to *add* a mount, never to restructure).
 *
 * The production page mounts the app: `src/app/shell` shows the hub (Start, Boot, main menu,
 * character and mode select, settings) and, when the player begins a run, `src/app/run` builds
 * that run from the hub's setup, drives the fixed-step loop with the input service's latched
 * frame, draws each frame through the run renderer and feeds the run UI (HUD, level-up
 * overlay, pause menu, results screen). The mounting logic
 * lives in a pure `mount(root)` function rather than inline at module scope; the top-level
 * call below is only the bootstrap that invokes it for the shipping page.
 *
 * **Dev-only mounts** (`15` §6's `src/app` partition): the dev overlay, the feel harness and
 * the save lab, each behind the build-time flag and a URL parameter (`docs/design/DECISIONS.md`
 * `D-11`). The dev module is reached through a **dynamic** `import()` inside an
 * `import.meta.env.DEV` guard: Vite replaces the flag with `false` in a production build, so
 * the guarded block is dead code and the whole `src/app/dev/**` graph — including the
 * overlay's marker string — is dropped from the bundle (`15` §5 M1: absent "tree-shaken, not
 * merely hidden"). No Vite input is added (`D-11`). A lab owns its own sim, so when a lab
 * mounts the game does not: two sims never run on one page.
 *
 * The triple-slash reference pulls in `vite/client`'s ambient types for the
 * `import.meta.env` read below; `tsconfig.json` sets `types: ["node"]`, which
 * suppresses their automatic inclusion. It is kept here rather than in a new
 * ambient file so this mount stays inside `main.tsx`.
 */
/// <reference types="vite/client" />
import { mountCanvas } from "@/render/scene";
import { mountApp, type AppHandle } from "./shell";

/**
 * Mounts the app into `root` and returns its handle. No WebGL context exists until the player
 * begins a run (`08` §3.2). Never mounts a dev surface.
 */
export function mount(root: HTMLElement): AppHandle | null {
  return mountApp(root);
}

const rootElement = document.getElementById("app");
if (rootElement !== null) {
  let game: AppHandle | null = null;
  // A hot update replaces this module; the old game must stop before the new one starts.
  import.meta.hot?.dispose(() => {
    game?.dispose();
    game = null;
  });

  // The dev overlay mount. The dynamic import is what keeps the dev graph
  // out of a production bundle: with the flag `false`, the branch is removed and
  // the import target is never referenced. The URL parameter decides whether it
  // actually renders in dev (`D-11`).
  if (!import.meta.env.DEV) {
    game = mount(rootElement);
  } else {
    // Every lab is asked for by a URL parameter, so a page with none is the game: start it
    // now rather than after the dev graph has loaded. The `R-29.7` post override alone is
    // still the game page.
    const gamePage = location.search === "" || /^\?post=(on|off)$/.test(location.search);
    if (gamePage) game = mount(rootElement);
    // The dev admin overlay (`DECISIONS.md` D-541): a plain game page carries it, opened with a
    // key. It sits behind the same `import.meta.env.DEV` guard, so a production bundle drops it.
    if (gamePage) {
      void import("./dev/admin").then(({ installAdminOverlay }) => {
        const installed = installAdminOverlay(document);
        import.meta.hot?.dispose(() => installed.dispose());
      });
    }
    void import("./dev").then(
      async ({
        mountDevOverlay,
        mountFeelHarness,
        mountSaveLab,
        buildLabObservation,
        recordLabRun,
        labKindFrom,
        readFightCounters,
        urlRequestsOverlay,
        urlRequestsSaveLab,
        urlRequestsHarness,
        urlRequestsVfxGallery,
        mountVfxGallery,
      }) => {
        const labSearch = new URLSearchParams(location.search);
        if (
          !urlRequestsOverlay(labSearch) &&
          !urlRequestsSaveLab(labSearch) &&
          !urlRequestsHarness(labSearch) &&
          !urlRequestsVfxGallery(labSearch)
        ) {
          // No lab was asked for: this is the game, exactly as production mounts it.
          if (game === null) game = mount(rootElement);
          return;
        }
        // A lab owns its own sim and builds it through the same movers a run uses, so the
        // engine loads before the lab mounts (`DECISIONS.md` D-529).
        await (await import("@/sim/physics")).initPhysics();
        // A lab owns its own sim, so the game does not start beside it. A lab page is the
        // M0 shell — one blank WebGL2 canvas — with the lab mounted over it.
        document.documentElement.setAttribute("data-lab", "");
        mountCanvas(rootElement);
        mountDevOverlay(rootElement, import.meta.env.DEV, new URLSearchParams(location.search));
        // The dev save-lab mount (`14` §8's reload scenario, §15.5's M8 row). Its
        // own gate (`?save=1`) decides whether it renders, and the dynamic import
        // keeps the whole `services/save` graph out of a production bundle with the
        // rest of the dev surface. It is a DEV SURFACE, not a player screen — the
        // shipping `/` route publishes no test API (`14` §13).
        mountSaveLab(rootElement, import.meta.env.DEV, new URLSearchParams(location.search));
        // The §11.3 feel-check harness mount (`15` §11.3.1). Its own gate
        // (`?feel=1`) decides whether it renders, and the dynamic import keeps its
        // graph out of a production bundle. The harness is not reachable from the
        // shipping entry point (`15` §11.3.1): this block is DEV-only.
        mountVfxGallery(rootElement, import.meta.env.DEV, new URLSearchParams(location.search));
        const search = new URLSearchParams(location.search);
        const mounted = mountFeelHarness(rootElement, import.meta.env.DEV, search);
        // The headless `pnpm feel` driver (tools/feel-lab.mjs) reads the lab's
        // measured numbers from these hooks. Dev-gated like the mount above, and set
        // only when the harness actually mounted — so a page without the lab, or a
        // page asked for an unknown lab, publishes nothing rather than silently
        // defaulting to `damage`.
        const lab = labKindFrom(search);
        if (mounted && lab !== undefined) {
          if (lab === "fight" || lab === "stress") {
            // The mechanical half (`15` §11.5): the entity/pool counts `13` §11.1
            // names, read from the live scene by the driver so `M4-caps.json` and
            // the capture describe one run.
            (window as { __feelFightCounters?: unknown }).__feelFightCounters = () =>
              readFightCounters();
          } else {
            (window as { __feelObservation?: unknown }).__feelObservation =
              buildLabObservation(lab);
            // The reproducible half of the §11.5 evidence (`15` §11.5: the JSON is
            // what makes the capture reproducible). The `feel` driver reads this hook
            // and writes `M2-<lab>-lab.json` beside the PNG.
            //
            // `?revisionNote=` carries *why* a re-derivation happened, from the
            // command that caused it, into the committed JSON. Reading it from the
            // query string makes the provenance part of the generator's own input,
            // so a regeneration cannot silently drop a hand-added note.
            (window as { __feelRecording?: unknown }).__feelRecording = recordLabRun(
              lab,
              undefined,
              search.get("revisionNote"),
            );
          }
        }
      },
    );
  }
}
