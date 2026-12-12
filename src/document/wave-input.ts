import MarkdownIt from "markdown-it";
import { blankFrontMatterLines, findFrontMatterRange } from "./frontmatter";
import { installMathBlockRule } from "./markdown-math-block";
import { preferredLineEnding, splitTextLines } from "./text-lines";

const parser = new MarkdownIt({ html: true });
installMathBlockRule(parser);

export function waveContext(source: string, line: number): "wave" | "blank" | undefined {
  if (line <= (findFrontMatterRange(source)?.endLine ?? -1)) return;
  const lines = splitTextLines(source);
  for (const token of parser.parse(blankFrontMatterLines(source), {})) {
    if (!token.map) continue;
    const [start, end] = token.map;
    if (token.type === "fence" && line > start) {
      const last = lines[end - 1]?.content.trim() ?? "";
      const closed = end > start + 1 && last.length >= token.markup.length &&
        [...last].every(char => char === token.markup[0]);
      if (line < end - Number(closed) || (!closed && line === end && line === lines.length)) {
        return /^wavedrom(?:\s|$)/i.test(token.info.trim()) ? "wave" : undefined;
      }
    }
    if (line >= start && line < end && token.level === 0) return;
  }
  return lines[line]?.content.trim() ? undefined : "blank";
}

export interface WaveTemplate {
  label: string;
  content: string[];
}

export function waveFence(template: WaveTemplate, source: string) {
  return ["```wavedrom", ...template.content, "```", ""].join(preferredLineEnding(source));
}

export const waveCompletions = [
  ["signal", "signal: [\n  { name: '${1:clk}', wave: '${2:p...}' }\n]"],
  ["name", "name: '${1:signal}'"],
  ["wave", "wave: '${1:0.1.}'"],
  ["data", "data: ['${1:A}', '${2:B}']"],
  ["node", "node: '${1:.a.b}'"],
  ["edge", "edge: ['${1:a~>b}']"],
  ["reg", "reg: [{ bits: ${1:8}, name: '${2:DATA}' }]"],
  ["bits", "bits: ${1:8}"],
  ["config", "config: { hscale: ${1:2} }"]
] as const;
