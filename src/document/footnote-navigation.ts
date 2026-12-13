import { createMathInlineRule, installMathBlockRule } from "./markdown-math-block";
import { blankFrontMatterLines, findFrontMatterRange } from "./frontmatter";
import MarkdownIt from "markdown-it";

import { splitTextLines, type TextLine as SourceLine, type ReplacementEdit } from "./text-lines";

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

interface MaskedRange {
  readonly start: number;
  readonly end: number;
}

const markdownParser = new MarkdownIt({ html: true });
installMathBlockRule(markdownParser);
markdownParser.inline.ruler.before("escape", "mde_math_inline", createMathInlineRule());

export function inspectFootnotes(source: string): FootnoteIndex {
  if (typeof source !== "string") {
    throw new TypeError("Markdown source must be a string.");
  }
  if (!source.includes("[^")) return { source, references: [], definitions: [] };
  const lines = splitTextLines(source);
  const masked = collectMaskedRanges(source, lines);
  const definitions = collectDefinitions(lines, masked);
  let definitionIndex = 0;
  const references: FootnoteOccurrence[] = [];

  let line = 0;
  for (const match of source.matchAll(/\[\^([^\]\s]+)\]/gu)) {
    if (match.index === undefined || match[1] === undefined) {
      continue;
    }
    const start = match.index;
    const end = start + match[0].length;
    while (definitions[definitionIndex] && definitions[definitionIndex]!.start < start) definitionIndex++;
    if (
      definitions[definitionIndex]?.start === start ||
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
  const contains = (item: FootnoteOccurrence) => item.start <= offset && offset <= item.end;
  const reference = index.references.find(contains);
  const definition = index.definitions.find(contains);
  if (!reference || (definition && definition.start < reference.start)) return definition;
  return reference;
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
  lines: readonly SourceLine[],
  masked: readonly MaskedRange[]
): FootnoteOccurrence[] {
  const definitions: FootnoteOccurrence[] = [];
  for (const [number, line] of lines.entries()) {
    if (!line.content.includes("[^")) continue;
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
      line: number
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
  const header = findFrontMatterRange(source);
  if (header) ranges.push({ start: 0, end: header.endOffset });

  let tokens: ReturnType<MarkdownIt["parse"]>;
  try {
    tokens = markdownParser.parse(header ? blankFrontMatterLines(source) : source, {});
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

  for (const span of collectInlineCodeRanges(source, ranges)) ranges.push(span);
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
  if (source.includes("<")) {
    for (const span of collectInlineHtmlRanges(source, ranges)) ranges.push(span);
  }
  if (source.includes("](")) {
    for (const span of collectLinkDestinationRanges(lines, ranges)) ranges.push(span);
  }
  if (source.includes("<")) {
    for (const span of collectAutolinkRanges(source, ranges)) ranges.push(span);
  }
  return ranges;
}

function collectInlineCodeRanges(
  source: string,
  blocks: readonly MaskedRange[]
): MaskedRange[] {
  const ranges: MaskedRange[] = [];
  let offset = 0;
  while ((offset = source.indexOf("`", offset)) >= 0) {
    if (isEscaped(source, offset) || pointInMaskedRange(offset, blocks)) {
      offset++;
      continue;
    }
    const markerLength = runLength(source, offset, "`");
    let search = offset + markerLength;
    let closeStart = -1;
    while ((search = source.indexOf("`", search)) >= 0) {
      const containing = blocks.find(range => range.start <= search && search < range.end);
      if (containing) {
        search = containing.end;
        continue;
      }
      if (isEscaped(source, search)) {
        search++;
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
        end: lineEnd < 0 ? source.length : lineEnd
      });
      offset = Math.max(offset + markerLength, lineEnd < 0
        ? source.length
        : lineEnd);
      continue;
    }
    const end = closeStart + markerLength;
    ranges.push({
      start: offset,
      end
    });
    offset = end;
  }
  return ranges;
}

function collectInlineHtmlRanges(
  source: string,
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
    const newline = commentEnd < 0 ? source.indexOf("\n", commentStart) : -1;
    const end = commentEnd >= 0 ? commentEnd + 3 : newline < 0 ? source.length
      : newline - Number(source[newline - 1] === "\r");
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
      )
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
    if (source[index] === "\\") {
      index++;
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
