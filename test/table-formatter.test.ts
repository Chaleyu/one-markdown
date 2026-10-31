import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";

import {
  displayWidth,
  formatMarkdownTables
} from "../src/document/table-formatter";

test("formats only GFM table blocks with escaped pipes, code spans, and CJK widths", () => {
  const source = [
    "# Before",
    "",
    "| 信号 | value |",
    "| --- | ---: |",
    "| clk | `a\\|b` |",
    "| 中文 | x \\| y |",
    "",
    "Paragraph after.",
    ""
  ].join("\n");

  const result = formatMarkdownTables(source);

  assert.equal(result.tableCount, 1);
  assert.equal(result.changedTableCount, 1);
  assert.ok(result.edits.length > 0);
  assert.equal(
    result.text,
    [
      "# Before",
      "",
      "| 信号 |  value |",
      "| ---- | -----: |",
      "| clk  | `a\\|b` |",
      "| 中文 | x \\| y |",
      "",
      "Paragraph after.",
      ""
    ].join("\n")
  );
  assert.ok(result.text.startsWith(source.slice(0, source.indexOf("|"))));
  assert.ok(result.text.endsWith(source.slice(source.indexOf("Paragraph after."))));
});

test("is idempotent and leaves tables inside fenced code unchanged", () => {
  const source = [
    "```text",
    "| untouched | table |",
    "| --- | --- |",
    "| a | b |",
    "```",
    "",
    "Name | Value",
    "--- | ---",
    "A | 1",
    ""
  ].join("\n");

  const first = formatMarkdownTables(source);
  const second = formatMarkdownTables(first.text);

  assert.equal(first.changedTableCount, 1);
  assert.equal(second.changedTableCount, 0);
  assert.equal(second.text, first.text);
  assert.match(first.text, /\| untouched \| table \|/);
  assert.match(first.text, /^Name \| Value$/m);
  assert.match(first.text, /^A    \| 1$/m);
});

test("preserves CRLF line endings while replacing table line ranges", () => {
  const source = [
    "# Start",
    "",
    "A | B",
    "--- | ---",
    "one | two",
    "",
    "End"
  ].join("\r\n");

  const result = formatMarkdownTables(source);

  assert.equal(result.changedTableCount, 1);
  assert.equal(result.text.includes("\r\n"), true);
  assert.equal(/(^|[^\r])\n/.test(result.text), false);
  assert.equal(result.text.endsWith("\r\nEnd"), true);
});

test("handles multiple tables and skips malformed column shapes", () => {
  const source = [
    "| A | B |",
    "| --- | --- |",
    "| one | two |",
    "",
    "Malformed:",
    "",
    "| C | D |",
    "| --- | --- |",
    "| three | four | five |",
    "",
    "| Long | X |",
    "| :---: | --- |",
    "| a | 1 |",
    ""
  ].join("\n");

  const result = formatMarkdownTables(source);

  assert.equal(result.tableCount, 2);
  assert.equal(result.changedTableCount, 2);
  assert.equal(result.skippedTableCount, 1);
  assert.match(result.text, /\| three \| four \| five \|/);
});

test("measures CJK and emoji content as display columns", () => {
  assert.equal(displayWidth("中文"), 4);
  assert.equal(displayWidth("abc"), 3);
  assert.ok(displayWidth("😀") >= 2);
});

test("does not absorb a following ATX heading containing a pipe", () => {
  const source = [
    "| A | B |",
    "| --- | --- |",
    "| x | y |",
    "# Important | Notes",
    ""
  ].join("\n");

  const result = formatMarkdownTables(source);
  const rendered = new MarkdownIt().render(result.text);

  assert.match(result.text, /^# Important \| Notes$/m);
  assert.doesNotMatch(result.text, /^\| # Important/m);
  assert.match(rendered, /<h1>Important \| Notes<\/h1>/);
});

test("does not absorb a following blockquote containing a pipe", () => {
  const source = [
    "| A | B |",
    "| --- | --- |",
    "| x | y |",
    "> quoted | content",
    ""
  ].join("\n");

  const result = formatMarkdownTables(source);
  const rendered = new MarkdownIt().render(result.text);

  assert.match(result.text, /^> quoted \| content$/m);
  assert.doesNotMatch(result.text, /^\| > quoted/m);
  assert.match(rendered, /<blockquote>/);
});

test("does not reinterpret pipe-shaped text inside an HTML pre block", () => {
  const source = [
    "<pre>",
    "| A | B |",
    "| --- | --- |",
    "| x | y |",
    "</pre>",
    ""
  ].join("\n");

  const result = formatMarkdownTables(source);

  assert.equal(result.tableCount, 0);
  assert.equal(result.edits.length, 0);
  assert.equal(result.text, source);
});
