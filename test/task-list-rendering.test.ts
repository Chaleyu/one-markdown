import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import MarkdownIt from "markdown-it";

import { markdownToPdf, markdownToTypst } from "../src/export";
import { installDiagramPreviewPlugin } from "../src/renderers/markdown-it-plugin";
import { createTypstRuntime } from "../src/typst";

const resources = {
  readImage: async () => {
    throw new Error("unexpected image access");
  }
};

function renderPreview(markdown: string): string {
  return installDiagramPreviewPlugin(new MarkdownIt()).render(markdown);
}

function convertToTypst(markdown: string) {
  return markdownToTypst({
    source: {
      markdown,
      documentUri: "file:///workspace/task-lists.md"
    },
    resources,
    typst: {} as Parameters<typeof markdownToTypst>[0]["typst"]
  });
}

test("renders GFM task state in Preview without interactive controls", () => {
  const html = renderPreview([
    "- [ ] second",
    "- [x] lower",
    "- [X] upper",
    "1. [ ] ordered",
    "   - [ ] nested",
    "- [ ]"
  ].join("\n"));

  const checkboxes = html.match(
    /<input class="task-list-item-checkbox"/g
  ) ?? [];
  const checked = html.match(
    /<input class="task-list-item-checkbox"[^>]*\bchecked\b/g
  ) ?? [];
  assert.equal(checkboxes.length, 6);
  assert.equal(checked.length, 2);
  assert.match(html, /disabled/);
  assert.doesNotMatch(html, /\[ \] second|\[x\] lower|\[X\] upper/);
});

test("keeps bare, escaped, code, fenced and mismatched markers literal", () => {
  const html = renderPreview([
    "Bare [ ] second",
    "",
    "- \\[ ] escaped",
    "",
    "- `[ ] code`",
    "",
    "```markdown",
    "- [ ] fenced",
    "```",
    "",
    "- [y] mismatched",
    "",
    "- before [ ] second",
    "",
    "- first paragraph",
    "",
    "  [ ] later paragraph"
  ].join("\n"));

  assert.doesNotMatch(html, /task-list-item-checkbox/);
  assert.match(html, /Bare \[ \] second/);
  assert.match(html, /<code>\[ \] code<\/code>/);
  assert.match(html, /- \[ \] fenced/);
  assert.match(html, /\[y\] mismatched/);
  assert.match(html, /before \[ \] second/);
  assert.match(html, /\[ \] later paragraph/);
});

test("treats a newline after the task marker as GFM whitespace", async () => {
  const source = [
    "- [ ]",
    "  continuation"
  ].join("\n");
  const html = renderPreview(source);
  const typst = await convertToTypst(source);

  assert.equal(
    (html.match(/task-list-item-checkbox/g) ?? []).length,
    1
  );
  assert.match(html, /continuation/);
  assert.match(
    typst.typstSource,
    /#mde-task-checkbox\(checked: false\)/
  );
  assert.match(typst.typstSource, /continuation/);
});

test("gives the GFM task marker priority over a reference-link definition", async () => {
  const source = [
    "- [x] checked",
    "",
    "[x]: https://example.com"
  ].join("\n");
  const html = renderPreview(source);
  const typst = await convertToTypst(source);

  assert.equal(
    (html.match(/task-list-item-checkbox/g) ?? []).length,
    1
  );
  assert.match(html, /checked/);
  assert.doesNotMatch(html, /\[x\]|href="https:\/\/example\.com"/);
  assert.match(
    typst.typstSource,
    /#mde-task-checkbox\(checked: true\)/
  );
  assert.doesNotMatch(
    typst.typstSource,
    /#link\("https:\/\/example\.com"\)/
  );
});

test("draws static task boxes and checks in PDF Typst output", async () => {
  const result = await convertToTypst([
    "- [ ] second",
    "- [x] lower",
    "- [X] upper",
    "1. [ ] ordered",
    "   - [ ] nested",
    "- [ ]"
  ].join("\n"));

  assert.equal(
    (result.typstSource.match(
      /#mde-task-checkbox\(checked: (?:true|false)\)/g
    ) ?? []).length,
    6
  );
  assert.equal(
    (result.typstSource.match(
      /#mde-task-checkbox\(checked: true\)/g
    ) ?? []).length,
    2
  );
  assert.equal(
    (result.typstSource.match(
      /#mde-task-checkbox\(checked: false\)/g
    ) ?? []).length,
    4
  );
  assert.match(result.typstSource, /width: 0\.9em, height: 0\.9em/);
  assert.match(result.typstSource, /#curve\(/);
  assert.match(result.typstSource, /curve\.move/);
  assert.match(result.typstSource, /curve\.line/);
  assert.match(result.typstSource, /second/);
  assert.doesNotMatch(result.typstSource, /\\\[ \\\] second|\\\[x\\\] lower/);
});

test("compiles the vector task controls into a PDF", async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  const result = await markdownToPdf({
    source: {
      markdown: "- [ ] unchecked\n- [x] checked",
      documentUri: "file:///workspace/task-list-pdf.md"
    },
    resources,
    typst
  });

  assert.equal(
    new TextDecoder().decode(result.pdf.subarray(0, 5)),
    "%PDF-"
  );
});
