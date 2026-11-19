/**
 * `render/scene/gpu-probe` — whether WebGL is software-rendered (`13` §9 degradation).
 * L4. Multisampling roughly doubles the cost of a frame on a CPU rasteriser such as
 * SwiftShader or llvmpipe, where it is nearly free on a GPU, so the renderer turns it off
 * there. The check is one short-lived probe context asked for its unmasked renderer string;
 * anything it cannot read counts as a GPU, which keeps multisampling on.
 */

/** Renderer strings of the CPU rasterisers browsers fall back to. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|software|softpipe/i;

/** The members of a WebGL context the probe reads. */
interface ProbeContext {
  getExtension(name: string): unknown;
  getParameter(parameter: number): unknown;
}

/** The members of `WEBGL_debug_renderer_info` the probe reads. */
interface DebugRendererInfo {
  readonly UNMASKED_RENDERER_WEBGL: number;
}

/** The members of `WEBGL_lose_context` the probe calls. */
interface LoseContext {
  loseContext(): void;
}

/** Whether the renderer string names a CPU rasteriser. */
export function isSoftwareRendererName(name: string): boolean {
  return SOFTWARE_RENDERER.test(name);
}

/** What the probe context says about the machine (`R-29.7`). */
export interface GpuProbe {
  /** A WebGL2 context could be created. */
  readonly webgl2: boolean;
  /** Its renderer string names a CPU rasteriser. */
  readonly software: boolean;
}

/**
 * Probe a throwaway WebGL2 context on a fresh canvas of `doc`. Never throws; no context counts
 * as no WebGL2, and an unreadable renderer string counts as a GPU.
 */
export function probeGpu(doc: Document): GpuProbe {
  try {
    const probe = doc.createElement("canvas");
    const gl = probe.getContext("webgl2") as ProbeContext | null;
    if (gl === null || typeof gl.getExtension !== "function") {
      return { webgl2: false, software: false };
    }
    const info = gl.getExtension("WEBGL_debug_renderer_info") as DebugRendererInfo | null;
    const renderer = info === null ? null : gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    (gl.getExtension("WEBGL_lose_context") as LoseContext | null)?.loseContext();
    return {
      webgl2: true,
      software: typeof renderer === "string" && isSoftwareRendererName(renderer),
    };
  } catch {
    return { webgl2: false, software: false };
  }
}

/** Whether a throwaway WebGL2 context on `doc` is software-rendered; `false` when unreadable. */
export function isSoftwareRendered(doc: Document): boolean {
  return probeGpu(doc).software;
}
