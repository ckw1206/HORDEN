// `app/dev/dev-entry` + `debug-host` — the dev entry's gate and the overlay
// driven by a real view-model (15-roadmap.md §3.2, §5; AGENTS.md §6).
//
// The exit gate's two halves are proven here at the producer level:
//  * "works" — the overlay's real render path is driven by a view-model built
//    from a real `Sim`, and the gate mounts only when both conditions hold;
//  * "absent from the production build" — the gate is proven in BOTH directions
//    (a one-directional check cannot tell "correctly gated" from "never built":
//    AGENTS.md §6).
// The dist/ grep half is the `pnpm run build` evidence, run in the task report.
import { describe, expect, it } from "vitest";
import { DEV_OVERLAY_MARKER } from "@/ui/debug";
import { SoAStore } from "@/sim/ecs";
import { createM2ComponentStores } from "@/sim/combat";
import {
  buildAllowsOverlay,
  createDebugHost,
  buildDebugViewModel,
  mountDevOverlay,
  urlRequestsOverlay,
  DEV_FIXTURE_CONTENT_VERSION,
  type DevDebugHost,
} from "@/app/dev";
import { buildFixtureSim, fixtureByName, DEV_FIXTURES } from "./fixture-loader";

/** A minimal DOM element (the mount root): createElement, appendChild, listeners. */
class FakeEl {
  textContent: string | null = null;
  className = "";
  readonly attributes = new Map<string, string>();
  readonly childNodes: FakeEl[] = [];
  readonly ownerDocument: { createElement: (tag: string) => FakeEl };

  constructor() {
    this.ownerDocument = { createElement: (): FakeEl => new FakeEl() };
  }

  appendChild(child: FakeEl): void {
    this.childNodes.push(child);
  }

  replaceChildren(): void {
    this.childNodes.length = 0;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  addEventListener(): void {
    // The controls' handlers are attached; activation is out of scope for this
    // headless test, which asserts the buttons exist rather than simulating them.
  }

  /** Every descendant's class name, depth-first. */
  classes(): string[] {
    const out: string[] = [];
    if (this.className) out.push(this.className);
    for (const child of this.childNodes) out.push(...child.classes());
    return out;
  }

  /** Every descendant's text content, depth-first. */
  texts(): string[] {
    const out: string[] = [];
    if (this.textContent !== null) out.push(this.textContent);
    for (const child of this.childNodes) out.push(...child.texts());
    return out;
  }
}

function mount(isDev: boolean | undefined, query: string): { root: FakeEl; mounted: boolean } {
  const root = new FakeEl();
  const mounted = mountDevOverlay(
    root as unknown as HTMLElement,
    isDev,
    new URLSearchParams(query),
  );
  return { root, mounted };
}

describe("dev overlay gate (D-11: build-time flag AND URL parameter)", () => {
  it("does NOT mount in a production build even with the URL parameter", () => {
    const { root, mounted } = mount(false, "?debug=1");
    expect(mounted).toBe(false);
    expect(root.classes()).not.toContain(DEV_OVERLAY_MARKER);
  });

  it("does NOT mount in dev without the URL parameter", () => {
    const { mounted } = mount(true, "");
    expect(mounted).toBe(false);
  });

  it("mounts in dev with ?debug=1 and renders the overlay marker + controls", () => {
    const { root, mounted } = mount(true, "?debug=1");
    expect(mounted).toBe(true);
    expect(root.classes()).toContain(DEV_OVERLAY_MARKER);
    // Real controls, not a label that does nothing (AGENTS.md §5).
    const labels = root.texts();
    expect(labels).toContain("advance 1 tick");
    expect(labels).toContain("pause");
    expect(labels).toContain("resume");
  });
});

describe("gate predicates in both directions (AGENTS.md §6)", () => {
  it("urlRequestsOverlay requires `debug=1`, not mere presence", () => {
    expect(urlRequestsOverlay(new URLSearchParams("?debug=1"))).toBe(true);
    expect(urlRequestsOverlay(new URLSearchParams("?debug=0"))).toBe(false);
    expect(urlRequestsOverlay(new URLSearchParams("?debug"))).toBe(false);
    expect(urlRequestsOverlay(new URLSearchParams(""))).toBe(false);
  });

  it("buildAllowsOverlay defaults to off when the flag is absent", () => {
    expect(buildAllowsOverlay(true)).toBe(true);
    expect(buildAllowsOverlay(false)).toBe(false);
    expect(buildAllowsOverlay(undefined)).toBe(false);
  });
});

describe("debug host — driving stepSimulation, never mutating sim state", () => {
  it("builds a view-model from a real sim: tick, hash, and every stream state", () => {
    const host = createDebugHost();
    const vm = host.current();
    expect(vm.tick).toBe(0);
    expect(vm.stateHash).toMatch(/^0x[0-9a-f]{16}$/);
    expect(vm.streamStates.map((s) => s.name)).toEqual([
      "STREAM_SIM",
      "STREAM_COMBAT",
      "STREAM_LOOT",
      "STREAM_CHOICE",
      "STREAM_COSMETIC",
      "STREAM_EVENT",
      "STREAM_GEAR",
      "STREAM_FIND",
    ]);
  });

  it("step(n) advances the sim by exactly n whole ticks", () => {
    const host = createDebugHost();
    expect(host.step(7).tick).toBe(7);
    expect(host.step(3).tick).toBe(10);
    expect(host.current().tick).toBe(10);
  });

  it("pause/resume toggle only the host's auto-step flag", () => {
    const host: DevDebugHost = createDebugHost();
    expect(host.autoStepping).toBe(false);
    host.resume();
    expect(host.autoStepping).toBe(true);
    host.pause();
    expect(host.autoStepping).toBe(false);
  });

  it("loadFixture resets to the fixture's tick 0 and rejects an unknown name", () => {
    const host = createDebugHost();
    host.step(5);
    expect(host.loadFixture("golden").tick).toBe(0);
    expect(() => host.loadFixture("nope")).toThrow(/no fixture named/);
  });

  it("each fixture builds the same world twice (pure in its config)", () => {
    const f = fixtureByName("golden");
    const a = buildFixtureSim(f);
    const b = buildFixtureSim(f);
    expect(a.sim.world.tick).toBe(b.sim.world.tick);
    expect(a.sim.world.contentVersion).toBe(DEV_FIXTURE_CONTENT_VERSION);
    expect(DEV_FIXTURES.length).toBeGreaterThan(0);
  });
});

describe("hash-diff view — localises a corrupted field to the right field and system", () => {
  it("reports no divergence for an unchanged tick, then names the moved field", () => {
    const run = buildFixtureSim(fixtureByName("golden"));
    // Give the world a store so a store field can diverge (not just the tick),
    // which is what makes this a *field and system* localisation test.
    const store = new SoAStore([
      "health",
      "maxHealth",
      "shield",
      "shieldMax",
      "regen",
      "invulnerableUntilTick",
      "dyingUntilTick",
    ]);
    const healthyRow = {
      health: 100,
      maxHealth: 100,
      shield: 0,
      shieldMax: 0,
      regen: 0,
      invulnerableUntilTick: -1,
      dyingUntilTick: -1,
    };
    store.set(3, { ...healthyRow });
    // Keep every store the real world builds and swap in this hand-made `Health`
    // store. Replacing the map wholesale with `[["Health", store]]` would drop
    // the other stores, and the fold fails loudly on a missing store, so a fixture
    // world must carry the stores a real one does
    // (`sim/hash/store-construction`). `createM2ComponentStores` is the single
    // declaration site, so this stays correct as stores are added.
    const byName = createM2ComponentStores();
    byName.set("Health", store);
    run.sim.world.stores = { byName };

    const base = buildDebugViewModel(run.sim, null);
    expect(base.diff).toBeNull();
    expect(base.hashedFields.some((f) => f.path === "store.Health[3].health")).toBe(true);

    // Corrupt the field and diff against the baseline trace.
    store.set(3, { ...healthyRow, health: 90 });
    const corrupted = buildDebugViewModel(run.sim, base.hashedFields);

    expect(corrupted.diff).not.toBeNull();
    expect(corrupted.diff?.path).toBe("store.Health[3].health");
    expect(corrupted.diff?.system).toBe("store:Health");
    expect(corrupted.diff?.a).toBe("100");
    expect(corrupted.diff?.b).toBe("90");
  });

  it("localises the TICK when the only change is the advanced tick", () => {
    const host = createDebugHost();
    host.captureBaseline();
    const after = host.step(1);
    expect(after.diff?.path).toBe("tick");
    expect(after.diff?.system).toBe("tick");
  });
});
