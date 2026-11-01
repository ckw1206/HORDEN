/**
 * `tests/headless/region-clear-awards` — `01` **R-1.10**'s region-clear
 * arithmetic, both directions (`15-roadmap.md` §M5's exit gate: *"the
 * region-clear arithmetic matches `01` R-1.10"*).
 *
 * **This file is expected to be GREEN, and it is one of the two M5 gate
 * conditions that is genuinely reachable in this tree.**
 *
 * `R-1.10`: *"The region clear reward is granted once per portal entry, so a
 * Classic run grants it exactly twice (region 1 to region 2, and region 2 to
 * region 3); the third region is the final-boss region and is rewarded by the
 * run-completion reward (R-15.3), not by a third region-clear award."*
 *
 * `transitionRegion` is the public production export that performs a portal
 * entry, and `grantRegionClearAward` is its only production caller
 * (`src/sim/stage/transition.ts:328`). This file drives **both** directly,
 * because `AGENTS.md` §6's enumeration rule applies here: a one-directional test
 * ("does a third award pass?") cannot find a rule that **refuses a legal award**,
 * and the R-1.10 counter is exactly the kind of arithmetic where the interesting
 * defect is an off-by-one in *either* direction.
 *
 * ## The two refusals are DISTINCT, and conflating them is the trap
 *
 * A third `transitionRegion` call throws — but it throws **first** on the
 * sequential-order check (`src/sim/stage/transition.ts:306-310`), *before* it ever
 * reaches `grantRegionClearAward`. So a test that asserts "a third transition
 * throws" passes for the **wrong reason**: it never exercises R-1.10's exhaustion
 * rule at all, and it would keep passing if `grantRegionClearAward`'s guard were
 * deleted.
 *
 * Reaching the R-1.10 refusal specifically therefore requires calling
 * `grantRegionClearAward(fsm)` **directly** at `regionClearAwards === 2`. This
 * file does that, asserts the R-1.10 message specifically, and adds a **control**
 * proving the order violation produces a *different* error — so the two refusals
 * cannot be mistaken for one another.
 *
 * Determinism (`AGENTS.md` §4): `createStageFsm` and `transitionRegion` are pure
 * functions of authored data plus whole-tick arithmetic. Nothing here reads a
 * wall clock, an unseeded RNG, iteration order or a transcendental.
 */

import { describe, expect, it } from "vitest";
import { requireRegion, VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import {
  createStageFsm,
  grantRegionClearAward,
  REGION_CLEAR_AWARD_COUNT,
  transitionRegion,
  type StageFsm,
} from "@/sim/stage";

/** `R-13.1`'s first region — the one a Classic run starts in. */
const REGION_1 = requireRegion("region_verdant_outer");
/** `R-13.1`'s second region — entered through region 1's portal. */
const REGION_2 = requireRegion("region_verdant_deep");
/** `R-13.1`'s third region — the final-boss region, entered through region 2's portal. */
const REGION_3 = requireRegion("region_rootheart_sanctum");

/** `07` §8's run-start machine: Classic, region 1, no awards yet. */
function freshClassicFsm(): StageFsm {
  return createStageFsm("classic", REGION_1.id);
}

/** Capture the message of a throwing call, or fail loudly if it did not throw. */
function messageOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error(
    "expected the call under test to throw, and it returned normally — the guard this " +
      "assertion protects is absent (AGENTS.md §4: a test that still passes when the " +
      "implementation body is deleted is a defect)",
  );
}

describe("headless/R-1.10 region-clear arithmetic (15 §M5 exit gate)", () => {
  it("the rule's own count is 2, and the authored map has 3 regions (R-1.4, R-13.1)", () => {
    // The arithmetic below asserts "exactly twice"; these two facts are what make
    // "twice" the right number rather than a coincidence of this fixture. If the
    // map ever grew a fourth region, the second assertion here is where that
    // becomes visible rather than an R-1.10 counter that silently stops matching.
    expect(REGION_CLEAR_AWARD_COUNT).toBe(2);
    expect(VERDANT_REGIONS.length).toBe(3);
  });

  it("positive: region 1 → 2 grants exactly one award, region 2 → 3 exactly two (R-1.10)", () => {
    const fsm = freshClassicFsm();
    expect(fsm.regionClearAwards).toBe(0);

    // The first portal entry: region 1 → region 2.
    const first = transitionRegion(fsm, REGION_1, REGION_2);
    expect(fsm.regionClearAwards).toBe(1);
    expect(fsm.regionIndex).toBe(2);
    expect(fsm.regionId).toBe(REGION_2.id);
    // `R-1.10` names the award's value; the transition returns it for banking.
    expect(first.essenceBanked).toBeGreaterThan(0);
    expect(first.forcedLevelUp).toBe(true);

    // The second portal entry: region 2 → region 3.
    transitionRegion(fsm, REGION_2, REGION_3);
    expect(fsm.regionClearAwards).toBe(2);
    expect(fsm.regionIndex).toBe(3);
    expect(fsm.regionId).toBe(REGION_3.id);

    // `R-1.10`: exactly twice, and the counter is the rule's own arithmetic.
    expect(fsm.regionClearAwards).toBe(REGION_CLEAR_AWARD_COUNT);
  });

  it("negative: a THIRD award is refused with the R-1.10 message, called directly at 2 (R-1.10)", () => {
    const fsm = freshClassicFsm();
    transitionRegion(fsm, REGION_1, REGION_2);
    transitionRegion(fsm, REGION_2, REGION_3);
    expect(fsm.regionClearAwards).toBe(REGION_CLEAR_AWARD_COUNT);

    // **Called directly, deliberately.** A third `transitionRegion` would throw on
    // the sequential-order check before reaching this guard (see the control
    // below), so the R-1.10 exhaustion rule can only be reached through its own
    // export. `grantRegionClearAward` is the sole writer of the counter, so this
    // is the rule's real surface, not a back door.
    const message = messageOf(() => grantRegionClearAward(fsm));

    expect(message).toContain("R-1.10");
    expect(message).toMatch(/region-clear award #3/);
    expect(message).toContain(`exactly ${REGION_CLEAR_AWARD_COUNT} times`);

    // The refusal is a refusal, not a silent no-op: the counter did not move.
    expect(fsm.regionClearAwards).toBe(REGION_CLEAR_AWARD_COUNT);
  });

  it("control: the order violation is a DIFFERENT error from the R-1.10 refusal (R-13.2, R-13.5)", () => {
    // The discriminating control. At `regionClearAwards === 2` the R-1.10 guard
    // WOULD fire — the previous test proves it does — so if a third
    // `transitionRegion` reported R-1.10, the test above and this one would be
    // measuring the same refusal and the "two directions" claim would be false.
    // It does not: `transitionRegion` refuses on order FIRST, citing R-13.2/R-13.5
    // and naming no award count at all.
    const fsm = freshClassicFsm();
    transitionRegion(fsm, REGION_1, REGION_2);
    transitionRegion(fsm, REGION_2, REGION_3);

    const orderMessage = messageOf(() => transitionRegion(fsm, REGION_3, REGION_3));

    expect(orderMessage).toContain("not sequential");
    expect(orderMessage).toContain("violates R-13.2/R-13.5");
    // The two refusals are distinguishable by **which rule they cite as
    // violated**, and that is the assertion that makes the pair discriminating
    // rather than ornamental.
    //
    // Note the trap this initially tripped: the order message *does* contain the
    // substring "R-1.10" — as the **rationale** for why order matters ("so a
    // skipped or repeated region cannot make R-1.10's exactly-twice arithmetic
    // unprovable"), not as the rule violated. A naive `not.toContain("R-1.10")`
    // therefore fails against correct code. The discriminating property is the
    // `violates` clause, which is what the assertions below pin.
    expect(orderMessage).not.toContain("violates R-1.10");
    expect(orderMessage).not.toMatch(/region-clear award #/);

    // It refuses without performing anything: the machine is where it was.
    expect(fsm.regionIndex).toBe(3);
    expect(fsm.regionClearAwards).toBe(REGION_CLEAR_AWARD_COUNT);
  });

  it("control: the order violation fires even when the R-1.10 guard CANNOT (awards at 0)", () => {
    // The converse direction of the same control: at `regionClearAwards === 0`
    // the R-1.10 guard is provably unable to fire (0 < 2), so a throw here can
    // only be the order check. This is what proves the previous control's error is
    // the order refusal and not R-1.10 arriving by another route.
    const fsm = freshClassicFsm();
    expect(fsm.regionClearAwards).toBe(0);

    // Skipping region 2 entirely: `to` is index 3 while the machine is at 1.
    const message = messageOf(() => transitionRegion(fsm, REGION_1, REGION_3));

    expect(message).toContain("not sequential");
    expect(message).toContain("R-13.2/R-13.5");
    expect(fsm.regionIndex).toBe(1);
    expect(fsm.regionClearAwards).toBe(0);
  });

  it("control: a legal award is NOT refused (the rule does not reject sanctioned input)", () => {
    // `AGENTS.md` §6, earned four times in M0: a test that only asks "does illegal
    // input fail?" cannot find a rule that rejects LEGAL input. This is the other
    // direction — a fresh machine's first and second awards must both succeed.
    const fsm = freshClassicFsm();
    expect(() => grantRegionClearAward(fsm)).not.toThrow();
    expect(fsm.regionClearAwards).toBe(1);
    expect(() => grantRegionClearAward(fsm)).not.toThrow();
    expect(fsm.regionClearAwards).toBe(2);
  });
});
