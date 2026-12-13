import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";
import { blankFrontMatterLines } from "./frontmatter";
import { localLinks, destinationRanges } from "./local-links";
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

function hasManualTag(content: string) {
  return /\\tag\*?\s*\{/.test(content);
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
  if (!source.includes("eq-") || !source.includes("$$")) return [];
  const tokens = parser.parse(blankFrontMatterLines(source), {});
  const captions = equationCaptions(tokens);
  const equations: Equation[] = [];
  for (const token of tokens) {
    if (token.type !== "math_block" || !token.map) continue;
    const line = token.map[0], item = captions.get(line);
    if (item) equations.push({ id: item.id, number: item.number, line, preview: token.content.slice(0, 90) });
  }
  return equations;
}

export function numberEquations(source: string,offset=0): ReplacementEdit[] {
  if (source.length > 512 * 1024) throw new Error("Equation numbering limit is 512 Ki characters.");
  if (!source.includes("$$")) return [];
  const tokens = parser.parse(blankFrontMatterLines(source), {});
  const current = equationCaptions(tokens);
  const reserved = new Set<string>();
  for (const match of source.matchAll(/\beq-[1-9]\d*\b/g)) reserved.add(match[0]);
  const lines = splitTextLines(source);
  const eol = preferredLineEnding(source);
  const changes = new Map<string, number>();
  const edits: ReplacementEdit[] = [];
  let number = offset;
  let next = 1;
  for (const token of tokens) {
    if (token.type !== "math_block" || token.level || !token.map || hasManualTag(token.content)) continue;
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

  if (changes.size && source.includes("](")) {
    const links = localLinks(source);
    const targets = new Set<string>();
    for (const link of links) {
      if (!link.image && link.href.startsWith("#") && changes.has(link.fragment)) targets.add(link.href);
    }
    const locations = destinationRanges(source, links, targets);
    for (const [index, link] of links.entries()) {
      const value = changes.get(link.fragment);
      if (!value || link.image || link.href !== "#" + link.fragment) continue;
      const location = locations.get(index);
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
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > source.length)
    throw new RangeError("Invalid equation reference offset.");
  if (/[\uD800-\uDBFF]/.test(source[offset - 1] ?? "") && /[\uDC00-\uDFFF]/.test(source[offset] ?? ""))
    throw new RangeError("Invalid equation reference offset.");
  const text = equationReference(item);
  const after = source.slice(0, offset) + text + source.slice(offset);
  const href = "#" + item.id;
  const count = (value: string) => localLinks(value).reduce((n, link) =>
    n + Number(!link.image && link.href === href), 0);
  if (count(after) !== count(source) + 1) throw new Error("Insert the equation link in Markdown prose.");
  return text;
}

export function equationReview(source: string,offset=0) {
  if (!source.includes("$$") && !source.includes("eq-")) return [];
  const tokens = parser.parse(blankFrontMatterLines(source), {});
  const entries: {line: number; text: string; kind: "formula" | "duplicate" | "missing" | "stale" | "unnumbered"}[] = [];
  const ids = new Map<string, number>();
  const numbers = new Set<number>();
  let expected = offset;
  for (const [i, token] of tokens.entries()) {
    if (token.type !== "math_block" || !token.map || token.level || hasManualTag(token.content)) continue;
    expected++;
    const previous = tokens[i-2];
    const match = previous?.type === "inline" && tokens[i-3]?.type === "paragraph_open"
      ? caption.exec(previous.content) : null;
    const id = match?.[1];
    const value = Number(match?.[2]);
    const kind = !id ? "unnumbered" : ids.has(id) || numbers.has(value) ? "duplicate"
      : value !== expected ? "stale" : "formula";
    entries.push({ line: token.map[0], kind, text: (id ? "(" + value + ") " + id + " · " : "") + token.content.slice(0, 100) });
    if (id) { ids.set(id, value); numbers.add(value); }
  }
  const links = localLinks(source);
  const wanted = new Set<string>();
  for (const link of links) if (!link.image && /^#eq-[1-9]\d*$/.test(link.href)) wanted.add(link.href);
  const ranges = destinationRanges(source, links, wanted);
  for (const [i, link] of links.entries()) {
    if (link.image || !wanted.has(link.href)) continue;
    const number = ids.get(link.fragment);
    const start = ranges.get(i)?.start;
    const label = start && /\[\((\d+)\)\]\($/.exec(source.slice(Math.max(0, start - 30), start));
    if (!number || (label && Number(label[1]) !== number)) {
      entries.push({ line: link.line, kind: number ? "stale" : "missing", text: link.href });
    }
  }
  return entries.sort((a,b) => a.line - b.line);
}

import {createMathInlineRule} from "./markdown-math-block";
const finder=new MarkdownIt({html:true});
installMathBlockRule(finder);
const mathRule=createMathInlineRule();
finder.inline.ruler.before("escape","formula_at",(state,silent)=>{
  const start=state.pos;
  if(!mathRule(state,silent))return false;
  if(!silent)state.tokens.at(-1)!.meta={start};
  return true;
});
export function formulaAt(source:string,offset:number){
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > source.length || !source.includes("$")) return;
  const lines=splitTextLines(source);
  const line=lines.findIndex(l=>l.start<=offset&&offset<=l.contentEnd);
  if(line<0)return;
  for(const token of finder.parse(blankFrontMatterLines(source),{})){
    if(!token.map||line<token.map[0]||line>=token.map[1])continue;
    const first=lines[token.map[0]]!,last=lines[token.map[1]-1]!;
    if(token.type==="math_block"&&token.level===0&&first.content.trimStart().startsWith("$$")&&last.content.trimEnd().endsWith("$$"))
      return {start:first.start+first.content.indexOf("$$"),end:last.start+last.content.trimEnd().length};
    if(token.type!=="inline")continue;
    const raw=lines[line]!;
    let from = 0;
    for (let i = token.map[0]; i < line; i++) {
      from = token.content.indexOf("\n", from) + 1;
      if (!from) break;
    }
    if (!from && line !== token.map[0]) continue;
    const newline = token.content.indexOf("\n", from);
    const segment = token.content.slice(from, newline < 0 ? undefined : newline);
    if (!segment) continue;
    const base = raw.content.indexOf(segment);
    if (base < 0 || base !== raw.content.lastIndexOf(segment)) continue;
    for(const child of token.children??[]){
      if(!["math_inline","math_display"].includes(child.type))continue;
      const relative = child.meta.start - from;
      if (relative < 0 || relative >= segment.length) continue;
      const pos = base + relative;
      if (raw.start + pos > offset) continue;
      const needle = child.markup + child.content + child.markup;
      if (!raw.content.startsWith(needle, pos)) continue;
      const start=raw.start+pos,end=start+needle.length;
      if(start<=offset&&offset<end)return {start,end};
    }
  }
}
