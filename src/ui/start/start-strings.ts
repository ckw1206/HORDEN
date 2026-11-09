/**
 * `ui/start/start-strings` — the copy of `Start` and `Boot` (`08` §2.4, §2.5.1, §2.5.5).
 * The two account labels are the exact strings of `08` §2.4; the helper lines are C1 and C2
 * of `08` §2.5.5. None says progress is saved by default.
 */

export const START_STRINGS = {
  title: "HORDEN",
  window: "Begin",
  play: "Play",
  later: "Later",
  version: "Content version",
  signIn: "Sign in — not in this phase",
  createAccount: "Create account — not in this phase",
  /** C2, the short variant, under the wordmark. */
  tagline: "No account needed — runs are kept only if you keep them. Rank is always kept.",
  /** C1, the helper text, under Play. */
  helper:
    'No account needed — a run is kept only if you choose "Keep progress?" at its end; your character\'s rank is always kept on this device',
} as const;

export const BOOT_STRINGS = {
  loading: "Loading content…",
  failedHeading: "The game could not start",
  failedDetail: "The content did not load.",
  retry: "Retry",
  back: "Back",
} as const;
