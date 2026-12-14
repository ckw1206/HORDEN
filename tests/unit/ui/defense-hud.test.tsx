/**
 * Vigil of Solenne's HUD and altar (D-682): the key table sends the right command only while the
 * run is live, the bar and the altar draw the view they are given, and every string has its
 * zh-Hant twin.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DefenseUiView } from "@/core/contracts";
import { OMENS, VOWS } from "@/content/defense";
import { AltarPanel, GoddessBar, altarCommandForKey } from "@/ui/hud/defense-hud";
import { DEFENSE_CATALOG, defenseStrings } from "@/ui/hud/defense-strings";
import { plain } from "./fixtures";

function view(patch: Partial<DefenseUiView> = {}): DefenseUiView {
  return {
    phase: "PREP",
    round: 6,
    rounds: 20,
    prepSeconds: 18,
    remaining: 0,
    hp: 1200,
    hpMax: 1500,
    ward: 0,
    devotion: 135,
    tiers: [1, 0, 2, 0],
    costs: [80, 40, 140, 40],
    canBuy: [true, true, false, true],
    kindlingCost: 30,
    canKindle: true,
    vowOffer: [],
    vow: -1,
    omen: -1,
    elite: false,
    boss: false,
    watching: 0,
    fallen: 0,
    reviveCost: 250,
    canRevive: false,
    lanesMask: 0b0111,
    carried: 0,
    anchorsLeft: 0,
    braziersLit: 0,
    kindle: false,
    roundsCleared: 5,
    devotionEarned: 400,
    live: true,
    ...patch,
  };
}

describe("altar keys", () => {
  it("1-4 buy the branch, 5 drinks, Enter begins the round in the prep", () => {
    const v = view();
    expect(altarCommandForKey("Digit1", v)).toEqual({ kind: "buy", branch: 0 });
    expect(altarCommandForKey("Digit4", v)).toEqual({ kind: "buy", branch: 3 });
    expect(altarCommandForKey("Digit5", v)).toEqual({ kind: "kindling" });
    expect(altarCommandForKey("Enter", v)).toEqual({ kind: "skipPrep" });
    expect(altarCommandForKey("KeyW", v)).toBeNull();
  });

  it("answers only in live play, so a level-up screen's digit keys buy nothing", () => {
    expect(altarCommandForKey("Digit1", view({ live: false }))).toBeNull();
  });

  it("6-8 swear the offered vow and 9 declines, only while an offer stands", () => {
    expect(altarCommandForKey("Digit6", view())).toBeNull();
    const offered = view({ vowOffer: [0, 2, 4] });
    expect(altarCommandForKey("Digit7", offered)).toEqual({ kind: "vow", index: 1 });
    expect(altarCommandForKey("Digit9", offered)).toEqual({ kind: "vow", index: -1 });
  });

  it("drinks during the assault but buys nothing", () => {
    const v = view({ phase: "ASSAULT" });
    expect(altarCommandForKey("Digit5", v)).toEqual({ kind: "kindling" });
    expect(altarCommandForKey("Digit1", v)).toBeNull();
  });

  it("banks or kindles on after the final round", () => {
    const v = view({ phase: "KINDLE", kindle: true });
    expect(altarCommandForKey("Digit1", v)).toEqual({ kind: "kindle", endless: false });
    expect(altarCommandForKey("Digit2", v)).toEqual({ kind: "kindle", endless: true });
  });
});

describe("goddess bar and altar", () => {
  const t = defenseStrings("en-US");

  it("draws her health, the round, the timer and Devotion", () => {
    const html = plain(renderToString(<GoddessBar view={view()} t={t} />));
    expect(html).toContain("Solenne");
    expect(html).toContain("1200 / 1500");
    expect(html).toContain("Round 6 / 20");
    expect(html).toContain("Next round in 18s");
    expect(html).toContain("135");
  });

  it("names an elite round's omen and the vow in force", () => {
    const html = plain(
      renderToString(
        <GoddessBar
          view={view({ elite: true, omen: 0, vow: VOWS.findIndex((v) => v.id === "wrath") })}
          t={t}
        />,
      ),
    );
    expect(html).toContain("Elite round");
    expect(html).toContain(`Omen: ${t[`omen_${OMENS[0]!.id}` as keyof typeof t]}`);
    expect(html).toContain("Vow of Wrath");
  });

  it("shows which teammate a fallen hero watches (D-706)", () => {
    const html = plain(renderToString(<GoddessBar view={view({ watching: 2 })} t={t} />));
    expect(html).toContain("watching player 2");
    expect(plain(renderToString(<GoddessBar view={view()} t={t} />))).not.toContain("hero-down");
  });

  it("offers a revive at the altar only while a hero is down, on key 0 (D-706)", () => {
    expect(plain(renderToString(<AltarPanel view={view()} t={t} send={vi.fn()} />))).not.toContain(
      'data-testid="revive"',
    );
    expect(altarCommandForKey("Digit0", view())).toBeNull();
    const down = view({ fallen: 1, canRevive: true });
    const html = plain(renderToString(<AltarPanel view={down} t={t} send={vi.fn()} />));
    expect(html).toContain('data-testid="revive"');
    expect(html).toContain("250 Devotion");
    expect(altarCommandForKey("Digit0", down)).toEqual({ kind: "revive" });
  });

  it("lists the four branches with cost and keys, disables what cannot be bought, and has the Draught", () => {
    const html = plain(renderToString(<AltarPanel view={view()} t={t} send={vi.fn()} />));
    for (const id of ["radiance", "aegis", "bounty", "grace"])
      expect(html).toContain(`data-testid="branch-${id}"`);
    expect(html).toContain("80 Devotion");
    expect(html).toMatch(/data-branch="bounty" data-buyable="false"[^>]*disabled/);
    expect(html).toContain('data-testid="kindling"');
    expect(html).toContain('data-testid="begin-round"');
  });

  it("offers the vows when the prep carries them", () => {
    const html = plain(
      renderToString(<AltarPanel view={view({ vowOffer: [0, 1, 2] })} t={t} send={vi.fn()} />),
    );
    expect(html).toContain('data-testid="vow-offer"');
    expect(html).toContain("Vow of Embers");
  });

  it("shows the bank-or-kindle choice after round 20", () => {
    const html = plain(
      renderToString(
        <AltarPanel view={view({ phase: "KINDLE", kindle: true })} t={t} send={vi.fn()} />,
      ),
    );
    expect(html).toContain("Bank the victory");
    expect(html).toContain("Kindle on");
  });

  it("is absent outside the prep and the choice", () => {
    expect(
      renderToString(<AltarPanel view={view({ phase: "ASSAULT" })} t={t} send={vi.fn()} />),
    ).toBe("");
  });
});

describe("defense strings", () => {
  it("has a zh-Hant string, different from the English, for every key", () => {
    const en = DEFENSE_CATALOG["en-US"];
    const zh = DEFENSE_CATALOG["zh-Hant-TW"] as Record<string, string>;
    for (const key of Object.keys(en)) {
      expect(zh[key], key).toBeDefined();
      if (!["goddessTitle"].includes(key))
        expect(zh[key], key).not.toBe((en as Record<string, string>)[key]);
    }
  });
});
