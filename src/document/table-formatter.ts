import MarkdownIt from "markdown-it";

import {
  preferredLineEnding,
  splitTextLines,
  type ReplacementEdit
} from "./text-lines";

type ColumnAlignment = "left" | "center" | "right" | "none";

interface ParsedRow {
  readonly cells: readonly string[];
  readonly leadingPipe: boolean;
  readonly trailingPipe: boolean;
}

export interface TableFormatResult {
  readonly text: string;
  readonly edits: readonly ReplacementEdit[];
  readonly tableCount: number;
  readonly changedTableCount: number;
  readonly skippedTableCount: number;
}

interface TableBlock {
  readonly startLine: number;
  readonly endLine: number;
  readonly formattedText: string;
}

const tableParser = new MarkdownIt({ html: true });

export function formatMarkdownTables(text: string): TableFormatResult {
  if (!text.includes("|")) {
    return { text, edits: [], tableCount: 0, changedTableCount: 0, skippedTableCount: 0 };
  }
  const lines = splitTextLines(text);
  const blocks: TableBlock[] = [];
  let skippedTableCount = 0;

  for (const token of tableParser.parse(text, {})) {
    if (token.type !== "table_open" || !token.map) continue;
    const [startLine, endLineExclusive] = token.map;
    const start = lines[startLine];
    if (!start || endLineExclusive - startLine < 2) {
      continue;
    }

    const delimiterLine = lines[startLine + 1];
    if (!delimiterLine) {
      continue;
    }

    const header = parseTableRow(start.content);
    const delimiter = parseTableRow(delimiterLine.content);
    if (
      !header ||
      !delimiter ||
      header.cells.length < 2 ||
      header.cells.length !== delimiter.cells.length
    ) {
      continue;
    }

    const alignments = readAlignments(delimiter.cells);
    if (!alignments) {
      continue;
    }

    const body: ParsedRow[] = [];
    let endLine = startLine + 1;
    for (
      let bodyIndex = startLine + 2;
      bodyIndex < endLineExclusive;
      bodyIndex++
    ) {
      const bodyLine = lines[bodyIndex];
      if (!bodyLine || !bodyLine.content.trim()) {
        break;
      }
      const row = parseTableRow(bodyLine.content);
      if (!row) {
        break;
      }
      body.push(row);
      endLine = bodyIndex;
    }

    if (body.some(row => row.cells.length > header.cells.length)) {
      skippedTableCount++;
      continue;
    }

    const indent = start.content.match(/^\s{0,3}/)?.[0] ?? "";
    const eol = start.ending || preferredLineEnding(text);
    const formatted = formatTable(
      header,
      delimiter,
      body,
      alignments,
      indent
    );
    blocks.push({
      startLine,
      endLine,
      formattedText: formatted.join(eol)
    });
  }

  const edits: ReplacementEdit[] = [];
  for (const block of blocks) {
    const first = lines[block.startLine];
    const last = lines[block.endLine];
    if (!first || !last) {
      continue;
    }
    const original = text.slice(first.start, last.contentEnd);
    if (original !== block.formattedText) {
      edits.push({
        start: first.start,
        end: last.contentEnd,
        newText: block.formattedText
      });
    }
  }

  return {
    text: applyReplacementEdits(text, edits),
    edits,
    tableCount: blocks.length,
    changedTableCount: edits.length,
    skippedTableCount
  };
}

export function applyReplacementEdits(
  text: string,
  edits: readonly ReplacementEdit[]
): string {
  if (!edits.length) return text;
  if (edits.length === 1) {
    const edit = edits[0]!;
    return text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
  }
  const sorted = [...edits].sort((a, b) => b.start - a.start);
  if (sorted.every((edit, i) => edit.start >= 0 && edit.start <= edit.end &&
      edit.end <= (i ? sorted[i - 1]!.start : text.length) &&
      (!i || edit.start !== sorted[i - 1]!.start))) {
    const parts: string[] = [];
    let cursor = 0;
    for (const edit of sorted.reverse()) {
      parts.push(text.slice(cursor, edit.start), edit.newText);
      cursor = edit.end;
    }
    parts.push(text.slice(cursor));
    return parts.join("");
  }
  // Preserve sequential replacement semantics for overlapping or tied edits.
  let output = text;
  for (const edit of sorted) {
    output = output.slice(0, edit.start) + edit.newText + output.slice(edit.end);
  }
  return output;
}

let segmenter: Intl.Segmenter | undefined;

export function displayWidth(value: string): number {
  if (/^[\x20-\x7e]*$/.test(value)) return value.length;
  if (typeof Intl.Segmenter === "function") {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
    let width = 0;
    for (const part of segmenter.segment(value)) width += graphemeWidth(part.segment);
    return width;
  }
  let width = 0;
  for (const character of value) width += codePointWidth(character.codePointAt(0)!);
  return width;
}

function formatTable(
  header: ParsedRow,
  delimiter: ParsedRow,
  body: readonly ParsedRow[],
  alignments: readonly ColumnAlignment[],
  indent: string
): string[] {
  const columnCount = header.cells.length;
  const widths = Array.from({ length: columnCount }, (_, column) => {
    const alignment = alignments[column] ?? "none";
    const minimumWidth = alignment === "center"
      ? 5
      : alignment === "left" || alignment === "right" ? 4 : 3;
    let width = Math.max(minimumWidth, displayWidth(header.cells[column] ?? ""));
    for (const row of body) width = Math.max(width, displayWidth(row.cells[column] ?? ""));
    return width;
  });
  const leadingPipe = header.leadingPipe && delimiter.leadingPipe;
  const trailingPipe = header.trailingPipe && delimiter.trailingPipe;

  const headerCells = trimUnboundedCells(header.cells.map((cell, column) =>
    alignCell(cell, widths[column] ?? 3, alignments[column] ?? "none")
  ), trailingPipe);
  const separatorCells = alignments.map((alignment, column) =>
    separator(widths[column] ?? 3, alignment)
  );
  const output = [
    renderRow(headerCells, leadingPipe, trailingPipe, indent),
    renderRow(separatorCells, leadingPipe, trailingPipe, indent)
  ];
  for (const row of body) {
    const cells = widths.map((width, column) =>
      alignCell(row.cells[column] ?? "", width, alignments[column] ?? "none"));
    output.push(renderRow(trimUnboundedCells(cells, trailingPipe), leadingPipe, trailingPipe, indent));
  }
  return output;
}

function trimUnboundedCells(
  cells: readonly string[],
  trailingPipe: boolean
): readonly string[] {
  if (trailingPipe) return cells;
  const result = [...cells];
  if (result.length) {
    const last = result.length - 1;
    result[last] = result[last]?.trimEnd() ?? "";
  }
  return result;
}

function renderRow(
  cells: readonly string[],
  leadingPipe: boolean,
  trailingPipe: boolean,
  indent: string
): string {
  return indent + (leadingPipe ? "| " : "") + cells.join(" | ") + (trailingPipe ? " |" : "");
}

function alignCell(
  cell: string,
  width: number,
  alignment: ColumnAlignment
): string {
  const padding = Math.max(0, width - displayWidth(cell));
  if (alignment === "right") {
    return " ".repeat(padding) + cell;
  }
  if (alignment === "center") {
    const left = Math.floor(padding / 2);
    return " ".repeat(left) + cell + " ".repeat(padding - left);
  }
  return cell + " ".repeat(padding);
}

function separator(width: number, alignment: ColumnAlignment): string {
  if (alignment === "left") {
    return `:${"-".repeat(Math.max(3, width - 1))}`;
  }
  if (alignment === "right") {
    return `${"-".repeat(Math.max(3, width - 1))}:`;
  }
  if (alignment === "center") {
    return `:${"-".repeat(Math.max(3, width - 2))}:`;
  }
  return "-".repeat(Math.max(3, width));
}

function readAlignments(cells: readonly string[]): ColumnAlignment[] | undefined {
  const alignments: ColumnAlignment[] = [];
  for (const cell of cells) {
    const normalized = cell.trim();
    if (!/^:?-{3,}:?$/.test(normalized)) {
      return undefined;
    }
    if (normalized.startsWith(":") && normalized.endsWith(":")) {
      alignments.push("center");
    } else if (normalized.startsWith(":")) {
      alignments.push("left");
    } else if (normalized.endsWith(":")) {
      alignments.push("right");
    } else {
      alignments.push("none");
    }
  }
  return alignments;
}

export function parseTableRow(value: string): ParsedRow | undefined {
  const source = value.trim();
  if (!source) {
    return undefined;
  }

  const leadingPipe = source.startsWith("|");
  const body = leadingPipe ? source.slice(1) : source;
  const cells: string[] = [];
  let cellStart = 0;
  let codeTicks = 0;

  for (let index = 0; index < body.length; index++) {
    const character = body[index];
    if (character === "\\") {
      index++;
      continue;
    }
    if (character === "`") {
      const tickLength = countRun(body, index, "`");
      if (codeTicks === 0) {
        codeTicks = tickLength;
      } else if (tickLength === codeTicks) {
        codeTicks = 0;
      }
      index += tickLength - 1;
      continue;
    }
    if (character === "|" && codeTicks === 0) {
      cells.push(body.slice(cellStart, index).trim());
      cellStart = index + 1;
    }
  }

  const lastCell = body.slice(cellStart).trim();
  const trailingPipe = lastCell === "" && cells.length > 0;
  if (!trailingPipe) {
    cells.push(lastCell);
  }
  return cells.length ? { cells, leadingPipe, trailingPipe } : undefined;
}

function countRun(value: string, start: number, character: string): number {
  let end = start;
  while (value[end] === character) {
    end++;
  }
  return end - start;
}

function graphemeWidth(value: string): number {
  if (/^[\u200D\uFE0E\uFE0F\p{Mark}]+$/u.test(value)) {
    return 0;
  }
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value)) {
    return 2;
  }
  const first = value.codePointAt(0) ?? 0;
  return codePointWidth(first);
}

function codePointWidth(codePoint: number): number {
  return (
    codePoint >= 0x1100 &&
    (
      codePoint <= 0x115f ||
      codePoint === 0x2329 ||
      codePoint === 0x232a ||
      (codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
      (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
      (codePoint >= 0xff00 && codePoint <= 0xff60) ||
      (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
      (codePoint >= 0x1f300 && codePoint <= 0x1faff) ||
      (codePoint >= 0x20000 && codePoint <= 0x3fffd)
    )
  ) ? 2 : 1;
}
