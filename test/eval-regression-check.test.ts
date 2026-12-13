import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gate, type Results, student } from "../src/gate.ts";
import { readResults } from "../src/read.ts";

/** `pass` of `n` cases pass. They are always the first ones. */
const passing = (pass: number, n: number, runs = 1): Results =>
  new Map(Array.from({ length: n }, (_, i) => [`c${i}`, Array(runs).fill(i < pass ? 1 : 0)]));

test("a big drop is worse, and names the cases that broke", () => {
  const r = gate(passing(90, 100), passing(70, 100));
  assert.equal(r.verdict, "worse");
  assert.equal(r.change.toFixed(3), "-0.200");
  assert.equal(r.moved.length, 20);
  assert.equal(r.moved[0]!.id, "c70");
});

test("a small drop on few cases is unsure, and says how many cases would settle it", () => {
  const r = gate(passing(27, 30), passing(26, 30));
  assert.equal(r.verdict, "unsure");
  assert.ok(r.casesNeeded! > 30);
});

test("ten perfect cases are not proof", () => {
  assert.equal(gate(passing(10, 10), passing(10, 10)).verdict, "unsure");
  assert.equal(gate(passing(200, 200), passing(200, 200)).verdict, "safe");
});

test("a drop that is real but within the margin is safe", () => {
  const r = gate(passing(950, 1000), passing(935, 1000));
  assert.ok(r.high < 0);
  assert.equal(r.verdict, "safe");
});

test("an improvement is safe", () => {
  assert.equal(gate(passing(60, 100), passing(80, 100)).verdict, "safe");
});

test("only shared cases count", () => {
  const r = gate(passing(90, 100), passing(40, 50));
  assert.deepEqual([r.cases, r.unmatched, r.before, r.after], [50, 50, 1, 0.8]);
  assert.throws(() => gate(passing(1, 1), passing(1, 1)), /at least 2/);
});

test("doubt is put down to repeats only when cases disagree with themselves", () => {
  const flaky: Results = new Map(Array.from({ length: 50 }, (_, i) => [`c${i}`, [0, 1]]));
  assert.ok(gate(flaky, flaky).repeatNoise! > 0.9);
  assert.equal(gate(passing(30, 50, 2), passing(30, 50, 2)).repeatNoise, 0);
  assert.equal(gate(passing(30, 50), passing(30, 50)).repeatNoise, null);
});

test("Student's t matches published tables", () => {
  for (const [df, t] of [[1, 6.314], [2, 2.92], [3, 2.353], [5, 2.015], [10, 1.812], [30, 1.697], [120, 1.658]] as const)
    assert.ok(Math.abs(student(df) - t) < 0.01, `${df}: ${student(df)}`);
});

test("reads CSV, JSON and JSON Lines the same way", () => {
  const want = new Map([["a, b", [1, 0]], ["c", [0.5]]]);
  assert.deepEqual(readResults('﻿Task_ID,note,Passed\r\n"a, b","say ""hi""",true\r\n"a, b",,FAIL\r\nc,,0.5\r\n'), want);
  assert.deepEqual(readResults('[{"id":"a, b","score":1},{"id":"a, b","score":false},{"id":"c","score":0.5}]'), want);
  assert.deepEqual(readResults('{"id":"a, b","score":1}\n{"id":"a, b","score":0}\n\n{"id":"c","score":0.5}'), want);
});

test("bad files say what is wrong", () => {
  assert.throws(() => readResults("case,score\na,85"), /row 1 needs .* 0 to 1/);
  assert.throws(() => readResults("case,latency\na,1"), /needs a score column/);
  assert.throws(() => readResults(""), /no results/);
});

test("the command fails a build only when it should", () => {
  const dir = mkdtempSync(join(tmpdir(), "eval-regression-check-"));
  const save = (name: string, r: Results) => {
    const file = join(dir, name);
    writeFileSync(file, `case,score\n${[...r].map(([id, v]) => `${id},${v[0]}`).join("\n")}`);
    return file;
  };
  const [good, bad, slight] = [save("good", passing(90, 100)), save("bad", passing(70, 100)), save("slight", passing(88, 100))];
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "..", "dist", "cli.js"), ...args], { encoding: "utf8" });
  const worse = run(good, bad);
  assert.equal(worse.status, 1);
  assert.match(worse.stdout, /WORSE[\s\S]*c70: 100.0% → 0.0%/);
  assert.equal(run(good, slight, "--margin", "2").status, 0);
  assert.equal(run(good, slight, "--margin", "2", "--strict").status, 1);
  assert.equal(run(good, "missing.csv").status, 2);
  assert.equal(run(good, bad, "--margin", "none").status, 2);
});
