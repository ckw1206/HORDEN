/**
 * The permanent Vite entry point (15-roadmap.md §5 M0, §6's `src/app` partition:
 * "Frozen at M0; later milestones edit only to *add* a mount, never to
 * restructure").
 *
 * The mounting logic lives in a pure `mount(root)` function rather than inline at
 * module scope, so a second, dev-gated entry (`src/app/dev/**`, owned by M1) can
 * call the same function. The top-level call below is only a bootstrap that
 * invokes it for the shipping page; it is not where the logic lives.
 *
 * **M1 adds exactly one mount** (`15` §6's `src/app` partition): the dev overlay,
 * behind the build-time flag and a URL parameter (`DECISIONS-REGISTER.md` `D-11`).
 * The dev module is reached through a **dynamic** `import()` inside an
 * `import.meta.env.DEV` guard: Vite replaces the flag with `false` in a
 * production build, so the guarded block is dead code and the whole
 * `src/app/dev/**` graph — including the overlay's marker string — is dropped
 * from the bundle (`15` §5 M1: absent "tree-shaken, not merely hidden"). No
 * Vite input is added (`D-11`).
 *
 * The triple-slash reference pulls in `vite/client`'s ambient types for the
 * `import.meta.env` read below; `tsconfig.json` sets `types: ["node"]`, which
 * suppresses their automatic inclusion. It is kept here rather than in a new
 * ambient file so this mount stays inside `main.tsx`.
 */
/// <reference types="vite/client" />
import { mountCanvas } from "@/render/scene";

/**
 * Mounts the M0 shell into `root`: a single blank canvas and nothing else.
 * Never mounts a dev overlay or any game surface — `15` §5 M0's non-goals.
 */
export function mount(root: HTMLElement): void {
  mountCanvas(root);
}

const rootElement = document.getElementById("app");
if (rootElement !== null) {
  mount(rootElement);

  // The dev overlay mount (M1). The dynamic import is what keeps the dev graph
  // out of a production bundle: with the flag `false`, the branch is removed and
  // the import target is never referenced. The URL parameter decides whether it
  // actually renders in dev (`D-11`).
  if (import.meta.env.DEV) {
    void import("./dev").then(
      ({
        mountDevOverlay,
        mountFeelHarness,
        mountSaveLab,
        buildLabObservation,
        recordLabRun,
        labKindFrom,
        readFightCounters,
      }) => {
        mountDevOverlay(rootElement, import.meta.env.DEV, new URLSearchParams(location.search));
        // The M8.1 dev save-lab mount (`docs/evidence/M8.1/MOUNT-RUN.md`, `14` §8's
        // reload scenario, §15.5's M8 row). Added the way M1 added the overlay and M2
        // added the feel harness: its own gate (`?save=1`) decides whether it renders,
        // and the dynamic import keeps the whole `services/save` graph out of a
        // production bundle with the rest of the dev surface. It is a DEV SURFACE, not
        // a player screen — the shipping `/` route mounts no controls and publishes no
        // test API, which is also what keeps `m0-canvas.assert.ts`'s "no UI on the bare
        // route" control and §15.4's vacuity controls true.
        mountSaveLab(rootElement, import.meta.env.DEV, new URLSearchParams(location.search));
        // The §11.3 feel-check harness mount (`15` §11.3.1, M2's own evidence). A
        // second dev-gated mount, added the same way M1 added the overlay; its own
        // gate (`?feel=1`) decides whether it renders, and the dynamic import keeps
        // its graph out of a production bundle. The harness is not reachable from
        // the shipping entry point (`15` §11.3.1): this block is DEV-only.
        const search = new URLSearchParams(location.search);
        const mounted = mountFeelHarness(rootElement, import.meta.env.DEV, search);
        // The headless `pnpm feel` driver (tools/feel-lab.mjs) reads the lab's
        // measured numbers from these hooks. Dev-gated like the mount above, and set
        // only when the harness actually mounted — so a page without the lab, or a
        // page asked for an unknown lab, publishes nothing rather than defaulting to
        // `damage` (the silent-fallback defect `M4-GATE-INPUT` §3 records).
        const lab = labKindFrom(search);
        if (mounted && lab !== undefined) {
          if (lab === "fight" || lab === "stress") {
            // M4's mechanical half (`15` §1698): the entity/pool counts `13` §11.1
            // names, read from the live scene by the driver so `M4-caps.json` and
            // the capture describe one run.
            (window as { __feelFightCounters?: unknown }).__feelFightCounters = () =>
              readFightCounters();
          } else {
            (window as { __feelObservation?: unknown }).__feelObservation =
              buildLabObservation(lab);
            // The reproducible half of the §11.5 evidence (`15` §11.5: the JSON is
            // what makes the capture reproducible). The `feel` driver reads this hook
            // and writes `docs/evidence/M2/M2-<lab>-lab.json` beside the PNG.
            //
            // `?revisionNote=` carries *why* a re-derivation happened, from the
            // command that caused it, into the committed JSON. M5 hand-added such a
            // note and the next regeneration deleted it silently, because
            // `LabRecording` had no field for it (M7 closing review F4). Reading it
            // from the query string makes the provenance part of the generator's own
            // input rather than something a person must remember to re-add after the
            // tool has already overwritten the file.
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
