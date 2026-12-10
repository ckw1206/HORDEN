/**
 * The UI v3 gap pass (`spec-v3.md` §5.2, §5.8; `08` §4.1, §16.1; R-1.17): the six-tab top bar,
 * Camp's role line and two-row launch bar with the Challenge chip group, the Boot states and the
 * round-end overlay header. Rendered to static markup, so every assertion reads what a player
 * and a screen reader get.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CHALLENGE_DEFS } from "@/content/challenges";
import { CHARACTER_DEFS } from "@/content/creatures";
import { CampView, HUB_CSS, HUB_STRINGS, tabLabel } from "@/ui/hub";
import { CreatureDetails } from "@/ui/hub/creature-details";
import { buildCreatureCards } from "@/ui/hub/hub-view";
import { WINDOW_CSS } from "@/ui/root/kit";
import { TopBar } from "@/ui/shell";
import { BootScreenView } from "@/ui/start";
import { START_CSS } from "@/ui/start";
import { LEVEL_UP_CSS } from "@/ui/overlays/level-up/level-up-css";
import { HUB_TABS } from "@/ui/store";

const bar = (active: (typeof HUB_TABS)[number]) =>
  renderToStaticMarkup(
    <TopBar active={active} essenceBalance={1234} goldBalance={56} onTab={vi.fn()} />,
  );

describe("top bar (UI v3 §5.2, 08 §16.1)", () => {
  it("draws six tabs in the 08 §16.1 order, Skill Tree among them (R-15.15)", () => {
    expect(HUB_TABS).toHaveLength(6);
    const html = bar("camp");
    const labels = [...html.matchAll(/data-testid="tab-([a-z]+)"[^>]*>([^<]+)</g)].map((m) => m[2]);
    expect(labels).toEqual(HUB_TABS.map((tab) => tabLabel(HUB_STRINGS, tab)));
    expect(labels).toContain("Skill Tree");
  });

  it("marks exactly the active tab aria-current=page, whichever it is", () => {
    for (const tab of HUB_TABS) {
      const html = bar(tab);
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`aria-current="page"[^>]*data-testid="tab-${tab}"`));
    }
  });

  it("flanks the tab strip with the Q and E keycaps, and leads each chip with a glyph tile", () => {
    const html = bar("camp");
    const q = html.indexOf(">Q<");
    const nav = html.indexOf("<nav");
    const e = html.indexOf(">E<");
    expect(q).toBeGreaterThan(-1);
    expect(q).toBeLessThan(nav);
    expect(e).toBeGreaterThan(html.indexOf("</nav>"));
    expect(html).toMatch(/data-kind="essence"[^>]*><svg[^>]*data-glyph="essence"/);
    expect(html).toMatch(/data-kind="gold"[^>]*><svg[^>]*data-glyph="coins"/);
    expect(html).toMatch(/1,234<span[^>]*> Essence<\/span>/);
    expect(html).toMatch(/56<span[^>]*> Gold<\/span>/);
  });

  it("scrolls the strip sideways and never wraps or shrinks a label", () => {
    expect(HUB_CSS).toMatch(/\.hz-tabs\{[^}]*flex-wrap:nowrap[^}]*overflow-x:auto/);
    expect(HUB_CSS).toMatch(/\.hz-tab-btn\{[^}]*flex:none;white-space:nowrap/);
    expect(HUB_CSS).toMatch(/\.hz-tab-btn\{[^}]*height:44px;[^}]*var\(--hz-fs-16\)/);
    expect(HUB_CSS).toMatch(
      /aria-current="page"\]\{background:linear-gradient\(var\(--hz-gold-light\),var\(--hz-gold\)\);border-color:var\(--hz-ink\)/,
    );
  });
});

describe("Camp (UI v3 §5.2, R-1.17, 08 §16.4)", () => {
  const cards = buildCreatureCards(CHARACTER_DEFS, ["emberling"]);
  const camp = (challengeId: string | null) =>
    renderToStaticMarkup(
      <CampView
        cards={cards}
        selectedId="emberling"
        mode="classic"
        difficulty="Normal"
        challengeId={challengeId}
        regions={["A", "B", "C"]}
        onSelect={vi.fn()}
        onMode={vi.fn()}
        onDifficulty={vi.fn()}
        onChallenge={vi.fn()}
        onBegin={vi.fn()}
      />,
    );

  it("shows the class role line under the name, not the creature's own description", () => {
    const html = camp(null);
    const card = cards.find((c) => c.id === "emberling");
    expect(card?.roleLine).not.toBe("");
    expect(card?.description).not.toBe(card?.roleLine);
    expect(html).toContain(`<strong>${card?.className}</strong>`);
    expect(html).toContain(`data-testid="detail-description">${card?.roleLine}</p>`);
    expect(html).not.toContain(card?.description ?? "never");
  });

  it("falls back to the creature's own description when it is not a played class (Collection)", () => {
    const base = CHARACTER_DEFS[0]!;
    const stray = { ...base, id: "stray", classId: "no_such_class" } as unknown as typeof base;
    const [card] = buildCreatureCards([stray], ["stray"]);
    expect(card?.roleLine).toBe("");
    expect(card?.description).not.toBe("");
    const html = renderToStaticMarkup(<CreatureDetails card={card!} strings={HUB_STRINGS} />);
    expect(html).toContain(`data-testid="detail-description">${card?.description}</p>`);
  });

  it("lists the class's stat modifiers as a Class traits block (職業特性) with signed percentages", () => {
    const html = camp(null);
    expect(html).toContain('data-testid="detail-traits"');
    expect(html).toContain('data-testid="detail-trait-areaDamagePct"');
    expect(html).toContain("Area damage");
    expect(html).toContain("+25%");
    expect(html).toContain("\u221235%");
    const zh = renderToStaticMarkup(
      <CampView
        cards={buildCreatureCards(CHARACTER_DEFS, ["emberling"], undefined, "zh-Hant-TW")}
        selectedId="emberling"
        mode="classic"
        difficulty="Normal"
        regions={[]}
        onSelect={vi.fn()}
        onMode={vi.fn()}
        onDifficulty={vi.fn()}
        onBegin={vi.fn()}
        locale="zh-Hant-TW"
      />,
    );
    expect(zh).toContain("職業特性");
    expect(zh).toContain("範圍傷害");
    expect(zh).toContain("普攻速度");
  });

  it("draws each roster card as a framed hero card with a state tag, the same size in every state", () => {
    const html = camp(null);
    expect(html).toContain('data-hero="mage"');
    expect(html).toContain("hz-charcard-art");
    expect(html).toContain('class="hz-charcard-emblem"');
    expect(html).toContain("hz-charcard-tag");
    expect(HUB_CSS).toMatch(/\.hz-v2 \.hz-charcard\{width:100%/);
  });

  it("lays one setup panel out as the choices, then the summary and Begin run", () => {
    const html = camp(null);
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    const order = ["mode-group", "difficulty-group", "challenge-group", "run-summary", "begin-run"];
    const found = order.map(at);
    expect(Math.min(...found)).toBeGreaterThan(at("launch-bar"));
    expect(found).toEqual([...found].sort((x, y) => x - y));
  });

  it("reads the chosen mode, difficulty and challenge back in the summary", () => {
    const summary = (html: string) =>
      html.slice(html.indexOf('data-testid="run-summary"'), html.indexOf("</dl>"));
    const carnival = CHALLENGE_DEFS.find((def) => def.id === "carnival")!;
    expect(summary(camp("carnival"))).toContain("<span>Classic</span><span>Normal</span>");
    expect(summary(camp("carnival"))).toContain(`<span>${carnival.displayName}</span>`);
    expect(summary(camp(null))).not.toContain(carnival.displayName);
  });

  it("draws previous and next buttons around the preview", () => {
    const html = camp(null);
    expect(html).toContain('aria-label="Previous creature" data-testid="camp-prev"');
    expect(html).toContain('aria-label="Next creature" data-testid="camp-next"');
  });

  it("draws None plus every challenge in registry order as one radio group, one checked", () => {
    const html = camp("carnival");
    const ids = [...html.matchAll(/data-testid="challenge-([a-z_]+)"/g)]
      .map((m) => m[1])
      .filter((id) => id !== "group" && id !== "row" && id !== "description");
    expect(ids).toEqual(["none", ...CHALLENGE_DEFS.map((def) => def.id)]);
    const group = html.slice(html.indexOf('data-testid="challenge-group"'));
    expect(group.match(/type="radio"/g)).toHaveLength(CHALLENGE_DEFS.length + 1);
    expect(group.match(/checked=""/g)).toHaveLength(1);
    expect(group).toMatch(/data-testid="challenge-carnival"[^>]*checked=""/);
    expect(html).toContain("Challenge · Optional, laid over either mode");
  });

  it("shows the chosen challenge's description, and none for None", () => {
    const carnival = CHALLENGE_DEFS.find((def) => def.id === "carnival");
    expect(carnival).toBeDefined();
    expect(camp("carnival")).toContain(
      `data-testid="challenge-description">${carnival?.description.replace(/'/g, "&#x27;")}`,
    );
    expect(camp(null)).not.toContain("challenge-description");
  });

  it("is absent without a handler, like the other launch controls", () => {
    expect(
      renderToStaticMarkup(
        <CampView
          cards={cards}
          selectedId="emberling"
          mode="survival"
          difficulty="Normal"
          regions={[]}
          onSelect={vi.fn()}
          onMode={vi.fn()}
          onDifficulty={vi.fn()}
          onBegin={vi.fn()}
        />,
      ),
    ).not.toContain("challenge-group");
  });
});

describe("Boot states (UI v3 §5.8, 08 §2.3)", () => {
  it("loading: a status line and a progress bar, Back with its Esc keycap", () => {
    const html = renderToStaticMarkup(
      <BootScreenView status="loading" message="" onRetry={vi.fn()} onBack={vi.fn()} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading content…");
    expect(html).toContain("<progress");
    expect(html).not.toContain('role="alert"');
    expect(html).toMatch(/Back <kbd[^>]*>Esc<\/kbd>/);
  });

  it("failed: an alert with the two lines, Retry with Enter and Back with Esc", () => {
    const html = renderToStaticMarkup(
      <BootScreenView status="failed" message="bad" onRetry={vi.fn()} onBack={vi.fn()} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("The game could not start");
    expect(html).toContain("The content did not load.");
    expect(html).toMatch(/Retry <kbd[^>]*>Enter<\/kbd>/);
    expect(html).toMatch(/Back <kbd[^>]*>Esc<\/kbd>/);
    expect(START_CSS).toContain(
      '.hz-boot[data-status="failed"]) .hz-window-bar{background:var(--hz-ember)',
    );
  });
});

describe("dialog and overlay styling (UI v3 §5.8)", () => {
  it("the confirm dialog's title strip is ember to danger, the toast's mark green or danger", () => {
    expect(WINDOW_CSS).toContain(
      ".hz-confirm .hz-window-bar{background:linear-gradient(var(--hz-ember),var(--hz-danger))}",
    );
    expect(WINDOW_CSS).toMatch(/\.hz-toast::before\{[^}]*width:10px[^}]*background:var\(--hz-go\)/);
    expect(WINDOW_CSS).toContain(
      '.hz-toast[data-tone="danger"]::before{background:var(--hz-danger)}',
    );
  });

  it("the round-end header is gold outlined caps", () => {
    expect(LEVEL_UP_CSS).toContain(
      '.hz-level-up[data-source="round"] .hz-level-up-title{color:var(--hz-gold)}',
    );
    expect(LEVEL_UP_CSS).toMatch(/\.hz-level-up-title\{[^}]*text-shadow:var\(--hz-ink-outline\)/);
  });
});

describe("creature details window (UI v3 §5.2, R-15.8, R-20.1, R-21.2, R-23.3)", () => {
  const cards = buildCreatureCards(CHARACTER_DEFS, ["emberling"]);

  it("prints each creature's real max health", () => {
    for (const card of cards) {
      const def = CHARACTER_DEFS.find((d) => d.id === card.id)!;
      expect(card.maxHealth).toBe(String(def.baseMaxHealth));
    }
  });

  it("draws the four icon tiles from the class record, and the dash and weapon words", () => {
    const html = renderToStaticMarkup(
      <CampView
        cards={cards}
        selectedId="emberling"
        mode="classic"
        difficulty="Normal"
        regions={[]}
        onSelect={vi.fn()}
        onMode={vi.fn()}
        onDifficulty={vi.fn()}
        onBegin={vi.fn()}
      />,
    );
    for (const id of ["starting-ability", "ultimate", "dash", "weapon"]) {
      expect(html).toContain(`data-testid="detail-${id}"`);
    }
    const emberling = cards.find((c) => c.id === "emberling")!;
    expect(emberling.dashStyle).not.toBeNull();
    expect(emberling.weaponType).not.toBeNull();
    expect(html).toMatch(/Weapon<\/span><strong[^>]*>(Bow|Staff|Axe|Greatsword)</);
  });
});
