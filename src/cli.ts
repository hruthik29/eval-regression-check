#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { gate, type Report } from "./gate.ts";
import { readResults } from "./read.ts";

const HELP = `eval-regression-check before.csv after.csv

  --margin 5   the largest drop you can live with, in points (default 5)
  --strict     also fail when there is too little evidence to say
  --json       print the full report

Each file has one row for each run of each case, with a "case" and a "score" from 0 to 1.
Exits with 1 when the new version is worse.`;

const points = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}`;
const percent = (v: number) => `${(v * 100).toFixed(1)}%`;

function explain(r: Report): string {
  const lines = [
    `${percent(r.before)} → ${percent(r.after)} on ${r.cases} cases (${points(r.change)} points)`,
    `The real change is likely between ${points(r.low)} and ${points(r.high)} points.`,
    "",
    {
      worse: "WORSE: this drop is very unlikely to be luck.",
      safe: `SAFE: any drop is very likely smaller than ${+(r.margin * 100).toFixed(2)} points.`,
      unsure: "UNSURE: this could be luck, or a real drop. There is too little evidence to say.",
    }[r.verdict],
  ];
  if (r.casesNeeded) lines.push(`About ${r.casesNeeded} cases would settle it.`);
  if (r.casesNeeded && r.repeatNoise !== null && r.repeatNoise > 0.5)
    lines.push("Most of the doubt is cases that change between repeats, so more repeats would help too.");
  if (r.unmatched) lines.push(`${r.unmatched} cases were in only one file and were left out.`);
  if (r.verdict !== "safe" && r.moved.length) {
    lines.push("", "Look at these first:");
    for (const c of r.moved.slice(0, 5)) lines.push(`  ${c.id}: ${percent(c.before)} → ${percent(c.after)}`);
  }
  return lines.join("\n");
}

function main(): number {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      margin: { type: "string", default: "5" },
      strict: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });
  if (positionals.length !== 2) {
    console.error(HELP);
    return 2;
  }
  const margin = Number(values.margin) / 100;
  if (!(margin > 0 && margin < 1)) throw new Error("--margin needs a number of points, such as 5");
  const [base, next] = positionals.map((file) => {
    try {
      return readResults(readFileSync(file, "utf8"));
    } catch (e) {
      throw new Error(`${file}: ${e instanceof Error ? e.message : e}`);
    }
  });
  const report = gate(base!, next!, margin);
  console.log(values.json ? JSON.stringify(report, null, 2) : explain(report));
  return report.verdict === "worse" || (values.strict && report.verdict === "unsure") ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error(`eval-regression-check: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 2;
}
