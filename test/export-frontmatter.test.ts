import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import MarkdownIt from "markdown-it";

import { blankFrontMatterLines } from "../src/document/frontmatter";
import {
  installMarkdownMathPlugin,
  MarkdownExportError,
  markdownToPdf,
  markdownToTypst
} from "../src/export";
import { createTypstRuntime } from "../src/typst";

const resources = {
  readImage: async () => { throw new Error("unexpected metadata image access"); }
};
const body = [
  "# Real body 正文标题",
  "",
  "正文首段 BODYFIRST and **bold**.",
  "",
  "- LISTKEEP",
  "",
  "| Field | Value |",
  "| --- | --- |",
  "| TABLEKEEP | 中文 |",
  "",
  "---",
  "",
  "正文末段 BODYLAST $\\frac{1}{2}$.",
  ""
].join("\n");
const metadata = [
  "---",
  "title: METADATAONLY",
  "author: AUTHORONLY",
  "description: 中文元数据",
  "custom: '#panic(\"METACODEONLY\")'",
  "---"
].join("\n");

function normalizeLayoutDiagnosticLines(source: string): string {
  return source
    .replace(
      /MDE_(TABLE|MATH)_LAYOUT_OVERFLOW\(line=(?:\d+|none)\)/g,
      "MDE_$1_LAYOUT_OVERFLOW(line=<line>)"
    )
    .replace(
      /Markdown line \d+/g,
      "Markdown line <line>"
    );
}

function convert(markdown: string) {
  return markdownToTypst({
    source: { markdown, documentUri: "file:///workspace/frontmatter.md" },
    resources,
    typst: {} as Parameters<typeof markdownToTypst>[0]["typst"]
  });
}

test("omits only closed leading metadata and keeps the complete body", async () => {
  const expected = await convert(body);
  // Positive control: these strings really are emitted when they are body text.
  const control = await convert("METADATAONLY AUTHORONLY METACODEONLY");
  assert.match(control.typstSource, /METADATAONLY AUTHORONLY METACODEONLY/);
  for (const ending of ["\n", "\r\n"]) {
    for (const bom of ["", "\uFEFF"]) {
      for (const closing of ["---", "..."]) {
        const header = metadata.replace(/---$/, closing);
        const markdown = bom + `${header}\n\n${body}`.replace(/\n/g, ending);
        const result = await convert(markdown);
        assert.equal(
          normalizeLayoutDiagnosticLines(result.typstSource),
          normalizeLayoutDiagnosticLines(expected.typstSource)
        );
        assert.doesNotMatch(result.typstSource, /METADATAONLY|AUTHORONLY|METACODEONLY/);
        assert.equal(result.assets.length, 1);
        assert.equal(result.sourceHash, createHash("sha256").update(markdown).digest("hex"));
      }
    }
  }
  for (const markdown of ["---\n---", "---\ntitle: METADATAONLY\n---"]) {
    assert.equal((await convert(markdown)).typstSource, (await convert("")).typstSource);
  }
});

test("blanking preserves original token maps for BOM, CRLF, Chinese and math", () => {
  const parser = new MarkdownIt().use(installMarkdownMathPlugin);
  const markdown = "\uFEFF" + [
    "---", "title: 中文", "---", "", "# 正文", "", "$$", "x^2", "$$"
  ].join("\r\n");
  const tokens = parser.parse(blankFrontMatterLines(markdown), {});
  assert.deepEqual(tokens.map(token => [token.type, token.map]), [
    ["heading_open", [4, 5]], ["inline", [4, 5]], ["heading_close", null],
    ["math_block", [6, 9]]
  ]);
  assert.equal(tokens[1]?.content, "正文");
});

test("preserves middle thematic breaks, unclosed input, and literal code", async () => {
  const cases = [
    "BODYFIRST\n\n---\n\ntitle: BODYMETADATA\n\n---\n\nBODYLAST",
    "---\ntitle: UNCLOSED\n\n# BODYLAST",
    "```yaml\n---\ntitle: CODEKEEP\n---\n```\n\nBODYLAST",
    "\n---\ntitle: NOTLEADING\n---\n\nBODYLAST"
  ];
  for (const markdown of cases) {
    assert.equal(blankFrontMatterLines(markdown), markdown);
    const result = await convert(markdown);
    assert.match(result.typstSource, /BODYLAST/);
  }
  const middle = await convert(cases[0]!);
  assert.match(middle.typstSource, /BODYFIRST/);
  assert.match(middle.typstSource, /BODYMETADATA/);
  assert.equal((middle.typstSource.match(/#line\(length:/g) ?? []).length, 2);
  assert.match((await convert(cases[1]!)).typstSource, /UNCLOSED/);
  assert.match((await convert(cases[2]!)).typstSource, /CODEKEEP/);
  assert.match((await convert(cases[3]!)).typstSource, /NOTLEADING/);
});

test("does not interpret metadata values as Markdown assets, math, HTML or Typst", async () => {
  const markdown = [
    "---",
    "image: '![metadata](missing.png)'",
    "math: '$\\unknownmetadata{1}$'",
    "html: '<script>METACODEONLY</script>'",
    "yaml: !!js/function 'function () { throw new Error(); }'",
    "---",
    "",
    "BODYLAST"
  ].join("\n");
  const result = await convert(markdown);
  assert.equal(result.typstSource, (await convert("BODYLAST")).typstSource);
  assert.equal(result.assets.length, 0);
});

test("math errors after metadata keep original block and paragraph line numbers", async () => {
  for (const ending of ["\n", "\r\n"]) {
    for (const formula of [
      ["$$", "\\frac{1}", "$$"],
      ["公式错误 $\\unknownfrontmatter{1}$"]
    ]) {
      const lines = ["---", "title: 中文", "---", "", "# Body", "", ...formula];
      let compileCalls = 0;
      await assert.rejects(markdownToPdf({
        source: {
          markdown: "\uFEFF" + lines.join(ending),
          documentUri: "file:///workspace/frontmatter-error.md"
        },
        resources,
        typst: {
          compilePdf: async () => { compileCalls++; throw new Error("must not compile"); }
        } as unknown as Parameters<typeof markdownToPdf>[0]["typst"]
      }), error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "invalid-math");
        assert.equal(error.line, 6);
        assert.match(error.message, /Missing argument|Undefined control sequence/);
        return true;
      });
      assert.equal(compileCalls, 0);
    }
  }
});

test("exports a real PDF with metadata absent and all body text preserved", {
  timeout: 180_000
}, async () => {
  const directory = path.resolve(".acceptance/frontmatter-export");
  await mkdir(directory, { recursive: true });
  const typst = createTypstRuntime({ readAsset: assetPath => readFile(assetPath) });
  const evidence: Array<{ name: string; bytes: number; pages: number; text: string }> = [];
  try {
    for (const [name, markdown] of [
      ["body-only", body],
      ["with-frontmatter", "\uFEFF" + `${metadata}\n\n${body}`.replace(/\n/g, "\r\n")]
    ]) {
      const result = await markdownToPdf({
        source: { markdown: markdown!, documentUri: "file:///workspace/frontmatter-pdf.md" },
        resources,
        typst
      });
      assert.equal(new TextDecoder().decode(result.pdf.subarray(0, 5)), "%PDF-");
      const moduleName = "pdfjs-dist/legacy/build/pdf.mjs";
      const pdfjs = await import(moduleName) as typeof import("pdfjs-dist/legacy/build/pdf.mjs");
      const loading = pdfjs.getDocument({ data: result.pdf.slice() });
      const document = await loading.promise;
      const pages: string[] = [];
      try {
        for (let page = 1; page <= document.numPages; page++) {
          const content = await (await document.getPage(page)).getTextContent();
          pages.push(content.items.map(item => "str" in item ? item.str : "").join(" "));
        }
        const text = pages.join("\n");
        assert.doesNotMatch(text, /METADATAONLY|AUTHORONLY|METACODEONLY|中文元数据/);
        for (const expected of ["Real body", "正文标题", "正文首段", "BODYFIRST", "bold", "LISTKEEP", "TABLEKEEP", "中文", "正文末段", "BODYLAST"]) {
          assert.ok(text.replace(/\s/g, "").includes(expected.replace(/\s/g, "")), expected);
        }
        assert.equal(result.assets.length, 1);
        evidence.push({ name: name!, bytes: result.pdf.byteLength, pages: document.numPages, text });
      } finally {
        await loading.destroy();
      }
      await writeFile(path.join(directory, `${name}.pdf`), result.pdf);
      await writeFile(path.join(directory, `${name}.typ`), result.typstSource);
    }
    assert.equal(evidence[0]?.text, evidence[1]?.text);
    assert.equal(evidence[0]?.pages, evidence[1]?.pages);
    await writeFile(path.join(directory, "evidence.json"), JSON.stringify(evidence, null, 2) + "\n");
  } finally {
    await typst.dispose();
  }
});
