/**
 * `createRunRenderer`'s sizing and teardown paths (`09` §12.4 resize and DPR, `13` §9.2 resolution
 * scale), driven through stub `ResizeObserver`, `matchMedia` and host objects. The three.js
 * `WebGLRenderer` is replaced by a recording stub because the headless suite has no GPU; the
 * scene, camera and instanced meshes stay real.
 *
 * Rules protected: `13` §9.2 (drawing buffer = CSS size × DPR × `RESOLUTION_SCALE`), `09` §12.4
 * (a resize or a pixel-ratio change re-sizes the buffer; a repeat of the same size does not).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRunRenderer } from "@/render/scene";
import { fake2dContext } from "./fake-2d-context";

interface StubGl {
  setSizeCalls: Array<[number, number, boolean | undefined]>;
  disposeCalls: number;
  contextLosses: number;
}

const gl = vi.hoisted(() => ({ current: null as null | StubGl }));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class StubWebGLRenderer {
    readonly capabilities = { getMaxAnisotropy: (): number => 1 };
    readonly state: StubGl = { setSizeCalls: [], disposeCalls: 0, contextLosses: 0 };
    constructor() {
      gl.current = this.state;
    }
    setPixelRatio(): void {}
    setSize(width: number, height: number, updateStyle?: boolean): void {
      this.state.setSizeCalls.push([width, height, updateStyle]);
    }
    render(): void {}
    dispose(): void {
      this.state.disposeCalls += 1;
    }
    forceContextLoss(): void {
      this.state.contextLosses += 1;
    }
  }
  return { ...actual, WebGLRenderer: StubWebGLRenderer };
});

type Listener = () => void;

/** A `MediaQueryList` stub: the registered `change` listeners, and a way to fire them. */
class StubMediaQuery {
  readonly listeners = new Set<Listener>();
  constructor(readonly media: string) {}
  addEventListener(type: string, listener: Listener): void {
    if (type === "change") this.listeners.add(listener);
  }
  removeEventListener(type: string, listener: Listener): void {
    if (type === "change") this.listeners.delete(listener);
  }
  fire(): void {
    // `{ once: true }` listeners are removed before they run.
    const due = [...this.listeners];
    this.listeners.clear();
    for (const listener of due) listener();
  }
}

class StubResizeObserver {
  static last: StubResizeObserver | null = null;
  observed: unknown[] = [];
  disconnects = 0;
  constructor(readonly callback: Listener) {
    StubResizeObserver.last = this;
  }
  observe(target: unknown): void {
    this.observed.push(target);
  }
  disconnect(): void {
    this.disconnects += 1;
  }
}

interface Fixture {
  host: HTMLElement & { clientWidth: number; clientHeight: number };
  view: { devicePixelRatio: number; queries: StubMediaQuery[] };
  canvas: { removed: number };
  appended: unknown[];
  state(): StubGl;
}

function fixture(width: number, height: number, devicePixelRatio: number): Fixture {
  const queries: StubMediaQuery[] = [];
  const view = {
    devicePixelRatio,
    queries,
    ResizeObserver: StubResizeObserver,
    matchMedia(media: string): StubMediaQuery {
      const query = new StubMediaQuery(media);
      queries.push(query);
      return query;
    },
  };
  const canvas = {
    removed: 0,
    style: {} as Record<string, string>,
    getContext: () => fake2dContext(),
    remove(): void {
      canvas.removed += 1;
    },
  };
  const doc = { defaultView: view, createElement: () => canvas };
  const appended: unknown[] = [];
  const host = {
    ownerDocument: doc,
    clientWidth: width,
    clientHeight: height,
    appendChild: (node: unknown) => appended.push(node),
  } as unknown as Fixture["host"];
  return {
    host,
    view,
    canvas,
    appended,
    state: () => {
      if (gl.current === null) throw new Error("no renderer was created");
      return gl.current;
    },
  };
}

beforeEach(() => {
  gl.current = null;
  StubResizeObserver.last = null;
});

describe("createRunRenderer — drawing buffer follows the host (13 §9.2, 09 §12.4)", () => {
  it("sizes the buffer to CSS size × the capped device pixel ratio on mount, without touching the canvas style", () => {
    const f = fixture(400, 300, 2);
    createRunRenderer(f.host);
    // DPR 2 renders at the `PRES_MAX_DPR` cap (`09` §10.10), not at the panel ratio.
    expect(f.state().setSizeCalls).toEqual([[600, 450, false]]);
    expect(f.appended).toHaveLength(1);
    expect(StubResizeObserver.last?.observed).toEqual([f.host]);
  });

  it("re-sizes when the observer reports a new host size, and not when the size is unchanged", () => {
    const f = fixture(400, 300, 1);
    createRunRenderer(f.host);
    const observer = StubResizeObserver.last!;
    observer.callback();
    expect(f.state().setSizeCalls).toHaveLength(1);

    f.host.clientWidth = 640;
    f.host.clientHeight = 360;
    observer.callback();
    expect(f.state().setSizeCalls).toEqual([
      [400, 300, false],
      [640, 360, false],
    ]);
  });

  it("re-sizes on a device pixel ratio change and re-arms the query for the new ratio", () => {
    const f = fixture(400, 300, 1);
    createRunRenderer(f.host);
    expect(f.view.queries.map((q) => q.media)).toEqual(["(resolution: 1dppx)"]);

    f.view.devicePixelRatio = 3;
    f.view.queries[0]!.fire();
    // The buffer lands on the cap (`09` §10.10), not on 3× the CSS size.
    expect(f.state().setSizeCalls.at(-1)).toEqual([600, 450, false]);
    expect(f.view.queries.map((q) => q.media)).toEqual([
      "(resolution: 1dppx)",
      "(resolution: 3dppx)",
    ]);
    expect(f.view.queries[0]!.listeners.size).toBe(0);
    expect(f.view.queries[1]!.listeners.size).toBe(1);

    // A drop from 3 to 1.5 re-arms the query, but the capped buffer size is unchanged,
    // so the renderer does not size the GL surface again.
    f.view.devicePixelRatio = 1.5;
    f.view.queries[1]!.fire();
    expect(f.state().setSizeCalls).toHaveLength(2);
    expect(f.view.queries).toHaveLength(3);
  });

  it("an explicit resize() with an unchanged host and ratio does not call setSize again", () => {
    const f = fixture(400, 300, 1);
    const renderer = createRunRenderer(f.host);
    renderer.resize();
    renderer.resize();
    expect(f.state().setSizeCalls).toHaveLength(1);
  });
});

describe("createRunRenderer — dispose", () => {
  it("disconnects the observer, removes the media listener, removes the canvas and loses the context", () => {
    const f = fixture(400, 300, 1);
    const renderer = createRunRenderer(f.host);
    const observer = StubResizeObserver.last!;
    const query = f.view.queries[0]!;
    expect(query.listeners.size).toBe(1);

    renderer.dispose();

    expect(observer.disconnects).toBe(1);
    expect(query.listeners.size).toBe(0);
    expect(f.canvas.removed).toBe(1);
    expect(f.state().disposeCalls).toBe(1);
    expect(f.state().contextLosses).toBe(1);
  });

  it("a second dispose releases nothing twice", () => {
    const f = fixture(400, 300, 1);
    const renderer = createRunRenderer(f.host);
    renderer.dispose();
    renderer.dispose();
    expect(StubResizeObserver.last!.disconnects).toBe(1);
    expect(f.canvas.removed).toBe(1);
    expect(f.state().disposeCalls).toBe(1);
    expect(f.state().contextLosses).toBe(1);
  });

  it("after dispose a late resize callback or ratio change neither sizes the buffer nor re-arms a query", () => {
    const f = fixture(400, 300, 1);
    const renderer = createRunRenderer(f.host);
    const observer = StubResizeObserver.last!;
    const sizedBefore = f.state().setSizeCalls.length;
    renderer.dispose();

    f.host.clientWidth = 900;
    observer.callback();
    renderer.resize();
    f.view.devicePixelRatio = 2;
    f.view.queries[0]!.fire();

    expect(f.state().setSizeCalls).toHaveLength(sizedBefore);
    expect(f.view.queries).toHaveLength(1);
  });
});
