// `ui/debug/overlay` — the dev overlay's real render path, exercised headlessly
// (15-roadmap.md §3.2, §5 M1 T9; AGENTS.md §4).
//
// 14 §15.5's M1 row records no browser evidence for M1, so this test drives the
// real `renderDebugOverlay` against an in-memory DOM stand-in and asserts the
// rendered text. AGENTS.md §4's operational definition — "a test that still
// passes when the implementation body is deleted" — is what the marker and the
// per-panel assertions guard: `pnpm exec vitest run src/ui/debug/overlay.test.ts`
// with the body of `renderDebugOverlay` replaced by `return null as never;` must
// FAIL.
import { describe, expect, it } from "vitest";
import {
  DEV_OVERLAY_MARKER,
  renderDebugOverlay,
  type DebugDomRoot,
  type DebugOverlayElement,
} from "@/ui/debug";
import type { DebugViewModel } from "@/ui/debug";

/** A minimal DOM element: text, attributes, class and ordered children. */
class FakeElement implements DebugOverlayElement {
  textContent: string | null = null;
  className = "";
  readonly attributes = new Map<string, string>();
  readonly childNodes: FakeElement[] = [];

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  appendChild(child: DebugOverlayElement): void {
    this.childNodes.push(child as FakeElement);
  }

  replaceChildren(): void {
    this.childNodes.length = 0;
  }

  get children(): ArrayLike<DebugOverlayElement> {
    return this.childNodes;
  }

  /** Every descendant's text content, in document order (depth-first). */
  text(): string[] {
    const out: string[] = [];
    if (this.textContent !== null) out.push(this.textContent);
    for (const child of this.childNodes) out.push(...child.text());
    return out;
  }
}

/** A DOM root whose `ownerDocument.createElement` mints a fresh FakeElement. */
function fakeRoot(): FakeElement & { ownerDocument: DebugDomRoot["ownerDocument"] } {
  const root = new FakeElement();
  const ownerDocument = { createElement: (): DebugOverlayElement => new FakeElement() };
  return Object.assign(root, { ownerDocument });
}

function viewModel(): DebugViewModel {
  return {
    tick: 12,
    stateHash: "0x00000000000000ab",
    streamStates: [
      { name: "STREAM_SIM", state: "0x0000000000000001" },
      { name: "STREAM_COMBAT", state: "0x0000000000000002" },
    ],
    systems: [{ name: "PlayerMovementSystem", ms: 0.25, budgetMs: 1.2 }],
    entities: [{ kind: "enemies", count: 0, cap: 250 }],
    pools: [{ kind: "enemy", live: 0, capacity: 320 }],
    hashedFields: [],
    diff: {
      path: "store.Health[3].health",
      system: "DamageSystem",
      a: "100",
      b: "90",
    },
  };
}

describe("renderDebugOverlay — the dev overlay's real render path", () => {
  it("renders the marker element and every M1 deliverable panel", () => {
    const root = fakeRoot();
    renderDebugOverlay(root, viewModel());

    const overlay = root.childNodes[0]!;
    expect(overlay.className).toBe(DEV_OVERLAY_MARKER);
    expect(overlay.attributes.get("data-horden-dev-overlay")).toBe("true");

    const text = overlay.text().join("\n");
    // tick + hash
    expect(text).toContain("tick 12");
    expect(text).toContain("0x00000000000000ab");
    // stream states
    expect(text).toContain("STREAM_SIM 0x0000000000000001");
    expect(text).toContain("STREAM_COMBAT 0x0000000000000002");
    // per-system timing vs budget
    expect(text).toContain("PlayerMovementSystem 0.25/1.20 ms");
    // entity/pool counts vs caps
    expect(text).toContain("enemies 0/250");
    expect(text).toContain("enemy 0/320");
    // hash-diff view names the field AND the system
    expect(text).toContain("store.Health[3].health");
    expect(text).toContain("DamageSystem");
  });

  it("renders 'no divergence' when the diff is null", () => {
    const root = fakeRoot();
    const vm = { ...viewModel(), diff: null };
    renderDebugOverlay(root, vm);
    expect(root.childNodes[0]!.text().join("\n")).toContain("no divergence");
  });

  it("labels an empty panel rather than leaving it blank (AGENTS.md §5)", () => {
    const root = fakeRoot();
    // M1 registers no gameplay systems; the systems panel is empty by design.
    renderDebugOverlay(root, { ...viewModel(), systems: [] });
    const text = root.childNodes[0]!.text().join("\n");
    expect(text).toContain("systems vs budget (13 §2.1)");
    expect(text).toContain("(none)");
  });

  it("renders an uncapped count without a misleading `/0`", () => {
    const root = fakeRoot();
    renderDebugOverlay(root, {
      ...viewModel(),
      entities: [{ kind: "entities", count: 3, cap: 0 }],
    });
    const text = root.childNodes[0]!.text().join("\n");
    expect(text).toContain("entities 3");
    expect(text).not.toContain("entities 3/0");
  });

  it("replaces previous contents on re-render (never accumulates panels)", () => {
    const root = fakeRoot();
    renderDebugOverlay(root, viewModel());
    renderDebugOverlay(root, viewModel());
    expect(root.childNodes).toHaveLength(1);
  });
});
