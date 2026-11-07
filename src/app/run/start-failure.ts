/**
 * `app/run/start-failure` — the one message the shell shows when a run cannot be built,
 * the session's first start or a Retry's next run alike, so the player is told the same
 * truthful line whichever build step failed (`08` §2.3, §8.5). The shell carries it in its
 * one-line notice strip and returns the player to the live menu. L6.
 */

/** Copy shown when the game cannot start. */
export const START_FAILURE_MESSAGE =
  "HORDEN could not start in this browser: WebGL is unavailable.";
