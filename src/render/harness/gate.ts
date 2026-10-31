/**
 * `render/harness/gate` — the harness's dev gate (`15` §11.3.1, §3.2's
 * `[DEFAULT — OPEN-QUESTIONS]` mechanism, `D-11`). L4.
 *
 * **The harness is dev-gated and is not reachable from the shipping entry point
 * (`15` §11.3.1).** The mechanism is `D-11`'s, verbatim: the build-time flag
 * (`import.meta.env.DEV`) gates whether the harness can exist at all, and a URL
 * parameter (`?feel=1`) opts it in. The build-time flag is what makes it
 * tree-shakeable from a production build; the URL parameter keeps a normal dev
 * page carrying no lab it did not ask for.
 *
 * The functions here are pure over their inputs so the gate's decision is
 * unit-testable without a DOM and can be proven in **both** directions
 * (`AGENTS.md` §6): a legal request is admitted and an illegal one is refused.
 */

/** The URL parameter that opts the harness in (`?feel=1`). */
export const HARNESS_LAB_PARAM = "feel";

/**
 * The marker the harness writes into the DOM and the production build must not
 * contain (`15` §11.3.1: absent, tree-shaken, not merely hidden). M1's overlay
 * uses the same pattern with `m1-dev-overlay`; this is its §11.3 sibling.
 */
export const HARNESS_MARKER = "m2-feel-harness";

/** Whether the URL asks for the harness. `1` is required, not mere presence. */
export function urlRequestsHarness(search: URLSearchParams): boolean {
  return search.get(HARNESS_LAB_PARAM) === "1";
}

/** Whether the build-time flag allows the harness at all (`D-11`). */
export function buildAllowsHarness(dev: boolean | undefined): boolean {
  return dev === true;
}
