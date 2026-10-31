import MarkdownIt from "markdown-it";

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

export interface TocInspection {
  readonly hasToc: boolean;
  readonly outdated: boolean;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly headings: readonly TocHeading[];
}

const TOC_START = "<!-- mde:toc -->";
const TOC_END = "<!-- /mde:toc -->";
const tocParser = new MarkdownIt({ html: true });

export function createOrUpdateToc(content: string): TocResult {
  const lines = splitTextLines(content);
  const eol = preferredLineEnding(content);
  const headings = collectHeadings(content);
  if (!headings.length) {
    const existing = inspectToc(content);
    return {
      text: content,
      headings,
      hasToc: existing.hasToc,
      outdated: existing.outdated
    };
  }

  const minimumLevel = Math.min(...headings.map(heading => heading.level));
  const block = [
    TOC_START,
    ...headings.map(heading => {
      const indent = "  ".repeat(heading.level - minimumLevel);
      return `${indent}- [${escapeLinkText(heading.text)}](#${heading.slug})`;
    }),
    TOC_END
  ].join(eol);

  const startLine = lines.findIndex(line => line.content.trim() === TOC_START);
  if (startLine >= 0) {
    const endLine = lines.findIndex(
      (line, index) =>
        index > startLine && line.content.trim() === TOC_END
    );
    if (endLine < 0) {
      throw new Error(
        "The existing MDE table of contents is missing its closing marker."
      );
    }
    const first = lines[startLine];
    const last = lines[endLine];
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

  const firstHeadingLine = headings[0]?.line;
  const anchor = firstHeadingLine === undefined
    ? undefined
    : lines[firstHeadingLine];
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

export function collectHeadings(content: string): TocHeading[] {
  const tokens = tocParser.parse(blankFrontMatterLines(content), {});
  const titleCounts = new Map<string, number>();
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
    const count = titleCounts.get(baseSlug) ?? 0;
    titleCounts.set(baseSlug, count + 1);
    headings.push({
      level: Number(heading.tag.slice(1)),
      line: heading.map[0],
      text,
      slug: count === 0 ? baseSlug : `${baseSlug}-${count}`
    });
  }
  return headings;
}

export function inspectToc(content: string): TocInspection {
  const lines = splitTextLines(content);
  const headings = collectHeadings(content);
  const startLine = lines.findIndex(
    line => line.content.trim() === TOC_START
  );
  if (startLine < 0) {
    return {
      hasToc: false,
      outdated: false,
      headings
    };
  }
  const endLine = lines.findIndex(
    (line, index) =>
      index > startLine && line.content.trim() === TOC_END
  );
  if (endLine < 0) {
    return {
      hasToc: true,
      outdated: true,
      startLine,
      headings
    };
  }
  const first = lines[startLine];
  const last = lines[endLine];
  if (!first || !last || !headings.length) {
    return {
      hasToc: true,
      outdated: Boolean(headings.length),
      startLine,
      endLine,
      headings
    };
  }
  const expected = buildTocBlock(
    headings,
    preferredLineEnding(content)
  );
  return {
    hasToc: true,
    outdated: normalizeEol(content.slice(first.start, last.contentEnd)) !==
      normalizeEol(expected),
    startLine,
    endLine,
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

function escapeLinkText(text: string): string {
  return text.replace(/([\\[\]])/g, "\\$1");
}

function buildTocBlock(
  headings: readonly TocHeading[],
  eol: string
): string {
  const minimumLevel = Math.min(...headings.map(heading => heading.level));
  return [
    TOC_START,
    ...headings.map(heading => {
      const indent = "  ".repeat(heading.level - minimumLevel);
      return `${indent}- [${escapeLinkText(heading.text)}](#${heading.slug})`;
    }),
    TOC_END
  ].join(eol);
}

function normalizeEol(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

function applyEdit(content: string, edit: ReplacementEdit): string {
  return content.slice(0, edit.start) + edit.newText + content.slice(edit.end);
}
