/**
 * `services/audio/web-audio` — the browser end of the mixer: the real `AudioContext` and the
 * file loader. L3. Without `AudioContext` (an old browser, a test runner) the factory
 * returns `null` and the mixer stays a no-op.
 */

import { encodeWav, renderSynth, SYNTH_PREFIX } from "./synth";
import type { AudioContextLike } from "./types";

type ContextCtor = new (options?: { latencyHint?: string }) => AudioContextLike;

/** Make a context of the page's `AudioContext`, or `null` when there is none. */
export function createBrowserContext(): AudioContextLike | null {
  const scope = globalThis as unknown as {
    AudioContext?: ContextCtor;
    webkitAudioContext?: ContextCtor;
  };
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
  if (Ctor === undefined) return null;
  return new Ctor({ latencyHint: "interactive" });
}

/** Resolve on a later macrotask, so the page gets a turn between two renders. */
const nextTask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * A loader of cue files under `baseUrl` (the folder that holds `impact/`, `ui/` and the rest);
 * a `synth:` path is rendered instead of fetched (`R-31.17`), each render in a task of its own.
 */
export function createFileLoader(baseUrl: string): (path: string) => Promise<ArrayBuffer> {
  return async (path) => {
    if (path.startsWith(SYNTH_PREFIX)) {
      await nextTask();
      return encodeWav(renderSynth(path));
    }
    const response = await fetch(`${baseUrl}${path}`);
    if (!response.ok) throw new Error(`audio: ${path} answered ${response.status}`);
    return response.arrayBuffer();
  };
}
