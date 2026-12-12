/** Scores from 0 to 1 for each case. A case that was run several times has several scores. */
export type Results = Map<string, number[]>;

export type Verdict = "worse" | "safe" | "unsure";

export interface Report {
  verdict: Verdict;
  cases: number;
  before: number;
  after: number;
  change: number;
  /** The real change is very likely between these. */
  low: number;
  high: number;
  margin: number;
  /** Cases only one side has. They are left out. */
  unmatched: number;
  /** Cases to run, at the same number of repeats, to settle it. Only when unsure. */
  casesNeeded: number | null;
  /** Share of the uncertainty that comes from one case giving different results each time. */
  repeatNoise: number | null;
  moved: { id: string; before: number; after: number }[];
}

const Z95 = 1.6449; // one-sided 95%
const Z80 = 0.8416; // an 80% chance of settling it next time

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/**
 * Did the score really drop? Every case is compared with itself, so hard and easy cases cancel out.
 * "safe": any drop is very likely smaller than the margin. "worse": not safe, and a drop is very
 * likely real. Each of the two is wrong at most about 5% of the time.
 */
export function gate(base: Results, next: Results, margin = 0.05): Report {
  const ids = [...base.keys()].filter((id) => next.has(id));
  if (ids.length < 2) throw new Error("the two files need at least 2 cases in common");
  const pairs = ids.map((id) => [base.get(id)!, next.get(id)!] as const);
  const diffs = pairs.map(([a, b]) => mean(b) - mean(a));
  const n = diffs.length;

  // Ten cases that all pass twice don't prove the next one will. So add two imaginary cases that
  // lean neither way (Agresti and Min, 2005): half improved, half got worse, one unchanged.
  const m = n + 2;
  const centre = diffs.reduce((a, b) => a + b, 0) / m;
  const spread = (diffs.reduce((s, d) => s + d * d, 0) + 1 - m * centre * centre) / (m - 1);
  const reach = student(n - 1) * Math.sqrt(spread / m);
  const [low, high] = [centre - reach, centre + reach];
  const verdict: Verdict = low > -margin ? "safe" : high < 0 ? "worse" : "unsure";

  const repeated = pairs.filter(([a, b]) => a.length > 1 && b.length > 1);
  const noise = repeated.length
    ? mean(repeated.map(([a, b]) => variance(a) / a.length + variance(b) / b.length))
    : null;

  const [before, after] = [mean(pairs.map(([a]) => mean(a))), mean(pairs.map(([, b]) => mean(b)))];
  // Enough cases to tell "no change" from "dropped by the margin".
  const needed = Math.ceil(((Z95 + Z80) ** 2 * spread) / margin ** 2);
  return {
    verdict,
    cases: n,
    before,
    after,
    change: after - before,
    low: Math.max(-1, low),
    high: Math.min(1, high),
    margin,
    unmatched: base.size + next.size - 2 * n,
    casesNeeded: verdict === "unsure" && margin > 0 ? Math.max(n + 1, needed) : null,
    repeatNoise: noise === null ? null : Math.min(1, noise / spread),
    moved: ids
      .map((id, i) => ({ id, before: mean(pairs[i]![0]), after: mean(pairs[i]![1]) }))
      .filter((c) => c.after < c.before)
      .sort((a, b) => a.after - a.before - (b.after - b.before)),
  };
}

function variance(v: number[]): number {
  const m = mean(v);
  return v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1);
}

/** One-sided 95% point of Student's t, by the Cornish-Fisher expansion. */
export function student(df: number): number {
  if (df < 3) return [6.314, 2.92][df - 1]!;
  const z = Z95;
  return (
    z +
    (z ** 3 + z) / (4 * df) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2) +
    (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3)
  );
}
