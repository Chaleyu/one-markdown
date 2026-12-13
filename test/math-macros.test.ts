import assert from "node:assert/strict";
import test from "node:test";

import {
  MarkdownExportError,
  markdownToPdf,
  normalizeMathMacros,
  renderMarkdownMathSvg
} from "../src/export";

test("normalizes built-in math macro settings for MathJax", () => {
  assert.deepEqual(normalizeMathMacros(undefined), {});
  assert.deepEqual(normalizeMathMacros(null), {});
  assert.deepEqual(
    normalizeMathMacros({ "\\RR": "\\mathbb{R} \\\\RR" }),
    { RR: "\\mathbb{R} \\\\RR" }
  );
  assert.deepEqual(
    normalizeMathMacros({
      "\\RR": "\\mathbb{R}",
      "\\vect": "\\mathbf{#1}",
      norm: "\\lVert#1\\rVert"
    }),
    {
      RR: "\\mathbb{R}",
      vect: ["\\mathbf{#1}", 1],
      norm: ["\\lVert#1\\rVert", 1]
    }
  );
});

test("counts macro arguments up to #9 and ignores escaped hashes", () => {
  assert.deepEqual(
    normalizeMathMacros({
      "\\pair": "#2 + #1",
      "\\textHash": "\\text{\\#1}",
      "\\lineBreak": "\\\\#1",
      "\\ten": "#10"
    }),
    {
      pair: ["#2 + #1", 2],
      textHash: "\\text{\\#1}",
      lineBreak: ["\\\\#1", 1],
      ten: ["#10", 1]
    }
  );
});

test("renders configured macros with and without arguments", async () => {
  const macros = normalizeMathMacros({
    "\\RR": "\\mathbb{R}"
  });
  assert.deepEqual(macros, { RR: "\\mathbb{R}" });
  const svg = await renderMarkdownMathSvg(
    String.raw`\RR + \vect{x}`,
    {
      display: false,
      macros: {
        "\\RR": String.raw`\mathbb{R}`,
        "\\vect": String.raw`\mathbf{#1}`
      }
    }
  );
  assert.match(svg, /<svg\b/);
});

test("rejects malformed macro settings with a typed error", () => {
  const cases: Array<{ readonly value: unknown; readonly pattern: RegExp }> = [
    { value: [], pattern: /must be an object/ },
    { value: "\\RR", pattern: /must be an object/ },
    { value: { "\\RR": 1 }, pattern: /must have a string expansion/ },
    { value: { "\\RR": "  " }, pattern: /non-empty expansion/ },
    {
      value: { "\\RR": `\\mathbb{R}${"\u0000"}` },
      pattern: /control character/
    },
    { value: { "\\1": "x" }, pattern: /only ASCII letters/ },
    { value: { "\\R-R": "x" }, pattern: /only ASCII letters/ },
    { value: { "\\R": "x", R: "y" }, pattern: /both define \\R/ },
    { value: { "\\R": "#0" }, pattern: /#1 through #9/ },
    { value: { "\\R": "#" }, pattern: /#1 through #9/ },
    { value: { "\\R": "\\R" }, pattern: /cycle: \\R -> \\R/ },
    {
      value: { "\\A": "\\B", "\\B": "\\A" },
      pattern: /cycle: \\A -> \\B -> \\A/
    }
  ];
  for (const { value, pattern } of cases) {
    assert.throws(
      () => normalizeMathMacros(value),
      error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "invalid-math-macros");
        assert.match(error.message, pattern);
        return true;
      }
    );
  }
});

test("bounds macro count, expansion length, and unlimited argument references", () => {
  const tooMany = Object.fromEntries(
    Array.from({ length: 257 }, (_, index) => [`\\M${index}`, "x"])
  );
  assert.throws(
    () => normalizeMathMacros(tooMany),
    error => error instanceof MarkdownExportError &&
      /at most 256 are supported/.test(error.message)
  );
  assert.throws(
    () => normalizeMathMacros({ "\\R": "x".repeat(2_001) }),
    error => error instanceof MarkdownExportError &&
      /at most 2,000 characters/.test(error.message)
  );
});

test("rejects invalid settings before PDF compilation", async () => {
  let compileCalls = 0;
  const typst = {
    compilePdf: async () => {
      compileCalls++;
      return {
        data: new TextEncoder().encode("%PDF-macro"),
        diagnostics: []
      };
    }
  } as unknown as Parameters<typeof markdownToPdf>[0]["typst"];
  await assert.rejects(
    markdownToPdf({
      source: {
        markdown: "Inline $x$.",
        documentUri: "file:///workspace/macros.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      mathMacros: { "\\Loop": "\\Loop" }
    }),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "invalid-math-macros");
      assert.match(error.message, /cycle/);
      return true;
    }
  );
  assert.equal(compileCalls, 0);
});

test("leaves undefined commands failing when no macro is configured", async () => {
  await assert.rejects(
    renderMarkdownMathSvg(String.raw`\RR`, { display: false }),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "invalid-math");
      assert.match(error.message, /Undefined control sequence/);
      return true;
    }
  );
});

import {snapshotMacros} from "../src/document/macro-settings";
test("export snapshots VS Code proxy settings before worker transfer",()=>{
  const macros=new Proxy({"\\R":"\\mathbb{R}"},{});
  assert.throws(()=>structuredClone(macros),{name:"DataCloneError"});
  const copy=structuredClone(snapshotMacros(macros));
  assert.deepEqual(normalizeMathMacros(copy),normalizeMathMacros(macros));
  assert.deepEqual(structuredClone(snapshotMacros(new Proxy({},{}))),{});
});
