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

/**
 * Whether a throwaway WebGL2 context on a fresh canvas of `doc` is software-rendered.
 * Never throws; `false` when the context, the extension or the string is unavailable.
 */
export function isSoftwareRendered(doc: Document): boolean {
  try {
    const probe = doc.createElement("canvas");
    const gl = probe.getContext("webgl2") as ProbeContext | null;
    if (gl === null || typeof gl.getExtension !== "function") return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info") as DebugRendererInfo | null;
    const renderer = info === null ? null : gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    (gl.getExtension("WEBGL_lose_context") as LoseContext | null)?.loseContext();
    return typeof renderer === "string" && isSoftwareRendererName(renderer);
  } catch {
    return false;
  }
}
