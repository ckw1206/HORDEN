/**
 * `content/balance/caps` — the **single declaration site** for `R-11.14`'s hard
 * caps (L1).
 *
 * **Why this file exists.** `R-11.14` fixes `MAX_ENEMIES_ALIVE` and
 * `POOL_ENEMY_CAPACITY`, and before M4 those values appeared **only in the
 * rulebook** — no module in `src/` declared them. `AGENTS.md` §1's rule is *one
 * declaration site*, not *the declaration must pre-exist*: the values have to
 * live somewhere in code the moment a consumer needs them, and the defect is
 * **two** sites, never the first one. This is that first site.
 *
 * **Why `content/balance` and not `sim/`.** A cap is a balance number, not sim
 * logic. Declaring it here keeps `sim` free of content data and lets every
 * consumer — the director's guard layer, the pool, and the stress scene — import
 * the same value downward (`AGENTS.md` §3). `10` §3.2's L1 table lists
 * `content/balance` as the owner of balance constants for exactly this reason.
 *
 * **The names are the rulebook's own.** Each constant is named exactly as
 * `R-11.14` names it, so `grep -rn MAX_ENEMIES_ALIVE src/` finds the site, and
 * each carries the `R-*` ID in its doc comment so a future reader can diff the
 * value against `01-core-rules.md` in one step.
 *
 * **These values are the rulebook's and must not be changed.** `AGENTS.md` §4:
 * raising a cap in code to make a feature work is a rulebook change. If a cap
 * genuinely blocks a feature, the path is to cite the rule's ID, propose the new
 * value with a **measured** reason, and get the owner's approval — never to edit
 * the number here.
 */

/**
 * `R-11.14` — the hard cap on **non-summon, non-boss** enemies alive at once.
 *
 * Counted by the `Enemy` component's `countsTowardConcurrency` flag (`06` §2.1):
 * player summons and bosses are outside it. At this cap the director spawns
 * nothing and its accumulator holds, clamped (`R-11.14`, `R-18.4`) — the
 * director defers; it does not queue past the backlog cap and does not drop
 * pending points.
 */
export const MAX_ENEMIES_ALIVE = 250;

/**
 * `R-11.14` — the enemy pool's capacity, deliberately above
 * {@link MAX_ENEMIES_ALIVE} so a spawn never fails on pool exhaustion while
 * under the concurrency cap.
 *
 * This is the pool's bound, not the concurrency bound: pool exhaustion drops the
 * spawn request and counts it (`R-18.17`), which is a distinct failure from the
 * concurrency cap and must not be conflated with it.
 */
export const POOL_ENEMY_CAPACITY = 320;

/**
 * `R-11.14` — the live projectile cap.
 *
 * Declared in the same site as the enemy caps because `R-11.14` is the one rule
 * that fixes all of them, and a reader looking up any cap should find them
 * together. At this cap new projectile spawns are dropped and counted; the
 * oldest player-faction projectile is **not** recycled (`R-11.14`, `R-18.4`).
 *
 * M4 does not itself enforce this — projectile spawning is M2's
 * (`sim/combat/projectiles.ts`) — so this constant has no M4 consumer yet and is
 * declared here only so the rule has one home when its owner reads it. It is
 * **not** a placeholder module (`AGENTS.md` §5): it is a value `R-11.14` fixes,
 * colocated with the two caps that rule also fixes.
 */
export const MAX_PROJECTILES_ALIVE = 900;
