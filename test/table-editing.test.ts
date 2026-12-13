import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";

import { blankFrontMatterLines } from "../src/document/frontmatter";
import { applyReplacementEdits } from "../src/document/table-formatter";
import {
  getTableEditingContext,
  planTableEdit,
  TableEditingContextCache,
  type TableEditOperation
} from "../src/document/table-editing";

const parser = new MarkdownIt({ html: true });
const fixture = "| A | B | C |\n| --- | :---: | ---: |\n| one | two | three |\n| four | five | six |";

function edit(text: string, needle: string, operation: TableEditOperation) {
  const offset = text.indexOf(needle);
  assert.ok(offset >= 0, needle);
  const result = planTableEdit(text, { start: offset, end: offset }, operation);
  if (!result.ok) assert.fail(result.message);
  const output = applyReplacementEdits(text, result.edits);
  assert.deepEqual(
    getTableEditingContext(output, {
      start: result.cursorOffset,
      end: result.cursorOffset
    }),
    result.context
  );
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
  const tall = ["| A | B |", "| --- | --- |", ...Array.from({ length: 3998 }, () => "| x | y |")].join("\n");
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

test("reuses one bounded context index per document version and invalidates safely", () => {
  const cache = new TableEditingContextCache(2);
  const offset = fixture.indexOf("two");
  const selection = { start: offset, end: offset };
  let sourceReads = 0;

  const first = cache.getContext(
    "file:///cache.md",
    1,
    selection,
    () => {
      sourceReads += 1;
      return fixture;
    }
  );
  const second = cache.getContext(
    "file:///cache.md",
    1,
    { start: offset + 1, end: offset + 1 },
    () => {
      sourceReads += 1;
      return fixture;
    }
  );

  assert.equal(first?.column, 1);
  assert.equal(second?.column, 1);
  assert.equal(sourceReads, 1);
  assert.equal(cache.parseCount, 1);
  assert.equal(cache.size, 1);

  const changed = fixture.replace("two", "changed");
  const changedContext = cache.getContext(
    "file:///cache.md",
    2,
    { start: changed.indexOf("changed"), end: changed.indexOf("changed") + 1 },
    () => {
      sourceReads += 1;
      return changed;
    }
  );
  assert.equal(changedContext?.row, 2);
  assert.equal(sourceReads, 2);
  assert.equal(cache.parseCount, 2);

  cache.getContext("file:///other.md", 1, selection, () => fixture);
  cache.getContext("file:///third.md", 1, selection, () => fixture);
  assert.equal(cache.size, 2);
  assert.equal(cache.parseCount, 4);
  cache.delete("file:///third.md");
  assert.equal(cache.size, 1);
  cache.clear();
  assert.equal(cache.size, 0);
});

test("updates a cached table from one bounded local edit without a full reparse", () => {
  const cache = new TableEditingContextCache(2);
  const offset = fixture.indexOf("two");
  cache.getContext(
    "file:///incremental.md",
    1,
    { start: offset, end: offset },
    () => fixture
  );
  const changed = `${fixture.slice(0, offset + 1)}x${fixture.slice(offset + 1)}`;
  const line = fixture.slice(0, offset).split("\n").length - 1;
  let sourceReads = 0;

  assert.equal(cache.applyChange(
    "file:///incremental.md",
    2,
    {
      startLine: line,
      endLine: line,
      rangeLength: 0,
      text: "x"
    },
    () => {
      sourceReads += 1;
      return changed;
    }
  ), true);
  const context = cache.getContext(
    "file:///incremental.md",
    2,
    { start: offset + 2, end: offset + 2 },
    () => {
      throw new Error("incremental context must not reread source");
    }
  );

  assert.equal(context?.column, 1);
  assert.equal(sourceReads, 1);
  assert.equal(cache.parseCount, 1);
  assert.equal(cache.incrementalCount, 1);
  assert.equal(cache.applyChange(
    "file:///incremental.md",
    3,
    {
      startLine: line,
      endLine: line,
      rangeLength: 0,
      text: "\n"
    },
    () => {
      throw new Error("line-breaking edits must request a full reparse");
    }
  ), false);
  assert.equal(cache.applyChange(
    "file:///incremental.md",
    4,
    {
      startLine: line,
      endLine: line,
      rangeLength: 0,
      text: "x"
    },
    () => {
      throw new Error("non-contiguous versions must request a full reparse");
    }
  ), false);
});

test("stable numeric column sort preserves raw rows, header, alignment and cursor identity", () => {
  const header = "| Name | n |\r\n|:---|---:|\r\n";
  const body = ["|a| 10 |", "|b | -2.5 |", "| c |10.0|", "| d | |"];
  const { output, result } = edit(header + body.join("\r\n"), "10 ", { kind: "sort", direction: "ascending" });
  assert.equal(output, header + [body[1], body[0], body[2], body[3]].join("\r\n"));
  assert.equal(result.context.row, 3);
  const descending = edit(output, " n ", { kind: "sort", direction: "descending" });
  assert.equal(descending.output, header + [body[0], body[2], body[1], body[3]].join("\r\n"));
});

test("natural sort keeps escaped pipes and ignores surrounding source", () => {
  const source = "# T\n\n|id|value|\n|---|---|\n|file10|a\\|b|\n|file2|c|\n\nend";
  const sort = { kind: "sort", direction: "ascending" } as const;
  const { output } = edit(source, "file10", sort);
  assert.equal(output, source.replace("|file10|a\\|b|\n|file2|c|", "|file2|c|\n|file10|a\\|b|"));
  assert.deepEqual(edit(output, "file2", sort).result.edits, []);
});

test("sorting refuses fenced table examples", () => {
  const text = "~~~\n" + fixture + "\n~~~";
  const start = text.indexOf("one");
  assert.equal(planTableEdit(text, { start, end: start }, { kind: "sort", direction: "ascending" }).ok, false);
});

import { columnSummary } from "../src/document/table-editing";

test("transpose, numbering and decimal statistics preserve row identity", () => {
  const source = "|Key|N|\n|---|---|\n|a|3|\n|b|-1.5|\n|c|n/a|";
  assert.deepEqual(columnSummary(source, source.indexOf("N")), {count:2, skipped:1, sum:1.5, mean:0.75, min:-1.5, max:3});
  assert.match(edit(source, "a", {kind:"transpose"}).output, /Key\s*\|\s*a\s*\|\s*b\s*\|\s*c/);
  assert.match(edit(source, "Key", {kind:"number-rows"}).output, /3\s*\|\s*c/);
});

test("compound sort, fill and cell edits preserve rows and reject structural pipes", () => {
  const src = "|Group|N|\r\n|---|---|\r\n|B|1|\r\n|A|2|\r\n|A|10|\r\n|A||";
  const sorted = edit(src, "Group", {kind:"sort-keys",keys:[1,-2]}).output;
  assert.ok(sorted.endsWith("|A|10|\r\n|A|2|\r\n|A||\r\n|B|1|"));
  const filled = edit(sorted, "10", {kind:"fill",value:"7"}).output;
  assert.ok(cells(filled).some(row => row[1] === "7"));
  assert.equal(cells(edit(filled, "Group", {kind:"cell",value:"Category"}).output)[0]![0], "Category");
  for (const op of [{kind:"cell",value:"a|b"}, {kind:"sort-keys",keys:[1,-1]}] as const) {
    assert.equal(planTableEdit(src,{start:2,end:2},op).ok,false);
  }
});

import { tableGrid } from "../src/document/table-editing";
test("grid swaps alignments with columns and protects adjacent prose",()=>{
  const text=fixture+"\n\nKeep";
  const rows=tableGrid(text,2)!;
  const values=rows.map(row=>row.reverse());
  const out=edit(text,"one",{kind:"grid",values,order:[2,1,0]}).output;
  assert.deepEqual(tableGrid(out,2),values);
  assert.match(out.split("\n")[1]!,/-+:\s*\|\s*:-+:/);
  assert.ok(out.endsWith("\n\nKeep"));
  values[0]![0]="a|b";
  assert.equal(planTableEdit(text,{start:2,end:2},{kind:"grid",values,order:[0,1,2]}).ok,false);
});

test("grid transpose accepts only matching dimensions and preserves trailing text",()=>{
  const text="| a | b |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n\nafter";
  const values=[["a","1","3"],["b","2","4"]];
  const result=edit(text,"1",{kind:"grid",values,order:[-1,-1,-1]}).output;
  assert.deepEqual(tableGrid(result,2),values);
  assert.ok(result.endsWith("\n\nafter"));
});

test("grid bulk resize validates column identities and round trips",()=>{
  const values=[["a","new","c"],["1","","3"]];
  const output=edit(fixture,"one",{kind:"grid",order:[0,-1,2],values}).output;
  assert.deepEqual(tableGrid(output,2),values);
  assert.equal(planTableEdit(fixture,{start:2,end:2},{kind:"grid",order:[0,0,2],values}).ok,false);
});

test("incremental edits keep later CRLF tables aligned across growth, shrink and replacement", () => {
  const cache = new TableEditingContextCache();
  const key = "file:///two-tables.md";
  let source = [fixture, "", fixture.replace("two", "last")].join("\n").replaceAll("\n", "\r\n");
  let version = 1;
  const cursor = (at: number) => ({ start: at, end: at });
  cache.getContext(key, version, cursor(source.indexOf("two")), () => source);
  for (const [before, after] of [["two", "longer😀"], ["longer😀", "短"], ["短", "中"], ["last", "end"]] as const) {
    const offset = source.indexOf(before);
    const line = source.slice(0, offset).split("\n").length - 1;
    source = source.replace(before, after);
    assert.equal(cache.applyChange(key, ++version, {
      startLine: line, endLine: line, rangeLength: before.length, text: after
    }, () => source), true);
    for (const at of [source.indexOf(after), source.lastIndexOf("three")]) {
      const selection = cursor(at);
      const context = cache.getContext(key, version, selection, () => assert.fail("unexpected source read"));
      assert.ok(context);
      assert.deepEqual(context, getTableEditingContext(source, selection));
    }
  }
  assert.equal(cache.parseCount, 1);
  assert.equal(cache.incrementalCount, 4);
});

test("column summary handles signed decimals, invalids and out-of-range numbers", () => {
  const text = "| a | b |\n|---|---|\n| -2.5 | x |\n| .5 | y |\n| ? | z |\n| " + "9".repeat(400) + " | w |";
  assert.deepEqual(columnSummary(text, 2), { count: 2, skipped: 2, sum: -2, mean: -1, min: -2.5, max: .5 });
});
