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

export function numberEquations(source: string,offset=0): ReplacementEdit[] {
  if (source.length > 512 * 1024) throw new Error("Equation numbering limit is 512 Ki characters.");
  const tokens = parser.parse(blankFrontMatterLines(source), {});
  const current = equationCaptions(tokens);
  const reserved = new Set([...source.matchAll(/\beq-[1-9]\d*\b/g)].map(match => match[0]));
  const lines = splitTextLines(source);
  const eol = preferredLineEnding(source);
  const changes = new Map<string, number>();
  const edits: ReplacementEdit[] = [];
  let number = offset;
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

  if (changes.size) {
    const links = localLinks(source);
    const targets = new Set([...changes.keys()].map(id => "#" + id));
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
  const text = equationReference(item);
  const after = source.slice(0, offset) + text + source.slice(offset);
  const links = localLinks(after);
  const matches = links.filter(link => !link.image && link.href === "#" + item.id);
  const before = localLinks(source).filter(link => !link.image && link.href === "#" + item.id);
  if (matches.length !== before.length + 1) throw new Error("Insert the equation link in Markdown prose.");
  return text;
}

export function equationReview(source: string,offset=0) {
  const tokens = parser.parse(blankFrontMatterLines(source), {});
  const entries: {line: number; text: string; kind: "formula" | "duplicate" | "missing" | "stale" | "unnumbered"}[] = [];
  const ids = new Map<string, number>();
  const numbers = new Set<number>();
  let expected = offset;
  for (const [i, token] of tokens.entries()) {
    if (token.type !== "math_block" || !token.map || token.level || /\\tag\*?\s*\{/.test(token.content)) continue;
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
  const wanted = new Set(links.filter(link => !link.image && /^#eq-[1-9]\d*$/.test(link.href)).map(link => link.href));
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
    for(const child of token.children??[]){
      if(!["math_inline","math_display"].includes(child.type))continue;
      const needle=child.markup+child.content+child.markup;
      const prefix=token.content.slice(0,child.meta.start);
      if(token.map[0]+prefix.split("\n").length-1!==line)continue;
      const segment=token.content.split("\n")[line-token.map[0]]!;
      const base=raw.content.indexOf(segment);
      if(base<0||base!==raw.content.lastIndexOf(segment))continue;
      const pos=base+prefix.split("\n").at(-1)!.length;
      if(!raw.content.startsWith(needle,pos))continue;
      const start=raw.start+pos,end=start+needle.length;
      if(start<=offset&&offset<end)return {start,end};
    }
  }
}
