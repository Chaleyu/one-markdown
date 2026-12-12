import path from "node:path";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";

import { blankFrontMatterLines } from "./frontmatter";
import { installMathBlockRule, createMathInlineRule } from "./markdown-math-block";
import { splitTextLines, type ReplacementEdit } from "./text-lines";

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

export function localLinks(source: string): LocalLink[] {
  const links: LocalLink[] = [];
  for (const block of parser.parse(blankFrontMatterLines(source), {})) {
    if (block.type !== "inline" || !block.map) continue;
    for (const token of block.children ?? []) {
      const image = token.type === "image";
      if (!image && token.type !== "link_open") continue;
      const href = token.attrGet(image ? "src" : "href");
      if (!href || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
      const file = href.split(/[?#]/, 1)[0]!;
      const fragment = href.split("#").slice(1).join("#");
      links.push({
        href, image, line: block.map[0], endLine: block.map[1],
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

export function localTarget(document: string, root: string, link: LocalLink): string | undefined {
  if (!link.file) return document;
  if (link.file.includes("\0") || link.file.includes("\\") || /^[a-z]:/i.test(link.file)) {
    return undefined;
  }
  const target = link.file.startsWith("/")
    ? path.resolve(root, "." + link.file)
    : path.resolve(path.dirname(document), link.file);
  return inside(root, target) ? target : undefined;
}

export function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
}

export function linkPath(document: string, target: string): string {
  const relative = path.relative(path.dirname(document), target);
  if (path.isAbsolute(relative)) throw new Error("Select a file on the same drive.");
  return relative.split(path.sep).map(segment =>
    encodeURIComponent(segment).replaceAll("(", "%28").replaceAll(")", "%29")
  ).join("/");
}

// Markdown-it gives line maps for blocks, not character offsets for destinations.
// Probe a candidate with a unique URL and only edit it if the same parsed link
// changes. This excludes lookalikes in backticks, titles and escaped Markdown.
export function replaceDestination(
  source: string, index: number, replacement: string
): ReplacementEdit | undefined {
  const links = localLinks(source);
  const link = links[index];
  if (!link || /[\s<>]/.test(replacement)) return;
  const lines = splitTextLines(source);
  const limit = lines[link.endLine]?.start ?? source.length;
  const first = lines[link.line]?.start ?? 0;
  const region = source.slice(first, limit);
  let attempts = 0;
  for (const match of region.matchAll(/\]\([ \t\r\n]*/g)) {
    const start = first + match.index + match[0].length;
    const destination = parser.helpers.parseLinkDestination(source, start, limit);
    if (!destination.ok || parser.normalizeLink(destination.str) !== link.href) continue;
    if (++attempts > 32) return;
    const angled = source[start] === "<";
    const edit = {
      start: start + Number(angled),
      end: destination.pos - Number(angled),
      newText: replacement
    };
    const changed = localLinks(source.slice(0, edit.start) + replacement + source.slice(edit.end));
    if (changed.length === links.length && changed[index]?.href === replacement &&
        changed.every((item, n) => item.image === links[n]?.image &&
          (n === index || item.href === links[n]?.href)) && replacement !== link.href) {
      return edit;
    }
  }
  return undefined;
}
