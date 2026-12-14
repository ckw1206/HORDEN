/** `app/cloud` leaderboard controller and the panel (`17` §15.5, §15.6, D-653). */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  boardHeroes,
  buildClaim,
  createLeaderboardController,
  isRankable,
  VERDICT_POLL_MS,
} from "@/app/cloud/leaderboard-controller";
import type { RecordedRun } from "@/app/run";
import type {
  BoardRow,
  CloudClient,
  LeaderboardClient,
  MySubmission,
  ProfileResult,
} from "@/services/cloud";
import { CHARACTER_DEFS } from "@/content/creatures";
import {
  formatClearTime,
  LeaderboardNamePrompt,
  LeaderboardRows,
  LEADERBOARD_IDLE_STATE,
} from "@/ui/settings";
import type { LeaderboardPort, LeaderboardUiState } from "@/ui/settings";

const HEROES = [{ id: "emberling", name: "Maren (Mage)", nameZhHant: "瑪倫（法師）" }];

function run(over: Partial<RecordedRun> = {}): RecordedRun {
  return {
    tape: {
      blob: new Uint8Array([31, 139, 8, 0, 1, 2, 3]),
      finalHash: "0123456789abcdef",
      ticks: 99,
    },
    result: {
      outcome: "failure",
      score: 321,
      runTimeS: 77.5,
      runSeed: 5,
      mode: "survival",
    } as unknown as RecordedRun["result"],
    setup: { mode: "survival", creatureId: "emberling", difficulty: "Normal" },
    seed: 5,
    contentVersion: "m3-1",
    hasBuild: false,
    ...over,
  };
}

function harness(opts: { signedIn?: boolean; profile?: boolean; hidden?: boolean } = {}) {
  const timers: Array<() => void> = [];
  const notices: string[] = [];
  const submissions: MySubmission[] = [];
  const rows: BoardRow[] = [];
  let profile =
    opts.profile === false ? null : { displayName: "Ada", hidden: opts.hidden === true };
  const sessionListeners = new Set<(s: { userId: string } | null) => void>();
  const lb = {
    join: vi.fn(async () => {
      if (profile !== null) return { ...profile, created: false };
      profile = { displayName: "Player 1A2B3C", hidden: false };
      return { ...profile, created: true };
    }),
    setProfile: vi.fn(async (name: string, hidden: boolean): Promise<ProfileResult> => {
      if (name === "taken") return { ok: false, reason: "name-taken" };
      profile = { displayName: name, hidden };
      return { ok: true };
    }),
    submit: vi.fn(async () => ({ status: "queued" as const, id: "s1" })),
    mySubmissions: vi.fn(async () => submissions),
    top: vi.fn(async () => rows),
    myRank: vi.fn(async () => ({ rank: 40, value: 10 })),
  } satisfies LeaderboardClient;
  const client = {
    leaderboard: lb,
    getSession: async () => (opts.signedIn === false ? null : { userId: "u1" }),
    onSessionChange: (l: (s: { userId: string } | null) => void) => {
      sessionListeners.add(l);
      return () => sessionListeners.delete(l);
    },
  } as unknown as CloudClient;
  const c = createLeaderboardController({
    client,
    contentVersion: "m3-1",
    heroes: HEROES,
    locale: () => "en-US",
    notify: (t) => notices.push(t),
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => undefined,
  });
  const settle = async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  };
  return { c, lb, notices, submissions, rows, timers, settle, sessionListeners };
}

describe("claim and eligibility", () => {
  it("builds the snake_case claim the SQL validates", () => {
    expect(buildClaim(run())).toEqual({
      mode: "survival",
      difficulty: "Normal",
      outcome: "failure",
      creature_id: "emberling",
      content_version: "m3-1",
      seed: "5",
      score: 321,
      run_time_s: 77.5,
      final_hash: "0123456789abcdef",
      has_build: false,
    });
  });

  it("ranks survival wins and deaths, classic wins only, and never a Challenge", () => {
    expect(isRankable(run())).toBe(true);
    const classic = (outcome: string, challengeId?: string) =>
      run({
        setup: {
          mode: "classic",
          creatureId: "emberling",
          difficulty: "Normal",
          ...(challengeId === undefined ? {} : { challengeId }),
        },
        result: { outcome } as never,
      });
    expect(isRankable(classic("victory"))).toBe(true);
    expect(isRankable(classic("failure"))).toBe(false);
    expect(isRankable(classic("victory", "c1"))).toBe(false);
    expect(isRankable(run({ result: { outcome: "abandoned" } as never }))).toBe(false);
  });
});

describe("leaderboard controller", () => {
  it("submits a finished run for a signed-in player and reports the verdict", async () => {
    const h = harness();
    await h.settle();
    h.c.offerRun(run());
    await h.settle();
    expect(h.lb.submit).toHaveBeenCalledTimes(1);
    const [b64, claim] = h.lb.submit.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(atob(b64).charCodeAt(0)).toBe(31);
    expect(claim["final_hash"]).toBe("0123456789abcdef");
    expect(h.notices).toEqual(["Run submitted for checking."]);

    h.submissions.push({
      id: "s1",
      createdAt: 1,
      status: "verified",
      reason: null,
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Normal",
      score: 321,
      runTimeS: 77.5,
    });
    h.timers.shift()?.();
    await h.settle();
    expect(h.notices.at(-1)).toBe("Run verified. It is on the leaderboard.");
    expect(h.c.getState().recent[0]?.status).toBe("verified");
    expect(VERDICT_POLL_MS).toBeGreaterThan(0);
  });

  it("tells the results screen where the run stands: checking, the verdict, then the place", async () => {
    const h = harness();
    await h.settle();
    const ranks: unknown[] = [];
    h.c.offerRun(run(), (rank) => ranks.push(rank));
    await h.settle();
    expect(ranks).toEqual([{ status: "queued" }]);
    h.timers.shift()?.();
    await h.settle();
    // Still pending on the server: nothing new until the next poll.
    expect(ranks).toEqual([{ status: "queued" }]);
    h.submissions.push({
      id: "s1",
      createdAt: 1,
      status: "verified",
      reason: null,
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Normal",
      score: 321,
      runTimeS: 77.5,
    });
    h.timers.shift()?.();
    await h.settle();
    expect(ranks).toEqual([
      { status: "queued" },
      { status: "verified" },
      { status: "verified", place: 40 },
    ]);
    expect(h.lb.myRank).toHaveBeenLastCalledWith({
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Normal",
      contentVersion: "m3-1",
    });

    const refused = harness();
    await refused.settle();
    const refusedRanks: unknown[] = [];
    refused.lb.submit.mockResolvedValueOnce({ status: "rejected", reason: "not-ranked" } as never);
    refused.c.offerRun(run(), (rank) => refusedRanks.push(rank));
    await refused.settle();
    expect(refusedRanks.at(-1)).toEqual({ status: "rejected" });

    const signedOut = harness({ signedIn: false });
    await signedOut.settle();
    const none: unknown[] = [];
    signedOut.c.offerRun(run(), (rank) => none.push(rank));
    await signedOut.settle();
    expect(none).toEqual([]);
  });

  it("submits nothing when signed out, before the profile loads, or when not rankable", async () => {
    const out = harness({ signedIn: false });
    await out.settle();
    out.c.offerRun(run());
    const early = harness();
    early.c.offerRun(run());
    const abandoned = harness();
    await abandoned.settle();
    abandoned.c.offerRun(run({ result: { outcome: "abandoned" } as never }));
    await out.settle();
    for (const h of [out, early, abandoned]) expect(h.lb.submit).not.toHaveBeenCalled();
    expect(out.lb.join).not.toHaveBeenCalled();
  });

  it("puts a new player on the boards at sign-in and submits their runs with no opt-in", async () => {
    const h = harness({ profile: false });
    await h.settle();
    expect(h.lb.join).toHaveBeenCalledTimes(1);
    expect(h.c.getState()).toMatchObject({ displayName: "Player 1A2B3C", namePrompt: true });
    h.c.offerRun(run());
    await h.settle();
    expect(h.lb.submit).toHaveBeenCalledTimes(1);
  });

  it("tells the player when the server refuses or the network fails, and never throws", async () => {
    const h = harness();
    await h.settle();
    h.lb.submit.mockResolvedValueOnce({ status: "rejected", reason: "rate-limited" } as never);
    h.c.offerRun(run());
    await h.settle();
    expect(h.notices.at(-1)).toMatch(/too many/);
    h.lb.submit.mockRejectedValueOnce(new Error("offline"));
    h.c.offerRun(run());
    await h.settle();
    expect(h.notices.at(-1)).toMatch(/saved on this device/);
  });

  it("asks a new player once for a name, keeps asking after a refusal, and closes on a save", async () => {
    const h = harness({ profile: false });
    await h.settle();
    h.c.saveProfile("taken");
    await h.settle();
    expect(h.c.getState()).toMatchObject({ message: "nameTaken", namePrompt: true });
    h.c.saveProfile("Grace");
    await h.settle();
    expect(h.c.getState()).toMatchObject({
      displayName: "Grace",
      message: "saved",
      namePrompt: false,
    });
    h.c.refresh();
    await h.settle();
    expect(h.c.getState().namePrompt).toBe(false);
  });

  it("never asks a returning player, and Later keeps the default name", async () => {
    const back = harness();
    await back.settle();
    expect(back.c.getState()).toMatchObject({ displayName: "Ada", namePrompt: false });
    const fresh = harness({ profile: false });
    await fresh.settle();
    fresh.c.closeNamePrompt();
    expect(fresh.c.getState()).toMatchObject({ displayName: "Player 1A2B3C", namePrompt: false });
    expect(fresh.lb.setProfile).not.toHaveBeenCalled();
  });

  it("a rename keeps the visibility the server holds", async () => {
    const h = harness({ hidden: true });
    await h.settle();
    h.c.saveProfile("Grace");
    await h.settle();
    expect(h.lb.setProfile).toHaveBeenLastCalledWith("Grace", true);
  });

  it("labels each board with the hero's name and class, keyed by the creature id", () => {
    const heroes = boardHeroes(CHARACTER_DEFS);
    expect(heroes.map((h) => h.id)).toEqual(CHARACTER_DEFS.map((d) => d.id));
    expect(heroes.map((h) => h.name)).toEqual(["Maren (Mage)", "Wren (Archer)", "Bram (Warrior)"]);
    expect(heroes.map((h) => h.nameZhHant)).toEqual([
      "瑪倫（法師）",
      "芮恩（弓箭手）",
      "布蘭（戰士）",
    ]);
  });

  it("loads the selected board and the player's place outside the page", async () => {
    const h = harness();
    await h.settle();
    h.rows.push({
      rank: 1,
      displayName: "Top",
      value: 900,
      runTimeS: 100,
      score: 900,
      totalKills: 5,
      playerLevel: 3,
      hasBuild: true,
      verifiedAt: 0,
      isMe: false,
    });
    h.c.select({ mode: "classic" });
    await h.settle();
    expect(h.lb.top).toHaveBeenLastCalledWith(
      { mode: "classic", creatureId: "emberling", difficulty: "Normal", contentVersion: "m3-1" },
      25,
      0,
    );
    expect(h.c.getState().rows).toHaveLength(1);
    expect(h.c.getState().mine).toEqual({ rank: 40, value: 10 });
    h.lb.top.mockRejectedValueOnce(new Error("x"));
    h.c.refresh();
    await h.settle();
    expect(h.c.getState().load).toBe("error");
  });
});

const port = (state: LeaderboardUiState): LeaderboardPort => ({
  getState: () => state,
  subscribe: () => () => undefined,
  refresh: () => undefined,
  select: () => undefined,
  saveProfile: () => undefined,
  closeNamePrompt: () => undefined,
});

describe("LeaderboardRows", () => {
  const base: LeaderboardUiState = { ...LEADERBOARD_IDLE_STATE, heroes: HEROES };

  it("asks a signed-out player to sign in, but still shows the boards", () => {
    const html = renderToStaticMarkup(<LeaderboardRows port={port(base)} locale="en-US" />);
    expect(html).toContain('data-testid="lb-sign-in-first"');
    expect(html).toContain('data-testid="lb-board-pick"');
    expect(html).not.toContain('data-testid="lb-name"');
  });

  it("offers only the display name to a signed-in player: no join, hide, auto-submit or leave", () => {
    const html = renderToStaticMarkup(
      <LeaderboardRows
        port={port({ ...base, signedIn: true, displayName: "Ada" })}
        locale="en-US"
      />,
    );
    expect(html).toContain('data-testid="lb-name"');
    expect(html).toContain('value="Ada"');
    expect(html).toContain('data-testid="lb-recent"');
    for (const id of ["lb-hidden-control", "lb-auto-control", "lb-leave-control"]) {
      expect(html).not.toContain(`data-testid="${id}"`);
    }
    expect(html).not.toContain("Join leaderboards");
  });

  it("renders rows, marks the player and formats classic times", () => {
    const html = renderToStaticMarkup(
      <LeaderboardRows
        locale="en-US"
        port={port({
          ...base,
          selection: { mode: "classic", creatureId: "emberling", difficulty: "Normal" },
          rows: [
            {
              rank: 1,
              name: "Ada",
              value: 754,
              kills: 1200,
              level: 20,
              hasBuild: true,
              isMe: true,
            },
          ],
        })}
      />,
    );
    expect(html).toContain("12:34");
    expect(html).toContain("(You)");
    expect(html).toContain("1,200");
    expect(formatClearTime(59.6)).toBe("1:00");
  });

  it("speaks Traditional Chinese", () => {
    const html = renderToStaticMarkup(
      <LeaderboardRows port={port({ ...base, signedIn: true })} locale="zh-Hant-TW" />,
    );
    expect(html).toContain("排行榜");
    expect(html).toContain("瑪倫（法師）");
    expect(html).not.toContain("Leaderboards");
  });
});

describe("LeaderboardNamePrompt", () => {
  const base: LeaderboardUiState = {
    ...LEADERBOARD_IDLE_STATE,
    signedIn: true,
    displayName: "Player 1A2B3C",
  };

  it("renders nothing unless the first sign-in asked for it", () => {
    expect(renderToStaticMarkup(<LeaderboardNamePrompt port={port(base)} locale="en-US" />)).toBe(
      "",
    );
  });

  it("offers the default name to keep or change, in both languages", () => {
    const asking = port({ ...base, namePrompt: true });
    const en = renderToStaticMarkup(<LeaderboardNamePrompt port={asking} locale="en-US" />);
    expect(en).toContain('role="dialog"');
    expect(en).toContain('value="Player 1A2B3C"');
    for (const id of ["lb-prompt-save", "lb-prompt-later"])
      expect(en).toContain(`data-testid="${id}"`);
    expect(en).toContain("Your leaderboard name");
    const zh = renderToStaticMarkup(<LeaderboardNamePrompt port={asking} locale="zh-Hant-TW" />);
    expect(zh).toContain("你的排行榜名稱");
    expect(zh).toContain("顯示名稱");
    expect(zh).not.toContain("Your leaderboard name");
  });
});
