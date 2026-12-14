/**
 * Choosing a Challenge on Camp, and drawing its enemies at their Challenge size.
 *
 * Rules held: R-1.17 (the hub lays an optional challenge over Classic or Survival; none sends
 * no `challengeId`), R-1.18 (`enemyRenderScale` scales the drawn model, render only).
 */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CHALLENGE_DEFS } from "@/content/challenges";
import type { ProfileReadModel } from "@/core/contracts";
import { createAnimator, type AnimProfile } from "@/render/models";
import { VISUALS, applyEnemyScale } from "@/render/scene";
import { CampView } from "@/ui/hub";
import { createHubStore } from "@/ui/store/hub-store";
import { GEAR_PROFILE_FIELDS } from "../ui/fixtures";

const PROFILE: ProfileReadModel = {
  essenceBalance: 0,
  ...GEAR_PROFILE_FIELDS,
  ownedCreatureIds: ["emberling"],
  bestRunScore: 0,
  statistics: {
    totalRuns: 0,
    totalKills: 0,
    bossesDefeated: 0,
    stagesCompleted: 0,
    creaturesUnlocked: 1,
    totalPlaytimeS: 0,
    bestSurvivalTimeS: 0,
    bestRunScore: 0,
    totalEssenceEarned: 0,
  },
};

function atCamp() {
  const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
  store.getState().play();
  store.getState().bootResolved(PROFILE);
  return store;
}

describe("R-1.17: choosing a challenge in the hub", () => {
  it("no challenge by default, and the setup then carries no challengeId", () => {
    const store = atCamp();
    expect(store.getState().selectedChallengeId).toBeNull();
    expect(store.getState().beginRun()).toEqual({
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
  });

  it("a chosen challenge rides the setup in either mode and is restored after the run", () => {
    const store = atCamp();
    store.getState().chooseMode("survival");
    store.getState().chooseChallenge("carnival");
    expect(store.getState().beginRun()).toEqual({
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Normal",
      challengeId: "carnival",
    });
    store.setState({ selectedChallengeId: null });
    store.getState().returnToMainMenu(PROFILE);
    expect(store.getState().selectedChallengeId).toBe("carnival");
  });

  it("choosing is inert off Camp", () => {
    const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
    store.getState().chooseChallenge("iron_diet");
    expect(store.getState().selectedChallengeId).toBeNull();
  });

  it("Camp offers None plus every registered challenge, and describes the chosen one", () => {
    const html = renderToStaticMarkup(
      <CampView
        cards={[]}
        selectedId="emberling"
        mode="classic"
        difficulty="Normal"
        challengeId="carnival"
        regions={[]}
        onSelect={() => {}}
        onMode={() => {}}
        onDifficulty={() => {}}
        onChallenge={() => {}}
        onBegin={() => {}}
      />,
    );
    expect(html).toContain('data-testid="challenge-none"');
    for (const def of CHALLENGE_DEFS) {
      expect(html).toContain(`data-testid="challenge-${def.id}"`);
      expect(html).toContain(def.displayName);
    }
    expect(html).toContain('data-testid="challenge-description"');
    expect(html).toContain(CHALLENGE_DEFS.find((def) => def.id === "carnival")!.description);
  });

  it("R-23.38: the run summary reads Hard while the Proving Grounds is chosen on Normal", () => {
    const summary = (challengeId: string | null): string => {
      const html = renderToStaticMarkup(
        <CampView
          cards={[]}
          selectedId="emberling"
          mode="classic"
          difficulty="Normal"
          challengeId={challengeId}
          regions={[]}
          onSelect={() => {}}
          onMode={() => {}}
          onDifficulty={() => {}}
          onChallenge={() => {}}
          onBegin={() => {}}
        />,
      );
      return html.slice(html.indexOf('data-testid="run-summary"'));
    };
    expect(summary("proving_grounds")).toContain("Hard");
    expect(summary("proving_grounds")).not.toContain("Normal");
    expect(summary(null)).toContain("Normal");
  });
});

describe("R-1.18: enemyRenderScale draws the lane larger", () => {
  const STILL: AnimProfile = {
    bobHz: 0,
    squash: 0,
    cyclesPerM: 0,
    lean: 0,
    heightM: 1,
    liftM: 0,
  };

  function drawnScaleY(scale: number | null): number {
    const a = createAnimator([STILL]);
    if (scale !== null) a.setLaneScale(0, scale);
    const m = new Float32Array(16);
    const c = new Float32Array([1, 1, 1]);
    a.begin(10); // well past the spawn pop
    a.apply(m, 0, c, 0, 0, 7, 0, 0, 0, 0);
    a.begin(1 / 60);
    a.apply(m, 0, c, 0, 0, 7, 0, 0, 0, 0);
    return m[5]!;
  }

  it("a lane at scale k draws k times the neutral size", () => {
    const neutral = drawnScaleY(null);
    expect(drawnScaleY(1)).toBeCloseTo(neutral, 6);
    expect(drawnScaleY(1.6)).toBeCloseTo(neutral * 1.6, 5);
  });
});

describe("R-1.18: Puffed Up reaches only the non-boss enemy lanes", () => {
  it("R-1.18: applyEnemyScale scales every non-boss enemy lane and nothing else", () => {
    const calls: [number, number][] = [];
    applyEnemyScale({ setLaneScale: (lane, scale) => calls.push([lane, scale]) }, 1.6);
    const expected = VISUALS.flatMap((visual, lane) =>
      visual.cls === "enemy" && !visual.boss ? [[lane, 1.6] as [number, number]] : [],
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(VISUALS.some((visual) => visual.boss)).toBe(true);
    expect(calls).toEqual(expected);
  });
});
