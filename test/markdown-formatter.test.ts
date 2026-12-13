import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import MarkdownIt from "markdown-it";

import {
  format,
  MarkdownFormatError,
  validateLiteralCodePreservation
} from "../src/document/markdown-formatter";

test("formats a complete Markdown document idempotently", async () => {
  const source = "# Title\n\n\n-   one\n-   two\n";
  const once = await format(source);
  const twice = await format(once);

  assert.equal(once, "# Title\n\n- one\n- two\n");
  assert.equal(twice, once);
});

test("preserves CRLF with the default automatic end-of-line mode", async () => {
  const source = "# Title\r\n\r\n-   one\r\n";
  const formatted = await format(source);

  assert.equal(formatted, "# Title\r\n\r\n- one\r\n");
  assert.equal(/(^|[^\r])\n/.test(formatted), false);
  assert.equal(await format(formatted), formatted);
});

test("keeps fenced Mermaid, WaveDrom, Typst and pre content exact", async () => {
  const source = [
    "# Literal code",
    "",
    "```mermaid",
    "graph TD",
    "  A[中文] --> B",
    "```",
    "",
    "```wavedrom",
    '{ signal: ["clk", "data"] }',
    "```",
    "",
    "```typst",
    "$ frac(1, 2) $",
    "```",
    "",
    "Inline `a  b` remains literal.",
    "",
    "<pre>",
    "  keep   this",
    "</pre>",
    ""
  ].join("\n");

  const formatted = await format(source);

  assert.deepEqual(fencedCode(formatted), fencedCode(source));
  assert.match(formatted, /Inline `a  b` remains literal\./);
  assert.match(formatted, /<pre>\n {2}keep {3}this\n<\/pre>/);
  assert.equal(await format(formatted), formatted);
});

test("accepts quoted and nested-list fences without changing rendered semantics", async () => {
  const source = [
    ">   ```js",
    ">   const value = 1;",
    ">   ```",
    "",
    "- item",
    "",
    "  ```mermaid",
    "  graph TD",
    "    A --> B",
    "  ```",
    ""
  ].join("\n");
  const markdown = new MarkdownIt();

  const formatted = await format(source);

  assert.equal(markdown.render(formatted), markdown.render(source));
  assert.match(formatted, /const value = 1;/);
  assert.match(formatted, /graph TD/);
});

test("allows proseWrap always without treating soft wraps as code changes", async () => {
  const source = [
    "# Prose",
    "",
    "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu.",
    ""
  ].join("\n");

  const formatted = await format(source, {
    printWidth: 24,
    proseWrap: "always"
  });

  assert.ok(formatted.split(/\r?\n/).length > source.split(/\r?\n/).length);
  assert.match(formatted, /alpha beta gamma/);
});

test("handles GFM tables, references, footnotes and Chinese", async () => {
  const source = [
    "| Name | Value |",
    "| :--- | ---: |",
    "| 中文 | `a\\|b` |",
    "",
    "[ref]: https://example.com \"Title\"",
    "",
    "Footnote[^1] and [link][ref].",
    "",
    "[^1]: 脚注内容",
    ""
  ].join("\n");

  const formatted = await format(source);

  assert.match(formatted, /\| 中文\s+\| `a\\\|b`\s+\|/);
  assert.match(formatted, /\[ref\]: https:\/\/example\.com "Title"/);
  assert.match(formatted, /Footnote\[\^1\] and \[link\]\[ref\]\./);
  assert.match(formatted, /\[\^1\]: 脚注内容/);
  assert.equal(await format(formatted), formatted);
});

test("preserves rendered semantics for emphasis, inline code and links", async () => {
  const source = [
    "# 中文标题",
    "",
    "段落 **粗体**、`a  b` 与 [站点][site]。",
    "",
    "[site]: https://example.com/path",
    ""
  ].join("\n");
  const markdown = new MarkdownIt();

  const formatted = await format(source);

  assert.equal(markdown.render(formatted), markdown.render(source));
  assert.match(formatted, /`a  b`/);
});

test("rejects formatting output that changes parsed literal code", () => {
  assert.throws(
    () =>
      validateLiteralCodePreservation(
        "# Code\n\n`keep  this`\n",
        "# Code\n\n`changed`\n"
      ),
    error =>
      error instanceof MarkdownFormatError &&
      error.code === "LITERAL_CODE_CHANGED"
  );
});

test("validates narrow public options without loading configuration", async () => {
  await assert.rejects(
    format("# Title\n", { printWidth: 0 }),
    error =>
      error instanceof MarkdownFormatError &&
      error.code === "INVALID_OPTIONS"
  );
  await assert.rejects(
    format("# Title\n", {
      proseWrap: "invalid"
    } as unknown as Parameters<typeof format>[1]),
    error =>
      error instanceof MarkdownFormatError &&
      error.code === "INVALID_OPTIONS"
  );

  const formatted = await format("# Title\n", {
    endOfLine: "lf",
    printWidth: 100,
    proseWrap: "preserve",
    tabWidth: 2,
    useTabs: false
  });
  assert.equal(formatted, "# Title\n");
});

test("does not execute or load workspace Prettier JavaScript config", async () => {
  const previousCwd = process.cwd();
  const directory = await mkdtemp(path.join(tmpdir(), "one-markdown-format-"));
  await writeFile(
    path.join(directory, ".prettierrc.cjs"),
    "throw new Error('workspace Prettier config must not run');\n",
    "utf8"
  );
  try {
    process.chdir(directory);
    assert.equal(await format("# Title\n"), "# Title\n");
  } finally {
    process.chdir(previousCwd);
    await rm(directory, { recursive: true, force: true });
  }
});

function fencedCode(source: string): Array<{
  language: string;
  content: string;
}> {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const records: Array<{ language: string; content: string }> = [];
  for (let index = 0; index < lines.length; index++) {
    const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[index] ?? "");
    if (!opening?.[1]) {
      continue;
    }
    const character = opening[1][0];
    const marker = opening[1];
    if (!character) {
      continue;
    }
    const language = (opening[2] ?? "").trim().split(/\s+/, 1)[0] ?? "";
    const content: string[] = [];
    for (index++; index < lines.length; index++) {
      const line = lines[index] ?? "";
      if (
        new RegExp(
          `^ {0,3}${escapeRegExp(character)}{${marker.length},}\\s*$`
        ).test(line)
      ) {
        break;
      }
      content.push(line);
    }
    records.push({ language, content: content.join("\n") });
  }
  return records;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("literal comparison checks fence metadata as well as content", () => {
  assert.throws(() => validateLiteralCodePreservation("~~~ts\nx\n~~~", "~~~js\nx\n~~~"), MarkdownFormatError);
});

test("literal code in image labels is checked", () => {
  assert.throws(() => validateLiteralCodePreservation("![`a`](img)", "![`b`](img)"), MarkdownFormatError);
});

test("pre attributes containing angle brackets do not leak into the literal body", () => {
  validateLiteralCodePreservation('<pre title="a > b">keep</pre>', '<pre title="c > d">keep</pre>');
  assert.throws(() => validateLiteralCodePreservation("<pre>one</pre>", "<pre>two</pre>"));
});

test("formatting masks YAML ending in dots and preserves a CRLF-only header", async () => {
  const prefix = "\uFEFF---\r\ntitle:    中文\r\n...\r\n\r\n";
  const output = await format(prefix + "-   text");
  assert.equal(output, prefix + "- text\r\n");
  assert.equal(await format(output), output);
  assert.equal(await format(prefix), prefix);
});
