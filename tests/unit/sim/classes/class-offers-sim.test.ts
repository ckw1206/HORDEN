/**
 * `R-20.12`, `R-21.12` — the level-up system passes the run's class into offer generation, so a
 * Mage run's real level-up screens never show a crit upgrade, while an Archer run's do.
 */
import { describe, expect, it } from "vitest";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { answerOpenLevelUp } from "../../../harness/level-up-responder";
import { makeSim } from "../../../harness/make-sim";

const SCREENS = 40;
const CRIT_UPGRADES = ["keen_edge", "up_attr_crit"];

/** Every card of `SCREENS` real XP level-up screens, each answered with a skip. */
function offeredCards(creatureId: string): string[] {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc417_2112,
    mode: "classic",
    creatureId,
    difficulty: "Normal",
  });
  const run = h.sim.world.progression;
  const cards: string[] = [];
  for (let s = 0; s < SCREENS; s += 1) {
    run.pendingLevelCount = 1;
    for (let i = 0; i < 80 && run.openOffer.length === 0; i += 1) h.step(1);
    expect(run.openOfferSource, `screen ${s}`).toBe("level");
    for (const card of run.openOffer) cards.push(card.upgradeDefId);
    expect(answerOpenLevelUp(h.sim)).toBe(true);
    for (let i = 0; i < 80 && run.levelUpState !== "LU_IDLE"; i += 1) h.step(1);
    expect(run.levelUpState, `screen ${s}`).toBe("LU_IDLE");
  }
  return cards;
}

describe("R-20.12/R-21.12 class-gated offers in a running sim", () => {
  it("R-20.12/R-21.12: a Mage run's level-up screens never offer a crit upgrade", () => {
    const cards = offeredCards("emberling");
    expect(cards.length).toBeGreaterThanOrEqual(SCREENS);
    for (const id of CRIT_UPGRADES) expect(cards, id).not.toContain(id);
  });

  it("R-20.12/R-21.12: an Archer run's screens do offer them, so the Mage check is not vacuous", () => {
    const cards = offeredCards("aquafin");
    expect(cards.some((id) => CRIT_UPGRADES.includes(id))).toBe(true);
  });
});
