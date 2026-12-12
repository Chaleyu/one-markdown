import MarkdownIt from "markdown-it";
import { blankFrontMatterLines, findFrontMatterRange } from "./frontmatter";
import { installMathBlockRule } from "./markdown-math-block";
import { preferredLineEnding, splitTextLines } from "./text-lines";

export type Separator = "," | "\t";
const md = new MarkdownIt({ html: true });
installMathBlockRule(md);

function parseRows(text: string, separator: Separator) {
  if (!text || text.length > 512 * 1024 || text.includes("\0")) {
    throw new Error("Provide up to 512 Ki characters of CSV or TSV.");
  }
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let closed = false;
  for (let i = 0; i <= input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === undefined) throw new Error("Unclosed quoted field.");
      if (char !== '"') value += char;
      else if (input[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (char === separator || char === "\n" || char === undefined) {
      if (char === undefined && !row.length && !value && !closed) break;
      row.push(value);
      if (row.length > 64) throw new Error("Column limit is 64.");
      value = "";
      closed = false;
      if (char !== separator) {
        if (rows[0] && rows[0].length !== row.length) {
          throw new Error(`Row ${rows.length + 1} has a different column count.`);
        }
        if (rows.length >= 999) throw new Error("Row limit is 999 including the header.");
        rows.push(row);
        row = [];
      }
    } else if (closed) throw new Error("Unexpected text after a quoted field.");
    else if (char === '"' && !value) quoted = true;
    else value += char;
  }
  if (!rows[0] || rows[0].length < 2) throw new Error("Select at least two columns.");
  return rows;
}

function escapeCell(value: string) {
  return value.replace(/[&<>\\`*_~$[\]|\t\n]|^ +| +$/g, char => {
    if (char === "\n") return "<br>";
    if (char === "|") return "\\|";
    if (char.startsWith(" ")) return "&#32;".repeat(char.length);
    return "&#" + char.charCodeAt(0) + ";";
  });
}

export function spreadsheetTable(text: string, separator: Separator, eol = "\n") {
  const rows = parseRows(text, separator);
  const lines = rows.map(row => "| " + row.map(escapeCell).join(" | ") + " |");
  lines.splice(1, 0, "| " + rows[0]!.map(() => "---").join(" | ") + " |");
  const result = lines.join(eol);
  if (result.length > 1024 * 1024) throw new Error("The escaped table exceeds 1 Mi characters.");
  return result;
}

export function tableInsertion(source: string, start: number, end: number, data: string, separator: Separator) {
  if (source.length > 2 * 1024 * 1024) throw new Error("Document exceeds the table editing limit.");
  const lines = splitTextLines(source);
  const first = source.slice(0, start).split("\n").length - 1;
  const last = source.slice(0, end).split("\n").length - 1;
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
  const formula = /^[\s\uFEFF]*[=+@-]/.test(value) && !/^-\d+(?:\.\d+)?$/.test(value);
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
  for (const token of tokens.slice(start + 1)) {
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
