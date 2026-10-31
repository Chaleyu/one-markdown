import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";

import { blankFrontMatterLines } from "../src/document/frontmatter";
import { applyReplacementEdits } from "../src/document/table-formatter";
import { getTableEditingContext, planTableEdit, type TableEditOperation } from "../src/document/table-editing";

const parser = new MarkdownIt({ html: true });
const fixture = "| A | B | C |\n| --- | :---: | ---: |\n| one | two | three |\n| four | five | six |";

function edit(text: string, needle: string, operation: TableEditOperation) {
  const offset = text.indexOf(needle);
  assert.ok(offset >= 0, needle);
  const result = planTableEdit(text, { start: offset, end: offset }, operation);
  if (!result.ok) assert.fail(result.message);
  const output = applyReplacementEdits(text, result.edits);
  assert.ok(getTableEditingContext(output, { start: result.cursorOffset, end: result.cursorOffset }));
  return { output, result };
}

function cells(text: string): string[][] {
  const rows: string[][] = [];
  let inTable = false;
  for (const token of parser.parse(blankFrontMatterLines(text), {})) {
    if (token.type === "table_open") inTable = true;
    if (token.type === "table_close") inTable = false;
    if (inTable && token.type === "tr_open") rows.push([]);
    if (inTable && token.type === "inline") rows.at(-1)!.push(token.content);
  }
  return rows;
}

test("inserts body rows before and after the active row, including from the header", () => {
  assert.deepEqual(cells(edit(fixture, "two", { kind: "insert-row", side: "before" }).output), [
    ["A", "B", "C"], ["", "", ""], ["one", "two", "three"], ["four", "five", "six"]
  ]);
  assert.deepEqual(cells(edit(fixture, "two", { kind: "insert-row", side: "after" }).output), [
    ["A", "B", "C"], ["one", "two", "three"], ["", "", ""], ["four", "five", "six"]
  ]);
  assert.deepEqual(cells(edit(fixture, "B", { kind: "insert-row", side: "before" }).output)[1], ["", "", ""]);
  const headerOnly = "A | B\n--- | ---";
  assert.deepEqual(cells(edit(headerOnly, "A", { kind: "insert-row", side: "after" }).output), [["A", "B"], ["", ""]]);
});

test("deletes only the selected body row and safely permits a header-only table", () => {
  const { output } = edit(fixture, "two", { kind: "delete-row" });
  assert.deepEqual(cells(output), [["A", "B", "C"], ["four", "five", "six"]]);
  const empty = edit(output, "five", { kind: "delete-row" }).output;
  assert.deepEqual(cells(empty), [["A", "B", "C"]]);
  for (const offset of [fixture.indexOf("A"), fixture.indexOf("---")]) {
    assert.equal(planTableEdit(fixture, { start: offset, end: offset }, { kind: "delete-row" }).ok, false);
  }
});

test("inserts and deletes the same column across header, delimiter and every body row", () => {
  const left = edit(fixture, "two", { kind: "insert-column", side: "before" }).output;
  assert.deepEqual(cells(left), [["A", "", "B", "C"], ["one", "", "two", "three"], ["four", "", "five", "six"]]);
  const right = edit(fixture, "two", { kind: "insert-column", side: "after" }).output;
  assert.deepEqual(cells(right), [["A", "B", "", "C"], ["one", "two", "", "three"], ["four", "five", "", "six"]]);
  assert.deepEqual(cells(edit(fixture, "two", { kind: "delete-column" }).output), [["A", "C"], ["one", "three"], ["four", "six"]]);
  const two = "| A | B |\n| --- | --- |\n| x | y |";
  assert.equal(planTableEdit(two, { start: 2, end: 2 }, { kind: "delete-column" }).ok, false);
});

test("sets left, center and right alignment with unchanged rendered cell content", () => {
  for (const alignment of ["left", "center", "right"] as const) {
    const { output } = edit(fixture, "two", { kind: "align-column", alignment });
    assert.deepEqual(cells(output), cells(fixture));
    const html = parser.render(output);
    assert.ok(html.includes(`style="text-align:${alignment}"`));
    const expected = [null, `text-align:${alignment}`, "text-align:right"];
    const tokens = parser.parse(output, {});
    assert.deepEqual(tokens.filter(token => token.type === "th_open").map(token => token.attrGet("style")), expected);
    assert.deepEqual(tokens.filter(token => token.type === "td_open").map(token => token.attrGet("style")), [...expected, ...expected]);
    const second = edit(output, "two", { kind: "align-column", alignment });
    assert.equal(second.result.edits.length, 0);
  }
});

test("preserves escaped pipes, backticks, CJK, links, emphasis and CRLF", () => {
  const table = [
    "| 中文 | Code | Last |",
    "| --- | --- | --- |",
    "| a \\| b | `x\\|y` | **bold** [link](https://example.com) |",
    "| emoji😀 | `` `tick` `` | tail |"
  ].join("\r\n");
  const source = "BEFORE\r\n\r\n" + table + "\r\n\r\nAFTER\r\n";
  const { output, result } = edit(source, "x\\|y", { kind: "insert-column", side: "after" });
  assert.deepEqual(cells(output).map(row => [row[0], row[1], row[3]]), cells(source));
  assert.match(output, /a \\\| b/);
  assert.match(output, /`x\\\|y`/);
  assert.match(output, /`` `tick` ``/);
  assert.match(parser.render(output), /<code>x\|y<\/code>/);
  assert.match(parser.render(output), /<strong>bold<\/strong>/);
  assert.equal(/(^|[^\r])\n/.test(output), false);
  assert.ok(output.startsWith("BEFORE\r\n\r\n"));
  assert.ok(output.endsWith("\r\n\r\nAFTER\r\n"));
  assert.ok(result.edits.every(value => value.start >= source.indexOf(table) && value.end <= source.indexOf(table) + table.length));
});

test("preserves quote and list nesting while reusing the continuation prefix for inserted rows", () => {
  for (const [first, continuation, wrapper] of [
    ["> ", "> ", "blockquote"],
    ["- ", "  ", "ul"],
    ["3. ", "   ", "ol"],
    ["> - ", ">   ", "blockquote"],
    ["> > ", "> > ", "blockquote"]
  ]) {
    const table = fixture.split("\n").map((line, index) => (index === 0 ? first : continuation) + line).join("\r\n");
    const source = table + "\r\n\r\nAFTER\r\n";
    const { output } = edit(source, "two", { kind: "insert-row", side: "after" });
    const html = parser.render(output);
    assert.match(html, new RegExp(`<${wrapper}(?:>| )`));
    assert.equal((html.match(/<table>/g) ?? []).length, 1);
    assert.equal((html.match(/<li>/g) ?? []).length, wrapper === "ul" || wrapper === "ol" || first === "> - " ? 1 : 0);
    assert.deepEqual(cells(output), [["A", "B", "C"], ["one", "two", "three"], ["", "", ""], ["four", "five", "six"]]);
    assert.ok(output.endsWith("\r\n\r\nAFTER\r\n"));
    assert.deepEqual(cells(edit(source, "two", { kind: "delete-column" }).output), [["A", "C"], ["one", "three"], ["four", "six"]]);
    assert.deepEqual(cells(edit(source, "two", { kind: "delete-row" }).output), [["A", "B", "C"], ["four", "five", "six"]]);
  }
});

test("uses token maps after frontmatter and never edits table-looking literal contexts", () => {
  const source = "\uFEFF---\r\ntitle: metadata\r\n---\r\n\r\n" + fixture.replace(/\n/g, "\r\n");
  const offset = source.indexOf("two");
  assert.equal(getTableEditingContext(source, { start: offset, end: offset })?.startLine, 4);
  assert.ok(edit(source, "two", { kind: "delete-row" }).output.startsWith(source.slice(0, source.indexOf("| A"))));
  for (const text of [
    "ordinary | pipe text",
    "```md\n" + fixture + "\n```",
    fixture.split("\n").map(line => "    " + line).join("\n"),
    "<pre>\n" + fixture + "\n</pre>",
    "<!--\n" + fixture + "\n-->",
    "---\n" + fixture + "\n---\n\nBody"
  ]) {
    const at = Math.max(0, text.indexOf("two"));
    assert.equal(getTableEditingContext(text, { start: at, end: at }), undefined, text);
    assert.equal(planTableEdit(text, { start: at, end: at }, { kind: "delete-column" }).ok, false);
  }
});

test("rejects ambiguous shapes, cross-cell selections and excessive input without losing data", () => {
  for (const table of [
    "| A | B |\n| --- | --- |\n| a | b | ignored |",
    "| A | B |\n| --- | --- |\n| only |",
    "| A | B | C |\n| --- | --- | --- |\n| `a|b` | c |",
    "| A | B |\r\n| --- | --- |\n| x | y |",
    "| Single |\n| --- |\n| x |"
  ]) {
    const at = table.indexOf("A") >= 0 ? table.indexOf("A") : 2;
    const result = planTableEdit(table, { start: at, end: at }, { kind: "insert-column", side: "after" });
    assert.equal(result.ok, false, table);
  }
  assert.equal(planTableEdit(fixture, { start: fixture.indexOf("one"), end: fixture.indexOf("three") }, { kind: "delete-row" }).ok, false);
  assert.equal(getTableEditingContext(fixture, { start: -1, end: 2 }), undefined);
  assert.equal(getTableEditingContext(fixture, { start: 0.5, end: 1 }), undefined);
  assert.equal(getTableEditingContext(" ".repeat(2 * 1024 * 1024 + 1), { start: 0, end: 0 }), undefined);
});

test("refuses expansion beyond the table bounds before constructing larger output", () => {
  const wide = "| " + Array.from({ length: 64 }, (_, index) => `H${index}`).join(" | ") + " |\n" +
    "| " + Array.from({ length: 64 }, () => "---").join(" | ") + " |";
  const selection = { start: 2, end: 2 };
  assert.ok(getTableEditingContext(wide, selection));
  assert.equal(planTableEdit(wide, selection, { kind: "insert-column", side: "after" }).ok, false);
  const tall = ["| A | B |", "| --- | --- |", ...Array.from({ length: 998 }, () => "| x | y |")].join("\n");
  assert.ok(getTableEditingContext(tall, selection));
  assert.equal(planTableEdit(tall, selection, { kind: "insert-row", side: "after" }).ok, false);
});

test("keeps following headings, quotes, other tables and non-table source byte-for-byte", () => {
  const before = "BEFORE\n\n";
  const after = "\n# Heading | keep\n\n> Quoted | keep\n\n" + fixture + "\n\nEND";
  const source = before + fixture + after;
  const { output, result } = edit(source, "two", { kind: "delete-column" });
  assert.ok(output.startsWith(before));
  assert.ok(output.endsWith(after));
  assert.equal(result.edits.length, 1);
  assert.ok(result.edits[0]!.start >= before.length);
  assert.ok(result.edits[0]!.end <= before.length + fixture.length);
  assert.match(parser.render(output), /<h1>Heading \| keep<\/h1>/);
});
