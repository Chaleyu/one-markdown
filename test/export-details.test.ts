import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  MarkdownExportError,
  markdownToPdf,
  markdownToTypst
} from "../src/export";
import { createTypstRuntime } from "../src/typst";

const resources = {
  readImage: () => Promise.reject(new Error("unexpected image"))
};

test("renders a details block with Markdown body and a Markdown summary", async () => {
  const markdown = [
    "# Details",
    "",
    "<details>",
    "<summary>**More** details</summary>",
    "",
    "Hidden paragraph with `code`.",
    "",
    "- hidden item",
    "",
    "</details>",
    "",
    "After."
  ].join("\n");
  const result = await markdownToTypst({
    source: { markdown, documentUri: "file:///workspace/details.md" },
    resources,
    typst: {} as never
  });
  assert.doesNotMatch(result.typstSource, /<details|<summary/);
  assert.match(
    result.typstSource,
    /#block\(width: 100%, breakable: true, fill: rgb\("#f6f8fa"\), stroke: \(left: 2pt \+ rgb\("#0969da"\)\)/
  );
  assert.match(result.typstSource, /#text\(weight: "bold", fill: rgb\("#0969da"\)\)\[\*More\* details\]/);
  assert.match(result.typstSource, /Hidden paragraph with #text\(fill: rgb\("#0550ae"\)\)\[#raw\("code"\)\]\./);
  assert.match(result.typstSource, /hidden item/);
  assert.match(result.typstSource, /After\./);
});

test("supports compact raw details blocks, open attributes and nested details", async () => {
  const compact = await markdownToTypst({
    source: {
      markdown: "<details open><summary>Tight</summary>**Bold** hidden</details>",
      documentUri: "file:///workspace/compact.md"
    },
    resources,
    typst: {} as never
  });
  assert.match(compact.typstSource, /\[Tight\]/);
  assert.match(compact.typstSource, /\*Bold\* hidden/);

  const nested = await markdownToTypst({
    source: {
      markdown: [
        "<details>",
        "<summary>Outer</summary>",
        "",
        "<details>",
        "<summary>Inner</summary>",
        "",
        "Inner text.",
        "",
        "</details>",
        "",
        "Outer text.",
        "",
        "</details>"
      ].join("\n"),
      documentUri: "file:///workspace/nested.md"
    },
    resources,
    typst: {} as never
  });
  assert.equal(
    (nested.typstSource.match(/#text\(weight: "bold"/g) ?? []).length,
    2
  );
  assert.match(nested.typstSource, /Inner text\./);
  assert.match(nested.typstSource, /Outer text\./);
});

test("exports a real PDF with expanded details content", {
  timeout: 300_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  const markdown = [
    "# Collapsible notes",
    "",
    "<details open>",
    "<summary>Read the hidden section</summary>",
    "",
    "The hidden paragraph is exported expanded.",
    "",
    "| A | B |",
    "| --- | --- |",
    "| DETAILS_TABLE | VALUE |",
    "",
    "</details>",
    "",
    "After the section."
  ].join("\n");
  try {
    const result = await markdownToPdf({
      source: {
        markdown,
        documentUri: "file:///workspace/details.pdf.md"
      },
      resources,
      typst
    });
    assert.equal(
      new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
      "%PDF-"
    );
    assert.match(result.typstSource, /The hidden paragraph is exported expanded\./);
    const acceptanceDirectory = path.resolve(".acceptance/details");
    await mkdir(acceptanceDirectory, { recursive: true });
    await writeFile(path.join(acceptanceDirectory, "details.pdf"), result.pdf);
    await writeFile(
      path.join(acceptanceDirectory, "details.typ"),
      result.typstSource
    );
  } finally {
    await typst.dispose();
  }
});

test("rejects malformed details and keeps other raw HTML unsupported", async () => {
  let compileCalls = 0;
  const typst = {
    compilePdf: async () => {
      compileCalls++;
      return { data: new Uint8Array(), diagnostics: [] };
    }
  } as never;
  await assert.rejects(
    markdownToTypst({
      source: {
        markdown: "<details>\n<summary>Unclosed</summary>\n\nBody",
        documentUri: "file:///workspace/unclosed.md"
      },
      resources,
      typst
    }),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "unsupported-details");
      assert.equal(error.line, 0);
      assert.match(error.message, /not closed/);
      return true;
    }
  );
  await assert.rejects(
    markdownToTypst({
      source: {
        markdown: "<div>unsupported HTML</div>\n",
        documentUri: "file:///workspace/raw.md"
      },
      resources,
      typst
    }),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "unsupported-markdown");
      return true;
    }
  );
  assert.equal(compileCalls, 0);
});

test("supports a safe inline HTML subset in summaries", async () => {
  const result = await markdownToTypst({
    source: {
      markdown: [
        "<details>",
        "<summary><strong>Bold</strong> <em>italic</em> <code>code</code><br>next</summary>",
        "",
        "Body",
        "",
        "</details>"
      ].join("\n"),
      documentUri: "file:///workspace/summary-html.md"
    },
    resources,
    typst: {} as never
  });
  assert.match(result.typstSource, /\[\*Bold\* _italic_ #text\(fill: rgb\("#0550ae"\)\)\[#raw\("code"\)\]#linebreak\(\)next\]/);
  assert.doesNotMatch(result.typstSource, /<strong>|<em>|<code>|<br>/);
});

test("rejects unsupported or unbalanced summary HTML", async () => {
  for (const summary of [
    "<u>underline</u>",
    "<strong>unclosed",
    "<strong>wrong</em>"
  ]) {
    await assert.rejects(
      markdownToTypst({
        source: {
          markdown: `<details>\n<summary>${summary}</summary>\n\nBody\n\n</details>`,
          documentUri: "file:///workspace/bad-summary.md"
        },
        resources,
        typst: {} as never
      }),
      error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "unsupported-details");
        return true;
      }
    );
  }
});
