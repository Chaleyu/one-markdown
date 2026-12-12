import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";
import { blankFrontMatterLines } from "./frontmatter";
import { localLinks, replaceDestination } from "./local-links";
import { installMathBlockRule } from "./markdown-math-block";
import { preferredLineEnding, splitTextLines, type ReplacementEdit } from "./text-lines";

const parser = new MarkdownIt({ html: true });
installMathBlockRule(parser);
const caption = /^<a id="(eq-[1-9]\d*)"><\/a> \*\*\(([1-9]\d*)\)\*\*$/;

export interface Equation {
  readonly id: string;
  readonly number: number;
  readonly line: number;
  readonly preview: string;
}

function marker(id: string, number: number) {
  return `<a id="${id}"></a> **(${number})**`;
}

// Only a complete top-level caption directly before display math is managed.
export function equationCaptions(tokens: readonly Token[]) {
  const result = new Map<number, { id: string; number: number; token: Token }>();
  const seen = new Set<string>();
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "math_block" || token.level || !token.map) continue;
    const inline = tokens[index - 2];
    if (inline?.type !== "inline" || tokens[index - 3]?.type !== "paragraph_open" ||
        tokens[index - 3]?.level !== 0) continue;
    const match = caption.exec(inline.content);
    if (!match) continue;
    const id = match[1]!;
    if (seen.has(id)) throw new Error("Duplicate equation anchor: " + id);
    seen.add(id);
    result.set(token.map[0], { id, number: Number(match[2]), token: inline });
  }
  return result;
}

export function numberedEquations(source: string): Equation[] {
  const tokens = parser.parse(blankFrontMatterLines(source), {});
  const captions = equationCaptions(tokens);
  return tokens.flatMap(token => {
    if (token.type !== "math_block" || !token.map) return [];
    const line = token.map[0];
    const item = captions.get(line);
    return item ? [{ id: item.id, number: item.number, line, preview: token.content.slice(0, 90) }] : [];
  });
}

export function numberEquations(source: string): ReplacementEdit[] {
  if (source.length > 512 * 1024) throw new Error("Equation numbering limit is 512 Ki characters.");
  const tokens = parser.parse(blankFrontMatterLines(source), {});
  const current = equationCaptions(tokens);
  const reserved = new Set([...source.matchAll(/\beq-[1-9]\d*\b/g)].map(match => match[0]));
  const lines = splitTextLines(source);
  const eol = preferredLineEnding(source);
  const changes = new Map<string, number>();
  const edits: ReplacementEdit[] = [];
  let number = 0;
  let next = 1;
  for (const token of tokens) {
    if (token.type !== "math_block" || token.level || !token.map || /\\tag\*?\s*\{/.test(token.content)) continue;
    const line = token.map[0];
    const existing = current.get(line);
    number++;
    if (existing) {
      const row = lines[existing.token.map![0]]!;
      if (number !== existing.number) {
        const start = row.start + row.content.indexOf(existing.token.content);
        if (start < row.start) throw new Error("Cannot locate caption for " + existing.id);
        edits.push({ start, end: start + existing.token.content.length, newText: marker(existing.id, number) });
      }
      changes.set(existing.id, number);
      continue;
    }
    while (reserved.has("eq-" + next)) next++;
    const start = lines[line]!.start;
    const gap = lines[line - 1]?.content.trim() ? eol : "";
    edits.push({ start, end: start, newText: gap + marker("eq-" + next++, number) + eol + eol });
  }

  // Reparse only candidate references. A matching string in a code span must
  // never be renumbered. Keep work bounded on generated documents.
  let probes = 0;
  if (changes.size) {
    const links = localLinks(source);
    for (const [index, link] of links.entries()) {
      const value = changes.get(link.fragment);
      if (!value || link.image || link.href !== "#" + link.fragment) continue;
      if (++probes * source.length > 8 * 1024 * 1024 || probes > 200) {
        throw new Error("Too many equation references to update safely in one pass.");
      }
      const location = replaceDestination(source, index, "#mde-probe");
      if (!location) continue;
      const label = /\[\((\d+)\)\]\($/.exec(source.slice(Math.max(0, location.start - 30), location.start));
      if (label && label[1] !== String(value)) {
        const start = location.start - label[0].length + 2;
        edits.push({ start, end: start + label[1]!.length, newText: String(value) });
      }
    }
  }
  return edits;
}

export function equationReference(item: Equation) {
  return `[(${item.number})](#${item.id})`;
}

export function referenceAt(source: string, offset: number, item: Equation) {
  const text = equationReference(item);
  const after = source.slice(0, offset) + text + source.slice(offset);
  const links = localLinks(after);
  const matches = links.filter(link => !link.image && link.href === "#" + item.id);
  const before = localLinks(source).filter(link => !link.image && link.href === "#" + item.id);
  if (matches.length !== before.length + 1) throw new Error("Insert the equation link in Markdown prose.");
  return text;
}
