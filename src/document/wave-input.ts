import MarkdownIt from "markdown-it";
import { blankFrontMatterLines, findFrontMatterRange } from "./frontmatter";
import { installMathBlockRule } from "./markdown-math-block";
import { preferredLineEnding, splitTextLines } from "./text-lines";

// Keep original command arguments valid in localized hosts, in insertActions order.
export const originalLabels = [
  "WaveDrom", "WaveDrom · Register", "WaveDrom · Valid / Ready",
  "WaveDrom · SPI", "WaveDrom · I²C", "WaveDrom · APB", "WaveDrom · AXI read",
  "WaveDrom · UART", "WaveDrom · SPI Mode 3", "WaveDrom · AHB", "WaveDrom · CAN", "WaveDrom · DDR", "WaveDrom · AXI write"
] as const;

const parser = new MarkdownIt({ html: true });
installMathBlockRule(parser);

function indexLines(source: string) {
  const lines = splitTextLines(source);
  const contexts = new Array<"blank" | "wave" | undefined>(lines.length + 1);
  const first = (findFrontMatterRange(source)?.endLine ?? -1) + 1;
  for (let i = first; i <= lines.length; i++) {
    if (!lines[i]?.content.trim()) contexts[i] = "blank";
  }
  for (const token of parser.parse(blankFrontMatterLines(source), {})) {
    if (!token.map || token.level !== 0) continue;
    const [start, end] = token.map;
    contexts.fill(undefined, start, end);
    if (token.type !== "fence") continue;
    const last = lines[end - 1]?.content.trim() ?? "";
    const closed = end > start + 1 && last.length >= token.markup.length &&
      [...last].every(char => char === token.markup[0]);
    const limit = end - Number(closed) + Number(!closed && end === lines.length);
    contexts.fill(/^wavedrom(?:\s|$)/i.test(token.info.trim()) ? "wave" : undefined, start + 1, limit);
  }
  return contexts;
}

export function waveContext(source: string, line: number) {
  return indexLines(source)[line];
}

interface WaveDocument {
  readonly version: number;
  getText(): string;
}

// Keep just line membership, not source text or Markdown tokens. A reopened
// document may have the same URI and version, so key by object identity.
export class WaveCompletionCache {
  private readonly entries = new WeakMap<WaveDocument, { version: number; lines: ReturnType<typeof indexLines> }>();

  contains(document: WaveDocument, line: number) {
    let entry = this.entries.get(document);
    if (entry?.version !== document.version) {
      const source = document.getText();
      const lines = source.length <= 512 * 1024 && /wavedrom/i.test(source) ? indexLines(source) : [];
      entry = { version: document.version, lines };
      this.entries.set(document, entry);
    }
    return entry.lines[line] === "wave";
  }
}

export interface WaveTemplate {
  label: string;
  content: string[];
}

export function waveFence(template: WaveTemplate, source: string) {
  let width=3;
  for(const line of template.content) {
    const match=/^ {0,3}(`{3,})[ \t]*$/.exec(line);
    if(match) width=Math.max(width,match[1]!.length+1);
  }
  const marker="`".repeat(width);
  return [marker+"wavedrom", ...template.content, marker, ""].join(preferredLineEnding(source));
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
