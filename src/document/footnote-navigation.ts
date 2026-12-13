import { createMathInlineRule, installMathBlockRule } from "./markdown-math-block";
import MarkdownIt from "markdown-it";

import type { ReplacementEdit } from "./text-lines";

export type FootnoteOccurrenceKind = "reference" | "definition";

export interface FootnoteOccurrence {
  readonly kind: FootnoteOccurrenceKind;
  readonly label: string;
  readonly start: number;
  readonly end: number;
  readonly labelStart: number;
  readonly labelEnd: number;
  readonly line: number;
}

export interface FootnoteIndex {
  readonly source: string;
  readonly references: readonly FootnoteOccurrence[];
  readonly definitions: readonly FootnoteOccurrence[];
}

export type FootnoteProblemKind =
  | "missing-definition"
  | "duplicate-definition";

export interface FootnoteProblem {
  readonly kind: FootnoteProblemKind;
  readonly label: string;
  readonly message: string;
  readonly occurrences: readonly FootnoteOccurrence[];
}

export type FootnoteRenameRefusalCode =
  | "invalid-source"
  | "invalid-offset"
  | "invalid-label"
  | "not-footnote"
  | "missing-definition"
  | "duplicate-definition"
  | "label-exists";

export type FootnoteRenamePlanResult =
  | {
      readonly ok: true;
      readonly changed: boolean;
      readonly label: string;
      readonly newLabel: string;
      readonly edits: readonly ReplacementEdit[];
    }
  | {
      readonly ok: false;
      readonly code: FootnoteRenameRefusalCode;
      readonly message: string;
    };

interface SourceLine {
  readonly number: number;
  readonly start: number;
  readonly contentEnd: number;
  readonly end: number;
  readonly content: string;
}

interface MaskedRange {
  readonly start: number;
  readonly end: number;
}

interface InlineCodeRange extends MaskedRange {
  readonly closeStart: number;
  readonly closed: boolean;
}

const markdownParser = new MarkdownIt({ html: true });
installMathBlockRule(markdownParser);
markdownParser.inline.ruler.before("escape", "mde_math_inline", createMathInlineRule());

export function inspectFootnotes(source: string): FootnoteIndex {
  if (typeof source !== "string") {
    throw new TypeError("Markdown source must be a string.");
  }
  const lines = splitLines(source);
  const masked = collectMaskedRanges(source, lines);
  const definitions = collectDefinitions(source, lines, masked);
  const definitionStarts = new Set(
    definitions.map(definition => definition.start)
  );
  const references: FootnoteOccurrence[] = [];

  let line = 0;
  for (const match of source.matchAll(/\[\^([^\]\s]+)\]/gu)) {
    if (match.index === undefined || match[1] === undefined) {
      continue;
    }
    const start = match.index;
    const end = start + match[0].length;
    if (
      definitionStarts.has(start) ||
      isEscaped(source, start) ||
      isImageOrReferenceLabel(source, start) ||
      intersectsMaskedRange(start, end, masked)
    ) {
      continue;
    }
    while (lines[line + 1] && lines[line + 1]!.start <= start) line++;
    references.push({
      kind: "reference",
      label: match[1],
      start,
      end,
      labelStart: start + 2,
      labelEnd: end - 1,
      line
    });
  }

  return {
    source,
    references,
    definitions
  };
}

export function findFootnoteAt(
  index: FootnoteIndex,
  offset: number
): FootnoteOccurrence | undefined {
  return [...index.references, ...index.definitions]
    .sort((left, right) => left.start - right.start)
    .find(occurrence =>
      occurrence.start <= offset && offset <= occurrence.end
    );
}

export function findFootnoteDefinition(
  index: FootnoteIndex,
  label: string
): FootnoteOccurrence | undefined {
  return index.definitions.find(definition => definition.label === label);
}

export function findFootnoteReferences(
  index: FootnoteIndex,
  label: string
): readonly FootnoteOccurrence[] {
  return index.references.filter(reference => reference.label === label);
}

export function inspectFootnoteProblems(
  sourceOrIndex: string | FootnoteIndex
): readonly FootnoteProblem[] {
  const index = typeof sourceOrIndex === "string"
    ? inspectFootnotes(sourceOrIndex)
    : sourceOrIndex;
  const definitionsByLabel = groupByLabel(index.definitions);
  const referencesByLabel = groupByLabel(index.references);
  const problems: FootnoteProblem[] = [];

  for (const [label, references] of referencesByLabel) {
    if (!definitionsByLabel.has(label)) {
      problems.push({
        kind: "missing-definition",
        label,
        message: `Footnote definition was not found for "${label}".`,
        occurrences: references
      });
    }
  }
  for (const [label, definitions] of definitionsByLabel) {
    if (definitions.length > 1) {
      problems.push({
        kind: "duplicate-definition",
        label,
        message: `Footnote "${label}" has ${definitions.length} definitions.`,
        occurrences: definitions
      });
    }
  }
  return problems.sort((left, right) =>
    (left.occurrences[0]?.start ?? 0) -
    (right.occurrences[0]?.start ?? 0)
  );
}

export function planFootnoteRename(
  source: string,
  offset: number,
  newLabel: string
): FootnoteRenamePlanResult {
  if (typeof source !== "string") {
    return renameRefusal("invalid-source", "Markdown source must be a string.");
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > source.length) {
    return renameRefusal(
      "invalid-offset",
      "The footnote cursor offset is outside the document."
    );
  }
  if (!isValidLabel(newLabel)) {
    return renameRefusal(
      "invalid-label",
      "A footnote label must be non-empty and contain no whitespace or closing brackets."
    );
  }

  const index = inspectFootnotes(source);
  const occurrence = findFootnoteAt(index, offset);
  if (!occurrence) {
    return renameRefusal(
      "not-footnote",
      "Place the cursor inside a footnote reference or definition label."
    );
  }
  const definitions = findDefinitions(index, occurrence.label);
  if (definitions.length === 0) {
    return renameRefusal(
      "missing-definition",
      `Cannot rename footnote "${occurrence.label}" because its definition is missing.`
    );
  }
  if (definitions.length > 1) {
    return renameRefusal(
      "duplicate-definition",
      `Cannot rename footnote "${occurrence.label}" because the label has multiple definitions.`
    );
  }
  if (
    newLabel !== occurrence.label &&
    (index.references.some(item => item.label === newLabel) ||
      index.definitions.some(item => item.label === newLabel))
  ) {
    return renameRefusal(
      "label-exists",
      `Footnote label "${newLabel}" already exists in this document.`
    );
  }
  if (newLabel === occurrence.label) {
    return {
      ok: true,
      changed: false,
      label: occurrence.label,
      newLabel,
      edits: []
    };
  }

  const occurrences = [
    ...findFootnoteReferences(index, occurrence.label),
    ...definitions
  ].sort((left, right) => left.start - right.start);
  return {
    ok: true,
    changed: true,
    label: occurrence.label,
    newLabel,
    edits: occurrences.map(item => ({
      start: item.labelStart,
      end: item.labelEnd,
      newText: newLabel
    }))
  };
}

function collectDefinitions(
  source: string,
  lines: readonly SourceLine[],
  masked: readonly MaskedRange[]
): FootnoteOccurrence[] {
  const definitions: FootnoteOccurrence[] = [];
  for (const line of lines) {
    const definition = footnoteDefinitionAtLineStart(line.content);
    if (!definition) {
      continue;
    }
    const start = line.start + definition.start;
    const end = start + definition.length;
    if (intersectsMaskedRange(start, end, masked)) {
      continue;
    }
    definitions.push({
      kind: "definition",
      label: definition.label,
      start,
      end,
      labelStart: start + 2,
      labelEnd: start + 2 + definition.label.length,
      line: line.number
    });
  }
  return definitions;
}

function footnoteDefinitionAtLineStart(
  line: string
): {
  readonly start: number;
  readonly length: number;
  readonly label: string;
} | undefined {
  let index = 0;
  while (index < line.length) {
    const whitespace = /^[ \t]*/.exec(line.slice(index))?.[0].length ?? 0;
    index += whitespace;
    if (line[index] === ">") {
      index += 1;
      if (line[index] === " " || line[index] === "\t") {
        index += 1;
      }
      continue;
    }
    const listMarker = /^(?:[-+*]|\d+[.)])[ \t]+/.exec(
      line.slice(index)
    )?.[0];
    if (listMarker) {
      index += listMarker.length;
      continue;
    }
    break;
  }
  const match = /^\[\^([^\]\s]+)\]:/u.exec(line.slice(index));
  if (!match?.[1]) {
    return undefined;
  }
  return {
    start: index,
    length: match[0].length,
    label: match[1]
  };
}

function collectMaskedRanges(
  source: string,
  lines: readonly SourceLine[]
): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  const frontMatterEnd = findFrontMatterEndLine(lines);
  if (frontMatterEnd !== undefined) {
    const closing = lines[frontMatterEnd];
    if (closing) {
      ranges.push({
        start: 0,
        end: closing.contentEnd
      });
    }
  }

  let tokens: ReturnType<MarkdownIt["parse"]>;
  try {
    tokens = markdownParser.parse(source, {});
  } catch {
    tokens = [];
  }
  for (const token of tokens) {
    if (
      !token.map ||
      (
        token.type !== "math_block" &&
        token.type !== "fence" &&
        token.type !== "code_block" &&
        token.type !== "html_block"
      )
    ) {
      continue;
    }
    const first = lines[token.map[0]];
    const last = lines[Math.max(token.map[0], token.map[1] - 1)];
    if (first && last) {
      ranges.push({
        start: first.start,
        end: last.contentEnd
      });
    }
  }

  const inlineCode = collectInlineCodeRanges(source, ranges);
  ranges.push(...inlineCode);
  if (source.includes("$")) {
    for (const line of lines) {
      if (!line.content.includes("$") || !line.content.includes("[^")) continue;
      let offset = 0;
      for (const token of markdownParser.parseInline(line.content, {})[0]?.children ?? []) {
        if (!token.type.startsWith("math_")) continue;
        const literal = token.markup + token.content + token.markup;
        let at = line.content.indexOf(literal, offset);
        while (at >= 0 && (isEscaped(line.content, at) || intersectsMaskedRange(
          line.start + at, line.start + at + literal.length, ranges
        ))) at = line.content.indexOf(literal, at + 1);
        if (at < 0) continue;
        offset = at + literal.length;
        ranges.push({ start: line.start + at, end: line.start + offset });
      }
    }
  }
  ranges.push(...collectInlineHtmlRanges(source, lines, ranges));
  ranges.push(...collectLinkDestinationRanges(source, lines, ranges));
  ranges.push(...collectAutolinkRanges(source, lines, ranges));
  return ranges.sort((left, right) =>
    left.start - right.start || left.end - right.end
  );
}

function collectInlineCodeRanges(
  source: string,
  blocks: readonly MaskedRange[]
): InlineCodeRange[] {
  const ranges: InlineCodeRange[] = [];
  let offset = 0;
  while (offset < source.length) {
    if (
      source[offset] !== "`" ||
      isEscaped(source, offset) ||
      pointInMaskedRange(offset, blocks)
    ) {
      offset += 1;
      continue;
    }
    const markerLength = runLength(source, offset, "`");
    let search = offset + markerLength;
    let closeStart = -1;
    while (search < source.length) {
      if (pointInMaskedRange(search, blocks)) {
        const containing = blocks.find(range =>
          range.start <= search && search < range.end
        );
        search = containing ? Math.max(search + 1, containing.end) : search + 1;
        continue;
      }
      if (source[search] !== "`" || isEscaped(source, search)) {
        search += 1;
        continue;
      }
      const candidateLength = runLength(source, search, "`");
      if (candidateLength === markerLength) {
        closeStart = search;
        break;
      }
      search += candidateLength;
    }
    if (closeStart < 0) {
      const lineEnd = source.indexOf("\n", offset);
      ranges.push({
        start: offset,
        end: lineEnd < 0 ? source.length : lineEnd,
        closeStart: lineEnd < 0 ? source.length : lineEnd,
        closed: false
      });
      offset = Math.max(offset + markerLength, lineEnd < 0
        ? source.length
        : lineEnd);
      continue;
    }
    const end = closeStart + markerLength;
    ranges.push({
      start: offset,
      end,
      closeStart,
      closed: true
    });
    offset = end;
  }
  return ranges;
}

function collectInlineHtmlRanges(
  source: string,
  lines: readonly SourceLine[],
  blocks: readonly MaskedRange[]
): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  const tagPattern =
    /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*|\/?)>/g;
  for (const match of source.matchAll(tagPattern)) {
    if (
      match.index !== undefined &&
      !intersectsMaskedRange(
        match.index,
        match.index + match[0].length,
        blocks
      )
    ) {
      ranges.push({
        start: match.index,
        end: match.index + match[0].length
      });
    }
  }
  let commentStart = source.indexOf("<!--");
  while (commentStart >= 0) {
    const commentEnd = source.indexOf("-->", commentStart + 4);
    const end = commentEnd < 0
      ? (lines[countLinesBefore(source, commentStart)]?.contentEnd ?? source.length)
      : commentEnd + 3;
    if (!intersectsMaskedRange(commentStart, end, blocks)) {
      ranges.push({ start: commentStart, end });
    }
    commentStart = commentEnd < 0
      ? -1
      : source.indexOf("<!--", commentEnd + 3);
  }
  return ranges;
}

function collectLinkDestinationRanges(
  source: string,
  lines: readonly SourceLine[],
  blocks: readonly MaskedRange[]
): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  for (const line of lines) {
    let index = 0;
    while (index < line.content.length - 1) {
      const relative = line.content.indexOf("](", index);
      if (relative < 0) {
        break;
      }
      const open = line.start + relative + 1;
      if (
        isEscaped(line.content, relative) ||
        pointInMaskedRange(open, blocks)
      ) {
        index = relative + 2;
        continue;
      }
      const close = findBalancedParenthesis(line.content, relative + 1);
      if (close < 0) {
        break;
      }
      ranges.push({
        start: open,
        end: line.start + close + 1
      });
      index = close + 1;
    }
  }
  return ranges;
}

function collectAutolinkRanges(
  source: string,
  lines: readonly SourceLine[],
  blocks: readonly MaskedRange[]
): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  const pattern = /<(?:https?:\/\/|mailto:)[^>\r\n]+>/gi;
  for (const match of source.matchAll(pattern)) {
    if (
      match.index !== undefined &&
      !intersectsMaskedRange(
        match.index,
        match.index + match[0].length,
        blocks
      ) &&
      lines.length > 0
    ) {
      ranges.push({
        start: match.index,
        end: match.index + match[0].length
      });
    }
  }
  return ranges;
}

function groupByLabel(
  occurrences: readonly FootnoteOccurrence[]
): Map<string, FootnoteOccurrence[]> {
  const result = new Map<string, FootnoteOccurrence[]>();
  for (const occurrence of occurrences) {
    const existing = result.get(occurrence.label);
    if (existing) {
      existing.push(occurrence);
    } else {
      result.set(occurrence.label, [occurrence]);
    }
  }
  return result;
}

function findDefinitions(
  index: FootnoteIndex,
  label: string
): readonly FootnoteOccurrence[] {
  return index.definitions.filter(definition => definition.label === label);
}

function isImageOrReferenceLabel(source: string, start: number): boolean {
  const previous = source[start - 1];
  return previous === "!" || previous === "]";
}

function isValidLabel(label: string): boolean {
  return /^[^\]\s]+$/u.test(label);
}

function findFrontMatterEndLine(
  lines: readonly SourceLine[]
): number | undefined {
  if (lines[0]?.content.trim() !== "---") {
    return undefined;
  }
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index]?.content.trim() === "---") {
      return index;
    }
  }
  return undefined;
}

function splitLines(source: string): SourceLine[] {
  const lines: SourceLine[] = [];
  let start = 0;
  let number = 0;
  if (source.length === 0) {
    return [{
      number: 0,
      start: 0,
      contentEnd: 0,
      end: 0,
      content: ""
    }];
  }
  while (start < source.length) {
    const newline = source.indexOf("\n", start);
    if (newline < 0) {
      lines.push({
        number,
        start,
        contentEnd: source.length,
        end: source.length,
        content: source.slice(start)
      });
      break;
    }
    const contentEnd =
      newline > start && source[newline - 1] === "\r"
        ? newline - 1
        : newline;
    lines.push({
      number,
      start,
      contentEnd,
      end: newline + 1,
      content: source.slice(start, contentEnd)
    });
    start = newline + 1;
    number += 1;
  }
  if (source.endsWith("\n")) {
    lines.push({
      number,
      start: source.length,
      contentEnd: source.length,
      end: source.length,
      content: ""
    });
  }
  return lines;
}

function intersectsMaskedRange(
  start: number,
  end: number,
  ranges: readonly MaskedRange[]
): boolean {
  return ranges.some(range => range.start < end && start < range.end);
}

function pointInMaskedRange(
  offset: number,
  ranges: readonly MaskedRange[]
): boolean {
  return ranges.some(range => range.start <= offset && offset < range.end);
}

function isEscaped(source: string, offset: number): boolean {
  let backslashes = 0;
  for (
    let index = offset - 1;
    index >= 0 && source[index] === "\\";
    index -= 1
  ) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function countLinesBefore(source: string, offset: number): number {
  let count = 0;
  for (let index = 0; index < offset; index += 1) {
    if (source[index] === "\n") {
      count += 1;
    }
  }
  return count;
}

function runLength(
  source: string,
  start: number,
  character: string
): number {
  let end = start;
  while (source[end] === character) {
    end += 1;
  }
  return end - start;
}

function findBalancedParenthesis(
  source: string,
  openIndex: number
): number {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    if (isEscaped(source, index)) {
      continue;
    }
    if (source[index] === "(") {
      depth += 1;
    } else if (source[index] === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function renameRefusal(
  code: FootnoteRenameRefusalCode,
  message: string
): FootnoteRenamePlanResult {
  return { ok: false, code, message };
}
