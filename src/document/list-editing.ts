import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

import { blankFrontMatterLines, findFrontMatterRange } from "./frontmatter";

export interface ParsedListMarker {
  readonly indentation: string;
  readonly marker: string;
  readonly ordered: boolean;
  readonly delimiter?: "." | ")";
  readonly spacing: string;
  readonly task?: "[ ]" | "[x]" | "[X]";
  readonly body: string;
  readonly markerEnd: number;
}

export interface ListEnterPlan {
  readonly kind: "continue" | "end";
  readonly start: number;
  readonly end: number;
  readonly newText: string;
  readonly cursorOffset: number;
}

export interface LineTextEdit {
  readonly line: number;
  readonly startCharacter: number;
  readonly endCharacter: number;
  readonly newText: string;
}

interface LineBounds {
  readonly start: number;
  readonly contentEnd: number;
  readonly end: number;
  readonly text: string;
  readonly number: number;
}

const markdownParser = new MarkdownIt({ html: true });

export function parseListMarker(line: string): ParsedListMarker | undefined {
  if (/^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)) {
    return undefined;
  }
  const match =
    /^(\s*)([-+*]|\d+[.)])(\s+)(?:(\[[ xX]\])(\s+))?(.*)$/.exec(line);
  if (
    !match ||
    match[1] === undefined ||
    match[2] === undefined ||
    match[3] === undefined
  ) {
    return undefined;
  }
  const marker = match[2];
  const orderedMatch = /^(\d+)([.)])$/.exec(marker);
  const task = match[4]?.toLowerCase() === "[x]"
    ? match[4] as "[x]" | "[X]"
    : match[4] as "[ ]" | undefined;
  return {
    indentation: match[1],
    marker,
    ordered: Boolean(orderedMatch),
    delimiter: orderedMatch?.[2] as "." | ")" | undefined,
    spacing: match[5] ?? match[3],
    task,
    body: match[6] ?? "",
    markerEnd: match[0].length - (match[6]?.length ?? 0)
  };
}

export function planListEnter(
  text: string,
  cursorOffset: number,
  indentUnit = "  ",
  lineEnding = "\n"
): ListEnterPlan | undefined {
  const bounds = findLineBounds(text, cursorOffset);
  if (!bounds) {
    return undefined;
  }
  const marker = parseListMarker(bounds.text);
  if (!marker) {
    return undefined;
  }
  const lineBeforeCursor = text.slice(
    bounds.start,
    Math.min(cursorOffset, bounds.contentEnd)
  );
  if (lineBeforeCursor.length < marker.markerEnd) {
    return undefined;
  }

  const empty = marker.body.trim().length === 0;
  if (empty) {
    if (marker.indentation.length > 0) {
      const outdented = removeIndent(marker.indentation, indentUnit);
      const nextMarker = [
        outdented,
        marker.marker,
        marker.spacing,
        marker.task ? "[ ] " : ""
      ].join("");
      return {
        kind: "end",
        start: bounds.start,
        end: bounds.contentEnd,
        newText: nextMarker,
        cursorOffset: bounds.start + nextMarker.length
      };
    }
    return {
      kind: "end",
      start: bounds.start,
      end: bounds.contentEnd,
      newText: "",
      cursorOffset: bounds.start
    };
  }

  const nextMarker = continuationMarker(marker);
  const insert = `${lineEnding}${nextMarker}`;
  return {
    kind: "continue",
    start: cursorOffset,
    end: cursorOffset,
    newText: insert,
    cursorOffset: cursorOffset + insert.length
  };
}

export function planListIndent(
  text: string,
  primaryLine: number,
  selectedLines: readonly number[],
  direction: "indent" | "outdent",
  indentUnit = "  "
): readonly LineTextEdit[] | undefined {
  const lines = splitLines(text);
  const primary = lines[primaryLine];
  if (!primary) {
    return undefined;
  }
  const marker = parseListMarker(primary.text);
  if (!marker) {
    return undefined;
  }
  const requested = selectedLines.length
    ? selectedLines
    : [primaryLine];
  const edits: LineTextEdit[] = [];
  for (const lineNumber of new Set(requested)) {
    const line = lines[lineNumber];
    if (!line || line.text.length === 0) {
      continue;
    }
    const next = direction === "indent"
      ? `${indentUnit}${line.text}`
      : removeIndent(line.text, indentUnit);
    if (next !== line.text) {
      edits.push({
        line: lineNumber,
        startCharacter: 0,
        endCharacter: line.text.length,
        newText: next
      });
    }
  }
  return edits;
}

export function planOrderedListRenumber(
  text: string,
  anchorLine?: number
): readonly LineTextEdit[] {
  const protectedLines = findProtectedLines(text);
  const lines = splitLines(text);
  const scopes = findOrderedListScopes(text);
  const candidates = anchorLine === undefined
    ? scopes
    : scopes.filter(scope =>
        anchorLine >= scope.startLine && anchorLine < scope.endLine
      ).sort((left, right) =>
        right.startLine - left.startLine ||
        (left.endLine - left.startLine) - (right.endLine - right.startLine)
      ).slice(0, 1);
  const edits: LineTextEdit[] = [];

  for (const scope of candidates) {
    const items = [];
    for (let index = scope.startLine; index < scope.endLine; index += 1) {
      if (protectedLines.has(index)) {
        continue;
      }
      const marker = parseListMarker(lines[index]?.text ?? "");
      if (marker?.ordered) {
        items.push({
          line: index,
          marker,
          indentationWidth:
            marker.indentation.replace(/\t/g, "    ").length
        });
      }
    }
    if (!items.length) {
      continue;
    }
    const siblingIndent = Math.min(...items.map(item =>
      item.indentationWidth
    ));
    const siblings = items.filter(item =>
      item.indentationWidth === siblingIndent
    );
    const firstNumber = orderedNumber(siblings[0]?.marker.marker);
    if (firstNumber === undefined) {
      continue;
    }
    for (let index = 0; index < siblings.length; index += 1) {
      const item = siblings[index]!;
      const desired = firstNumber + index;
      const match = /^(\d+)([.)])$/.exec(item.marker.marker);
      if (!match?.[1] || !match[2] || match[1] === String(desired)) {
        continue;
      }
      const listMarker = `${desired}${match[2]}`;
      const markerStart = item.marker.indentation.length;
      const endCharacter = markerStart +
        item.marker.marker.length +
        item.marker.spacing.length;
      const spaces = " ".repeat(Math.max(
        1,
        item.marker.marker.length + item.marker.spacing.length -
          listMarker.length
      ));
      edits.push({
        line: item.line,
        startCharacter: markerStart,
        endCharacter,
        newText: `${listMarker}${spaces}`
      });
    }
  }
  return edits;
}

export function isLineInCodeContext(
  text: string,
  lineNumber: number
): boolean {
  return findProtectedLines(text).has(lineNumber);
}

export function lineNumberAt(text: string, offset: number): number {
  return findLineBounds(text, offset)?.number ?? 0;
}

export function continuationMarker(marker: ParsedListMarker): string {
  let listMarker = marker.marker;
  if (marker.ordered) {
    const match = /^(\d+)([.)])$/.exec(marker.marker);
    if (match?.[1] && match[2]) {
      listMarker = `${Number(match[1]) + 1}${match[2]}`;
    }
  }
  const task = marker.task ? "[ ] " : "";
  const spacing = " ".repeat(Math.max(
    1,
    marker.marker.length + marker.spacing.length -
      listMarker.length
  ));
  return `${marker.indentation}${listMarker}${spacing}${task}`;
}

function removeIndent(value: string, indentUnit: string): string {
  if (value.startsWith(indentUnit)) {
    return value.slice(indentUnit.length);
  }
  if (value.startsWith("\t")) {
    return value.slice(1);
  }
  return value.startsWith(" ")
    ? value.slice(1)
    : value;
}

function findLineBounds(text: string, offset: number): LineBounds | undefined {
  if (offset < 0 || offset > text.length) {
    return undefined;
  }
  const lines = splitLines(text);
  const line = lines.find(item =>
    offset >= item.start && offset <= item.contentEnd
  ) ?? lines.at(-1);
  if (!line) {
    return undefined;
  }
  return {
    start: line.start,
    contentEnd: line.contentEnd,
    end: line.end,
    text: line.text,
    number: line.number
  };
}

function splitLines(text: string): Array<{
  readonly number: number;
  readonly start: number;
  readonly contentEnd: number;
  readonly end: number;
  readonly text: string;
}> {
  const lines = [];
  let start = 0;
  let number = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index !== text.length && text[index] !== "\n") {
      continue;
    }
    const contentEnd =
      index > start && text[index - 1] === "\r" ? index - 1 : index;
    lines.push({
      number,
      start,
      contentEnd,
      end: index,
      text: text.slice(start, contentEnd)
    });
    start = index + 1;
    number += 1;
  }
  return lines;
}

function findProtectedLines(text: string): ReadonlySet<number> {
  const result = new Set<number>();
  const frontMatter = findFrontMatterRange(text);
  if (frontMatter) {
    for (let line = frontMatter.startLine; line <= frontMatter.endLine; line += 1) {
      result.add(line);
    }
  }
  const normalized = blankFrontMatterLines(text);
  const lines = splitLines(normalized);
  const tokens = markdownParser.parse(normalized, {});
  for (const token of tokens) {
    if (
      (
        token.type === "fence" ||
        token.type === "code_block" ||
        token.type === "html_block"
      ) &&
      token.map
    ) {
      for (let line = token.map[0]; line < token.map[1]; line += 1) {
        result.add(line);
      }
    }
    if (
      token.type === "inline" &&
      token.map &&
      token.children?.some(child => child.type === "code_inline")
    ) {
      markInlineCodeLines(
        normalized,
        lines,
        token as Token & { map: [number, number] },
        result
      );
    }
  }
  return result;
}

function findOrderedListScopes(text: string): Array<{
  readonly startLine: number;
  readonly endLine: number;
}> {
  const normalized = blankFrontMatterLines(text);
  return markdownParser.parse(normalized, {})
    .filter((token): token is Token & { map: [number, number] } =>
      token.type === "ordered_list_open" && Boolean(token.map)
    )
    .map(token => ({
      startLine: token.map[0],
      endLine: token.map[1]
    }));
}

function markInlineCodeLines(
  source: string,
  lines: ReturnType<typeof splitLines>,
  token: Token & { map: [number, number] },
  result: Set<number>
): void {
  const blockStart = lines[token.map[0]]?.start;
  const blockEnd = lines[token.map[1] - 1]?.contentEnd;
  if (blockStart === undefined || blockEnd === undefined) {
    return;
  }
  const openByLength = new Map<number, number>();
  for (let index = blockStart; index < blockEnd; index += 1) {
    if (source[index] !== "`") {
      continue;
    }
    const runStart = index;
    while (index < blockEnd && source[index] === "`") {
      index += 1;
    }
    const length = index - runStart;
    const open = openByLength.get(length);
    if (open === undefined) {
      openByLength.set(length, runStart);
      continue;
    }
    const startLine = lineNumberAt(source, open);
    const endLine = lineNumberAt(source, index);
    for (let line = startLine; line <= endLine; line += 1) {
      result.add(line);
    }
    openByLength.delete(length);
  }
}

function orderedNumber(marker: string | undefined): number | undefined {
  const value = marker?.match(/^(\d+)/)?.[1];
  if (!value) {
    return undefined;
  }
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
}
