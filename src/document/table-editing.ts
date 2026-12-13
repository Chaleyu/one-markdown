import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

import { blankFrontMatterLines } from "./frontmatter";
import { formatMarkdownTables } from "./table-formatter";
import { preferredLineEnding, splitTextLines, type ReplacementEdit } from "./text-lines";

export type TableAlignment = "left" | "center" | "right";
export type TableEditOperation =
  | { readonly kind:"grid"; readonly values:string[][]; readonly order:number[] }
  | { readonly kind: "cell" | "fill"; readonly value: string }
  | { readonly kind: "sort-keys"; readonly keys: readonly number[] }
  | { readonly kind: "transpose" | "number-rows" }
  | { readonly kind: "sort"; readonly direction: "ascending" | "descending" }
  | { readonly kind: "insert-row"; readonly side: "before" | "after" }
  | { readonly kind: "delete-row" }
  | { readonly kind: "insert-column"; readonly side: "before" | "after" }
  | { readonly kind: "delete-column" }
  | { readonly kind: "align-column"; readonly alignment: TableAlignment };

export interface TableEditSelection {
  readonly start: number;
  readonly end: number;
}

export interface TableEditTextChange {
  readonly startLine: number;
  readonly endLine: number;
  readonly rangeLength: number;
  readonly text: string;
}

export interface TableEditingContext {
  readonly startLine: number;
  readonly endLine: number;
  readonly row: number;
  readonly rowKind: "header" | "delimiter" | "body";
  readonly column: number;
  readonly columnCount: number;
  readonly bodyRowCount: number;
  readonly canDeleteRow: boolean;
  readonly canDeleteColumn: boolean;
}

export type TableEditResult =
  | {
      readonly ok: true;
      readonly edits: readonly ReplacementEdit[];
      readonly cursorOffset: number;
      readonly context: TableEditingContext;
    }
  | { readonly ok: false; readonly message: string };

interface Cell {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

interface SourceRow {
  readonly prefix: string;
  readonly cells: readonly Cell[];
}

interface ParsedTable {
  readonly startLine: number;
  readonly endLine: number;
  readonly tokenStart: number;
  readonly tokenEnd: number;
  readonly rows: readonly SourceRow[];
  readonly alignments: readonly string[];
}

interface ParsedDocument {
  readonly tokens: readonly Token[];
  readonly tables: readonly ParsedTable[];
  readonly lineStarts: number[];
  readonly length: number;
}

// Bound source parsing, table formatting and expansion during menu commands.
const MAX_SOURCE_LENGTH = 2 * 1024 * 1024;
const MAX_TABLE_LINES = 4000;
const MAX_COLUMNS = 64;
const DEFAULT_CONTEXT_CACHE_ENTRIES = 2;
interface TableParserCandidates {
  readonly tableEditCandidates: Map<
    number,
    Array<{ prefixLength: number; logical: string }>
  >;
}
const tableParser = new MarkdownIt({ html: true });
tableParser.block.ruler.before(
  "table",
  "table-edit-source-map",
  (state, start, end, silent) => {
    if (silent || start + 1 >= end) {
      return false;
    }
    const candidates = (state.env as Partial<TableParserCandidates>)
      .tableEditCandidates;
    if (!candidates) {
      return false;
    }
    const header = state.src.slice(
      state.bMarks[start]! + state.tShift[start]!,
      state.eMarks[start]
    );
    if (
      !header.includes("|") ||
      state.sCount[start]! - state.blkIndent >= 4 ||
      state.sCount[start + 1]! - state.blkIndent >= 4
    ) {
      return false;
    }
    const delimiter = state.src.slice(
      state.bMarks[start + 1]! + state.tShift[start + 1]!,
      state.eMarks[start + 1]
    );
    if (!/^[\s|:-]*-[\s|:-]*$/.test(delimiter)) {
      return false;
    }
    const mapped: Array<{ prefixLength: number; logical: string }> = [];
    for (
      let row = start;
      row < Math.min(end, start + MAX_TABLE_LINES);
      row += 1
    ) {
      const offset = state.bMarks[row]! + state.tShift[row]!;
      const lineStart = state.src.lastIndexOf("\n", offset - 1) + 1;
      const logical = state.src.slice(offset, state.eMarks[row]);
      if (!logical.trim()) {
        break;
      }
      mapped.push({ prefixLength: offset - lineStart, logical });
    }
    candidates.set(start, mapped);
    return false;
  }
);

/** Returns a context only when both selection endpoints map to the same cell. */
export function getTableEditingContext(
  text: string,
  selection: TableEditSelection
): TableEditingContext | undefined {
  const parsed = parseTables(text);
  return parsed
    ? locateParsedSelection(parsed, selection)?.context
    : undefined;
}

interface CachedTableDocument {
  readonly version: number;
  readonly parsed: ParsedDocument | undefined;
}

/**
 * Bounded menu-context cache keyed by caller-supplied document identity.
 * Source is only read and parsed when a document version misses the cache.
 */
export class TableEditingContextCache {
  readonly #entries = new Map<string, CachedTableDocument>();
  readonly #maximumEntries: number;
  #parseCount = 0;
  #incrementalCount = 0;

  constructor(maximumEntries = DEFAULT_CONTEXT_CACHE_ENTRIES) {
    if (!Number.isSafeInteger(maximumEntries) || maximumEntries < 1) {
      throw new RangeError("Table context cache size must be a positive integer.");
    }
    this.#maximumEntries = maximumEntries;
  }

  get size(): number {
    return this.#entries.size;
  }

  get parseCount(): number {
    return this.#parseCount;
  }

  get incrementalCount(): number {
    return this.#incrementalCount;
  }

  getContext(
    documentKey: string,
    version: number,
    selection: TableEditSelection,
    readSource: () => string
  ): TableEditingContext | undefined {
    let entry = this.#entries.get(documentKey);
    if (!entry || entry.version !== version) {
      entry = {
        version,
        parsed: this.#parse(readSource())
      };
      this.#entries.delete(documentKey);
      this.#entries.set(documentKey, entry);
      this.#evict();
    } else {
      this.#entries.delete(documentKey);
      this.#entries.set(documentKey, entry);
    }
    return entry.parsed
      ? locateParsedSelection(entry.parsed, selection)?.context
      : undefined;
  }

  /**
   * Refreshes a cached table after one non-line-breaking source edit. The
   * containing table is parsed in isolation; unrelated document content is
   * never reparsed. Returns false when the host must fall back to a full index.
   */
  applyChange(
    documentKey: string,
    version: number,
    change: TableEditTextChange,
    readSource: () => string
  ): boolean {
    const entry = this.#entries.get(documentKey);
    if (
      !entry?.parsed ||
      entry.version + 1 !== version ||
      !Number.isInteger(change.startLine) ||
      !Number.isInteger(change.endLine) ||
      change.startLine !== change.endLine ||
      !Number.isSafeInteger(change.rangeLength) ||
      change.rangeLength < 0 ||
      /[\r\n]/.test(change.text)
    ) {
      return false;
    }
    const tableIndex = entry.parsed.tables.findIndex(table =>
      change.startLine >= table.startLine &&
      change.startLine < table.endLine
    );
    if (tableIndex < 0) {
      return false;
    }
    const table = entry.parsed.tables[tableIndex]!;
    const tableStart = entry.parsed.lineStarts[table.startLine]!;
    const oldTableEnd = entry.parsed.lineStarts[table.endLine] ??
      entry.parsed.length;
    const delta = change.text.length - change.rangeLength;
    const source = readSource();
    if (source.length > MAX_SOURCE_LENGTH || source.length !== entry.parsed.length + delta) {
      return false;
    }
    const tableEnd = oldTableEnd + delta;
    const local = parseTables(source.slice(tableStart, tableEnd));
    const localTable = local?.tables[0];
    if (
      !local ||
      local.tables.length !== 1 ||
      !localTable ||
      localTable.startLine !== 0 ||
      localTable.endLine !== table.rows.length
    ) {
      return false;
    }
    const tables = [...entry.parsed.tables];
    tables[tableIndex] = {
      ...table,
      rows: localTable.rows,
      alignments: localTable.alignments
    };
    // The cache exclusively owns this index. After validation, move only
    // the suffix affected by the edit. No other line starts can change.
    const { lineStarts, tokens } = entry.parsed;
    if (delta !== 0) {
      for (let line = change.endLine + 1; line < lineStarts.length; line++) {
        lineStarts[line] = lineStarts[line]! + delta;
      }
    }
    const parsed: ParsedDocument = { tokens, tables, lineStarts, length: source.length };
    this.#entries.delete(documentKey);
    this.#entries.set(documentKey, { version, parsed });
    this.#incrementalCount += 1;
    return true;
  }

  delete(documentKey: string): void {
    this.#entries.delete(documentKey);
  }

  clear(): void {
    this.#entries.clear();
  }

  #parse(text: string): ParsedDocument | undefined {
    this.#parseCount += 1;
    return parseTables(text);
  }

  #evict(): void {
    while (this.#entries.size > this.#maximumEntries) {
      const oldest = this.#entries.keys().next().value;
      if (oldest === undefined) {
        return;
      }
      this.#entries.delete(oldest);
    }
  }
}

export function tableGrid(text:string,offset:number) {
  return gridSnapshot(text,offset)?.values;
}

export function gridSnapshot(text:string,offset:number) {
  const parsed=parseTables(text);
  const table=parsed && locateParsedSelection(parsed,{start:offset,end:offset})?.table;
  if (!table || (table.rows.length-1)*table.rows[0]!.cells.length>200000) return;
  return {key:table.startLine,values:table.rows.filter((_,i)=>i!==1).map(row=>row.cells.map(c=>c.text))};
}

export function activeCell(text: string, offset: number) {
  const parsed = parseTables(text);
  const found = parsed && locateParsedSelection(parsed, {start: offset, end: offset});
  if (!found) return;
  const { row, column, columnCount } = found.context;
  return { row, columnCount, value: found.table.rows[row]!.cells[column]!.text };
}

/** Plans one source-range replacement; it never writes the document. */
export function planTableEdit(
  text: string,
  selection: TableEditSelection,
  operation: TableEditOperation
): TableEditResult {
  const parsed = parseTables(text);
  if (!parsed) {
    return reject("Place one source Editor selection inside a reliably mapped GFM table cell.");
  }
  const located = locateParsedSelection(parsed, selection);
  if (!located) {
    return reject("Place one source Editor selection inside a reliably mapped GFM table cell.");
  }
  const { table, context } = located;
  const rows = table.rows.map(row => ({ prefix: row.prefix, cells: row.cells.map(cell => cell.text) }));
  const { row, column, columnCount } = context;
  let cursorRow = row;
  let cursorColumn = column;
  let sortedLines: string[] | undefined;
  switch (operation.kind) {
    case "number-rows":
      if (columnCount >= MAX_COLUMNS) return reject("Too many columns.");
      rows.forEach((r, i) => r.cells.unshift(i === 0 ? "No." : i === 1 ? "---:" : String(i - 1)));
      cursorColumn++;
      break;
    case "transpose": {
      if (rows.length < 3 || rows.length - 1 > MAX_COLUMNS) return reject("Transpose requires 1–63 data rows.");
      const data = rows.filter((_, i) => i !== 1);
      const prefix = rows[1]!.prefix;
      const transposed = rows[0]!.cells.map((_, i) => ({
        prefix: i === 0 ? rows[0]!.prefix : prefix, cells: data.map(r => r.cells[i]!)
      }));
      transposed.splice(1, 0, { prefix, cells: data.map(() => "---") });
      rows.splice(0, rows.length, ...transposed);
      cursorColumn = Math.max(0, row - 1);
      cursorRow = column === 0 ? 0 : column + 1;
      break;
    }
    case "grid": {
      const {values,order}=operation;
      if(!Array.isArray(order)||!Array.isArray(values))return reject("Invalid grid.");
      const reset=order.every(n=>n===-1);
      const width=order.length;
      const retained=order.filter(n=>n!==-1);
      const shape=values.length>=1&&values.length<MAX_TABLE_LINES&&new Set(retained).size===retained.length&&
        retained.every(n=>Number.isInteger(n)&&n>=0&&n<columnCount);
      if (!shape || width<2 || width>MAX_COLUMNS || values.length*width>200000 ||
          values.some(r=>!Array.isArray(r)||r.length!==width||
            r.some(c=>typeof c!=="string" || c.length>4096 || /[\r\n\0]/.test(c))) ||
          JSON.stringify(values).length>3*1024*1024) return reject("Invalid grid.");
      if(reset||width!==columnCount||values.length!==rows.length-1){
        const prefix=rows[1]!.prefix;
        rows.splice(2,rows.length-2,...values.slice(1).map(()=>({prefix,cells:[] as string[]})));
        cursorRow=cursorColumn=0;
      }
      rows[1]!.cells=order.map(i=>i===-1?"---":rows[1]!.cells[i]!);
      values.forEach((r,i)=>{rows[i?i+1:0]!.cells=r.map(v=>v.trim());});
      break;
    }
    case "cell":
    case "fill": {
      const value = operation.value.trim();
      if (/[\r\n]/.test(value) || value.length > 4096) return reject("Invalid cell value.");
      if (operation.kind === "cell") {
        if (row === 1) return reject("Cannot edit a table delimiter.");
        rows[row]!.cells[column] = value;
      } else {
        if (!value) return reject("Enter a value.");
        for (const entry of rows.slice(2)) {
          if (!entry.cells[column]) entry.cells[column] = value;
        }
      }
      break;
    }
    case "sort-keys":
    case "sort": {
      if (operation.kind === "sort" && operation.direction !== "ascending" && operation.direction !== "descending") {
        return reject("Invalid sort direction.");
      }
      const keys = operation.kind === "sort-keys" ? operation.keys :
        [(column + 1) * (operation.direction === "ascending" ? 1 : -1)];
      if (!keys.length || keys.length > columnCount || new Set(keys.map(Math.abs)).size !== keys.length ||
          keys.some(k => !Number.isInteger(k) || !k || Math.abs(k) > columnCount)) return reject("Invalid sort columns.");
      const body = rows.slice(2).map((entry, index) => ({ entry, index: index + 2 }));
      const order = keys.map(key => {
        const col = Math.abs(key) - 1;
        const numeric = body.every(({ entry }) => {
          const v = entry.cells[col]!.trim();
          return !v || (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v) && Number.isFinite(Number(v)));
        });
        return { col, numeric, direction: Math.sign(key) };
      });
      const collator = new Intl.Collator("en", { numeric: true, sensitivity: "accent" });
      body.sort((a, b) => {
        for (const { col, numeric, direction } of order) {
          const x = a.entry.cells[col]!.trim(), y = b.entry.cells[col]!.trim();
          const result = !x || !y ? Number(!x) - Number(!y) :
            direction * (numeric ? Number(x) - Number(y) : collator.compare(x, y));
          if (result) return result;
        }
        return 0;
      });
      const lines = splitTextLines(text);
      sortedLines = lines.slice(table.startLine, table.endLine).map(line => line.content);
      for (const [index, item] of body.entries()) {
        const target = index + 2;
        if (row === item.index) cursorRow = target;
        const original = lines[table.startLine + item.index]!.content;
        sortedLines[target] = rows[target]!.prefix + original.slice(item.entry.prefix.length);
        rows[target] = { prefix: rows[target]!.prefix, cells: item.entry.cells };
      }
      break;
    }
    case "insert-row": {
      if (operation.side !== "before" && operation.side !== "after") return reject("Invalid row insertion side.");
      if (rows.length >= MAX_TABLE_LINES) return reject(`Tables are limited to ${MAX_TABLE_LINES} editable source lines.`);
      const at = row < 2 ? 2 : row + (operation.side === "after" ? 1 : 0);
      rows.splice(at, 0, {
        // The delimiter has the continuation prefix, never the list item marker.
        prefix: rows[1]!.prefix,
        cells: Array.from({ length: columnCount }, () => "")
      });
      cursorRow = at;
      break;
    }
    case "delete-row":
      if (!context.canDeleteRow) return reject("The header and delimiter rows cannot be deleted. Select a body row.");
      rows.splice(row, 1);
      cursorRow = Math.min(row, rows.length - 1);
      break;
    case "insert-column": {
      if (operation.side !== "before" && operation.side !== "after") return reject("Invalid column insertion side.");
      if (columnCount >= MAX_COLUMNS) return reject(`Tables are limited to ${MAX_COLUMNS} editable columns.`);
      const at = column + (operation.side === "after" ? 1 : 0);
      rows.forEach((value, index) => value.cells.splice(at, 0, index === 1 ? "---" : ""));
      cursorColumn = at;
      break;
    }
    case "delete-column":
      if (!context.canDeleteColumn) return reject("Keep at least two columns for the source table formatter.");
      rows.forEach(value => value.cells.splice(column, 1));
      cursorColumn = Math.min(column, columnCount - 2);
      break;
    case "align-column":
      if (!["left", "center", "right"].includes(operation.alignment)) return reject("Invalid table alignment.");
      rows[1]!.cells[column] = operation.alignment === "left" ? ":---" : operation.alignment === "right" ? "---:" : ":---:";
      break;
    default:
      return reject("Unsupported table edit operation.");
  }

  const lines = splitTextLines(text);
  const first = lines[table.startLine]!;
  const last = lines[table.endLine - 1]!;
  const eol = first.ending || preferredLineEnding(text);
  let replacement: string;
  if (sortedLines) {
    replacement = sortedLines.map((value, index) =>
      value + (index + 1 === rows.length ? "" : lines[table.startLine + index]!.ending)
    ).join("");
  } else {
    const logical = rows.map(value => `| ${value.cells.join(" | ")} |`).join(eol);
    const formatted = formatMarkdownTables(logical);
    if (formatted.tableCount !== 1 || formatted.skippedTableCount !== 0) {
      return reject("The table formatter cannot safely format this table.");
    }
    const formattedLines = splitTextLines(formatted.text);
    if (formattedLines.length !== rows.length) return reject("Formatting changed the table row structure.");
    replacement = formattedLines.map((line, index) => rows[index]!.prefix + line.content).join(eol);
  }
  const next = text.slice(0, first.start) + replacement + text.slice(last.contentEnd);
  const checked = parseTables(next);
  const nextTable = checked?.tables.find(value => value.startLine === table.startLine);
  if (!checked || !nextTable || !sameRows(nextTable, rows.map(value => value.cells)) ||
      !sameOutsideTable(parsed, table, checked, nextTable)) {
    return reject("The edit would change Markdown structure outside the intended table cells.");
  }

  const nextLines = splitTextLines(next);
  const targetRow = nextTable.rows[cursorRow]!;
  const targetCell = targetRow.cells[cursorColumn]!;
  const cursorOffset = nextLines[nextTable.startLine + cursorRow]!.start + targetRow.prefix.length + targetCell.start;
  const newContext = makeContext(nextTable, cursorRow, cursorColumn);
  const original = text.slice(first.start, last.contentEnd);
  let prefix = 0;
  while (prefix < original.length && prefix < replacement.length && original[prefix] === replacement[prefix]) prefix++;
  let suffix = 0;
  while (suffix < original.length - prefix && suffix < replacement.length - prefix &&
      original[original.length - suffix - 1] === replacement[replacement.length - suffix - 1]) suffix++;
  return {
    ok: true,
    edits: original === replacement ? [] : [{
      start: first.start + prefix,
      end: last.contentEnd - suffix,
      newText: replacement.slice(prefix, replacement.length - suffix)
    }],
    cursorOffset,
    context: newContext
  };
}

function reject(message: string): TableEditResult {
  return { ok: false, message };
}

function locateParsedSelection(parsed: ParsedDocument, selection: TableEditSelection): {
  table: ParsedTable;
  context: TableEditingContext;
} | undefined {
  if (!Number.isInteger(selection.start) || !Number.isInteger(selection.end) ||
      selection.start < 0 || selection.end < selection.start ||
      selection.end > parsed.length) return undefined;
  for (const table of parsed.tables) {
    for (let row = 0; row < table.rows.length; row++) {
      const sourceRow = table.rows[row]!;
      const offset = parsed.lineStarts[table.startLine + row]! + sourceRow.prefix.length;
      for (let column = 0; column < sourceRow.cells.length; column++) {
        const cell = sourceRow.cells[column]!;
        if (selection.start >= offset + cell.start && selection.end <= offset + cell.end) {
          return { table, context: makeContext(table, row, column) };
        }
      }
    }
  }
  return undefined;
}

function makeContext(table: ParsedTable, row: number, column: number): TableEditingContext {
  return {
    startLine: table.startLine,
    endLine: table.endLine,
    row,
    rowKind: row === 0 ? "header" : row === 1 ? "delimiter" : "body",
    column,
    columnCount: table.alignments.length,
    bodyRowCount: table.rows.length - 2,
    canDeleteRow: row >= 2,
    canDeleteColumn: table.alignments.length > 2
  };
}

function parseTables(text: string): ParsedDocument | undefined {
  if (text.length > MAX_SOURCE_LENGTH || text.includes("\0") || /\r(?!\n)/.test(text)) return undefined;
  const lines = splitTextLines(text);
  const candidates = new Map<number, Array<{ prefixLength: number; logical: string }>>();
  // Observe the mature table rule at its source-map boundary, while list and
  // quote rules still expose their adjusted bMarks/tShift. Never infer a table
  // from this observation: only actual table_open/tr_open tokens authorize it.
  const tokens = tableParser.parse(
    blankFrontMatterLines(text),
    { tableEditCandidates: candidates }
  );
  const tables: ParsedTable[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token.type !== "table_open" || !token.map) continue;
    const [startLine, endLine] = token.map;
    let tokenEnd = index + 1;
    while (tokenEnd < tokens.length && tokens[tokenEnd]!.type !== "table_close") tokenEnd++;
    const mapped = candidates.get(startLine);
    if (tokenEnd === tokens.length || !mapped || endLine - startLine > mapped.length) continue;
    const rows: SourceRow[] = [];
    for (let row = startLine; row < endLine; row++) {
      const source = lines[row];
      const map = mapped[row - startLine];
      if (source && row < endLine - 1 && source.ending !== lines[startLine]!.ending) break;
      if (!source || !map || source.content.slice(map.prefixLength) !== map.logical) break;
      const cells = splitCells(map.logical);
      if (!cells) break;
      rows.push({ prefix: source.content.slice(0, map.prefixLength), cells });
    }
    if (rows.length !== endLine - startLine || rows.length < 2) continue;
    const columns = rows[0]!.cells.length;
    if (columns < 2 || columns > MAX_COLUMNS || rows.some(value => value.cells.length !== columns)) continue;
    const alignments = rows[1]!.cells.map(cell => alignment(cell.text));
    if (alignments.some(value => value === undefined)) continue;
    const table: ParsedTable = { startLine, endLine, tokenStart: index, tokenEnd, rows, alignments: alignments as string[] };
    if (!matchesTokens(tokens, table)) continue;
    tables.push(table);
  }
  return {
    tokens,
    tables,
    lineStarts: lines.map(line => line.start),
    length: text.length
  };
}

// GFM splits unescaped pipes even inside code spans. In particular, a pipe
// immediately after a backslash belongs to the cell (markdown-it table rule).
function splitCells(value: string): Cell[] | undefined {
  let start = value.search(/\S/);
  if (start < 0) return undefined;
  let end = value.trimEnd().length;
  if (value[start] === "|") start++;
  if (value[end - 1] === "|" && value[end - 2] !== "\\") end--;
  const cells: Cell[] = [];
  let cellStart = start;
  for (let index = start; index <= end; index++) {
    if (index === end || (value[index] === "|" && value[index - 1] !== "\\")) {
      if (cells.length >= MAX_COLUMNS) return undefined;
      cells.push({ text: value.slice(cellStart, index).trim(), start: cellStart, end: index });
      cellStart = index + 1;
    }
  }
  return cells;
}

function alignment(value: string): string | undefined {
  if (!/^:?-+:?$/.test(value)) return undefined;
  return value.startsWith(":") ? value.endsWith(":") ? "center" : "left" : value.endsWith(":") ? "right" : "";
}

function matchesTokens(tokens: readonly Token[], table: ParsedTable): boolean {
  const columns = table.rows[0]!.cells.length;
  let cells = 0, rows = 0;
  for (let i = table.tokenStart; i <= table.tokenEnd; i++) {
    const token = tokens[i]!;
    if (token.type === "tr_open") {
      const line = table.startLine + (rows ? rows + 1 : 0);
      if (token.map?.[0] !== line || token.map[1] !== line + 1) return false;
      rows++;
    } else if (token.type === "inline") {
      const row = Math.floor(cells / columns);
      const cell = table.rows[row ? row + 1 : 0]?.cells[cells % columns];
      if (!cell || token.content !== cell.text.replace(/\\\|/g, "|")) return false;
      cells++;
    }
  }
  return rows === table.rows.length - 1 && cells === rows * columns;
}

function sameRows(table: ParsedTable, rows: readonly (readonly string[])[]): boolean {
  return table.rows.length === rows.length && table.rows.every((row, index) =>
    row.cells.length === rows[index]!.length && row.cells.every((cell, column) =>
      index === 1 ? alignment(cell.text) === alignment(rows[index]![column]!) : cell.text === rows[index]![column]
    )
  );
}

function sameOutsideTable(before: ParsedDocument, oldTable: ParsedTable, after: ParsedDocument, newTable: ParsedTable): boolean {
  const fingerprint = (tokens: readonly Token[]): string => JSON.stringify(tokens.map(token => ({
    type: token.type, tag: token.tag, nesting: token.nesting, attrs: token.attrs,
    content: token.content, markup: token.markup, info: token.info, hidden: token.hidden,
    children: token.children ? fingerprint(token.children) : null
  })));
  return fingerprint(before.tokens.slice(0, oldTable.tokenStart)) === fingerprint(after.tokens.slice(0, newTable.tokenStart)) &&
    fingerprint(before.tokens.slice(oldTable.tokenEnd + 1)) === fingerprint(after.tokens.slice(newTable.tokenEnd + 1));
}

export function columnSummary(text: string, offset: number) {
  const parsed = parseTables(text);
  const hit = parsed && locateParsedSelection(parsed, { start: offset, end: offset });
  if (!hit) return;
  let count = 0, sum = 0, min = Infinity, max = -Infinity;
  for (let i = 2; i < hit.table.rows.length; i++) {
    const text = hit.table.rows[i]!.cells[hit.context.column]!.text;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) continue;
    const value = Number(text);
    if (!Number.isFinite(value)) continue;
    count++;
    sum += value;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (!count || !Number.isFinite(sum)) return;
  return { count, skipped: hit.table.rows.length - 2 - count, sum, mean: sum / count, min, max };
}
