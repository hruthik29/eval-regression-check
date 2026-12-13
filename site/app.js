import { gate } from "./engine/gate.js";
import { readResults } from "./engine/read.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const get = async (file) => (await fetch(file)).json();
const [runs, summary] = await Promise.all([get("outcomes.json"), get("summary.json")]);

const pct = (v) => `${(v * 100).toFixed(1)}%`;
const points = (v) => `${v > 0.00001 ? "+" : v < -0.00001 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}`;
const SAY = { worse: "Worse: fail the build", safe: "Safe: any drop is small", unsure: "Unsure: could be luck" };
const NAMES = { "claude-3-7-sonnet-20250219": "Claude 3.7 Sonnet", "gpt-4.1-2025-04-14": "GPT-4.1", "gpt-4.1-mini-2025-04-14": "GPT-4.1 mini", "o4-mini-2025-04-16": "o4-mini" };

function range(r) {
  const W = 800, H = 92, reach = Math.min(1, Math.max(0.2, Math.ceil(Math.max(-r.low, r.high, r.margin) * 10 + 0.5) / 10));
  const x = (v) => 24 + ((Math.max(-reach, Math.min(reach, v)) + reach) / (2 * reach)) * (W - 48);
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  const add = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text) n.textContent = text;
    svg.append(n);
  };
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `The real change is likely between ${points(r.low)} and ${points(r.high)} points`);
  add("rect", { x: 24, y: 8, width: x(-r.margin) - 24, height: 46, fill: "var(--bad)", opacity: 0.12 });
  add("line", { x1: x(0), x2: x(0), y1: 4, y2: 60, stroke: "var(--soft)" });
  add("line", { x1: x(r.low), x2: x(r.high), y1: 31, y2: 31, stroke: "var(--one)", "stroke-width": 8, "stroke-linecap": "round" });
  add("circle", { cx: x(r.change), cy: 31, r: 8, fill: "var(--many)", stroke: "var(--surface)", "stroke-width": 2 });
  add("text", { x: x(0), y: 82, "text-anchor": "middle" }, "no change");
  add("text", { x: 24, y: 82 }, `drop of ${Math.round(reach * 100)}`);
  add("text", { x: W - 24, y: 82, "text-anchor": "end" }, `gain of ${Math.round(reach * 100)}`);
  return svg;
}

// Run the same agent again.
let chosen, tally;
function compareWithItself() {
  const [a, b] = [new Map(), new Map()];
  for (const [id, all] of Object.entries(runs[chosen])) {
    const i = Math.floor(Math.random() * all.length);
    const j = (i + 1 + Math.floor(Math.random() * (all.length - 1))) % all.length;
    a.set(id, [all[i]]);
    b.set(id, [all[j]]);
  }
  const r = gate(a, b);
  tally.runs++;
  tally.any += r.change < -1e-9;
  tally.five += r.change <= -0.05 + 1e-9;
  tally.gate += r.verdict === "worse";
  return r;
}
function showRun(r) {
  const dropped = r.change < -1e-9;
  $("result").replaceChildren(
    el("p", { className: "num", textContent: `${pct(r.before)} → ${pct(r.after)}` }),
    el("p", { textContent: `${points(r.change)} points on ${r.cases} tasks. Same agent, same tasks.` }),
    range(r),
    el("p", { className: "note", textContent: "Dot: the change you see. Bar: where the real change is likely to be. Shaded: a drop of 5 or more." }),
    el("div", { className: "verdicts" },
      el("div", { className: dropped ? "worse" : "safe" }, el("span", { textContent: "“Fail if the score drops”" }), el("b", { textContent: dropped ? "False alarm" : "Passes" })),
      el("div", { className: r.verdict }, el("span", { textContent: "This tool" }), el("b", { textContent: r.verdict === "worse" ? "False alarm" : SAY[r.verdict] }))));
  const row = (name, n) => el("tr", {}, el("td", { textContent: name }), el("td", { textContent: `${n} of ${tally.runs}` }), el("td", { textContent: `${Math.round((100 * n) / tally.runs)}%` }));
  $("tally").replaceChildren(row("Fail if the score drops at all", tally.any), row("Fail if it drops 5 points or more", tally.five), row("This tool", tally.gate));
}
function choose(name) {
  chosen = name;
  tally = { runs: 0, any: 0, five: 0, gate: 0 };
  for (const b of $("agents").children) b.setAttribute("aria-pressed", b.dataset.name === name);
  showRun(compareWithItself());
}
for (const name of Object.keys(runs).filter((n) => n.includes("_retail"))) {
  const b = el("button", { type: "button", textContent: NAMES[name.split("_")[0]], onclick: () => choose(name) });
  b.dataset.name = name;
  $("agents").append(b);
}
$("again").onclick = () => showRun(compareWithItself());
$("many").onclick = () => {
  let r;
  for (let i = 0; i < 100; i++) r = compareWithItself();
  showRun(r);
};
choose(Object.keys(runs).find((n) => n.startsWith("gpt-4.1-2025") && n.includes("_retail")));

// Your own results. Starts with a real drop: GPT-4.1 swapped for its mini version.
const csv = (name) => `case,score\n${Object.entries(runs[name]).flatMap(([id, v]) => v.map((s) => `task ${id},${s}`)).join("\n")}`;
const retail = (agent) => Object.keys(runs).find((n) => n.startsWith(agent) && n.includes("_retail"));
$("before").value = csv(retail("gpt-4.1-2025"));
$("after").value = csv(retail("gpt-4.1-mini"));
function check() {
  const out = $("mine");
  const margin = Number($("margin").value) / 100;
  if (!(margin > 0 && margin < 1)) return out.replaceChildren(el("p", { className: "failed", textContent: "Enter the largest drop you can live with, in points." }));
  const sides = [];
  for (const id of ["before", "after"])
    try {
      sides.push(readResults($(id).value));
    } catch (e) {
      return out.replaceChildren(el("p", { className: "failed", textContent: `Can't read “${id}”: ${e.message}.` }));
    }
  try {
    const r = gate(...sides, margin);
    out.replaceChildren(
      el("p", { className: "num", textContent: `${pct(r.before)} → ${pct(r.after)}` }),
      el("div", { className: "verdicts" }, el("div", { className: r.verdict }, el("b", { textContent: SAY[r.verdict] }))),
      el("p", { textContent: `${r.cases} cases. The real change is likely between ${points(r.low)} and ${points(r.high)} points.${r.casesNeeded ? ` About ${r.casesNeeded} cases would settle it.` : ""}${r.unmatched ? ` ${r.unmatched} cases were on one side only and were left out.` : ""}` }),
      range(r));
    if (r.verdict !== "safe" && r.moved.length)
      out.append(el("p", {}, el("strong", { textContent: "Look at these first: " }), r.moved.slice(0, 5).map((m) => `${m.id} (${Math.round(m.before * 100)}% → ${Math.round(m.after * 100)}%)`).join(", ")));
  } catch (e) {
    out.replaceChildren(el("p", { className: "failed", textContent: `Can't compare them: ${e.message}.` }));
  }
}
for (const id of ["before", "after", "margin"]) $(id).oninput = check;
check();

const whole = (v) => `${Math.round(v * 100)}%`;
const table = (id, head, rows) => $(id).append(el("tr", {}, ...head.map((t) => el("th", { textContent: t }))), ...rows.map((r) => el("tr", {}, ...r.map((t) => el("td", { textContent: t })))));
table("same", ["Agent, compared with itself", "Tasks", "Any drop fails", "5-point drop fails", "This tool"],
  summary.same.map((s) => [`${NAMES[s.agent]}, ${s.domain}`, s.cases, whole(s.anyDrop), whole(s.over5), whole(s.paired)]));
table("power", ["Cases", "Catches the 10-point drop", "False alarms when nothing changed"],
  summary.simulated.filter((s) => s.repeats === 1 && s.level === 0.6).map((s) => [s.cases, whole(s.caught10), whole(s.falseAlarm)]));
