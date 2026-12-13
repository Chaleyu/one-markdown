import type { TocHeading } from "./toc";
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
