import { splitTextLines as splitLines } from "./text-lines";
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
  readonly text: string;
}

const markdownParser = new MarkdownIt({ html: true });

export function parseListMarker(line: string): ParsedListMarker | undefined {
  if (/^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)) {
    return undefined;
  }
  const match =
    /^(\s*)([-+*]|\d{1,9}[.)])(\s+)(?:(\[[ xX]\])(\s+))?(.*)$/.exec(line);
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
  const task = match[4] as ParsedListMarker["task"];
  return {
    indentation: match[1],
    marker,
    ordered: Boolean(orderedMatch),
    delimiter: orderedMatch?.[2] as "." | ")" | undefined,
    spacing: match[3],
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
  if (cursorOffset - bounds.start < marker.markerEnd) {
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
  const marker = parseListMarker(primary.content);
  if (!marker) {
    return undefined;
  }
  const requested = selectedLines.length
    ? selectedLines
    : [primaryLine];
  const edits: LineTextEdit[] = [];
  for (const lineNumber of new Set(requested)) {
    const line = lines[lineNumber];
    if (!line || line.content.length === 0) {
      continue;
    }
    const next = direction === "indent"
      ? `${indentUnit}${line.content}`
      : removeIndent(line.content, indentUnit);
    if (next !== line.content) {
      edits.push({
        line: lineNumber,
        startCharacter: 0,
        endCharacter: line.content.length,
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
  const normalized = blankFrontMatterLines(text);
  const tokens = markdownParser.parse(normalized, {});
  const scopes = findOrderedListScopes(tokens);
  if (!scopes.length) return [];
  const lines = splitLines(text);
  const protectedLines = findProtectedLines(text, tokens, lines);
  let candidates = scopes;
  if (anchorLine !== undefined) {
    let closest: (typeof scopes)[number] | undefined;
    for (const scope of scopes) {
      if (anchorLine < scope.startLine || anchorLine >= scope.endLine) continue;
      if (!closest || scope.startLine > closest.startLine ||
          (scope.startLine === closest.startLine && scope.endLine < closest.endLine)) closest = scope;
    }
    if (!closest) return [];
    candidates = [closest];
  }
  const edits: LineTextEdit[] = [];

  const markers = new Map<number, ParsedListMarker | undefined>();
  for (const scope of candidates) {
    const items = [];
    for (let index = scope.startLine; index < scope.endLine; index += 1) {
      if (protectedLines.has(index)) {
        continue;
      }
      if (!markers.has(index)) markers.set(index, parseListMarker(lines[index]?.content ?? ""));
      const marker = markers.get(index);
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
    const siblingIndent = items.reduce((width, item) => Math.min(width, item.indentationWidth), Infinity);
    const siblings = items.filter(item =>
      item.indentationWidth === siblingIndent
    );
    const firstNumber = orderedNumber(siblings[0]?.marker.marker);
    if (firstNumber === undefined || firstNumber + siblings.length - 1 > 999_999_999) {
      continue;
    }
    for (let index = 0; index < siblings.length; index += 1) {
      const item = siblings[index]!;
      const desired = firstNumber + index;
      const listMarker = String(desired) + item.marker.delimiter!;
      if (listMarker === item.marker.marker) continue;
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
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length) return 0;
  let number = 0;
  for (let i = text.indexOf("\n"); i >= 0 && i < offset; i = text.indexOf("\n", i + 1)) number++;
  return number;
}

export function continuationMarker(marker: ParsedListMarker): string {
  const number = marker.ordered ? orderedNumber(marker.marker) : undefined;
  const listMarker = number !== undefined && number < 999_999_999 && marker.delimiter
    ? String(number + 1) + marker.delimiter
    : marker.marker;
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
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length) return;
  const start = offset ? text.lastIndexOf("\n", offset - 1) + 1 : 0;
  const newline = text.indexOf("\n", offset);
  const end = newline < 0 ? text.length : newline;
  const contentEnd = end > start && text[end - 1] === "\r" ? end - 1 : end;
  if (offset > contentEnd) return;
  return { start, contentEnd, text: text.slice(start, contentEnd) };
}

function findProtectedLines(
  text: string,
  tokens = markdownParser.parse(blankFrontMatterLines(text), {}),
  lines = splitLines(text)
): ReadonlySet<number> {
  const result = new Set<number>();
  const frontMatter = findFrontMatterRange(text);
  if (frontMatter) {
    for (let line = frontMatter.startLine; line <= frontMatter.endLine; line += 1) {
      result.add(line);
    }
  }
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
        text,
        lines,
        token as Token & { map: [number, number] },
        result
      );
    }
  }
  return result;
}

function findOrderedListScopes(tokens: readonly Token[]): Array<{
  readonly startLine: number;
  readonly endLine: number;
}> {
  const scopes = [];
  for (const token of tokens) {
    if (token.type !== "ordered_list_open" || !token.map) continue;
    scopes.push({ startLine: token.map[0], endLine: token.map[1] });
  }
  return scopes;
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
  let line = token.map[0];
  let index = blockStart;
  while ((index = source.indexOf("`", index)) >= 0 && index < blockEnd) {
    const runStart = index;
    while (lines[line + 1] && lines[line + 1]!.start <= runStart) line++;
    while (index < blockEnd && source[index] === "`") {
      index += 1;
    }
    const length = index - runStart;
    const open = openByLength.get(length);
    if (open === undefined) {
      openByLength.set(length, line);
      continue;
    }
    for (let covered = open; covered <= line; covered++) result.add(covered);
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
