import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { numberedEquations, numberEquations, equationReference, referenceAt } from "../src/document/equations";
import { applyReplacementEdits } from "../src/document/table-formatter";
import { standaloneHtml } from "../src/export/html";
import { renderDiagram } from "../src/renderers/diagram-renderer";
import { markdownToPdf } from "../src/export";
import { createTypstRuntime } from "../src/typst";

function number(source: string) {
  return applyReplacementEdits(source, numberEquations(source));
}

test("numbers top-level displays while preserving TeX, code, front matter, manual tags and CRLF", () => {
  const source = [
    "---", "$$ignore$$", "---", "", "```latex", "$$example$$", "```", "",
    "> $$quote$$", "", "Prose", "$$x + y$$", "", "$$", "z  =  1", "$$",
    "", "$$a\\tag{A}$$"
  ].join("\r\n");
  const output = number(source);
  assert.deepEqual(numberedEquations(output).map(item => item.preview), ["x + y", "z  =  1"]);
  assert.match(output, /\$\$\r\nz  =  1\r\n\$\$/);
  assert.ok(output.endsWith("$$a\\tag{A}$$"));
  assert.doesNotMatch(output, /(?<!\r)\n/);
  assert.equal(number(output), output);
});

test("stable anchors follow reordered displays and refresh only managed labels", () => {
  const a = number("$$a$$");
  const item = numberedEquations(a)[0]!;
  const ref = equationReference(item);
  assert.equal(referenceAt("See ", 4, item), ref);
  assert.throws(() => referenceAt("`code`", 2, item), /prose/);
  const source = "$$b$$\n\n" + a + "\n\nSee " + ref + " and `" + ref + "` and [manual](#eq-1).";
  const result = number(source);
  assert.deepEqual(numberedEquations(result).map(item => item.id), ["eq-2", "eq-1"]);
  assert.ok(result.endsWith("See [(2)](#eq-1) and `[(1)](#eq-1)` and [manual](#eq-1)."));
  assert.equal(number(result), result);
  assert.throws(() => number(a + "\n\n" + a), /Duplicate/);
});

test("HTML and real PDF preserve equation targets and references", async () => {
  const source = number("$$x + y$$") + "\n\nSee [(1)](#eq-1).";
  const html = await standaloneHtml({ source, root: process.cwd(), file: path.resolve("example.md") }, renderDiagram);
  assert.match(html, /id="eq-1"/);
  assert.match(html, /href="#eq-1"/);
  const typst = createTypstRuntime({ readAsset: file => readFile(file) });
  try {
    const result = await markdownToPdf({
      source: { markdown: source, documentUri: "file:///example.md" },
      resources: { async readImage() { throw Error("Unexpected resource"); } }, typst
    });
    assert.ok(result.pdf.length > 1000);
    assert.match(result.typstSource, /#link\(<eq-1>\)/);
  } finally {
    typst.dispose();
  }
});

test("renumbers dense equation references without changing literal examples", () => {
  const sample = "[(1)](#eq-1)";
  const before = "$$new$$\n\n" + number("$$x$$") + "\n\n" + (sample + " ").repeat(250) + "`" + sample + "`";
  const after = number(before);
  assert.ok(after.endsWith("[(2)](#eq-1) ".repeat(250) + "`" + sample + "`"));
});

import { equationReview } from "../src/document/equations";

test("equation review finds duplicate, stale, unnumbered and missing references", () => {
  const source = ['<a id="eq-1"></a> **(1)**', "$$x$$", '<a id="eq-2"></a> **(1)**',
    "$$y$$", "$$z$$", "[(3)](#eq-1) [(9)](#eq-9)", "~~~", "$$code$$", "~~~"].join("\n\n");
  assert.deepEqual(equationReview(source).map(x => x.kind), ["formula","duplicate","unnumbered","stale","missing"]);
  assert.deepEqual(equationReview(number("$$a$$\n\n$$b$$")).map(x=>x.kind), ["formula","formula"]);
});

test("reference insertion rejects stale offsets and split emoji", () => {
  const item = numberedEquations(number("$$x$$"))[0]!;
  for (const pos of [-1, 1, 3, NaN, 0.5]) assert.throws(() => referenceAt("😀", pos, item), RangeError);
  assert.equal(referenceAt("😀", 2, item), "[(1)](#eq-1)");
});

import { formulaAt } from "../src/document/equations";
test("inline formula positions stay precise across CRLF and repeated expressions", () => {
  const text = "first $a$\r\n😀 $a$ then $a$";
  const start = text.lastIndexOf("$a$");
  assert.deepEqual(formulaAt(text, start + 1), { start, end: start + 3 });
  assert.equal(formulaAt(text, start + 3), undefined);
});

test("review handles a missing reference without any local display blocks", () => {
  assert.deepEqual(equationReview("[(4)](#eq-4)"), [{ line: 0, text: "#eq-4", kind: "missing" }]);
  assert.deepEqual(numberEquations("only $x$"), []);
});
