import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";

import { insertFootnote } from "../src/document/footnotes";
import {
  collectHeadings,
  createOrUpdateToc,
  inspectToc
} from "../src/document/toc";
import { findFrontMatterRange } from "../src/document/frontmatter";
import { installDiagramPreviewPlugin } from "../src/renderers/markdown-it-plugin";
import {
  DIAGRAM_ZOOM_STEP,
  MAX_DIAGRAM_ZOOM,
  MIN_DIAGRAM_ZOOM,
  clampDiagramZoom
} from "../src/webview/diagram-controls";

test("creates a nested TOC with stable unique Unicode slugs", () => {
  const source = [
    "# 项目说明",
    "",
    "```markdown",
    "# ignored",
    "```",
    "",
    "## Intro",
    "",
    "## Intro",
    "",
    "Body."
  ].join("\n");
  const result = createOrUpdateToc(source);

  assert.equal(result.headings.length, 3);
  assert.match(result.text, /<!-- mde:toc -->/);
  assert.match(result.text, /- \[项目说明\]\(#项目说明\)/);
  assert.match(result.text, /  - \[Intro\]\(#intro\)/);
  assert.match(result.text, /  - \[Intro\]\(#intro-1\)/);
  assert.doesNotMatch(result.text, /\[ignored\]/);
  assert.ok(result.edit);
});

test("updates only an existing marked TOC and is idempotent", () => {
  const first = createOrUpdateToc("# Title\n\nIntro\n\n## B\n");
  assert.ok(first.edit);
  const changed = `${first.text}\n## C\n`;
  const second = createOrUpdateToc(changed);

  assert.match(second.text, /- \[B\]\(#b\)/);
  assert.match(second.text, /- \[C\]\(#c\)/);
  assert.equal((second.text.match(/<!-- mde:toc -->/g) ?? []).length, 1);
  const third = createOrUpdateToc(second.text);
  assert.equal(third.text, second.text);
  assert.equal(third.edit, undefined);
  assert.equal(third.outdated, false);
});

test("preserves headings outside literal fences", () => {
  const headings = collectHeadings([
    "# One",
    "",
    "```md",
    "# not a heading",
    "```",
    "",
    "## Two"
  ].join("\n"));

  assert.deepEqual(headings.map(heading => heading.text), ["One", "Two"]);
});

test("excludes a closed leading YAML front matter block from headings", () => {
  const source = "---\ntitle: Demo\n---\n\n# Real heading\n";
  const range = findFrontMatterRange(source);

  assert.deepEqual(range, {
    startLine: 0,
    endLine: 2,
    startOffset: 0,
    endOffset: 19
  });
  assert.deepEqual(
    collectHeadings(source).map(heading => heading.text),
    ["Real heading"]
  );
  const result = createOrUpdateToc(source);
  assert.match(result.text, /\[Real heading\]\(#real-heading\)/);
  assert.doesNotMatch(result.text, /\[Demo\]|\[title: Demo\]/);
});

test("reports an existing TOC as out of date without rewriting it", () => {
  const initial = createOrUpdateToc("# One\n\n## Two\n");
  const stale = `${initial.text}\n## Three\n`;
  const before = inspectToc(stale);

  assert.equal(before.hasToc, true);
  assert.equal(before.outdated, true);
  assert.equal(stale.includes("[Three](#three)"), false);

  const updated = createOrUpdateToc(stale);
  assert.match(updated.text, /\[Three\]\(#three\)/);
  assert.equal(inspectToc(updated.text).outdated, false);
});

test("inserts a unique footnote reference and definition", () => {
  const source = "# Title\n\nExisting.[^note]\n\n[^note]: old\n";
  const result = insertFootnote(source, source.indexOf("Existing.") + 9, "");

  assert.equal(result.label, "note-2");
  assert.match(result.text, /Existing\.\[\^note-2\]/);
  assert.match(result.text, /\[\^note-2\]: /);
  assert.equal(result.edits.length, 2);
  assert.notEqual(result.text, source);
});

test("renders footnotes in Markdown Preview through markdown-it-footnote", () => {
  const markdown = new MarkdownIt();
  installDiagramPreviewPlugin(markdown);
  const html = markdown.render(
    "Text with a note.[^n]\n\n[^n]: Footnote body.\n"
  );

  assert.match(html, /class="footnote-ref"/);
  assert.match(html, /class="footnotes"/);
  assert.match(html, /Footnote body\./);
});

test("clamps diagram zoom controls to supported bounds", () => {
  assert.equal(clampDiagramZoom(0), MIN_DIAGRAM_ZOOM);
  assert.equal(clampDiagramZoom(10), MAX_DIAGRAM_ZOOM);
  assert.equal(clampDiagramZoom(1 + DIAGRAM_ZOOM_STEP), 1.2);
});

test("Preview diagram markup includes accessible zoom and refresh controls", () => {
  const markdown = new MarkdownIt();
  installDiagramPreviewPlugin(markdown);
  const html = markdown.render(
    "```mermaid\nflowchart LR\nA-->B\n```"
  );

  assert.match(html, /role="toolbar"/);
  assert.match(html, /data-mde-action="zoom-in"/);
  assert.match(html, /data-mde-action="zoom-out"/);
  assert.match(html, /data-mde-action="zoom-reset"/);
  assert.match(html, /data-mde-action="refresh"/);
  assert.match(html, /mde-zoom-target/);
});

test("renders Typst fences as ordinary code blocks", () => {
  const source = [
    "```typst",
    "$ sum_(k=1)^n k $",
    "```",
    "",
    "~~~~Typst title=kept",
    "#table(columns: 2, [Signal], [Meaning])",
    "~~~~",
    "",
    "```javascript",
    "const typst = true;",
    "```"
  ].join("\n");
  const markdown = new MarkdownIt();
  installDiagramPreviewPlugin(markdown);
  const html = markdown.render(source);
  assert.doesNotMatch(html, /mde-diagram--typst/);
  assert.doesNotMatch(html, /data-typst="must-not-render"/);
  assert.equal((html.match(/class="language-typst"/gi) ?? []).length, 2);
  assert.match(html, /\$ sum_\(k=1\)\^n k \$/);
  assert.match(html, /#table\(columns: 2, \[Signal\], \[Meaning\]\)/);
  assert.match(html, /const typst = true;/);
});
