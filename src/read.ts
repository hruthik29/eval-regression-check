import type { Results } from "./gate.ts";

const ID = ["case", "case_id", "id", "task", "task_id", "test", "name"];
const SCORE = ["score", "passed", "pass", "success", "correct", "reward"];

/** Read results from CSV, JSON or JSON Lines: one row for each run of each case. */
export function readResults(text: string): Results {
  const rows = parse(text.replace(/^\uFEFF/, "").trim());
  if (!rows.length) throw new Error("there are no results in it");
  const keys = Object.keys(rows[0]!);
  const find = (names: string[], what: string) => {
    const key = names.map((n) => keys.find((k) => k.trim().toLowerCase() === n)).find(Boolean);
    if (!key) throw new Error(`it needs a ${what} column, such as "${names[0]}" (found: ${keys.join(", ")})`);
    return key;
  };
  const [id, score] = [find(ID, "case"), find(SCORE, "score")];
  const out: Results = new Map();
  rows.forEach((row, i) => {
    const value = number(row[score]);
    const name = String(row[id] ?? "").trim();
    if (value === null || !name) throw new Error(`row ${i + 1} needs a case name and a score from 0 to 1`);
    const runs = out.get(name);
    if (runs) runs.push(value);
    else out.set(name, [value]);
  });
  return out;
}

function number(value: unknown): number | null {
  if (typeof value === "boolean") return value ? 1 : 0;
  const text = String(value ?? "").trim().toLowerCase();
  if (["true", "pass", "passed", "yes"].includes(text)) return 1;
  if (["false", "fail", "failed", "no"].includes(text)) return 0;
  const n = Number(text);
  return text && n >= 0 && n <= 1 ? n : null;
}

type Row = Record<string, unknown>;

function parse(text: string): Row[] {
  if (text.startsWith("[")) return JSON.parse(text) as Row[];
  if (text.startsWith("{")) return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as Row);
  const [head, ...lines] = cells(text);
  return lines.filter((l) => l.some(Boolean)).map((l) => Object.fromEntries((head ?? []).map((h, i) => [h, l[i]])));
}

function cells(text: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const row = rows.at(-1)!;
    if (quoted && c === '"' && text[i + 1] === '"') row[row.length - 1] += text[++i]!;
    else if (c === '"') quoted = !quoted;
    else if (!quoted && c === ",") row.push("");
    else if (!quoted && c === "\n") rows.push([""]);
    else if (quoted || c !== "\r") row[row.length - 1] += c;
  }
  return rows;
}
