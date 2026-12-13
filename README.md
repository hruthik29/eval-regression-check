# eval-regression-check

[![ci](https://github.com/hruthik29/eval-regression-check/actions/workflows/ci.yml/badge.svg)](https://github.com/hruthik29/eval-regression-check/actions/workflows/ci.yml)

Tells a real drop in an AI eval from random noise.

Run the same AI agent twice on the same tests and its score drops almost half the time. A build that
fails on any drop teaches people to ignore it. This tool fails one only when luck is an unlikely
explanation, and says so when there is too little evidence to tell.

**[Try it with real agent runs, or your own results](https://hruthik29.github.io/eval-regression-check/)**

![The same agent run twice, with a false alarm](docs/screenshot.png)

## At a glance

| | |
|---|---|
| **Problem** | AI agents give different results on every run, so comparing two scores mostly measures luck |
| **Approach** | Pair the test cases, find the likely range of the real change, compare it with a margin you choose |
| **Built with** | TypeScript, with no runtime dependencies |
| **Tested on** | Recorded runs of four AI models on two kinds of task, plus simulated drops |

## Use it

Needs Node.js 22 or later. Each file (CSV, JSON or JSON Lines) has one row for each run of each
case: a `case` and a `score` from 0 to 1, or pass/fail.

```sh
npx github:hruthik29/eval-regression-check before.csv after.csv --margin 5
```

```
74.1% → 66.0% on 114 cases (−8.1 points)
The real change is likely between −12.5 and −3.5 points.

WORSE: this drop is very unlikely to be luck.

Look at these first:
  16: 100.0% → 25.0%
  71: 75.0% → 0.0%
```

| Verdict | Meaning | Exit code |
|---|---|---|
| **Safe** | Any drop is very likely smaller than your margin | 0 |
| **Worse** | There is very likely a real drop | 1 |
| **Unsure** | Could be luck. It says how many cases would settle it | 0, or 1 with `--strict` |

The page does the same with results you paste in. Nothing is uploaded:

<img src="docs/own-results.png" width="680" alt="Two pasted result files with the verdict that the score really dropped">

## Does it work?

**False alarms.** I compared eight real agents with themselves, using recorded repeat runs from
[τ²-bench](https://github.com/sierra-research/tau2-bench). Nothing changed, so every failure is a
false alarm.

| Rule | False alarms |
|---|---|
| Fail if the score drops at all | 43% to 47% |
| Fail if it drops 5 points or more | 11% to 23% |
| **This tool** | **4% to 5%** |

**Real drops.** In simulated evals with one run of each case, where the score really fell 10 points:

| Cases | Caught | Wrongly called safe when the drop was exactly 5 points |
|---|---|---|
| 30 | 25% | 4% |
| 100 | 66% | 5% |
| 300 | 98% | 5% |

<img src="docs/accuracy.png" width="680" alt="Tables of false alarms and of real drops caught">

Every number is in [`results/summary.json`](results/summary.json), and `node bench/run.mjs` makes
it again.

## How it works

1. **Pair the cases.** Each case is compared with itself, so hard and easy ones cancel out.
2. **Average repeats first.** Ten runs of one case are not ten independent cases.
3. **Find the likely range** of the real change, with a one-sided 95% Student's t limit each way.
4. **Don't trust small perfect scores.** Ten cases that pass twice would otherwise look like
   certainty. Two imaginary cases that lean neither way are added
   ([Agresti and Min, 2005](https://doi.org/10.1002/sim.1781)).
5. **Compare the range with your margin.**

## Limits

- Small test sets mostly come back "unsure". That is the honest answer, not a bug.
- An unchanged agent still sets it off about 1 time in 20. Check many versions and you will see it.
- It trusts your scores. If the grader is wrong, so is the verdict.
- Cases must be independent. Give rewordings of one question the same case name.
- It judges the average. A fix in one area can hide a break in another, so test key areas separately.

## Where things are

| Path | What it does |
|---|---|
| [`src/gate.ts`](src/gate.ts) | The statistics and the verdict |
| [`src/read.ts`](src/read.ts) | Reads CSV, JSON and JSON Lines |
| [`src/cli.ts`](src/cli.ts) | The command |
| [`bench/run.mjs`](bench/run.mjs) | Measures false alarms and missed drops |
| [`results/summary.json`](results/summary.json) | Every number above |
| [`site/`](site/) | The browser demo |

## Development

```sh
npm ci
npm run check && npm test
```

`bench/outcomes.json` holds pass/fail results taken from τ²-bench (MIT licence).
