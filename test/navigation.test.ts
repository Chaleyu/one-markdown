import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";

import {
  proseTokens, documentTasks, headingLink, moveSection, nextOpenTask, reviewBeforeExport,
  selectedTaskChanges, writingStats
} from "../src/document/writing-tools";
import { localLinks } from "../src/document/local-links";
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

test("ignores TOC markers in front matter, code, and HTML literals", () => {
  const start = "<!-- mde:toc -->";
  const end = "<!-- /mde:toc -->";
  const assertSourcePreserved = (eol: "\n" | "\r\n", bom: string) => {
    const frontMatterBlock = [
      "example: |",
      `  ${start}`,
      "  - [front matter](#front-matter)",
      `  ${end}`
    ].join(eol);
    const fencedBlock = [
      "```markdown",
      start,
      "- [fenced](#fenced)",
      end,
      "```"
    ].join(eol);
    const htmlBlock = [
      "<pre>",
      start,
      "- [HTML](#html)",
      end,
      "</pre>"
    ].join(eol);
    const literalInline = `Inline literal: \`${start}\` and \`${end}\`.`;
    const source = [
      `${bom}---`,
      frontMatterBlock,
      "---",
      "",
      "# Real heading",
      "",
      fencedBlock,
      "",
      htmlBlock,
      "",
      literalInline
    ].join(eol);

    const result = createOrUpdateToc(source);
    assert.ok(result.edit);
    assert.equal(
      result.text.slice(0, result.edit.start) +
        result.text.slice(result.edit.start + result.edit.newText.length),
      source
    );
    assert.ok(result.text.includes(frontMatterBlock));
    assert.ok(result.text.includes(fencedBlock));
    assert.ok(result.text.includes(htmlBlock));
    assert.ok(result.text.includes(literalInline));
    assert.equal((result.text.match(/<!-- mde:toc -->/g) ?? []).length, 5);
    assert.match(result.text, /\[Real heading\]\(#real-heading\)/);
  };

  assertSourcePreserved("\n", "");
  assertSourcePreserved("\r\n", "\uFEFF");
});

test("allocates a unique slug when a numeric suffix is already a heading", () => {
  const headings = collectHeadings("# A\n\n# A\n\n# A-1\n");

  assert.deepEqual(
    headings.map(heading => heading.slug),
    ["a", "a-1", "a-1-1"]
  );
});

test("removes a generated TOC when no headings remain", () => {
  const initial = createOrUpdateToc("# One\n\nBody.\n");
  const withoutHeading = initial.text.replace("# One\n", "");
  const before = inspectToc(withoutHeading);

  assert.equal(before.hasToc, true);
  assert.equal(before.outdated, true);

  const result = createOrUpdateToc(withoutHeading);
  assert.equal(result.headings.length, 0);
  assert.ok(result.edit);
  assert.doesNotMatch(result.text, /<!-- \/?mde:toc -->/);
  assert.match(result.text, /Body\./);
  assert.equal(inspectToc(result.text).hasToc, false);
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

test("limits TOC depth and keeps stale detection option-aware", () => {
  const source = [
    "# One",
    "",
    "## Two",
    "",
    "### Three",
    "",
    "#### Four",
    "",
    "Body."
  ].join("\n");
  const result = createOrUpdateToc(source, { maxDepth: 2 });
  assert.equal(result.headings.length, 2);
  assert.match(result.text, /- \[One\]\(#one\)/);
  assert.match(result.text, /  - \[Two\]\(#two\)/);
  assert.doesNotMatch(result.text, /\[Three\]/);
  assert.equal(inspectToc(result.text, { maxDepth: 2 }).outdated, false);
  assert.equal(inspectToc(result.text, { maxDepth: 3 }).outdated, true);
});

test("builds a hierarchical numbered TOC", () => {
  const source = [
    "# A",
    "",
    "## B",
    "",
    "### C",
    "",
    "## D",
    "",
    "# E"
  ].join("\n");
  const result = createOrUpdateToc(source, { numbered: true });
  assert.match(result.text, /1\. \[A\]\(#a\)/);
  assert.match(result.text, /  1\.1\. \[B\]\(#b\)/);
  assert.match(result.text, /    1\.1\.1\. \[C\]\(#c\)/);
  assert.match(result.text, /  1\.2\. \[D\]\(#d\)/);
  assert.match(result.text, /2\. \[E\]\(#e\)/);
  assert.equal(
    inspectToc(result.text, { numbered: true }).outdated,
    false
  );
});

test("adds an optional plain-text TOC title and tracks it for staleness", () => {
  const source = "# One\n\n## Two\n\nBody.\n";
  const result = createOrUpdateToc(source, { title: "Contents" });
  assert.match(result.text, /<!-- mde:toc -->\nContents\n\n- \[One\]/);
  assert.equal(
    inspectToc(result.text, { title: "Contents" }).outdated,
    false
  );
  assert.equal(inspectToc(result.text, { title: "Index" }).outdated, true);
  assert.equal(inspectToc(result.text).outdated, true);
});

test("writing statistics exclude metadata, destinations, code and display formulas", () => {
  const source = "---\ntitle: Hidden\n---\n# 中文\n\n[don't](https://example.org) **stop** `ignore`\n\n~~~js\nignore\n~~~\n\n$$\nx\n$$";
  assert.deepEqual(writingStats(source), { han: 2, words: 2, headings: 1, tables: 0, fences: 1 });
});

test("writing statistics handle Unicode, empty input and GFM", () => {
  assert.equal(writingStats("").words, 0);
  assert.equal(writingStats("𠀀".repeat(401)).han, 401);
  assert.equal(writingStats("a | b\n---|---\n1 | 2").tables, 1);
});

test("task index preserves line and marker positions in ordered, nested and quoted lists", () => {
  const text = "1. [X] one\r\n   - [ ] two [x]\r\n\r\n> * [x] 三";
  const tasks = documentTasks(text);
  assert.deepEqual(tasks.map(t => [t.line, t.text, t.done]), [
    [0, "one", true], [1, "two [x]", false], [3, "三", true]
  ]);
  assert.equal(tasks.map(t => text.split("\r\n")[t.line]![t.column]).join(""), "X x");
});

test("task index ignores metadata, examples, math, indented code and plain markers", () => {
  const text = "---\n- [ ] meta\n---\n~~~\n- [x] code\n~~~\n\n    - [x] literal\n\n$$\n- [x] math\n$$\n\n[ ] plain\n\n- [x]invalid";
  assert.deepEqual(documentTasks(text), []);
});

test("heading links use the TOC anchors for setext and repeated Unicode headings", () => {
  const heads = collectHeadings("示例\n====\n\n~~~\n# 示例\n~~~\n\n## 示例");
  assert.deepEqual(heads.map(h => headingLink(h)), ["[示例](#示例)", "[示例](#示例-1)"]);
});

test("selected link labels round-trip as literal text", () => {
  const label = "a [b] *c* <d> | \\";
  const link = headingLink(collectHeadings("# Target")[0]!, label);
  const children = new MarkdownIt().parseInline(link, {})[0]!.children!;
  assert.deepEqual(children.map(child => child.type), ["link_open", "text", "link_close"]);
  assert.equal(children[1]!.content, label);
});

test("section moves include descendants and preserve CRLF, preamble and EOF", () => {
  const source = "---\r\nx: 1\r\n---\r\n# A\r\nbody\r\n## 子\r\n\r\n# B\r\nend";
  const down = moveSection(source, 4, 1)!;
  const moved = source.slice(0, down.start) + down.newText + source.slice(down.end);
  assert.equal(moved, "---\r\nx: 1\r\n---\r\n# B\r\nend\r\n\r\n# A\r\nbody\r\n## 子");
  assert.equal(down.line, 6);
  const up = moveSection(moved, down.line, -1)!;
  assert.equal(moved.slice(0, up.start) + up.newText + moved.slice(up.end), source);
});

test("section moves reject parent crossings, reordered duplicate slugs and swallowed headings", () => {
  assert.equal(moveSection("# A\n## Child\n# B\n## Other", 1, 1), undefined);
  assert.equal(moveSection("# A\n# A", 0, 1), undefined);
  assert.equal(moveSection("# A\n# B\n~~~\n# not a heading", 0, 1), undefined);
  assert.equal(moveSection("text\n\n# A\n# B", 0, 1), undefined);
});

test("setext sections preserve separators and skip fenced headings", () => {
  const source = "A\n===\n~~~\n# example\n~~~\n\nB\n===\n";
  const plan = moveSection(source, 6, -1)!;
  assert.equal(plan.newText + source.slice(plan.end), "B\n===\n\nA\n===\n~~~\n# example\n~~~\n");
});

test("preflight orders actionable source lines and excludes checked tasks and image descriptions", () => {
  const source = "# T\n\n### Gap\n\n![ok](a)\n![](b)\n\n- [x] done\n- [ ] todo\n\nSee [^absent]";
  assert.deepEqual(reviewBeforeExport(source).map(x => [x.kind, x.line]), [
    ["heading", 2], ["image", 5], ["task", 8], ["missing-definition", 10]
  ]);
});

test("preflight respects custom TOC options and detects duplicate notes", () => {
  const options = { numbered: true, title: "Index", maxDepth: 1 };
  const text = createOrUpdateToc("# Title\n\n## Subtitle", options).text;
  assert.deepEqual(reviewBeforeExport(text, options), []);
  assert.equal(reviewBeforeExport(text + "\n\n# Added", options)[0]?.kind, "toc");
  assert.deepEqual(reviewBeforeExport("[^a]: first\n\n[^a]: second").map(x => x.line), [0, 2]);
});

test("preflight leaves code examples, front matter and completed lists alone", () => {
  const text = "---\ntitle: '![](file)'\n---\n# Title\n\n~~~\n### Example\n![](image)\n[^a]\n- [ ] demo\n~~~\n\n- [X] done";
  assert.deepEqual(reviewBeforeExport(text), []);
});

test("writing statistics omit task markers, inline math and image markup without merging words", () => {
  assert.equal(writingStats("- [x] Done\n- [ ] Read $x + y$").words, 2);
  assert.equal(writingStats("left![alt](img.png)right").words, 2);
  assert.equal(writingStats("a$x$b").words, 2);
  assert.equal(writingStats("literal [x] and $中文$").han, 0);
  assert.equal(writingStats("literal [x]").words, 2);
});

test("duplicate heading allocation skips occupied suffixes and ignores display math", () => {
  const source = "# Part\n# Part-1\n# Part\n# Part-2\n# Part\n$$\n# Part\n$$";
  assert.deepEqual(collectHeadings(source).map(h => h.slug),
    ["part", "part-1", "part-2", "part-2-1", "part-3"]);
  const many = collectHeadings("# 重复\n".repeat(4000));
  assert.equal(many.at(-1)?.slug, "重复-3999");
});

test("next task skips completed items and wraps past the last task", () => {
  const tasks = documentTasks("- [ ] a\n- [X] b\n- [ ] c");
  assert.equal(nextOpenTask(tasks, 0)?.line, 2);
  assert.equal(nextOpenTask(tasks, 2)?.line, 0);
  assert.equal(nextOpenTask(documentTasks("- [x] done"), 0), undefined);
});

test("batch task edits deduplicate overlapping ranges and honor exclusive ends and empty cursors", () => {
  const tasks = documentTasks("- [ ] a\r\n- [X] b\r\n- [ ] c\r\n- [ ] d\r\n- [ ] e");
  const span = (a: number, b: number, character = 0) =>
    ({ start: { line: a, character: 0 }, end: { line: b, character } });
  const ranges = [span(4, 4), span(1, 3), span(0, 2, 2)];
  assert.deepEqual(selectedTaskChanges(tasks, ranges, true).map(t => t.line), [0, 2]);
  assert.deepEqual(selectedTaskChanges(tasks, ranges, false).map(t => t.line), [1]);
  assert.deepEqual(selectedTaskChanges(tasks, [span(0, 0)], true), []);
  assert.deepEqual(selectedTaskChanges(tasks, [span(4, 4, 1), span(0, 1)], true).map(t => t.line), [0, 4]);
});

test("preflight recognizes encoded headings, duplicate slugs, equations and explicit anchors", () => {
  const source = [
    "# 设置", "## 设置", "", '<a id="eq-7"></a> **(1)**', "", "$$x$$", "",
    '<a name="Legacy"></a>', "", '<div id="a&amp;b">Description</div>', "",
    "[first](#%E8%AE%BE%E7%BD%AE) [second](#设置-1) [formula](#eq-7)",
    "[custom](#Legacy) [entity](#a%26b) [broken](#missing)",
    "[external](other.md#missing) [web](https://example.org/#missing)"
  ].join("\r\n");
  assert.deepEqual(reviewBeforeExport(source), [{ kind: "anchor", line: 12, detail: "#missing" }]);
});

test("preflight finds reference links and ignores code, comments, literal math and YAML", () => {
  const source = [
    "---", "url: '[x](#ignored)'", "---", "# Intro", "",
    '<!-- <a id="absent"></a> -->', "", "~~~", '<a id="absent"></a>', "~~~", "",
    "`[x](#ignored)` $[math](#ignored)$", "[ref][link]", "", "[link]: #absent"
  ].join("\n");
  assert.deepEqual(reviewBeforeExport(source), [{ kind: "anchor", line: 12, detail: "#absent" }]);
});

test("an outdated generated TOC is reported once without hiding broken links below it", () => {
  const source = "<!-- mde:toc -->\n- [Old](#old)\n<!-- /mde:toc -->\n\n# New\n\n[Other](#other)";
  assert.deepEqual(reviewBeforeExport(source).map(x => [x.kind, x.line]), [["toc", 0], ["anchor", 6]]);
});

test("review tracks hidden newlines, duplicate anchors and literal formulas", () => {
  const src = '# A\n\n<a id="a"></a>\n\n`one\ntwo` [bad](#gone) ![](img)\n\n$![](img) [^bad]$\n\n$$\n[^fake]\n$$';
  assert.deepEqual(reviewBeforeExport(src).map(i => [i.kind, i.line]), [
    ["duplicate-anchor", 2], ["image", 5], ["anchor", 5]
  ]);
  assert.equal(reviewBeforeExport('[a](x\n "title")\n[b](#gone)')[0]?.line, 2);
  assert.equal(reviewBeforeExport('<a id="a"></a>\n\n<a name="a"></a>')[0]?.line, 2);
});

import { sectionAt, renameHeading } from "../src/document/sections";
import { applyReplacementEdits } from "../src/document/table-formatter";

test("exact HTML ids take priority over case-folded heading links", () => {
  const source = '# A\n\n<a id="A"></a>\n\n[html](#A) [heading](#a)';
  assert.equal(sectionAt(source, 0)!.references.length, 1);
  assert.equal(applyReplacementEdits(source, renameHeading(source, 0, "B")!),
    '# B\n\n<a id="A"></a>\n\n[html](#A) [heading](#b)');
});

test("rename preserves duplicate heading identity, reference titles and code", () => {
  const src = "# A\r\n## Child\r\n# A\r\n[first](#a) [next][r] `[a](#a)`\r\n\r\n[r]: #a-1 \"keep\"";
  assert.equal(src.slice(0, sectionAt(src, 0)!.end), "# A\r\n## Child\r\n");
  assert.equal(applyReplacementEdits(src, renameHeading(src, 0, "B")!),
    src.replace("# A", "# B").replace("first](#a)", "first](#b)").replace("#a-1", "#a"));
  assert.equal(renameHeading("# **A**", 0, "T"), undefined);
  assert.equal(renameHeading("# A\n\n<a id=\"b\"></a>", 0, "B"), undefined);
});

import { writingSummary } from "../src/document/writing-tools";
test("writing status combines prose counts with actual task progress", () => {
  const s = writingSummary("标题\n\n- [X] done\n- [ ] later\n\n~~~\n- [ ] ignore\n~~~");
  assert.deepEqual([s.han, s.words, s.total, s.completed], [2, 2, 2, 1]);
});

import { Worker } from "node:worker_threads";
import { once } from "node:events";
import path from "node:path";

test("offline writing worker returns the same review and task counts on long input", async () => {
  const source = "# Title\n\n" + "ordinary words\n".repeat(5000) + "\n- [ ] pending\n\n<a id='ok'></a>\n\n[a](#ok) [b](#bad)";
  for (const action of ["review", "summary"]) {
    const worker = new Worker(path.resolve("out/writing-worker.cjs"), {workerData: {source, action}});
    try {
      const [result] = await once(worker, "message");
      assert.deepEqual(result, action === "review" ? reviewBeforeExport(source) : writingSummary(source));
    } finally { await worker.terminate(); }
  }
});

test("section worker reuses a document and invalidates same-length changes", async () => {
  const worker = new Worker(path.resolve("out/writing-worker.cjs"));
  const request = async (source: string, action = "lookup") => {
    worker.postMessage({ action, source, options: {line: 0, name: "New"} });
    return (await once(worker, "message"))[0];
  };
  try {
    const text = "# A\n\n[link](#a)";
    assert.equal((await request(text)).references.length, 1);
    assert.equal(applyReplacementEdits(text, await request(text, "rename")), "# New\n\n[link](#new)");
    assert.equal((await request(text.replace("# A", "# B"))).references.length, 0);
  } finally { await worker.terminate(); }
});

import { chapters, figurePlan, terminology } from "../src/document/technical";
test("technical references keep stable targets on insertion and skip code and math", () => {
  const text = "# A\n## B\n# C\n\n![x](x.png)\n\n| T |\n|---|\n| x |\n\n~~~\n![ignore](x.png)\n~~~";
  assert.deepEqual(chapters(text).map(h => h.label), ["1 A","1.1 B","2 C"]);
  const out = applyReplacementEdits(text,figurePlan(text,false).edits);
  assert.deepEqual(figurePlan(out,false).edits,[]);
  assert.match(out,/Table 1/);
  const shifted = "![new](new.png)\n\n" + out + "\n\n[Figure 1](#om-fig-1)";
  assert.match(applyReplacementEdits(shifted,figurePlan(shifted,false).edits),/\[Figure 2\]\(#om-fig-1\)/);
  assert.deepEqual(terminology("Old\n\n$Old$ \x60Old\x60\n\n~~~\nOld\n~~~",["Old=New"]).map(i => i.line),[0]);
});

test("caption refresh tolerates blank lines and skips unclosed diagrams", () => {
  const input = '<a id="om-fig-1"></a> **Figure 1**\r\n\r\n \r\n\r\n![x](a.png)';
  assert.deepEqual(figurePlan(input,false).edits,[]);
  assert.equal(figurePlan(input,false).existing[0]!.line,0);
  for (const src of ["~~~mermaid\nflowchart LR","~~~wavedrom\n{}\n  ~~~x","~~~mermaid"]) {
    assert.deepEqual(figurePlan(src,false).edits,[]);
  }
  assert.equal(figurePlan("~~~mermaid\nflowchart LR\n~~~~",false).edits.length,1);
});

import { catalogEntry } from "../src/document/catalog";
import { CatalogCache } from "../src/document/catalog-cache";
test("catalog reuses exact content and evicts changed or least recently used files",async()=>{
  const cache = new CatalogCache(800);
  let calls = 0;
  const read = (key:string,text:string) => cache.get(key,text,async()=>{calls++;return catalogEntry(text);});
  const first = await read("a","# A");
  assert.equal(await read("a","# A"), first);
  assert.equal((await read("a","# B")).headings[0]!.text,"B");
  // A task alone adds no catalog metadata. A link should evict the heading.
  await read("b","- [ ] X");
  await read("a","# B");
  assert.equal(calls,3);
  await read("b","[X](a.md)");
  await read("a","# B");
  assert.equal(calls,5);
  const worker = new Worker(path.resolve("out/writing-worker.cjs"));
  try {
    const text = "# Heading\n\n- [ ] [ref](target.md)";
    worker.postMessage({action:"catalog",source:text});
    assert.deepEqual((await once(worker,"message"))[0],catalogEntry(text));
  } finally {await worker.terminate();}
});

import { outline } from "../src/document/catalog";
test("workspace outline ignores self references and literal links",()=>{
  const root = path.resolve("docs"), a = path.join(root,"a.md"), b = path.join(root,"b.md");
  const index = outline(root,[{file:a,entry:catalogEntry("[me](a.md)\n\n- [X] done")},
    {file:b,entry:catalogEntry("- [ ] pending\n\n[go](a.md#top) `[literal](a.md)`")}],a);
  assert.deepEqual(index.backlinks,[{file:b,line:2,label:"a.md#top"}]);
});

import {proseHints} from "../src/document/chinese-hints";
test("Chinese quick fixes use UTF-16 offsets and protect code, front matter, math, URLs and links",()=>{
  const source="---\r\ntitle: 中文ABC\r\n---\r\n\r\n😀中文ABC，频率10MHz, 正常!\r\n\r\nOld\r\n\r\n$中文ABC$ \x60中文ABC\x60\r\n\r\n[中文ABC](x)\r\n\r\nhttps://test/中文ABC";
  const hints=proseHints(source,["Old=New"]);
  const out=applyReplacementEdits(source,hints.map(h=>({...h,newText:h.replacement})));
  assert.equal(out,source.replace("😀中文ABC，频率10MHz, 正常!","😀中文 ABC，频率 10 MHz, 正常！").replace("Old","New"));
});

test("orphan captions stop renumbering while literal captions are ignored",()=>{
  const label='<a id="om-fig-1"></a> **Figure 1**';
  assert.throws(()=>figurePlan(label+"\n\ntext\n\n![B](b.png)\n\n[Figure 1](#om-fig-1)",false),/caption.*1/i);
  assert.equal(figurePlan("~~~\n"+label+"\n~~~\n\n![B](b.png)",false).edits.length,1);
});

test("rename updates explicit self links preserving paths and queries",()=>{
  const text="# A\n\n[a](./a%20b.md?raw#a) [b](other.md#a) [c](#a)";
  assert.equal(applyReplacementEdits(text,renameHeading(text,0,"New",undefined,"/docs/a b.md")!),
    "# New\n\n[a](./a%20b.md?raw#new) [b](other.md#a) [c](#new)");
});

test("catalog only reuses unchanged disk snapshots, never an editor overlay",async()=>{
  const cache=new CatalogCache();
  const text="# Disk";
  await cache.get("a",text,async()=>catalogEntry(text),"1");
  assert.equal(cache.diskText("a","1"),text);
  assert.equal(cache.diskText("a","2"),undefined);
  await cache.get("a",text,async()=>{throw Error("reparse");});
  assert.equal(cache.diskText("a","1"),undefined);
  await cache.get("a","# Dirty",async()=>catalogEntry("# Dirty"));
  assert.equal(cache.diskText("a","1"),undefined);
});

test("mixed prose fixes preserve URLs, labels, code and math while spacing physical units",()=>{
  const text="打开API页面，见[链接](https://a.cn/中文ABC)。**保持ABC** 和 `代码ABC`，电压3.3V，25°C，功率3W。$中文ABC$";
  const changes=proseHints(text,[]).map(e=>({...e,newText:e.replacement}));
  assert.equal(applyReplacementEdits(text,changes),"打开 API 页面，见[链接](https://a.cn/中文ABC)。**保持 ABC** 和 `代码ABC`，电压 3.3 V，25 °C，功率 3 W。$中文ABC$");
});

import {technicalEdits,technicalReport,equationTargets} from "../src/document/technical";
test("technical numbering reaches a fixed point for captions and equations",()=>{
  const text="# A\r\n\r\n![B](b.png)\r\n\r\n$$x$$\r\n";
  assert.equal(technicalReport(text,false).length,2);
  const numbered=applyReplacementEdits(text,technicalEdits(text,false));
  assert.match(numbered,/Figure 1/);
  assert.equal(equationTargets(numbered)[0]!.label,"(1)");
  assert.deepEqual(technicalEdits(numbered,false),[]);
  assert.deepEqual(technicalReport(numbered,false),[]);
  assert.doesNotMatch(numbered,/(?<!\r)\n/);
});

for(const eol of ["\n","\r\n"])for(const filename of ["doc.md","two words.md","中文.md","a#b.md"])
for(const prefix of ["","./","sub/../"])for(const query of ["","?view=raw"]){
  test("self reference preserves "+JSON.stringify({eol,filename,prefix,query}),()=>{
    const target=prefix+encodeURIComponent(filename)+query;
    const body=["# A","","[here]("+target+"#a) [other](other.md#a)","","`[literal](#a)`"].join(eol);
    const plan=renameHeading(body,0,"Next",undefined,"/docs/"+filename);
    assert.ok(plan);
    assert.equal(applyReplacementEdits(body,plan),body.replace("# A","# Next").replace("#a)","#next)"));
  });
}

for(const eol of ["\n","\r\n"])for(const chinese of [false,true])
for(const blank of [1,2,3,5])for(const block of ["![alt](a.png)","| A | B |\n|---|---|\n| a | b |","~~~mermaid\ngraph LR\nA-->B\n~~~","~~~wavedrom\n{signal:[]}\n~~~"]){
  test("caption idempotence "+JSON.stringify({eol,chinese,blank,block}),()=>{
    const source=block.replaceAll("\n",eol)+eol;
    const numbered=applyReplacementEdits(source,figurePlan(source,chinese).edits);
    const spaced=numbered.replace(eol+eol,eol.repeat(blank+1));
    assert.equal(figurePlan(spaced,chinese).existing.length,1);
    assert.deepEqual(figurePlan(spaced,chinese).edits,[]);
    assert.throws(()=>figurePlan(spaced.replace(eol,eol+"text"+eol),chinese),/caption/i);
  });
}

test("Chinese edits leave multiline code intact and space nearby prose",()=>{
  const text="`code\n中文ABC`\n中文ABC，中文**API**文档，容量10μF，参考 https://a.com/文档API";
  const changes=proseHints(text,[]).map(e=>({...e,newText:e.replacement}));
  assert.equal(applyReplacementEdits(text,changes),"`code\n中文ABC`\n中文 ABC，中文 **API** 文档，容量 10 μF，参考 https://a.com/文档API");
});
test("deleted caption IDs are not assigned to new figures",()=>{
 const text="![new](b.png)\n\n[Figure 1](#om-fig-1)";
 assert.match(applyReplacementEdits(text,figurePlan(text,false).edits),/id="om-fig-2"/);
});

import {bookNumbering} from "../src/document/technical";
test("continuous book numbering stays stable across independent anchors",()=>{
  const sources=["![a](a.png)\n\n$$\na\n$$","![b](b.png)\n\n$$\nb\n$$"];
  const plans=bookNumbering(sources,false);
  const result=sources.map((s,i)=>applyReplacementEdits(s,plans[i]!));
  assert.match(result[1]!,/Figure 2/);
  assert.match(result[1]!,/\(2\)/);
  assert.deepEqual(bookNumbering(result,false),[[],[]]);
});

import {bookReport} from "../src/document/technical";
test("book checks terms, physical units and broken cross-chapter anchors outside code",()=>{
  const [report]=bookReport([
    {file:"a.md",text:"ethernet 10MHz\n\n[ok](b.md#good) [bad](b.md#missing)\n\n\x60ethernet 10MHz\x60",rules:["ethernet=Ethernet"]},
    {file:"b.md",text:"# Good",rules:[]}
  ],false);
  assert.ok(report!.some(r=>r.label.includes("Ethernet")));
  assert.ok(report!.some(r=>r.label.includes("unit")));
  assert.ok(report!.some(r=>r.label.includes("#missing")));
  assert.ok(!report!.some(r=>r.line===4||r.label.includes("#good")));
});

test("book preflight respects continuous equation numbers",()=>{
  const sources=["$$a$$","$$b$$"],edits=bookNumbering(sources,false);
  assert.deepEqual(bookReport(sources.map((s,i)=>({file:i+".md",rules:[],text:applyReplacementEdits(s,edits[i]!)})),false),[[],[]]);
});
test("unit findings carry unique source columns",()=>{
  assert.deepEqual(technicalReport("10MHz 5V",true).map(r=>r.column),[2,7]);
});

import {bibEntries,citedKeys,references} from "../src/document/bibliography";
test("BibTeX supports braced titles, deduplication and ignores code",()=>{
  const entries=bibEntries('@article{demo, title={Using {RTL}}, author="Jo", year=2025}');
  const source="See [@demo] and [@demo].\n\n~~~\n[@code]\n~~~";
  assert.deepEqual(citedKeys(source),["demo"]);
  assert.equal(references(source,entries),"- **demo** Jo. Using RTL. 2025");
  assert.throws(()=>references("[@absent]",entries));
});

import {publicationIssues} from "../src/document/technical";
test("publication issues map invalid register enums to their fence and ignore literal examples",()=>{
 const text="~~~wavedrom\n{reg:[{bits:1,enum:{x:2}}]}\n~~~\n\n~~~~\n~~~wavedrom\nbad\n~~~\n~~~~";
 assert.deepEqual(publicationIssues(text,false).filter(i=>i.code==="wave").map(i=>i.line),[1]);
});

test("literal citations do not need bibliography entries",()=>{
 assert.deepEqual(citedKeys("\\[@sample] <code>[@example]</code> [@real]"),["real"]);
});
test("diagnostics respect previous chapter numbering",()=>{
 const a=["![a](a.png)\n\n$$a$$","![b](b.png)\n\n$$b$$"];
 const plans=bookNumbering(a,false);
 const [first,second]=a.map((s,i)=>applyReplacementEdits(s,plans[i]!));
 assert.deepEqual(publicationIssues(second!,false,[first!]),[]);
});
test("book numbering updates generated chapter labels only",()=>{
 const a=["[2.图 2](b.md#om-fig-1)\n\n[手写](b.md#om-fig-1)\n\n![new](new.png)\n\n![a](a.png)",'<a id="om-fig-1"></a> **图 2**\n\n![b](b.png)'];
 const plans=bookNumbering(a,true,["a.md","b.md"]);
 const changed=a.map((s,i)=>applyReplacementEdits(s,plans[i]!));
 assert.match(changed[0]!,/^\[2\.图 3\]/);
 assert.match(changed[0]!,/\[手写\]/);
 assert.deepEqual(bookNumbering(changed,true,["a.md","b.md"]),[[],[]]);
});

import {movedLinks} from "../src/document/backlinks";
test("moves update inbound links and relative resources but preserve code",()=>{
 const root=path.resolve("docs"),a=path.join(root,"a.md"),b=path.join(root,"sub","b.md");
 const src="[see](a.md#t) \x60[](a.md)\x60";
 assert.equal(applyReplacementEdits(src,movedLinks(root,path.join(root,"read.md"),src,a,b)!),"[see](sub/b.md#t) \x60[](a.md)\x60");
 const image="![a](pic.png)";
 assert.equal(applyReplacementEdits(image,movedLinks(root,b,image,a,b)!),"![a](../pic.png)");
});
test("references deduplicate combined citations across independent chapters",()=>{
 assert.equal(references(["[@b; @a]","[@b]"],new Map([["a","A"],["b","B"]])),"- **b** B\n- **a** A");
});

test("numbering fix uses chapter offsets and is idempotent",()=>{
 const prior=['<a id="om-fig-1"></a> **图 1**\n\n![a](a.png)'];
 const source="![b](b.png)\n\n$$a$$";
 const changes=publicationIssues(source,true,prior).find(i=>i.changes)!.changes!;
 const result=applyReplacementEdits(source,changes);
 assert.match(result,/图 2/);assert.match(result,/\(1\)/);
 assert.equal(publicationIssues(result,true,prior).length,0);
});

import {dependencies,documentParts} from "../src/document/catalog";
test("Explorer classifies islands and navigates real technical blocks",()=>{
 const root=path.resolve("docs"),a=path.join(root,"a.md");
 const index=dependencies(root,["a","b","c"].map((n,i)=>({file:path.join(root,n+".md"),entry:catalogEntry(i?"":"[b](b.md)")})),a);
 assert.equal(index.outgoing.length,1);assert.equal(index.isolated[0]?.label,"c.md");
 assert.deepEqual(documentParts("~~~wavedrom\n{}\n~~~\n\n$$x$$\n\n![a](a.png)").map(p=>p.kind),["wavedrom","math"]);
});

test("BibTeX parses nested values, concatenation, comments, parenthesized entries and protected commas",()=>{
 const db=bibEntries('% @book{ignored,title="ignore"}\n@string{part="Intro"}\n@comment{ @book{dummy,} }\n@book(x+y, title=part # { to {{A}, year=wrong}}, author="Example, A.", year=2025,)');
 assert.deepEqual([...db],[["x+y","Example, A. Intro to A, year=wrong. 2025"]]);
 assert.deepEqual(citedKeys("See [@x+y; @arxiv/abc]"),["x+y","arxiv/abc"]);
 assert.throws(()=>bibEntries("@article{x,title={truncated}"));
});

import {missingCitations} from "../src/document/bibliography";
test("citation repair targets exact key occurrences in prose only",()=>{
 const source="\\[@bad] \x60[@bad]\x60 [@ok; @bad] <code>[@bad]</code>\n\n~~~\n[@bad]\n~~~";
 const start=source.indexOf("; @bad")+3;
 assert.deepEqual(missingCitations(source,new Set(["ok"])),[{key:"bad",start,end:start+3}]);
});
test("short table body row fix keeps escaped pipes and CRLF",()=>{
 const source="| A | B | C |\r\n|---|---|---|\r\n| a\\|b | c |\r\n";
 const issue=publicationIssues(source,false).find(i=>i.action);
 assert.ok(issue?.changes);
 assert.equal(applyReplacementEdits(source,issue.changes),source.slice(0,-2)+"  |\r\n");
});

test("BibTeX resolves forward cross-file inheritance and Unicode citations within limits",()=>{
  const entries=bibEntries(['@string{pub="Conf"}\n@inproceedings{章:一, title={Paper},crossref="p"}',
    '@proceedings(p,title=pub # " 1", editor="A",year=2026)\n@misc{empty}']);
  assert.equal(entries.get("p"),"A. Conf 1. 2026");
  assert.equal(entries.get("empty"),"empty");
  assert.equal(references("[@章:一]",entries),"- **章:一** A. Paper. 2026");
  assert.deepEqual(missingCitations("[@章:二]",new Set(entries.keys())),[{key:"章:二",start:2,end:5}]);
  assert.throws(()=>bibEntries('@book{a,crossref="b"}@book{b,crossref="a"}'),/Circular/);
  assert.throws(()=>bibEntries(["@book{x,}","@article{x,}"]),/Duplicate/);
  assert.throws(()=>bibEntries("书".repeat(350000)),/limit/);
});

test("BibLaTeX xdata, ids, diacritics and macros work across databases",()=>{
  const entries=bibEntries([
    '@string{series="Science "}\n@xdata{common,year=2024,organization={A \\& B}}\n@xdata{override,year=2025}',
    '@book{k, xdata={common, override},ids={old,旧名},title=series # {\\LaTeX{}: G{\\"o}del, Garc{\\\'i}a},year=2026}']);
  assert.equal(entries.get("k"),"A & B. Science LaTeX: Gödel, García. 2026");
  assert.equal(entries.has("common"),false);
  assert.equal(entries.get("旧名"),entries.get("k"));
  assert.deepEqual(missingCitations("[@old; @旧名]",new Set(entries.keys())),[]);
  assert.throws(()=>bibEntries("@book{a,xdata={b}}@xdata{b,xdata={a}}"),/Circular/);
  assert.throws(()=>bibEntries("@book{a,ids={b}}@book{b,}"),/Duplicate/);
  assert.throws(()=>bibEntries("@book{a,xdata={missing}}"),/Unknown/);
});

test("locators preserve exact repair spans and aliases produce a single reference",()=>{
  const db=bibEntries('@book{main,ids={old},title="Example"}');
  const text="中文 [-@old, p. 5; @main, ch. 1] [@absent, p. 2]";
  assert.deepEqual(citedKeys(text),["old","main","absent"]);
  const repairs=missingCitations(text,new Set(db.keys()));
  assert.deepEqual(repairs.map(r=>text.slice(r.start,r.end)),["absent"]);
  assert.equal(references("[-@old, p. 5; @main, ch. 1]",db),"- **main** Example");
});

test("keeps multiline Setext titles and underlines intact when inserting a TOC", () => {
  for (const eol of ["\n", "\r\n"]) {
    const title = ["First", "second", "======"].join(eol);
    const result = createOrUpdateToc(title);
    assert.ok(result.text.startsWith(title + eol + eol + "<!-- mde:toc -->"));
    assert.equal(inspectToc(result.text).outdated, false);
    assert.equal(createOrUpdateToc(result.text).edit, undefined);
  }
});

test("does not consume intervening prose across nested TOC start markers", () => {
  const text = "# First\n<!-- mde:toc -->\nkeep\n<!-- mde:toc -->\n<!-- /mde:toc -->";
  assert.throws(() => createOrUpdateToc(text), /marker/);
  assert.equal(inspectToc(text).endLine, undefined);
});

test("TOC labels retain literal code punctuation without creating formatting or HTML", () => {
  const result = createOrUpdateToc("# `<em>*x*</em> &amp;`");
  const html = new MarkdownIt({ html: true }).render(result.text);
  assert.match(html, /<a href="[^"]+">&lt;em&gt;\*x\*&lt;\/em&gt; &amp;amp;<\/a>/);
  assert.equal(inspectToc(result.text).outdated, false);
});

import { documentAnchors } from "../src/document/anchors";

test("anchor navigation and duplicate warnings track embedded newlines in code and titles", () => {
  const text = '# Same\r\n\r\n`a\r\nb` [link](p\r\n "title") <a id="same"></a>';
  assert.equal(documentAnchors(text).duplicates[0]?.line, 4);
  assert.equal(reviewBeforeExport(text).find(x => x.kind === "duplicate-anchor")?.line, 4);
});

test("matching id and name on one anchor do not block a safe heading rename", () => {
  const text = '# Before\n\n<a name="dest" id="dest"></a>\n\n[back](#before)';
  assert.deepEqual(documentAnchors(text).duplicates, []);
  assert.ok(renameHeading(text, 0, "After"));
  assert.equal(documentAnchors(text + '\n\n<a id="dest"></a>').duplicates.length, 1);
  assert.equal(renameHeading(text, 0, "Dest"), undefined);
});

test("heading links preserve literal entity text and math delimiters", () => {
  const label = "a &amp; b $x$";
  const link = headingLink(collectHeadings("# Example")[0]!, label);
  assert.equal(new MarkdownIt().renderInline(link), '<a href="#example">a &amp;amp; b $x$</a>');
  assert.equal(proseTokens(link)[1]!.children![1]!.content, label);
});

test("section boundaries skip descendants and stop at the next parent or sibling", () => {
  const text = "# A\n## B\n### C\n## D\n# E";
  assert.equal(sectionAt(text, 1)?.end, text.indexOf("## D"));
  assert.equal(sectionAt(text, 3)?.end, text.indexOf("# E"));
  assert.equal(sectionAt(text, 4)?.end, text.length);
});

import { blankFrontMatterLines } from "../src/document/frontmatter";
test("front matter masking keeps line widths, CRLF offsets and mixed body lines", () => {
  const header = "\uFEFF---\r\nx: 😀\n...";
  const source = header + "\r\nbody\r\nend";
  assert.equal(findFrontMatterRange(source)?.endOffset, header.length);
  assert.equal(blankFrontMatterLines(source), "    \n     \n   \nbody\nend");
  assert.equal(blankFrontMatterLines("---\r\nunclosed"), "---\r\nunclosed");
});

test("summary counts words and tasks for mixed scripts and checked tasks", () => {
  const text = "𠀀中文we’re中文here\n\n- [X] done\n- [ ] pending\n- [x] finished";
  const stats = writingSummary(text);
  assert.equal(stats.han, 5);
  assert.equal(stats.words, 5);
  assert.equal(stats.completed, 2);
  assert.equal(stats.total, 3);
});

test("escaped and inline-code anchors do not compete with HTML anchors", () => {
  const result = documentAnchors('text &lt;a id="fake"&gt;\n\n`<a id="fake">` <a name="real"></a>');
  assert.equal(result.has("fake"), false);
  assert.equal(result.has("real"), true);
  assert.deepEqual(result.duplicates, []);
});

test("terminology uses the first valid literal pair and ignores malformed entries", () => {
  const result = proseHints("Old old", ["Old=A=B", "Old=First", "Old=Second"]);
  assert.deepEqual(result, [{ start: 0, end: 3, replacement: "First", kind: "term" }]);
});

test("saturated terminology hints stay sorted by UTF-16 source position", () => {
  const text = "a ".repeat(200) + "b ".repeat(200);
  const hints = proseHints(text, ["b=Y", "a=X"]);
  assert.equal(hints.length, 300);
  assert.ok(hints.every((hint, i) => !i || hints[i-1]!.end <= hint.start));
});

test("a replacement starting outside a URL cannot consume its scheme", () => {
  assert.deepEqual(proseHints("see https://host/path", ["see https=visit"]), []);
});

test("writing hints respect inline HTML code and keyboard samples", () => {
  const source = "正文API <code>代码ABC <kbd>按键X</kbd></code> 尾部USB";
  const edits = proseHints(source, []).map(h => ({ ...h, newText: h.replacement }));
  assert.equal(applyReplacementEdits(source, edits), "正文 API <code>代码ABC <kbd>按键X</kbd></code> 尾部 USB");
});

test("term replacement excludes internal spacing edits and preserves adjacent prose", () => {
  const text = "旧API，新USB";
  const edits = proseHints(text, ["旧API=New API"]).map(h => ({ ...h, newText: h.replacement }));
  assert.equal(applyReplacementEdits(text, edits), "New API，新 USB");
});

test("Latin-only text keeps terminology and physical-unit hints without touching links", () => {
  const text = "Old 1.2V [Old 5V](https://a.org)";
  const edits = proseHints(text, ["Old=New"]).map(h => ({ ...h, newText: h.replacement }));
  assert.equal(applyReplacementEdits(text, edits), "New 1.2 V [Old 5V](https://a.org)");
});

test("citation masking respects HTML element boundaries", () => {
  assert.deepEqual(citedKeys("x <code /> [@a] <code>[@hidden]</code > [@b] <code-sample>[@c]</code-sample>"), ["a", "b", "c"]);
});

test("unbraced BibTeX comments cannot introduce entries on their line", () => {
  const db = bibEntries("@comment ignore @book{fake,title={wrong}}\r\n@book{real,title={Right}}");
  assert.deepEqual([...db], [["real", "Right"]]);
});

test("month overrides stay local to one bibliography", () => {
  assert.equal(bibEntries('@string{jan="一月"} @book{x,title=JAN}').get("x"), "一月");
  assert.equal(bibEntries("@book{x,title=Jan}").get("x"), "January");
});

test("grouped locators keep exact missing-key spans after Unicode text", () => {
  const source = "😀 [@a, 23  ;   -@例, p. 9; @b]";
  assert.deepEqual(citedKeys(source), ["a", "例", "b"]);
  assert.deepEqual(missingCitations(source, new Set(["a"])).map(m => source.slice(m.start, m.end)), ["例", "b"]);
});

test("term list uses source lines across code spans and ignores duplicate rules", () => {
  const hints = terminology("`a\r\nb`\r\nOld", ["Old=New", "Old=Other", "Old=A=B"]);
  assert.deepEqual(hints, [{ line: 2, label: "Old → New", slug: "" }]);
});

test("book numbering rejects misaligned or repeated destination paths", () => {
  assert.throws(() => bookNumbering(["# A"], false, []), /count mismatch/);
  assert.throws(() => bookNumbering(["# A", "# B"], false, ["a.md", "dir/../a.md"]), /Duplicate chapter/);
});

test("book reports case-sensitive HTML ids and case-folded headings consistently", () => {
  const [report] = bookReport([
    { file: "a.md", text: "[ok](b.md#HELLO) [bad](b.md#mixed)", rules: [] },
    { file: "b.md", text: '# Hello\n\n<a id="Mixed"></a>', rules: [] }
  ], false);
  assert.deepEqual(report!.map(r => r.label), ["Missing reference b.md#mixed"]);
});

test("cross-chapter numbering leaves ordinary links and custom labels intact", () => {
  const source = ["[1.Figure 9](b.md#title) [manual](b.md#om-fig-1)", "# Title\n\n![b](b.png)"];
  const changes = bookNumbering(source, false, ["a.md", "b.md"]);
  assert.deepEqual(changes[0], []);
});

test("catalog preserves standalone heading and link semantics across parser rules", () => {
  for (const source of [
    "---\r\ntitle: test\r\n---\r\n# [Home](a.md)\r\n[a][ref]\r\n![img](pic.png)\r\n\r\n[ref]: b.md",
    "# Heading\n[one](a.md) \n[two](#heading) `[code](x.md)`",
    "# Math\n$[hidden](x.md)$ [visible](y.md)",
    "# Notes[^a]\n\n[^a]: [inside](a.md)\n\n^[see [b](b.md)]"
  ]) {
    assert.deepEqual(catalogEntry(source), { headings: collectHeadings(source), links: localLinks(source) });
  }
});

test("ordinary catalog and review each parse the document once", t => {
  const source = "# Title\n\n<!-- mde:toc -->\n- [Title](#title)\n<!-- /mde:toc -->\n\n[other](a.md)";
  const runtime = require("markdown-it") as typeof MarkdownIt;
  const parse = t.mock.method(runtime.prototype, "parse");
  catalogEntry(source);
  assert.equal(parse.mock.callCount(), 1);
  reviewBeforeExport(source);
  assert.equal(parse.mock.callCount(), 2);
});
