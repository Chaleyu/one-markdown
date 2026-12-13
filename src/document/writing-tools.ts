import { splitTextLines } from "./text-lines";
import { headingsFromTokens, type TocHeading } from "./toc";
import MarkdownIt from "markdown-it";
import { blankFrontMatterLines } from "./frontmatter";
import { installMathBlockRule } from "./markdown-math-block";

const parser = new MarkdownIt({ html: true });
installMathBlockRule(parser);

function tokensFor(source: string) {
  return parser.parse(blankFrontMatterLines(source), {});
}

// Count Han characters individually and keep Latin contractions together.
export function writingStats(source: string) {
  let headings = 0;
  let tables = 0;
  let fences = 0;
  const fragments: string[] = [];
  for (const token of tokensFor(source)) {
    if (token.type === "heading_open") headings++;
    if (token.type === "table_open") tables++;
    if (token.type === "fence") fences++;
    if (token.type !== "inline") continue;
    for (const child of token.children ?? []) {
      if (child.type === "text") fragments.push(child.content);
      else if (child.type.endsWith("break") || child.type === "code_inline") fragments.push(" ");
    }
    fragments.push(" ");
  }
  const text = fragments.join("");
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = text.replace(/\p{Script=Han}/gu, " ")
    .match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu)?.length ?? 0;
  return { han, words, headings, tables, fences, minutes: Math.ceil(han / 400 + words / 200) };
}

export interface MarkdownTask {
  line: number;
  column: number;
  done: boolean;
  text: string;
}

export function documentTasks(source: string): MarkdownTask[] {
  const lines = source.split(/\r?\n/);
  const tasks: MarkdownTask[] = [];
  const tokens = tokensFor(source);
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "list_item_open" || !token.map) continue;
    const line = token.map[0];
    const inline = tokens[index + 2];
    if (tokens[index + 1]?.type !== "paragraph_open" ||
        inline?.type !== "inline" || inline.map?.[0] !== line ||
        !/^\[[ xX]\](?:\s|$)/.test(inline.content)) continue;
    const match = /^(?:[ \t]*>[ \t]*)*[ \t]*(?:[-+*]|\d+[.)])[ \t]+\[([ xX])\](?:[ \t]+(.*))?$/.exec(lines[line] ?? "");
    if (match) tasks.push({
      line, column: match[0].indexOf("[") + 1,
      done: match[1] !== " ", text: match[2]?.trim() ?? ""
    });
  }
  return tasks;
}

export function headingLink(heading: TocHeading, label = ""): string {
  const text = label || heading.text || heading.slug;
  const escaped = text.replace(/([\\[\]*_`<>~|])/g, "\\$1");
  return "[" + escaped + "](#" + heading.slug + ")";
}

// Swap only adjacent sibling subtrees. Keep separator whitespace and the
// original final newline in place, even when the last section moves up.
export function moveSection(source: string, line: number, direction: -1 | 1) {
  const headings = headingsFromTokens(tokensFor(source));
  const index = headings.findLastIndex(h => h.line <= line);
  const active = headings[index];
  if (!active) return;
  const level = active.level;
  function boundary(start: number, step: -1 | 1) {
    let i = start + step;
    while (headings[i] && headings[i]!.level > level) i += step;
    return i;
  }
  const sibling = boundary(index, direction);
  if (headings[sibling]?.level !== level) return;
  const left = Math.min(index, sibling);
  const right = Math.max(index, sibling);
  const after = boundary(right, 1);
  const lines = splitTextLines(source);
  const firstLine = headings[left]!.line;
  const secondLine = headings[right]!.line;
  const nextLine = headings[after]?.line ?? lines.length;
  function bodyEnd(limit: number) {
    let last = limit - 1;
    while (last > 0 && !lines[last]!.content.trim()) last--;
    return lines[last]!.contentEnd;
  }
  const start = lines[firstLine]!.start;
  const middle = lines[secondLine]!.start;
  const gapStart = bodyEnd(secondLine);
  const end = bodyEnd(nextLine);
  const prefix = source.slice(middle, end) + source.slice(gapStart, middle);
  const newText = prefix + source.slice(start, gapStart);
  const next = source.slice(0, start) + newText + source.slice(end);
  const expected = [
    ...headings.slice(0, left), ...headings.slice(right, after),
    ...headings.slice(left, right), ...headings.slice(after)
  ];
  const actual = headingsFromTokens(tokensFor(next));
  if (actual.length !== expected.length || actual.some((h, i) =>
    h.level !== expected[i]!.level || h.text !== expected[i]!.text ||
    h.slug !== expected[i]!.slug)) return;
  return { start, end, newText, line: actual[direction === -1 ? left : left + after - right]!.line };
}
