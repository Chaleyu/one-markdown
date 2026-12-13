import { trackInlineLines } from "./inline-lines";
import { anchorIndex } from "./anchors";
import { localLinks } from "./local-links";
import { splitTextLines } from "./text-lines";
import { inspectFootnoteProblems } from "./footnote-navigation";
import { escapeLinkText, parseTocTokens as tokensFor, headingsFromTokens, inspectToc, type TocHeading, type TocOptions } from "./toc";
import MarkdownIt from "markdown-it";
import { blankFrontMatterLines } from "./frontmatter";
import { createMathInlineRule, installMathBlockRule } from "./markdown-math-block";

// Keep the heading and link parsers independent of prose counting.
let proseParser: MarkdownIt | undefined;
export function proseTokens(source: string) {
  if (!proseParser) {
    proseParser = new MarkdownIt({ html: true });
    installMathBlockRule(proseParser);
    trackInlineLines(proseParser);
    proseParser.inline.ruler.before("escape", "mde_math_inline", createMathInlineRule());
  }
  return proseParser.parse(blankFrontMatterLines(source), {});
}

// Count Han characters individually and keep Latin contractions together.
export function writingStats(source: string, tokens = proseTokens(source)) {
  let headings = 0;
  let tables = 0;
  let fences = 0;
  const fragments: string[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type === "heading_open") headings++;
    if (token.type === "table_open") tables++;
    if (token.type === "fence") fences++;
    if (token.type !== "inline") continue;
    const isTask = tokens[index - 2]?.type === "list_item_open" &&
      tokens[index - 1]?.type === "paragraph_open" && /^\[[ xX]\](?:\s|$)/.test(token.content);
    for (const child of token.children ?? []) {
      if (child.type === "text") {
        const marker = isTask && child === token.children?.[0];
        fragments.push(marker ? child.content.replace(/^\[[ xX]\]/, "") : child.content);
      } else if (child.type.endsWith("break") || child.type === "code_inline" ||
                 child.type === "image" || child.type.startsWith("math_")) {
        fragments.push(" ");
      }
    }
    fragments.push(" ");
  }
  const text = fragments.join("");
  let han = 0;
  const ideographs = /\p{Script=Han}/gu;
  while (ideographs.test(text)) han++;
  const prose = han ? text.replace(ideographs, " ") : text;
  const word = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
  let words = 0;
  while (word.test(prose)) words++;
  return { han, words, headings, tables, fences, minutes: Math.ceil(han / 400 + words / 200) };
}

export interface MarkdownTask {
  line: number;
  column: number;
  done: boolean;
  text: string;
}

export function documentTasks(source: string): MarkdownTask[] {
  return /\[[ xX]\]/.test(source) ? tasksFromTokens(source, tokensFor(source)) : [];
}

function tasksFromTokens(source: string, tokens: ReturnType<typeof tokensFor>): MarkdownTask[] {
  if (!/\[[ xX]\]/.test(source)) return [];
  const lines = source.split(/\r?\n/);
  const tasks: MarkdownTask[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "list_item_open" || !token.map) continue;
    const line = token.map[0];
    const inline = tokens[index + 2];
    if (tokens[index + 1]?.type !== "paragraph_open" ||
        inline?.type !== "inline" || inline.map?.[0] !== line ||
        !/^\[[ xX]\](?:\s|$)/.test(inline.content)) continue;
    const match = /^[ \t]*(?:>[ \t]*)*(?:[-+*]|\d+[.)])[ \t]+\[([ xX])\](?:[ \t]+(.*))?$/.exec(lines[line] ?? "");
    if (match) tasks.push({
      line, column: match[0].indexOf("[") + 1,
      done: match[1] !== " ", text: match[2]?.trim() ?? ""
    });
  }
  return tasks;
}

export function nextOpenTask(tasks: readonly MarkdownTask[], line: number) {
  return tasks.find(task => !task.done && task.line > line) ?? tasks.find(task => !task.done);
}

interface TaskSelection {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

// VS Code normalizes reversed selections. A selection ending at column zero
// excludes that line. Empty cursors never expand an edit to the whole file.
export function selectedTaskChanges(
  tasks: readonly MarkdownTask[], selections: readonly TaskSelection[], done: boolean
) {
  const ranges = selections.map(({ start, end }) => ({
    first: start.line,
    last: end.line - (end.character === 0 ? 1 : 0),
    empty: start.line === end.line && start.character === end.character
  })).filter(range => !range.empty).sort((a, b) => a.first - b.first);
  if (!ranges.length) return [];
  let index = 0;
  return tasks.filter(task => {
    while (ranges[index] && ranges[index]!.last < task.line) index++;
    const range = ranges[index];
    return range !== undefined && range.first <= task.line && task.done !== done;
  });
}

export function headingLink(heading: TocHeading, label = ""): string {
  const text = label || heading.text || heading.slug;
  const escaped = escapeLinkText(text);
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

export interface ReviewItem {
  kind: "duplicate-anchor" | "anchor" | "heading" | "image" | "task" | "toc" | "missing-definition" | "duplicate-definition";
  line: number;
  detail: string;
}

// Advisory only. No disk reads, URL requests or changes to the export pipeline.
export function reviewBeforeExport(source: string, options: TocOptions = {}): ReviewItem[] {
  const tokens = proseTokens(source);
  const items: ReviewItem[] = [];
  let previous = 0;
  const headings = headingsFromTokens(tokens);
  for (const heading of headings) {
    if (heading.level > previous + 1) {
      items.push({ kind: "heading", line: heading.line, detail: heading.text });
    }
    previous = heading.level;
  }
  for (const token of tokens) {
    if (token.type !== "inline" || !token.map) continue;
    let line = token.map[0];
    for (const child of token.children ?? []) {
      if (child.type === "softbreak" || child.type === "hardbreak") line++;
      if (child.type === "image" && !child.content.trim()) {
        items.push({ kind: "image", line: child.meta?.sourceLine === undefined ? line : token.map[0] + child.meta.sourceLine, detail: child.attrGet("src")?.slice(0, 120) ?? "" });
      }
    }
  }
  if (source.includes("[ ]")) {
    for (const task of tasksFromTokens(source, tokens)) {
      if (!task.done) items.push({ kind: "task", line: task.line, detail: task.text });
    }
  }
  if (source.includes("[^")) {
    for (const problem of inspectFootnoteProblems(source)) {
      for (const occurrence of problem.occurrences) {
        items.push({ kind: problem.kind, line: occurrence.line, detail: problem.label });
      }
    }
  }
  const toc = source.includes("<!-- mde:toc -->") ? inspectToc(source, options) : undefined;
  if (toc) {
    if (toc.outdated && toc.startLine !== undefined) {
      items.push({ kind: "toc", line: toc.startLine, detail: "" });
    }
  }
  const anchors = anchorIndex(tokens, headings);
  for (const target of anchors.duplicates) {
    items.push({ kind: "duplicate-anchor", line: target.line, detail: "#" + target.slug });
  }
  for (const { link } of brokenDocumentLinks(source, tokens, headings, toc, anchors).issues) {
    items.push({ kind: "anchor", line: link.line, detail: "#" + link.fragment });
  }
  return items.sort((a, b) => a.line - b.line);
}

export function brokenDocumentLinks(
  source: string,
  tokens = tokensFor(source),
  headings = headingsFromTokens(tokens),
  toc = source.includes("<!-- mde:toc -->") ? inspectToc(source) : undefined,
  anchors = anchorIndex(tokens, headings)
) {
  const links = source.includes("]") && source.includes("#") ? localLinks(source) : [];
  const issues: { link: (typeof links)[number]; index: number }[] = [];
  for (const [index, link] of links.entries()) {
    if (link.image || !link.href.startsWith("#") || !link.fragment) continue;
    // Generated rows are repaired by refreshing the TOC.
    if (toc?.startLine !== undefined && toc.endLine !== undefined &&
        link.line >= toc.startLine && link.line <= toc.endLine) continue;
    if (!anchors.has(link.fragment)) issues.push({ link, index });
  }
  return { links, issues, targets: anchors.targets };
}

export function writingSnapshot(source: string) {
  const tokens = proseTokens(source);
  const tasks = tasksFromTokens(source, tokens);
  const markers = new Map<number, { column: number; done: boolean }>();
  let completed = 0;
  for (const task of tasks) {
    markers.set(task.line, { column: task.column, done: task.done });
    if (task.done) completed++;
  }
  return { markers, stats: { ...writingStats(source, tokens), total: tasks.length, completed } };
}

export function writingSummary(source: string) {
  const tokens = proseTokens(source);
  const tasks = tasksFromTokens(source, tokens);
  const completed = tasks.reduce((count, task) => count + Number(task.done), 0);
  return { ...writingStats(source, tokens), total: tasks.length, completed };
}

// A single checkbox character cannot change surrounding Markdown blocks.
// All other edits invalidate the snapshot, including line insertions.
export function updateCheckbox(snapshot: ReturnType<typeof writingSnapshot>,
  line: number, column: number, removed: number, text: string) {
  const marker = snapshot.markers.get(line);
  if (!marker || column !== marker.column || removed !== 1 || !/^[ xX]$/.test(text)) return false;
  const done = text !== " ";
  snapshot.stats.completed += Number(done) - Number(marker.done);
  marker.done = done;
  return true;
}
