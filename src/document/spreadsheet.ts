import {parseRows,escapeCell} from "./grid-data";
import MarkdownIt from "markdown-it";
import { blankFrontMatterLines, findFrontMatterRange } from "./frontmatter";
import { installMathBlockRule } from "./markdown-math-block";
import { preferredLineEnding, splitTextLines } from "./text-lines";

export type Separator = "," | "\t";
const md = new MarkdownIt({ html: true });
installMathBlockRule(md);

export function spreadsheetTable(text: string, separator: Separator, eol = "\n") {
  const rows = parseRows(text, separator);
  const lines: string[] = [];
  let length = 0;
  const append = (line: string) => {
    length += line.length + (lines.length ? eol.length : 0);
    if (length > 1024 * 1024) throw new Error("The escaped table exceeds 1 Mi characters.");
    lines.push(line);
  };
  for (const row of rows) {
    append("| " + row.map(escapeCell).join(" | ") + " |");
    if (lines.length === 1) append("| " + row.map(() => "---").join(" | ") + " |");
  }
  return lines.join(eol);
}

export function tableInsertion(source: string, start: number, end: number, data: string, separator: Separator) {
  if (source.length > 2 * 1024 * 1024) throw new Error("Document exceeds the table editing limit.");
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || start > end || end > source.length) throw new Error("Invalid table selection.");
  const lines = splitTextLines(source);
  const lineAt = (offset: number, index = 0) => {
    while (index < lines.length && lines[index]!.ending && lines[index]!.end <= offset) index++;
    return index;
  };
  const first = lineAt(start);
  const last = lineAt(end, first);
  const finalBreak = end > start && source[end - 1] === "\n";
  if (first <= (findFrontMatterRange(source)?.endLine ?? -1) ||
      source.slice(lines[first]?.start ?? start, start).trim() ||
      (!finalBreak && source.slice(end, lines[last]?.contentEnd ?? end).trim())) {
    throw new Error("Select complete data lines or place the cursor on a blank line.");
  }
  const blocked = md.parse(blankFrontMatterLines(source), {}).some(token =>
    ["fence", "code_block", "html_block", "math_block"].includes(token.type) && token.map &&
    token.map[0] <= last - Number(finalBreak) && token.map[1] > first);
  if (blocked) throw new Error("Cannot insert a table inside a literal block.");
  const eol = preferredLineEnding(source);
  const from = lines[first]?.start ?? start;
  const to = finalBreak ? end : lines[last]?.contentEnd ?? end;
  const table = spreadsheetTable(data, separator, eol);
  const before = lines[first - 1]?.content.trim() ? eol : "";
  const after = lines[finalBreak ? last : last + 1]?.content.trim() ? eol : "";
  const newText = before + table + after + (finalBreak ? eol : "");
  const output = source.slice(0, from) + newText + source.slice(to);
  if (!md.parse(blankFrontMatterLines(output), {}).some(token =>
    token.type === "table_open" && !token.level && token.map?.[0] === first + Number(Boolean(before)))) {
    throw new Error("The selected location does not produce a top-level table.");
  }
  return { start: from, end: to, newText };
}

function field(value: string, separator: Separator) {
  // Quoting alone does not prevent spreadsheet applications from evaluating formulas.
  const formula = /^[\s\uFEFF]*[=+@＝＋＠－-]/.test(value) && !/^-\d+(?:\.\d+)?$/.test(value);
  const safe = formula || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return safe.includes(separator) || /["\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

export function copySpreadsheet(source: string, line: number, separator: Separator) {
  if (source.length > 2 * 1024 * 1024) throw new Error("Document exceeds the table editing limit.");
  const tokens = md.parse(blankFrontMatterLines(source), {});
  const start = tokens.findIndex(token => token.type === "table_open" && token.level === 0 &&
    token.map && line >= token.map[0] && line < token.map[1]);
  if (start < 0) throw new Error("Place the cursor in a top-level Markdown table.");
  const rows: string[] = [];
  let row: string[] = [];
  for (let i = start + 1; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.type === "table_close") break;
    if (token.type === "tr_open") row = [];
    if (token.type === "inline") {
      const value = (token.children ?? []).map(child => {
        if (child.type === "html_inline" && /^<br\s*\/?>$/i.test(child.content)) return "\n";
        return child.content;
      }).join("");
      row.push(field(value, separator));
    }
    if (token.type === "tr_close") rows.push(row.join(separator));
  }
  return rows.join("\r\n");
}
