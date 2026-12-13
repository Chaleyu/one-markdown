import assert from "node:assert/strict";
import test from "node:test";
import { copySpreadsheet, spreadsheetTable, tableInsertion } from "../src/document/spreadsheet";

test("round trips spreadsheet values including literal markup, quotes and embedded line breaks", () => {
  const csv = '姓名,description,notes\r\n张三,"a,b ""quoted""","line 1\nline 2"\r\n A ,x|y,<br> & *literal* `code` [link](x) \\';
  const table = spreadsheetTable("\uFEFF" + csv + "\r\n", ",", "\r\n");
  assert.equal(copySpreadsheet(table, 1, ","), csv);
  assert.match(table, /x\\\|y/);
  assert.doesNotMatch(table, /(?<!\r)\n/);
});

test("TSV paste creates one separated block and preserves surrounding bytes", () => {
  const text = "title\r\na\tb\r\n1\t2\r\nend";
  const start = text.indexOf("a");
  const end = text.indexOf("end");
  const edit = tableInsertion(text, start, end, text.slice(start, end), "\t");
  const result = text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
  assert.equal(result, "title\r\n\r\n| a | b |\r\n| --- | --- |\r\n| 1 | 2 |\r\n\r\nend");
  assert.equal(copySpreadsheet(result, 4, "\t"), "a\tb\r\n1\t2");
});

test("neutralizes formula prefixes while keeping negative numeric values", () => {
  const table = spreadsheetTable("a,b,c,d,e\n=2+2,+test,-3,@sum,-cmd", ",");
  assert.equal(copySpreadsheet(table, 0, ","), "a,b,c,d,e\r\n'=2+2,'+test,-3,'@sum,'-cmd");
});

test("rejects partial selections, malformed rows, front matter and literal fences", () => {
  assert.throws(() => spreadsheetTable('a,"b', ","), /Unclosed/);
  assert.throws(() => spreadsheetTable("a,b\n1", ","), /column count/);
  assert.throws(() => tableInsertion("a,b", 1, 3, "a,b", ","), /complete/);
  assert.throws(() => tableInsertion("---\n\n---", 4, 4, "a,b", ","), /complete/);
  assert.throws(() => tableInsertion("```\n\n```", 4, 4, "a,b", ","), /literal/);
  assert.throws(() => copySpreadsheet("```\na|b\n---|---\n```", 1, "\t"), /top-level/);
});

test("preserves Unicode padding, internal spaces and literal characters in cells", () => {
  const csv = "name,value\r\n\u3000中文\u00a0,alpha" + " ".repeat(40000) + "omega";
  assert.equal(copySpreadsheet(spreadsheetTable(csv, ","), 1, ","), csv);
});

test("rejects invalid selection offsets without expanding them into a whole line", () => {
  for (const [start, end] of [[-1, 0], [4, 3], [0, 20], [1.5, 2], [NaN, 0]] as const)
    assert.throws(() => tableInsertion("    ", start, end, "x,y", ","), /selection/i);
});

test("keeps the escaped table budget inclusive of delimiters and CRLF", () => {
  assert.throws(() => spreadsheetTable("a,b\n" + "&".repeat(220000) + ",x", ",", "\r\n"), /1 Mi/);
});

test("avoids formula evaluation for fullwidth prefixes without changing ordinary text", () => {
  const table = spreadsheetTable("a,b,c,d\n＝1,＋x,＠x,中文", ",");
  assert.equal(copySpreadsheet(table, 1, ","), "a,b,c,d\r\n'＝1,'＋x,'＠x,中文");
});

test("handles blank final lines with and without a terminating newline", () => {
  for (const source of ["title\r\n", "title\r\n  "]) {
    const edit = tableInsertion(source, source.length, source.length, 'x,"a\tb"', ",");
    assert.equal(edit.start, 7);
    assert.equal(edit.end, source.length);
    assert.match(edit.newText, /a&#9;b/);
  }
});
