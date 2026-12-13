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
