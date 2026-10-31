import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import MarkdownIt from "markdown-it";
import { parseFragment } from "parse5";

import * as exportApi from "../src/export";
import {
  DEFAULT_EXPORT_PAPER,
  MARKDOWN_MATH_DELIMITERS,
  installMarkdownMathPlugin,
  markdownToPdf,
  markdownToTypst,
  measureMarkdownMathSvg,
  renderMarkdownMathSvg
} from "../src/export";
import * as typstApi from "../src/typst";
import { createTypstRuntime } from "../src/typst";

test("uses only standard LaTeX math delimiters and exposes no Typst math mode", () => {
  assert.deepEqual(MARKDOWN_MATH_DELIMITERS, {
    inline: "$",
    display: "$$"
  });
  assert.equal("resolveMarkdownMathEngine" in exportApi, false);
  assert.equal("typstMathToTypstMarkup" in exportApi, false);
  assert.equal("renderTypstFragmentSvg" in typstApi, false);
  assert.equal("buildFragmentDocument" in typstApi, false);

  const markdown = new MarkdownIt().use(installMarkdownMathPlugin);
  const inline = markdown.parseInline("$x^2$", {})[0]?.children?.[0];
  assert.equal(inline?.type, "math_inline");
  assert.equal(inline?.content, "x^2");
});

test("renders a balanced math placeholder through MarkdownIt without nested spans", () => {
  const markdown = new MarkdownIt().use(installMarkdownMathPlugin);
  const html = markdown.render("Equation $x^2$.");
  const document = parseFragment(html);
  const spans = findElements(document, "span");
  const placeholder = spans.filter(element =>
    getAttribute(element, "class")?.split(/\s+/).includes("mde-math")
  );

  assert.equal((html.match(/<span\b/g) ?? []).length, 1);
  assert.equal((html.match(/<\/span>/g) ?? []).length, 1);
  assert.equal(spans.length, 1);
  assert.equal(placeholder.length, 1);
  const placeholderElement = placeholder[0];
  assert.ok(placeholderElement);
  assert.equal(
    findElements(placeholderElement, "span").length,
    0,
    "the placeholder status must not introduce a nested span"
  );
  assert.match(textContent(placeholderElement), /Rendering latex math/);
  assert.equal(
    getAttribute(placeholderElement, "data-math-source"),
    "x^2"
  );
});

test("follows conservative math boundaries around currency, escapes, code, and unclosed dollars", () => {
  const markdown = new MarkdownIt().use(installMarkdownMathPlugin);
  const html = markdown.render([
    "Currency $5 and $10 must remain prose.",
    "Escaped \\$x$ remains literal.",
    "Inline code `$y$` remains code.",
    "",
    "```text",
    "$z$",
    "```",
    "",
    "Unclosed $open remains literal.",
    "",
    "$$ x + y $$",
    "",
    "$$ x + y $$ TAIL_AFTER_INLINE_DISPLAY",
    "",
    "$$",
    "x + y",
    "$$",
    "",
    "$$",
    "x + y",
    "$$ TAIL_AFTER_INVALID_BLOCK_CLOSE"
  ].join("\n"));
  const document = parseFragment(html);
  const math = findElements(document, "span").filter(element =>
    getAttribute(element, "class")?.split(/\s+/).includes("mde-math")
  );

  assert.equal(math.length, 3);
  assert.match(html, /Currency \$5 and \$10 must remain prose\./);
  assert.match(html, /Escaped \$x\$ remains literal\./);
  assert.match(html, /<code>\$y\$<\/code>/);
  assert.match(html, /<code class="language-text">\$z\$/);
  assert.match(html, /Unclosed \$open remains literal\./);
  assert.match(html, /TAIL_AFTER_INLINE_DISPLAY/);
  assert.match(html, /TAIL_AFTER_INVALID_BLOCK_CLOSE/);
  assert.equal(
    math.filter(element =>
      getAttribute(element, "data-math-display") === "true"
    ).length,
    3
  );
});

test("sizes display math from natural SVG dimensions and caps only wide formulas", async () => {
  const fraction = await renderMarkdownMathSvg(
    "\\frac{1}{2}",
    { display: true }
  );
  const fractionSize = measureMarkdownMathSvg(
    fraction,
    DEFAULT_EXPORT_PAPER
  );
  assert.ok(fractionSize.naturalWidthPt > 0);
  assert.ok(
    fractionSize.widthPt < fractionSize.maxWidthPt / 2,
    "a small fraction must keep its natural width"
  );
  assert.equal(fractionSize.constrained, false);

  const longExpression = Array.from(
    { length: 80 },
    (_, index) => `x_{${index}}`
  ).join(" + ");
  const wide = await renderMarkdownMathSvg(
    longExpression,
    { display: true }
  );
  const wideSize = measureMarkdownMathSvg(wide, DEFAULT_EXPORT_PAPER);
  assert.ok(wideSize.naturalWidthPt > wideSize.maxWidthPt);
  assert.equal(wideSize.constrained, true);
  assert.equal(wideSize.widthPt, wideSize.maxWidthPt);
});

test("keeps Typst fences as ordinary code while exporting LaTeX formulas to PDF", {
  timeout: 120_000
}, async () => {
  const runtime = createTypstRuntime({
    readAsset: path => readFile(path)
  });
  const result = await markdownToTypst({
    source: {
      markdown: [
        "Inline $x^2$.",
        "",
        "$$",
        "\\frac{1}{2}",
        "$$",
        "",
        "```typst",
        "$ sum_(k=1)^n k $",
        "#table(columns: 2, [A], [B])",
        "```"
      ].join("\n"),
      documentUri: "file:///workspace/latex-only.md"
    },
    resources: {
      readImage: () => Promise.reject(new Error("unexpected image"))
    },
    typst: runtime
  });

  assert.equal(runtime.state, "idle");
  assert.equal(result.assets.length, 2);
  assert.ok(
    result.assets.every(asset => asset.source === "LaTeX math formula")
  );
  assert.match(result.typstSource, /height: [0-9.]+pt/);
  assert.match(result.typstSource, /#image\("[^"]+", width: [0-9.]+pt\)/);
  assert.doesNotMatch(
    result.typstSource,
    /#image\("\/assets\/[^"]+\.svg", width: 100%\)/
  );
  assert.match(result.typstSource, /lang: "typst"/);
  assert.match(result.typstSource, /sum_\(k=1\)\^n k/);

  const pdf = await markdownToPdf({
    source: {
      markdown: [
        "Inline $x^2$.",
        "",
        "$$",
        "\\frac{1}{2}",
        "$$"
      ].join("\n"),
      documentUri: "file:///workspace/latex-math-pdf.md",
      documentVersion: 1
    },
    resources: {
      readImage: () => Promise.reject(new Error("unexpected image"))
    },
    typst: runtime
  });
  assert.equal(
    new TextDecoder("ascii").decode(pdf.pdf.subarray(0, 5)),
    "%PDF-"
  );
});

interface DomNode {
  readonly nodeName: string;
  readonly tagName?: string;
  readonly value?: string;
  readonly attrs?: ReadonlyArray<{ readonly name: string; readonly value: string }>;
  readonly childNodes?: readonly DomNode[];
}

function findElements(root: DomNode, tagName: string): DomNode[] {
  const result: DomNode[] = [];
  for (const child of root.childNodes ?? []) {
    if (child.tagName === tagName) {
      result.push(child);
    }
    result.push(...findElements(child, tagName));
  }
  return result;
}

function getAttribute(node: DomNode, name: string): string | undefined {
  return node.attrs?.find(attribute => attribute.name === name)?.value;
}

function textContent(node: DomNode): string {
  if (node.nodeName === "#text") {
    return node.value ?? "";
  }
  return (node.childNodes ?? []).map(textContent).join("");
}
