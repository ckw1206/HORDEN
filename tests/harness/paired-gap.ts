/**
 * The paired t-interval of the aim measurement (R-33.15): per-seed gaps, their mean, standard
 * error and 95% interval, and the verdict against the trigger line.
 */

/** Two-sided 95% critical value of Student's t at `df` degrees of freedom (Cornish-Fisher series in the normal quantile; error below 1e-3 for df >= 5). */
export function t975(df: number): number {
  const z = 1.959963984540054;
  const z3 = z ** 3;
  const z5 = z ** 5;
  const z7 = z ** 7;
  return (
    z +
    (z3 + z) / (4 * df) +
    (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2) +
    (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3)
  );
}

export interface PairedGap {
  readonly n: number;
  readonly mean: number;
  readonly se: number;
  readonly lower: number;
  readonly upper: number;
}

/** Mean, standard error and the 95% t-interval of `gaps` (one number per paired seed). */
export function pairedInterval(gaps: readonly number[]): PairedGap {
  const n = gaps.length;
  const mean = gaps.reduce((a, b) => a + b, 0) / n;
  const variance = gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  const half = t975(n - 1) * se;
  return { n, mean, se, lower: mean - half, upper: mean + half };
}

export type GapVerdict = "assist" | "no assist" | "inconclusive";

/**
 * R-33.15: `assist` when the interval's lower bound is above the line, `no assist` when its
 * upper bound is at or below it, `inconclusive` when it straddles the line (the rule builds
 * no assist then, because the lower bound is not above the line).
 */
export function gapVerdict(interval: PairedGap, linePct: number): GapVerdict {
  if (interval.lower > linePct) return "assist";
  return interval.upper <= linePct ? "no assist" : "inconclusive";
}

/** The pad's shortfall against the mouse on one seed, as a percent of the mouse's fires per minute. */
export function seedGapPct(mouseFiresPerMin: number, padFiresPerMin: number): number {
  return ((mouseFiresPerMin - padFiresPerMin) / mouseFiresPerMin) * 100;
}
