import { describe, expect, it, vi } from "vitest";
import { IMPACT_KIND, createRunRenderer, type RunRenderer } from "@/render/scene";
import { fake2dContext } from "./fake-2d-context";

/**
 * R-27.13, R-27.14: the player's own `EntityDied` (delivered as `impact` with `self`) plays the
 * death clip on the player model through `CharacterActors.cueDeath`; another unit's death does
 * not.
 */

const deaths = vi.hoisted(() => ({ cued: 0 }));

vi.mock("@/render/scene/character-actors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/render/scene/character-actors")>();
  return {
    ...actual,
    createCharacterActors: (...args: Parameters<typeof actual.createCharacterActors>) => {
      const real = actual.createCharacterActors(...args);
      const original = real.cueDeath.bind(real);
      return Object.assign(real, {
        cueDeath: (): void => {
          deaths.cued += 1;
          original();
        },
      });
    },
  };
});

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class StubWebGLRenderer {
    readonly capabilities = { getMaxAnisotropy: (): number => 1 };
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {}
    dispose(): void {}
    forceContextLoss(): void {}
  }
  return { ...actual, WebGLRenderer: StubWebGLRenderer };
});

class StubResizeObserver {
  constructor(readonly callback: () => void) {}
  observe(): void {}
  disconnect(): void {}
}

function mount(): RunRenderer {
  const view = {
    devicePixelRatio: 1,
    ResizeObserver: StubResizeObserver,
    matchMedia: () => ({ addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  const canvas = {
    style: {} as Record<string, string>,
    getContext: () => fake2dContext(),
    remove: () => undefined,
  };
  const host = {
    ownerDocument: { defaultView: view, createElement: () => canvas },
    clientWidth: 800,
    clientHeight: 600,
    appendChild: () => undefined,
  } as unknown as HTMLElement;
  return createRunRenderer(host);
}

describe("the player's death reaches the model", () => {
  it("R-27.13: the player's own death cues the death clip once; another unit's death does not", () => {
    const renderer = mount();
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: 2 ** 32 + 77, self: false });
    expect(deaths.cued).toBe(0);
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: 2 ** 32 + 1, self: true });
    expect(deaths.cued).toBe(1);
    renderer.dispose();
  });
});
