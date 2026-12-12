/**
 * `app/shell/notices`: the strip's placement below the hub's top bar, and its replace-by-key,
 * de-duplication, stacking, `lang` and dismiss behaviour (R-1.22's notice relies on the
 * replace-by-key line and on the hub staying navigable while it stands, `08` §13).
 *
 * The unit environment has no DOM, so a minimal element stands in for the few members
 * `mountNotices` touches.
 */
import { describe, expect, it } from "vitest";
import { mountNotices } from "@/app/shell/notices";
import { HUB_TOPBAR_HEIGHT_PX } from "@/ui";
import { HUB_CSS } from "@/ui/hub";

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly style = { cssText: "" };
  readonly ownerDocument: { createElement(tag: string): FakeElement };
  parent: FakeElement | null = null;
  lang = "";
  type = "";
  textContent = "";
  private readonly attrs = new Map<string, string>();
  private readonly listeners = new Map<string, Array<() => void>>();

  constructor(
    readonly tag: string,
    doc?: { createElement(tag: string): FakeElement },
  ) {
    this.ownerDocument = doc ?? { createElement: (t) => new FakeElement(t, this.ownerDocument) };
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  appendChild(child: FakeElement): void {
    child.parent = this;
    this.children.push(child);
  }
  append(...nodes: FakeElement[]): void {
    for (const node of nodes) this.appendChild(node);
  }
  remove(): void {
    const siblings = this.parent?.children;
    if (siblings === undefined) return;
    siblings.splice(siblings.indexOf(this), 1);
    this.parent = null;
  }
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  click(): void {
    for (const listener of this.listeners.get("click") ?? []) listener();
  }
}

function mount() {
  const root = new FakeElement("div");
  const notices = mountNotices(root as unknown as HTMLElement);
  const strip = root.children[0]!;
  const lines = () => strip.children;
  const texts = () => lines().map((line) => line.children[0]!.textContent);
  return { notices, strip, lines, texts };
}

describe("the notices strip (R-1.22, `08` §13)", () => {
  it("starts 8px below the hub's top bar, so a standing line never covers the tabs", () => {
    const { strip } = mount();
    const top = /(?:^|;)top:calc\((\d+)px \* var\(--hz-hub-scale, 1\) \+ (\d+)px\)/.exec(
      strip.style.cssText,
    );
    expect(top?.[1]).toBe(String(HUB_TOPBAR_HEIGHT_PX));
    expect(top?.[2]).toBe("8");
    expect(strip.style.cssText).toContain("position:fixed");
  });

  it("the top bar it clears is drawn at the same height the strip reads", () => {
    const topbar = HUB_CSS.split("\n").find((line) => line.startsWith(".hz-v2 .hz-topbar{"));
    expect(topbar).toMatch(new RegExp(`[{;]height:${HUB_TOPBAR_HEIGHT_PX}px;`));
    expect(topbar).toContain("box-sizing:border-box");
  });

  it("a second line under the same key replaces the first: one line, the newer text", () => {
    const { notices, lines, texts } = mount();
    notices.notify("old text", { key: "k" });
    notices.notify("new text", { key: "k" });
    expect(lines()).toHaveLength(1);
    expect(texts()).toEqual(["new text"]);
  });

  it("the same text and key twice leaves one line", () => {
    const { notices, lines } = mount();
    notices.notify("same", { key: "k" });
    notices.notify("same", { key: "k" });
    expect(lines()).toHaveLength(1);
  });

  it("different keys, or no key, stack", () => {
    const { notices, texts } = mount();
    notices.notify("a", { key: "k1" });
    notices.notify("b", { key: "k2" });
    notices.notify("c");
    notices.notify("d");
    expect(texts()).toEqual(["a", "b", "c", "d"]);
  });

  it("the message carries the lang passed in, and none when none is passed", () => {
    const { notices, lines } = mount();
    notices.notify("tagged", { lang: "zh-Hant-TW" });
    notices.notify("untagged");
    const [tagged, untagged] = lines();
    expect(tagged!.children[0]!.lang).toBe("zh-Hant-TW");
    expect(untagged!.children[0]!.lang).toBe("");
  });

  it("the Dismiss button reads in the line's language (D-671)", () => {
    const { notices, lines } = mount();
    notices.notify("zh line", { lang: "zh-Hant-TW" });
    notices.notify("en line", { lang: "en-US" });
    notices.notify("no lang");
    expect(lines().map((line) => line.children[1]!.textContent)).toEqual([
      "關閉",
      "Dismiss",
      "Dismiss",
    ]);
  });

  it("Dismiss removes its line and leaves the others", () => {
    const { notices, lines, texts } = mount();
    notices.notify("first");
    notices.notify("second");
    const dismiss = lines()[0]!.children[1]!;
    expect(dismiss.textContent).toBe("Dismiss");
    dismiss.click();
    expect(texts()).toEqual(["second"]);
  });
});
