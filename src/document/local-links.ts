import { trackInlineLines } from "./inline-lines";
import { inside } from "./local-files";
export { inside };
import path from "node:path";
import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";
import footnote from "markdown-it-footnote";

import { blankFrontMatterLines } from "./frontmatter";
import { installMathBlockRule, createMathInlineRule } from "./markdown-math-block";
import type { ReplacementEdit } from "./text-lines";

let parser: MarkdownIt | undefined;

function linkParser() {
  if (!parser) {
    parser = new MarkdownIt({ html: true }).use(footnote);
    installMathBlockRule(parser);
    trackInlineLines(parser);
    parser.inline.ruler.before("escape", "mde_math_inline", createMathInlineRule());
  }
  return parser;
}

export interface LocalLink {
  readonly href: string;
  readonly image: boolean;
  readonly line: number;
  readonly endLine: number;
  readonly file: string;
  readonly fragment: string;
  readonly suffix: string;
}

type HtmlVisitor = (html: string, unescape: (value: string) => string) => void;

export function localLinks(source: string, onHtml?: HtmlVisitor): LocalLink[] {
  // Autolinks are remote. HTML consumers still need the full token stream.
  if (!onHtml && !source.includes("]")) return [];
  return linksFromTokens(linkParser().parse(blankFrontMatterLines(source), {}), onHtml);
}

// TOC and prose tokens have matching line tracking. Footnotes and inline math
// can change which links are visible, so keep the full link rules for those.
export function indexedLinks(source: string, tokens: readonly Token[]): LocalLink[] {
  if (!source.includes("]")) return [];
  return /[$^]/.test(source) ? localLinks(source) : linksFromTokens(tokens);
}

function linksFromTokens(tokens: readonly Token[], onHtml?: HtmlVisitor) {
  const links: LocalLink[] = [];
  for (const block of tokens) {
    if (block.type === "html_block") onHtml?.(block.content, linkParser().utils.unescapeAll);
    if (block.type !== "inline" || !block.map) continue;
    let line = block.map[0];
    for (const token of block.children ?? []) {
      if (token.type === "softbreak" || token.type === "hardbreak") line++;
      if (token.type === "html_inline") onHtml?.(token.content, linkParser().utils.unescapeAll);
      const image = token.type === "image";
      if (!image && token.type !== "link_open") continue;
      const href = token.attrGet(image ? "src" : "href");
      if (!href || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
      const separator = href.search(/[?#]/);
      const file = separator < 0 ? href : href.slice(0, separator);
      const hash = href.indexOf("#");
      const fragment = hash < 0 ? "" : href.slice(hash + 1);
      links.push({
        href, image, line: token.meta?.sourceLine === undefined ? line : block.map[0] + token.meta.sourceLine, endLine: block.map[1],
        file: decode(file), fragment: decode(fragment), suffix: href.slice(file.length)
      });
    }
  }
  return links;
}

function decode(value: string): string {
  if (!value.includes("%")) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function localTarget(document: string, root: string, link: Pick<LocalLink, "file">): string | undefined {
  if (!link.file) return document;
  if (link.file.includes("\0") || link.file.includes("\\") || /^[a-z]:/i.test(link.file)) {
    return undefined;
  }
  const target = link.file.startsWith("/")
    ? path.resolve(root, "." + link.file)
    : path.resolve(path.dirname(document), link.file);
  return inside(root, target) ? target : undefined;
}

export function linkPath(document: string, target: string): string {
  const relative = path.relative(path.dirname(document), target);
  if (path.isAbsolute(relative)) throw new Error("Select a file on the same drive.");
  return relative.split(path.sep).map(segment =>
    encodeURIComponent(segment).replaceAll("(", "%28").replaceAll(")", "%29")
  ).join("/");
}

type DestinationRange = Pick<ReplacementEdit, "start" | "end">;

// Markdown-it reports block lines but not the offsets of inline URLs. Tag
// candidate destinations in one temporary copy and let the parser distinguish
// real destinations from matching text in code, titles or escaped markup.
export function destinationRanges(
  source: string, links: readonly LocalLink[], wanted: ReadonlySet<string>, includeDefinitions = false
) {
  const ranges = new Map<number, DestinationRange>();
  if (!wanted.size) return ranges;
  const parser = linkParser();
  const candidates = new Map<string, { start: number; end: number; href: string }>();
  const parts: string[] = [];
  let cursor = 0;
  // Only explicit link repair can change a reference definition. Image
  // organization and formula renumbering must remain inline-only.
  const starts = includeDefinitions
    ? /\](?:\([ \t\r\n]*|:[ \t]*(?:\r?\n[ \t]*)?)/g
    : /\]\([ \t\r\n]*/g;
  for (const match of source.matchAll(starts)) {
    const offset = match.index + match[0].length;
    const destination = parser.helpers.parseLinkDestination(source, offset, source.length);
    if (!destination.ok) continue;
    const href = parser.normalizeLink(destination.str);
    if (!wanted.has(href)) continue;
    const angle = Number(source[offset] === "<");
    const start = offset + angle;
    const tag = "mde-pos-" + start + "-";
    candidates.set(tag + href, { start, end: destination.pos - angle, href });
    parts.push(source.slice(cursor, start), tag);
    cursor = start;
  }
  if (!candidates.size) return ranges;
  parts.push(source.slice(cursor));
  const tagged = localLinks(parts.join(""));
  if (tagged.length !== links.length) return ranges;
  for (const [index, link] of links.entries()) {
    const probe = tagged[index]!;
    if (probe.image !== link.image || probe.line !== link.line) return new Map<number, DestinationRange>();
    if (probe.href === link.href) continue;
    const candidate = candidates.get(probe.href);
    if (!candidate || candidate.href !== link.href) return new Map<number, DestinationRange>();
    ranges.set(index, { start: candidate.start, end: candidate.end });
  }
  return ranges;
}

export function replaceDestinations(
  source: string, links: readonly LocalLink[], changes: ReadonlyMap<number, string>
): ReplacementEdit[] {
  const wanted = new Set<string>();
  for (const [index, text] of changes) {
    const link = links[index];
    if (link && text !== link.href && !/[\s<>]/.test(text)) wanted.add(link.href);
  }
  if (!wanted.size) return [];
  const locations = destinationRanges(source, links, wanted);
  const edits: ReplacementEdit[] = [];
  const expected = new Map<number, string>();
  for (const [index, newText] of changes) {
    const range = locations.get(index);
    if (!range || newText === links[index]?.href || /[\s<>]/.test(newText)) continue;
    edits.push({ ...range, newText });
    expected.set(index, newText);
  }
  if (!edits.length) return [];
  // Footnote tokens can appear out of source order. Reject overlapping edits.
  const parts: string[] = [];
  let cursor = 0;
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    if (edit.start < cursor) return [];
    parts.push(source.slice(cursor, edit.start), edit.newText);
    cursor = edit.end;
  }
  parts.push(source.slice(cursor));
  const after = localLinks(parts.join(""));
  return after.length === links.length && after.every((link, i) =>
    link.image === links[i]!.image && link.href === (expected.get(i) ?? links[i]!.href)
  ) ? edits : [];
}

export function replaceDestination(
  source: string, index: number, replacement: string
): ReplacementEdit | undefined {
  if (!Number.isSafeInteger(index) || index < 0) return;
  return replaceDestinations(source, localLinks(source), new Map([[index, replacement]]))[0];
}

export function anchorDestination(href: string, slug: string): string {
  // Parentheses are legal in an HTML id but may close a Markdown destination.
  const fragment = encodeURIComponent(slug).replaceAll("(", "%28").replaceAll(")", "%29");
  const hash = href.indexOf("#");
  return (hash < 0 ? href : href.slice(0, hash)) + "#" + fragment;
}

// A shared definition maps several parsed occurrences to one source range.
// Reparse to ensure the entire change is limited to the intended group.
export function planLinkRepair(
  source: string, links: readonly LocalLink[], index: number, newText: string
) {
  const link = links[index];
  if (!link || !newText || newText === link.href || /[\s<>]/.test(newText)) return;
  const locations = destinationRanges(source, links, new Set([link.href]), true);
  const range = locations.get(index);
  if (!range) return;
  const affected = new Set<number>();
  for (const [i, candidate] of locations) {
    if (range.start !== candidate.start || range.end !== candidate.end) continue;
    // Avoid changing an image target through an ordinary Markdown link.
    if (links[i]!.image !== link.image) return;
    affected.add(i);
  }
  const revised = source.slice(0, range.start) + newText + source.slice(range.end);
  const parsed = localLinks(revised);
  if (parsed.length !== links.length || !parsed.every((item, i) =>
    item.image === links[i]!.image && item.line === links[i]!.line &&
    item.href === (affected.has(i) ? newText : links[i]!.href)
  )) return;
  return { edit: { start: range.start, end: range.end, newText }, count: affected.size };
}
