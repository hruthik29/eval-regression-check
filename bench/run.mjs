// node bench/run.mjs: how often is each rule wrong? Writes results/summary.json.
import { readFileSync, writeFileSync } from "node:fs";
import { gate } from "../dist/gate.js";

const DRAWS = 4000;
// sfc32, seeded so that results can be repeated.
let [s0, s1, s2, s3] = [2026, 12, 12, 1];
function random() {
  const t = (((s0 + s1) | 0) + s3) | 0;
  s3 = (s3 + 1) | 0;
  s0 = s1 ^ (s1 >>> 9);
  s1 = (s2 + (s2 << 3)) | 0;
  s2 = ((s2 << 21) | (s2 >>> 11)) + t | 0;
  return (t >>> 0) / 4294967296;
}
for (let i = 0; i < 20; i++) random();
const pick = (n) => Math.floor(random() * n);
const round = (v) => Math.round(v * 1000) / 1000;
const rate = (all, f) => round(all.filter(f).length / all.length);
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;

const agents = Object.entries(JSON.parse(readFileSync("bench/outcomes.json", "utf8"))).map(([name, tasks]) => {
  const [agent, domain] = name.split("_");
  return { agent, domain, tasks };
});

// 1. The same agent twice: two different real replays of every task. Any "worse" is a false alarm.
const same = agents.map(({ agent, domain, tasks }) => {
  const reports = Array.from({ length: DRAWS }, () => {
    const [a, b] = [new Map(), new Map()];
    for (const [id, runs] of Object.entries(tasks)) {
      const i = pick(runs.length);
      const j = (i + 1 + pick(runs.length - 1)) % runs.length;
      a.set(id, [runs[i]]);
      b.set(id, [runs[j]]);
    }
    return gate(a, b);
  });
  return {
    agent, domain, cases: Object.keys(tasks).length,
    anyDrop: rate(reports, (r) => r.change < 0),
    over5: rate(reports, (r) => r.change <= -0.05 + 1e-9),
    evalgate: rate(reports, (r) => r.verdict === "worse"),
    unsure: rate(reports, (r) => r.verdict === "unsure"),
  };
});

// 2. Two different agents on the same tasks, one replay each, against their gap over all replays.
const swaps = [];
for (const a of agents)
  for (const b of agents) {
    if (a === b || a.domain !== b.domain) continue;
    const ids = Object.keys(a.tasks);
    const gap = mean(ids.map((id) => mean(b.tasks[id]) - mean(a.tasks[id])));
    if (gap >= 0) continue;
    const draw = (t, k) => new Map(ids.map((id) => [id, k === 1 ? [t[id][pick(t[id].length)]] : t[id]]));
    const reports = Array.from({ length: DRAWS }, () => gate(draw(a.tasks, 1), draw(b.tasks, 1)));
    swaps.push({
      from: a.agent, to: b.agent, domain: a.domain, cases: ids.length, gap: round(gap),
      worse: rate(reports, (r) => r.verdict === "worse"),
      unsure: rate(reports, (r) => r.verdict === "unsure"),
      safe: rate(reports, (r) => r.verdict === "safe"),
      allReplays: gate(draw(a.tasks, 4), draw(b.tasks, 4)).verdict,
    });
  }

// 3. Simulated evals where the truth is set. Cases differ in difficulty, and so does the effect.
const simulated = [];
for (const cases of [10, 30, 100, 300, 1000])
  for (const repeats of [1, 4])
    for (const level of [0.6, 0.9]) {
      const trial = (drop) => {
        const [a, b] = [new Map(), new Map()];
        for (let i = 0; i < cases; i++) {
          // Most cases nearly always pass or nearly always fail, as in real evals. The drop breaks
          // a share of the cases that would have passed.
          const p = random() < level ? 0.8 + 0.2 * random() : 0.2 * random();
          const size = level * 0.9 + (1 - level) * 0.1;
          const q = random() < drop / size ? 0 : p;
          const runs = (x) => Array.from({ length: repeats }, () => (random() < x ? 1 : 0));
          a.set(String(i), runs(p));
          b.set(String(i), runs(q));
        }
        return gate(a, b).verdict;
      };
      const tries = (drop) => Array.from({ length: DRAWS }, () => trial(drop));
      const [none, edge, big] = [tries(0), tries(0.05), tries(0.1)];
      simulated.push({
        cases, repeats, level,
        falseAlarm: rate(none, (v) => v === "worse"),
        falseSafe: rate(edge, (v) => v === "safe"),
        safeWhenSame: rate(none, (v) => v === "safe"),
        caught10: rate(big, (v) => v === "worse"),
      });
    }

writeFileSync("results/summary.json", `${JSON.stringify({ draws: DRAWS, same, swaps, simulated }, null, 1)}\n`);
console.table(same);
console.table(swaps);
console.table(simulated);
