import { inside } from "./local-files";
export { inside };
import path from "node:path";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";

import { blankFrontMatterLines } from "./frontmatter";
import { installMathBlockRule, createMathInlineRule } from "./markdown-math-block";
import type { ReplacementEdit } from "./text-lines";

const parser = new MarkdownIt({ html: true }).use(footnote);
installMathBlockRule(parser);
parser.inline.ruler.before("escape", "mde_math_inline", createMathInlineRule());

export interface LocalLink {
  readonly href: string;
  readonly image: boolean;
  readonly line: number;
  readonly endLine: number;
  readonly file: string;
  readonly fragment: string;
  readonly suffix: string;
}

export function localLinks(
  source: string, onHtml?: (html: string, unescape: (value: string) => string) => void
): LocalLink[] {
  const links: LocalLink[] = [];
  for (const block of parser.parse(blankFrontMatterLines(source), {})) {
    if (block.type === "html_block") onHtml?.(block.content, parser.utils.unescapeAll);
    if (block.type !== "inline" || !block.map) continue;
    let line = block.map[0];
    for (const token of block.children ?? []) {
      if (token.type === "softbreak" || token.type === "hardbreak") line++;
      if (token.type === "html_inline") onHtml?.(token.content, parser.utils.unescapeAll);
      const image = token.type === "image";
      if (!image && token.type !== "link_open") continue;
      const href = token.attrGet(image ? "src" : "href");
      if (!href || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
      const file = href.split(/[?#]/, 1)[0]!;
      const fragment = href.split("#").slice(1).join("#");
      links.push({
        href, image, line, endLine: block.map[1],
        file: decode(file), fragment: decode(fragment), suffix: href.slice(file.length)
      });
    }
  }
  return links;
}

function decode(value: string): string {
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
  source: string, links: readonly LocalLink[], wanted: ReadonlySet<string>
) {
  const ranges = new Map<number, DestinationRange>();
  if (!wanted.size) return ranges;
  const candidates = new Map<string, { start: number; end: number; href: string }>();
  const parts: string[] = [];
  let cursor = 0;
  for (const match of source.matchAll(/\]\([ \t\r\n]*/g)) {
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
  return replaceDestinations(source, localLinks(source), new Map([[index, replacement]]))[0];
}
