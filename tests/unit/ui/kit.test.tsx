/**
 * The UI v2 kit (`ui/root/kit`): tokens from the palette (`09` §10.8), the button variants,
 * the shared components C13–C17, the i18n catalog fallback and `Intl` formatting (F9), and the
 * self-hosted fonts. Disabled controls carry no handler (`08` §2.4). The components are
 * hook-free trees or pure helpers, so these tests expand them and call their real props.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement, ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PALETTE_HEX } from "@/render/models";
import { RUN_UI_CSS } from "@/ui/root";
import {
  Confirm,
  defineCatalog,
  Flag,
  formatClock,
  formatNumber,
  handleConfirmKey,
  isLocale,
  LaterShelf,
  LocaleMenuView,
  MISSING_KEY_MARK,
  missingKeys,
  moveLocaleFocus,
  Notice,
  resolveStrings,
  scheduleDismiss,
  setMissingKeyFlag,
  TOAST_DISMISS_MS,
  ToastView,
  TOOLTIP_DELAY_MS,
  tooltipPlacement,
  TooltipView,
  WINDOW_CSS,
} from "@/ui/root/kit";
import { FLAG_ROC, FLAG_US } from "@/ui/root/kit/flag-colors";
import { ROC_GRID, ROC_SUN } from "@/ui/root/kit/roc-sun";
import { buildUiCustomProperties, UI_COLOR_TOKENS } from "@/ui/root/ui-tokens";
import {
  BOOT_CATALOG,
  BootScreenView,
  START_CATALOG,
  START_STRINGS,
  StartScreen,
} from "@/ui/start";
import { plain } from "./fixtures";

type El = ReactElement<Record<string, unknown>>;

function expand(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) expand(child as ReactNode, out);
    return out;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return out;
  const el = node as El;
  if (typeof el.type === "function") {
    return expand((el.type as (props: unknown) => ReactNode)(el.props), out);
  }
  if (typeof el.type !== "symbol") out.push(el);
  expand(el.props["children"] as ReactNode, out);
  return out;
}

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((child) => textOf(child as ReactNode)).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node !== "object" || node === null || !("props" in node)) return "";
  const el = node as El;
  if (typeof el.type === "function") {
    return textOf((el.type as (props: unknown) => ReactNode)(el.props));
  }
  return textOf(el.props["children"] as ReactNode);
}

function byTestId(els: readonly El[], id: string): El {
  const found = els.find((el) => el.props["data-testid"] === id);
  if (found === undefined) throw new Error(`no element ${id}`);
  return found;
}

function handlers(el: El): string[] {
  return Object.keys(el.props).filter((key) => /^on[A-Z]/.test(key) && el.props[key] !== undefined);
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe("v2 colour tokens — UI v2 §3.1 from the palette", () => {
  const roles: Record<string, keyof typeof PALETTE_HEX> = {
    sand: "path_sand",
    go: "grass_mid",
    boss: "boss_main",
    danger: "warning",
    bark: "bark",
  };

  it("maps each new role to its palette token", () => {
    const declarations = buildUiCustomProperties();
    for (const [name, token] of Object.entries(roles)) {
      expect(UI_COLOR_TOKENS[name]).toBe(token);
      expect(declarations).toContain(`--hz-${name}:${PALETTE_HEX[token]}`);
    }
  });

  it("mixes the title bar from bark and sand, and keeps the ink scrim", () => {
    const declarations = buildUiCustomProperties();
    expect(declarations).toContain("--hz-bar:color-mix(in srgb,var(--hz-bark) 55%,var(--hz-sand))");
    expect(declarations).toContain("--hz-scrim:rgba(20,18,43,0.55)");
    expect(PALETTE_HEX.ink).toBe("#14122b");
  });

  it("emits the 4px spacing steps, the HUD safe margin and the type sizes", () => {
    const declarations = buildUiCustomProperties();
    expect(declarations).toContain("--hz-space-1:4px");
    expect(declarations).toContain("--hz-space-7:48px");
    expect(declarations).toContain("--hz-safe:24px");
    for (const px of [11, 13, 16, 22, 32, 56])
      expect(declarations).toContain(`--hz-fs-${px}:${px}px`);
  });
});

describe("the C17 flag colours — the one hex exception (tests/unit/render/models/build.test.ts)", () => {
  const flagFile = join("src", "ui", "root", "kit", "flag-colors.ts");

  it("the flag file holds exactly the six flag colours", () => {
    const found = new Set(readFileSync(flagFile, "utf8").match(/#[0-9a-fA-F]{6}\b/g));
    expect([...found].sort()).toEqual(
      ["#b22234", "#ffffff", "#3c3b6e", "#fe0000", "#000095"].sort(),
    );
    expect(Object.values(FLAG_US)).toEqual(["#b22234", "#ffffff", "#3c3b6e"]);
    expect(Object.values(FLAG_ROC)).toEqual(["#fe0000", "#000095", "#ffffff"]);
  });

  it("the kit stylesheet's only hexes are the flag paint", () => {
    const flags = new Set<string>([...Object.values(FLAG_US), ...Object.values(FLAG_ROC)]);
    for (const hex of WINDOW_CSS.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []) {
      expect(flags.has(hex), hex).toBe(true);
    }
  });

  it("paints the ROC flag in the flag colours and carries twelve ray elements", () => {
    const html = renderToString(<Flag flag="roc" size="lg" />);
    expect((html.match(/data-ray="/g) ?? []).length).toBe(12);
    const angles = [...html.matchAll(/data-angle="(\d+)"/g)].map((m) => Number(m[1]));
    angles.sort((a, b) => a - b);
    expect(angles).toEqual([0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]);
    expect(html).toContain(`fill="${FLAG_ROC.red}"`); // the red field
    expect(html).toContain(`fill="${FLAG_ROC.blue}"`); // the blue canton
    const white = new RegExp(`fill="${FLAG_ROC.white}"`, "g");
    expect((html.match(white) ?? []).length).toBe(13); // the disc and the twelve rays
    expect(html).toContain('shape-rendering="crispEdges"'); // the pixel grid stays square
  });

  it("probes the rendered rays: twelve directions, 30 deg apart, each pointing its own way", () => {
    const rays = expand(<Flag flag="roc" />).filter((el) => el.props["data-ray"] !== undefined);
    expect(rays).toHaveLength(12);
    const seen = new Set<number>();
    for (const ray of rays) {
      const angle = Number(ray.props["data-angle"]);
      expect(angle % 30).toBe(0);
      expect(seen.has(angle), `duplicate ray ${angle}`).toBe(false);
      seen.add(angle);
      expect(ray.props["fill"]).toBe(FLAG_ROC.white);
      let tip = { r: -1, deg: 0 };
      for (const run of String(ray.props["d"]).matchAll(/M(\d+) (\d+)h(\d+)/g)) {
        const py = Number(run[2]) + 0.5;
        expect(py).toBeLessThan(ROC_GRID.cantonH); // a ray lives on the blue canton
        for (const px of [Number(run[1]) + 0.5, Number(run[1]) + Number(run[3]) - 0.5]) {
          expect(px).toBeLessThan(ROC_GRID.cantonW);
          const r = Math.hypot(px - ROC_SUN.cx, py - ROC_SUN.cy);
          if (r > tip.r) {
            tip = { r, deg: (Math.atan2(py - ROC_SUN.cy, px - ROC_SUN.cx) * 180) / Math.PI };
          }
        }
      }
      expect(tip.r, `ray ${angle} reaches the sun's rim`).toBeGreaterThan(ROC_SUN.rTip - 2);
      const off = ((((tip.deg - angle) % 360) + 540) % 360) - 180;
      expect(Math.abs(off), `ray ${angle} points at its declared direction`).toBeLessThan(15);
    }
    expect(seen.size).toBe(12); // twelve distinct 30-deg steps cover the whole circle
  });

  it("carries the sun through the menu and keeps the US badge the spec's gradient", () => {
    const zh = expand(
      <LocaleMenuView
        locale="zh-Hant-TW"
        open
        onToggle={() => undefined}
        onPick={() => undefined}
      />,
    );
    // The button flag and the zh row flag carry the sun; the en row flag does not.
    expect(zh.filter((el) => el.props["data-ray"] !== undefined)).toHaveLength(24);
    expect(zh.filter((el) => el.props["data-flag"] === "roc")).toHaveLength(2);
    const enClosed = expand(
      <LocaleMenuView
        locale="en-US"
        open={false}
        onToggle={() => undefined}
        onPick={() => undefined}
      />,
    );
    expect(enClosed.filter((el) => el.props["data-ray"] !== undefined)).toHaveLength(0);
    expect(enClosed.filter((el) => el.type === "svg")).toHaveLength(0);
    const enFlag = enClosed.find((el) => el.props["className"] === "hz-flag");
    expect(enFlag?.props["data-flag"]).toBe("us");
  });

  it("the sprite code holds no Han character (localization-zh-hant.md § 4)", () => {
    const han = new RegExp(
      "[\\u3000-\\u303f\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef]",
    );
    for (const file of ["roc-sun.ts", "flag.tsx"]) {
      const src = readFileSync(join("src", "ui", "root", "kit", file), "utf8");
      expect(han.test(src), file).toBe(false);
    }
  });
});

describe("kit stylesheet — focus, hit targets, motion", () => {
  const rule = (selector: string) =>
    WINDOW_CSS.split("\n").find((line) => line.startsWith(selector)) ?? "";

  it("focus is a 3px --hz-focus outline at a 2px offset", () => {
    expect(rule(".hz-v2 .hz-btn:focus-visible")).toContain(
      "outline:3px solid var(--hz-focus);outline-offset:2px",
    );
  });

  it("buttons, icon buttons, segments, toggles and shelf entries are at least 44px", () => {
    for (const selector of [
      ".hz-v2 .hz-btn{",
      ".hz-v2 .hz-icon-btn{",
      ".hz-v2 .hz-seg button{",
      ".hz-v2 .hz-toggle{",
      ".hz-v2 .hz-later-item{",
      ".hz-v2 .hz-locale-option{",
    ]) {
      expect(rule(selector), selector).toMatch(/min-height:44px/);
    }
    expect(rule(".hz-v2 .hz-icon-btn{")).toMatch(/min-width:44px/);
  });

  it("styles the three variants by data-variant", () => {
    expect(rule('.hz-v2 .hz-btn[data-variant="primary"]{')).toContain("var(--hz-gold)");
    expect(rule('.hz-v2 .hz-btn[data-variant="danger"]{')).toContain("var(--hz-danger)");
    expect(rule(".hz-v2 .hz-btn{")).toContain("var(--hz-cream)");
  });

  it("a window rises and fades, and only fades under reduced motion", () => {
    expect(rule(".hz-v2 .hz-window{")).toContain("animation:hz-rise 160ms ease-out");
    expect(WINDOW_CSS).toContain(
      "@media (prefers-reduced-motion:reduce){.hz-v2 .hz-window{animation-name:hz-fade}}",
    );
    expect(WINDOW_CSS).toMatch(
      /\[data-reduce-motion="true"\] \.hz-v2 \.hz-window[^{]*\{animation-name:hz-fade\}/,
    );
    expect(WINDOW_CSS).toMatch(/@keyframes hz-fade\{from\{opacity:0\}to\{opacity:1\}\}/);
  });

  it("zh-Hant keeps CJK text at 14px or more, in the same Noto Sans TC as every locale", () => {
    const zh = rule(".hz-v2:lang(zh-Hant)");
    expect(zh).toContain("--hz-fs-11:14px");
    expect(zh).toContain("--hz-fs-13:14px");
    expect(rule(".hz-v2{")).toContain("var(--hz-font-ui)");
    expect(WINDOW_CSS).not.toContain("text-transform:uppercase");
  });

  it("the old button rules skip v2 subtrees", () => {
    expect(RUN_UI_CSS).toContain(".hz-overlay .hz-btn:not(.hz-v2 *)");
    expect(RUN_UI_CSS).not.toContain("hz-button");
  });
});

describe("self-hosted fonts", () => {
  it("every @font-face source exists under public/ with an OFL licence beside it", () => {
    const urls = [...WINDOW_CSS.matchAll(/url\("\/(fonts\/[^"]+)"\)/g)].map((m) => m[1] as string);
    expect(urls.length).toBe(5);
    for (const url of urls) expect(existsSync(join("public", url)), url).toBe(true);
    for (const licence of ["NotoSansTC", "Cinzel", "PixelifySans", "Silkscreen", "Cubic11"]) {
      const text = readFileSync(join("public", "fonts", `${licence}-OFL.txt`), "utf8");
      expect(text).toContain("SIL Open Font License");
    }
  });
});

describe("catalog fallback — UI v2 F9", () => {
  const catalog = defineCatalog({ hello: "Hello", bye: "Goodbye" }, { hello: "你好" });
  afterEach(() => setMissingKeyFlag(false));

  it("resolves the locale's own strings and fills a missing key from English", () => {
    expect(resolveStrings(catalog, "zh-Hant-TW")).toEqual({ hello: "你好", bye: "Goodbye" });
    expect(resolveStrings(catalog, "en-US")).toEqual({ hello: "Hello", bye: "Goodbye" });
  });

  it("flags the fallback visibly while the missing-key flag is on", () => {
    setMissingKeyFlag(true);
    expect(resolveStrings(catalog, "zh-Hant-TW")).toEqual({
      hello: "你好",
      bye: `${MISSING_KEY_MARK}Goodbye`,
    });
    expect(resolveStrings(catalog, "en-US").bye).toBe("Goodbye");
  });

  it("lists the keys a locale lacks", () => {
    expect(missingKeys(catalog, "zh-Hant-TW")).toEqual(["bye"]);
    expect(missingKeys(catalog, "en-US")).toEqual([]);
  });

  it("the Start and Boot catalogs have a full zh-Hant-TW draft", () => {
    expect(missingKeys(START_CATALOG, "zh-Hant-TW")).toEqual([]);
    expect(missingKeys(BOOT_CATALOG, "zh-Hant-TW")).toEqual([]);
  });

  it("recognises exactly the two locales", () => {
    expect(isLocale("en-US")).toBe(true);
    expect(isLocale("zh-Hant-TW")).toBe(true);
    expect(isLocale("zh-TW")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});

describe("the locale and the high-contrast HUD stay out of the run (R-16.5)", () => {
  it("no sim file names either setting", () => {
    const offenders = filesUnder(join("src", "sim")).filter((path) =>
      /\blocale\b|highContrastHud/.test(readFileSync(path, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

describe("Intl formatting", () => {
  it("groups numbers by locale", () => {
    expect(formatNumber(12904, "en-US")).toBe("12,904");
    expect(formatNumber(12904, "zh-Hant-TW")).toBe("12,904");
    expect(formatNumber(0.5, "en-US")).toBe("0.5");
  });

  it("formats a clock as m:ss, h:mm:ss from an hour, and clamps bad input to zero", () => {
    expect(formatClock(1122, "en-US")).toBe("18:42");
    expect(formatClock(3723, "zh-Hant-TW")).toBe("1:02:03");
    expect(formatClock(59.9, "en-US")).toBe("0:59");
    expect(formatClock(-5, "en-US")).toBe("0:00");
    expect(formatClock(Number.NaN, "en-US")).toBe("0:00");
  });
});

describe("Start in a locale — the worked example", () => {
  it("renders the zh-Hant-TW draft with lang set, and English by default", () => {
    const zh = expand(<StartScreen onPlay={() => undefined} locale="zh-Hant-TW" />);
    expect(zh[0]?.props["lang"]).toBe("zh-Hant-TW");
    expect(textOf(byTestId(zh, "start-play"))).toContain(START_CATALOG["zh-Hant-TW"].play);
    expect(textOf(byTestId(zh, "start-sign-in"))).toBe("登入 — 本階段尚未開放");

    const en = expand(<StartScreen onPlay={() => undefined} />);
    expect(en[0]?.props["lang"]).toBe("en-US");
    expect(textOf(byTestId(en, "start-play"))).toContain(START_STRINGS.play);
  });

  it("Boot follows the locale", () => {
    const zh = expand(
      <BootScreenView
        status="failed"
        message="x"
        onRetry={() => undefined}
        onBack={() => undefined}
        locale="zh-Hant-TW"
      />,
    );
    expect(textOf(byTestId(zh, "boot-retry"))).toBe("重試 ");
  });
});

describe("C13 notice and toast", () => {
  afterEach(() => vi.useRealTimers());

  it("a notice is one paragraph with its tone; a toast is role=status", () => {
    expect(plain(renderToString(<Notice text="Kept." tone="kept" />))).toBe(
      '<p class="hz-notice" data-tone="kept">Kept.</p>',
    );
    expect(plain(renderToString(<ToastView text="Bought" />))).toBe(
      '<div class="hz-toast" role="status" data-tone="success">Bought</div>',
    );
    // UI v3 §5.8: a refusal toast is announced as an alert and takes the danger bar.
    expect(plain(renderToString(<ToastView text="Not saved" tone="danger" />))).toBe(
      '<div class="hz-toast" role="alert" data-tone="danger">Not saved</div>',
    );
  });

  it("dismisses after 2.4s, not before, and a cancel stops it", () => {
    vi.useFakeTimers();
    expect(TOAST_DISMISS_MS).toBe(2400);
    const onDismiss = vi.fn();
    scheduleDismiss(onDismiss);
    vi.advanceTimersByTime(2399);
    expect(onDismiss).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const cancelled = vi.fn();
    scheduleDismiss(cancelled)();
    vi.advanceTimersByTime(5000);
    expect(cancelled).not.toHaveBeenCalled();
  });
});

describe("C14 confirm", () => {
  const props = {
    title: "Exit run",
    message: "Abandon this run? Essence earned is kept.",
    safeLabel: "Keep playing",
    confirmLabel: "Abandon",
  };

  it("the safe option is the primary and takes focus; the other is the danger variant", () => {
    const onSafe = vi.fn();
    const onConfirm = vi.fn();
    const els = expand(<Confirm {...props} onSafe={onSafe} onConfirm={onConfirm} />);
    const dialog = els[0] as El;
    expect(dialog.props["role"]).toBe("dialog");
    expect(dialog.props["aria-modal"]).toBe("true");
    const safe = byTestId(els, "confirm-safe");
    const danger = byTestId(els, "confirm-danger");
    expect(safe.props["data-variant"]).toBe("primary");
    expect(safe.props["autoFocus"]).toBe(true);
    expect(danger.props["data-variant"]).toBe("danger");
    expect(danger.props["autoFocus"]).toBeUndefined();
    (danger.props["onClick"] as () => void)();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onSafe).not.toHaveBeenCalled();
  });

  it("Esc picks the safe option; other keys pass through", () => {
    const onSafe = vi.fn();
    expect(handleConfirmKey("Enter", onSafe)).toBe(false);
    expect(onSafe).not.toHaveBeenCalled();
    expect(handleConfirmKey("Escape", onSafe)).toBe(true);
    expect(onSafe).toHaveBeenCalledTimes(1);
  });
});

describe("C15 tooltip", () => {
  it("opens after 300ms", () => {
    expect(TOOLTIP_DELAY_MS).toBe(300);
  });

  it("sits on the side away from the nearer screen edge", () => {
    const at = (x: number, y: number) =>
      tooltipPlacement({ left: x - 10, right: x + 10, top: y - 10, bottom: y + 10 }, 1280, 720);
    expect(at(100, 100)).toEqual({ side: "bottom", align: "start" });
    expect(at(1200, 100)).toEqual({ side: "bottom", align: "end" });
    expect(at(100, 650)).toEqual({ side: "top", align: "start" });
    expect(at(1200, 650)).toEqual({ side: "top", align: "end" });
  });

  it("the bubble stays in the tree, hidden while closed", () => {
    const closed = plain(
      renderToString(
        <TooltipView id="t1" open={false} side="top" align="start" content="Detail">
          <button type="button">Slot</button>
        </TooltipView>,
      ),
    );
    expect(closed).toContain('id="t1" role="tooltip"');
    expect(closed).toContain("hidden");
    const open = plain(
      renderToString(
        <TooltipView id="t1" open side="bottom" align="end" content="Detail">
          <button type="button">Slot</button>
        </TooltipView>,
      ),
    );
    expect(open).not.toContain("hidden");
    expect(open).toContain('data-side="bottom" data-align="end"');
  });
});

describe("C16 Later shelf — 08 §2.4", () => {
  const items = [
    { label: "Sign in — not in this phase", testId: "later-sign-in" },
    { label: "Create account — not in this phase" },
  ];

  it("renders each entry as a disabled button with its exact label and no handler", () => {
    const els = expand(<LaterShelf items={items} />);
    const buttons = els.filter((el) => el.type === "button");
    expect(buttons.map((b) => textOf(b))).toEqual(items.map((i) => i.label));
    for (const button of buttons) {
      expect(button.props["disabled"]).toBe(true);
      expect(handlers(button)).toEqual([]);
    }
    expect(byTestId(els, "later-sign-in").type).toBe("button");
  });

  it("titles the shelf in the active locale", () => {
    expect(renderToString(<LaterShelf items={items} />)).toContain("Later · not in this phase");
    expect(renderToString(<LaterShelf items={items} locale="zh-Hant-TW" />)).toContain(
      "稍後 · 本階段尚未開放",
    );
  });
});

describe("C17 language menu", () => {
  it("closed: one button with the flag and code, collapsed", () => {
    const els = expand(
      <LocaleMenuView
        locale="en-US"
        open={false}
        onToggle={() => undefined}
        onPick={() => undefined}
      />,
    );
    const button = byTestId(els, "locale-menu-button");
    expect(button.props["aria-expanded"]).toBe(false);
    expect(textOf(button)).toBe("EN ▾");
    expect(els.some((el) => el.props["role"] === "listbox")).toBe(false);
    expect(els.find((el) => el.props["className"] === "hz-flag")?.props["data-flag"]).toBe("us");
  });

  it("open: the bilingual title and one row per locale, the current one checked", () => {
    const onPick = vi.fn();
    const els = expand(
      <LocaleMenuView locale="zh-Hant-TW" open onToggle={() => undefined} onPick={onPick} />,
    );
    expect(textOf(byTestId(els, "locale-menu-button"))).toBe("中文 ▾");
    expect(
      renderToString(
        <LocaleMenuView locale="zh-Hant-TW" open onToggle={() => undefined} onPick={onPick} />,
      ),
    ).toContain("Language · 語言");
    const en = byTestId(els, "locale-menu-en-US");
    const zh = byTestId(els, "locale-menu-zh-Hant-TW");
    expect(textOf(en)).toBe("English");
    expect(textOf(zh)).toBe("繁體中文✓");
    expect(en.props["aria-selected"]).toBe(false);
    expect(zh.props["aria-selected"]).toBe(true);
    expect(en.props["lang"]).toBe("en-US");
    (en.props["onClick"] as () => void)();
    expect(onPick).toHaveBeenCalledWith("en-US");
  });

  it("arrow keys move and wrap; other keys keep the row", () => {
    expect(moveLocaleFocus(0, "ArrowDown", 2)).toBe(1);
    expect(moveLocaleFocus(1, "ArrowDown", 2)).toBe(0);
    expect(moveLocaleFocus(0, "ArrowUp", 2)).toBe(1);
    expect(moveLocaleFocus(1, "Home", 2)).toBe(0);
    expect(moveLocaleFocus(0, "End", 2)).toBe(1);
    expect(moveLocaleFocus(1, "Enter", 2)).toBe(1);
  });
});
