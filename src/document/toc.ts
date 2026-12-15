import { trackInlineLines } from "./inline-lines";
import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

import { installMathBlockRule } from "./markdown-math-block";
import { blankFrontMatterLines } from "./frontmatter";
import {
  preferredLineEnding,
  splitTextLines,
  type ReplacementEdit
} from "./text-lines";

export interface TocHeading {
  readonly level: number;
  readonly line: number;
  readonly text: string;
  readonly slug: string;
}

export interface TocResult {
  readonly text: string;
  readonly edit?: ReplacementEdit;
  readonly headings: readonly TocHeading[];
  readonly hasToc: boolean;
  readonly outdated: boolean;
}

export interface TocOptions {
  /** Maximum heading level included in the generated TOC. */
  readonly maxDepth?: number;
  /** Use hierarchical ordered-list labels instead of bullets. */
  readonly numbered?: boolean;
  /** Optional plain-text title line above the generated list. */
  readonly title?: string;
}

export interface TocInspection {
  readonly hasToc: boolean;
  readonly outdated: boolean;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly headings: readonly TocHeading[];
}

const TOC_START = "<!-- mde:toc -->";
const TOC_END = "<!-- /mde:toc -->";
let tocParser: MarkdownIt | undefined;

export function createOrUpdateToc(
  content: string,
  options: TocOptions = {}
): TocResult {
  const normalized = normalizeTocOptions(options);
  const eol = preferredLineEnding(content);
  const tokens = parseTocTokens(content);
  const headings = headingsFromTokens(tokens, normalized.maxDepth);
  if (!headings.length && !content.includes(TOC_START)) {
    return { text: content, headings, hasToc: false, outdated: false };
  }
  const lines = splitTextLines(content);
  const existing = content.includes(TOC_START) ? findTocRange(lines, tokens) : undefined;
  if (!headings.length) {
    if (existing?.endLine === undefined) {
      return {
        text: content,
        headings,
        hasToc: existing !== undefined,
        outdated: existing !== undefined
      };
    }
    const first = lines[existing.startLine];
    const last = lines[existing.endLine];
    if (!first || !last) {
      return {
        text: content,
        headings,
        hasToc: true,
        outdated: true
      };
    }
    const edit = {
      start: first.start,
      end: last.contentEnd,
      newText: ""
    };
    return {
      text: applyEdit(content, edit),
      edit,
      headings,
      hasToc: true,
      outdated: true
    };
  }

  const block = buildTocBlock(headings, eol, normalized);

  if (existing) {
    if (existing.endLine === undefined) {
      throw new Error(
        "The existing MDE table of contents is missing its closing marker."
      );
    }
    const first = lines[existing.startLine];
    const last = lines[existing.endLine];
    if (!first || !last) {
      return {
        text: content,
        headings,
        hasToc: true,
        outdated: true
      };
    }
    const current = content.slice(first.start, last.contentEnd);
    if (normalizeEol(current) === normalizeEol(block)) {
      return {
        text: content,
        headings,
        hasToc: true,
        outdated: false
      };
    }
    const edit = {
      start: first.start,
      end: last.contentEnd,
      newText: block
    };
    return {
      text: applyEdit(content, edit),
      edit,
      headings,
      hasToc: true,
      outdated: true
    };
  }

  // A Setext heading spans the entire paragraph and its underline.
  const headingEnd = tokens.find(token => token.type === "heading_open" &&
    token.level === 0 && token.map?.[0] === headings[0]!.line)?.map?.[1];
  const anchor = headingEnd === undefined ? undefined : lines[headingEnd - 1];
  const insertion = anchor
    ? {
        start: anchor.end,
        end: anchor.end,
        newText: anchor.ending
          ? `${eol}${block}${eol}`
          : `${eol}${eol}${block}${eol}`
      }
    : {
        start: 0,
        end: 0,
        newText: `${block}${eol}${content ? eol : ""}`
      };
  return {
    text: applyEdit(content, insertion),
    edit: insertion,
    headings,
    hasToc: false,
    outdated: false
  };
}

export function parseTocTokens(content: string) {
  if (!tocParser) {
    tocParser = new MarkdownIt({ html: true });
    installMathBlockRule(tocParser);
    trackInlineLines(tocParser);
  }
  return tocParser.parse(blankFrontMatterLines(content), {});
}

export function collectHeadings(
  content: string,
  options: TocOptions = {}
): TocHeading[] {
  const maxDepth = normalizeTocOptions(options).maxDepth;
  return headingsFromTokens(parseTocTokens(content), maxDepth);
}

export function headingsFromTokens(tokens: readonly Token[], maxDepth = 6): TocHeading[] {
  const usedSlugs = new Set<string>();
  const nextSuffix = new Map<string, number>();
  const headings: TocHeading[] = [];

  for (let index = 0; index < tokens.length; index++) {
    const heading = tokens[index];
    if (
      heading?.type !== "heading_open" ||
      heading.level !== 0 ||
      !heading.map
    ) {
      continue;
    }
    const inline = tokens[index + 1];
    const text = inline?.type === "inline"
      ? inlineText(inline.children ?? [])
      : "";
    const baseSlug = slugify(text) || "section";
    let slug = baseSlug;
    if (usedSlugs.has(slug)) {
      // A literal heading such as "Part-1" can occupy a generated suffix.
      let suffix = nextSuffix.get(baseSlug) ?? 1;
      do {
        slug = `${baseSlug}-${suffix++}`;
      } while (usedSlugs.has(slug));
      nextSuffix.set(baseSlug, suffix);
    }
    usedSlugs.add(slug);
    const level = Number(heading.tag.slice(1));
    if (level > maxDepth) {
      continue;
    }
    headings.push({
      level,
      line: heading.map[0],
      text,
      slug
    });
  }
  return headings;
}

export function inspectToc(
  content: string,
  options: TocOptions = {},
  tokens = parseTocTokens(content)
): TocInspection {
  const normalized = normalizeTocOptions(options);
  const headings = headingsFromTokens(tokens, normalized.maxDepth);
  if (!content.includes(TOC_START)) return { hasToc: false, outdated: false, headings };
  const lines = splitTextLines(content);
  const existing = findTocRange(lines, tokens);
  if (!existing) {
    return {
      hasToc: false,
      outdated: false,
      headings
    };
  }
  if (existing.endLine === undefined) {
    return {
      hasToc: true,
      outdated: true,
      startLine: existing.startLine,
      headings
    };
  }
  const first = lines[existing.startLine];
  const last = lines[existing.endLine];
  if (!first || !last || !headings.length) {
    return {
      hasToc: true,
      outdated: true,
      startLine: existing.startLine,
      endLine: existing.endLine,
      headings
    };
  }
  const expected = buildTocBlock(
    headings,
    preferredLineEnding(content),
    normalized
  );
  return {
    hasToc: true,
    outdated: normalizeEol(content.slice(first.start, last.contentEnd)) !==
      normalizeEol(expected),
    startLine: existing.startLine,
    endLine: existing.endLine,
    headings
  };
}

export function slugify(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replace(/\s+/g, "-");
}

function inlineText(tokens: readonly { type: string; content: string }[]): string {
  return tokens.map(token => {
    if (token.type === "text" || token.type === "code_inline") {
      return token.content;
    }
    if (token.type === "softbreak" || token.type === "hardbreak") {
      return " ";
    }
    return "";
  }).join("").trim();
}

export function escapeLinkText(text: string): string {
  return text.replace(/([\\[\]`*_~<>&$|])/g, "\\$1");
}

interface TocRange {
  readonly startLine: number;
  readonly endLine?: number;
}

function findTocRange(lines: ReturnType<typeof splitTextLines>, tokens: readonly Token[]): TocRange | undefined {
  let startLine: number | undefined;
  for (const token of tokens) {
    if (
      token.type !== "html_block" ||
      token.level !== 0 ||
      !token.map ||
      token.map[1] - token.map[0] !== 1
    ) {
      continue;
    }
    const line = lines[token.map[0]];
    const marker = line?.content.trim();
    if (marker !== token.content.trim()) {
      continue;
    }
    if (marker === TOC_START) {
      // Treat an ambiguous span as unclosed rather than overwriting prose.
      if (startLine !== undefined) return { startLine };
      startLine = token.map[0];
    } else if (marker === TOC_END && startLine !== undefined) {
      return { startLine, endLine: token.map[0] };
    }
  }
  return startLine === undefined ? undefined : { startLine };
}

function buildTocBlock(
  headings: readonly TocHeading[],
  eol: string,
  options: Required<TocOptions>
): string {
  const title = options.title.trim();
  const titleLines = title ? [title, ""] : [];
  if (!options.numbered) {
    const minimumLevel = headings.reduce((min, heading) => Math.min(min, heading.level), 6);
    return [
      TOC_START,
      ...titleLines,
      ...headings.map(heading => {
        const indent = "  ".repeat(heading.level - minimumLevel);
        return `${indent}- [${escapeLinkText(heading.text)}](#${heading.slug})`;
      }),
      TOC_END
    ].join(eol);
  }

  const levels: number[] = [];
  const counters: number[] = [];
  return [
    TOC_START,
    ...titleLines,
    ...headings.map(heading => {
      while (levels.length && heading.level < levels[levels.length - 1]!) {
        levels.pop();
        counters.pop();
      }
      if (!levels.length || heading.level > levels[levels.length - 1]!) {
        levels.push(heading.level);
        counters.push(1);
      } else {
        counters[counters.length - 1] = (counters[counters.length - 1] ?? 0) + 1;
      }
      const indent = "  ".repeat(levels.length - 1);
      return `${indent}${counters.join(".")}. [${escapeLinkText(heading.text)}](#${heading.slug})`;
    }),
    TOC_END
  ].join(eol);
}

function normalizeTocOptions(options: TocOptions): Required<TocOptions> {
  const requestedDepth = Number.isSafeInteger(options.maxDepth)
    ? options.maxDepth!
    : 6;
  return {
    maxDepth: Math.min(6, Math.max(1, requestedDepth)),
    numbered: options.numbered === true,
    title: typeof options.title === "string" ? options.title.trim() : ""
  };
}

function normalizeEol(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

function applyEdit(content: string, edit: ReplacementEdit): string {
  return content.slice(0, edit.start) + edit.newText + content.slice(edit.end);
}
