import JSON5 from "json5";
import MarkdownIt from "markdown-it";
import { blankFrontMatterLines } from "./frontmatter";
import { splitTextLines } from "./text-lines";
import { installMathBlockRule } from "./markdown-math-block";

const parser = new MarkdownIt({ html: true });
installMathBlockRule(parser);

export function waveBody(source: string, line: number) {
  const lines = splitTextLines(source);
  const token = parser.parse(blankFrontMatterLines(source), {}).find(t => t.type === "fence" &&
    !t.level && /^wavedrom(?:\s|$)/i.test(t.info.trim()) && t.map && t.map[0] <= line && t.map[1] > line);
  if (!token?.map) return;
  const [start, end] = token.map;
  const close = lines[end - 1]!;
  if (close.content.trim().length < token.markup.length ||
      ![...close.content.trim()].every(c => c === token.markup[0])) return;
  return { start: lines[start]!.end, end: close.start, line: start + 1, text: token.content };
}

export function parseWaveForm(text: string) {
  if (text.length > 100000) throw new Error("WaveDrom input exceeds 100,000 characters.");
  const obj = JSON5.parse(text);
  const kind = obj?.signal ? "signal" : "reg";
  const rows = obj?.[kind];
  if (!Array.isArray(rows) || !rows.length || rows.length > 128 || (obj.signal && obj.reg) ||
      rows.some(row => !row || typeof row !== "object" || Array.isArray(row) ||
        (row.name !== undefined && typeof row.name !== "string") ||
        (kind === "reg" ? !Number.isInteger(row.bits) || row.bits < 1 || row.bits > 1024 :
          typeof row.wave !== "string" || !row.wave || row.wave.length > 2048))) {
    throw new Error("Use a flat signal or register array (1–128 rows).");
  }
  for (const row of rows) {
    if (kind === "signal" && ((row.period != null && !(Number.isFinite(row.period) && row.period > 0 && row.period <= 100)) ||
      (row.phase != null && !(Number.isFinite(row.phase) && Math.abs(row.phase) <= 100)))) {
      throw new Error("Invalid period or phase.");
    }
  }
  JSON.stringify(obj, (_, value) => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Use finite numbers.");
    return value;
  });
  return obj;
}
