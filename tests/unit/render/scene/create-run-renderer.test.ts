import { describe, expect, it } from "vitest";
import { createRunRenderer, type CreateRunRenderer } from "@/render/scene";

/**
 * The factory's boot-failure contract (`run-renderer.ts`: "Throws when WebGL is
 * unavailable"). The drawing paths need a GPU and are exercised by the browser run; what
 * a headless test can pin is that a missing context is an error and leaves the host alone.
 */
interface FakeHost {
  host: HTMLElement;
  appended: unknown[];
}

function fakeHost(opts: { hasWindow: boolean; contextAvailable: boolean }): FakeHost {
  const appended: unknown[] = [];
  const fakeCanvas = {
    style: {} as Record<string, string>,
    width: 300,
    height: 150,
    getContext: () => (opts.contextAvailable ? ({} as unknown) : null),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    remove: () => undefined,
  };
  const doc = {
    defaultView: opts.hasWindow ? ({ devicePixelRatio: 1 } as unknown) : null,
    createElement: () => fakeCanvas,
  };
  const host = {
    ownerDocument: doc,
    appendChild: (node: unknown) => appended.push(node),
    clientWidth: 100,
    clientHeight: 100,
  } as unknown as HTMLElement;
  return { host, appended };
}

describe("createRunRenderer — boot failure", () => {
  it("is a CreateRunRenderer", () => {
    const factory: CreateRunRenderer = createRunRenderer;
    expect(factory).toBeTypeOf("function");
  });

  it("throws when the context is unavailable and mounts nothing", () => {
    const { host, appended } = fakeHost({ hasWindow: true, contextAvailable: false });
    let thrown: unknown;
    try {
      createRunRenderer(host);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toMatch(/WebGL is unavailable/);
    // The cause is the context failure itself, not some other fault in the fake host.
    expect(((thrown as Error).cause as Error).message).toMatch(/WebGL context/);
    expect(appended).toHaveLength(0);
  });

  it("throws when the host belongs to no window", () => {
    const { host, appended } = fakeHost({ hasWindow: false, contextAvailable: true });
    expect(() => createRunRenderer(host)).toThrow(/no window/);
    expect(appended).toHaveLength(0);
  });
});
