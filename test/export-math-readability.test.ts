import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  DEFAULT_EXPORT_PAPER, MarkdownExportError, markdownToPdf,
  measureMarkdownMathSvg, renderMarkdownMathSvg
} from "../src/export";
import { readMathLayoutError } from "../src/export/markdown-math";
import { createTypstRuntime } from "../src/typst";

const directory = path.resolve(".acceptance/long-math-fix");
const resources = { readImage: async () => { throw new Error("unexpected image"); } };
const fractions = Array.from({ length: 24 }, (_, i) => String.raw`\frac{x_{${i + 1}}^2+${i + 1}}{y_{${i + 1}}+${i + 2}}`);
const extremeDisplay = fractions.join("+") + String.raw`+\boxed{\Omega_{\mathrm{TAIL}}=997}`;
function roots(count: number) {
  return Array.from({ length: count }, (_, i) => String.raw`a_{${i + 1}}+\sqrt{b_{${i + 1}}}`).join("+") + String.raw`+\boxed{\Gamma_{\mathrm{INLINEEND}}=991}`;
}

async function exportPdf(markdown: string, name: string, paper?: Parameters<typeof markdownToPdf>[0]["paper"]) {
  const typst = createTypstRuntime({ readAsset: p => readFile(p) });
  try {
    const result = await markdownToPdf({ source: { markdown, documentUri: `file:///workspace/${name}.md` }, resources, typst, paper });
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, `${name}.md`), markdown);
    await writeFile(path.join(directory, `${name}.typ`), result.typstSource);
    await writeFile(path.join(directory, `${name}.pdf`), result.pdf);
    for (const [i, asset] of result.assets.entries()) await writeFile(path.join(directory, `${name}-${i + 1}.svg`), asset.data);
    const moduleName = "pdfjs-dist/legacy/build/pdf.mjs";
    const pdfjs = await import(moduleName) as typeof import("pdfjs-dist/legacy/build/pdf.mjs");
    const loading = pdfjs.getDocument({ data: result.pdf.slice() });
    const document = await loading.promise;
    const pages: Array<{ text: string; items: Array<{ text: string; x: number; y: number; width: number; height: number }> }> = [];
    try {
      for (let page = 1; page <= document.numPages; page++) {
        const content = await (await document.getPage(page)).getTextContent();
        const items = content.items.filter(item => "str" in item).map(item => {
          if (!("str" in item)) throw new Error("unreachable");
          return { text: item.str, x: item.transform[4]!, y: item.transform[5]!, width: item.width, height: item.height };
        });
        pages.push({ text: items.map(item => item.text).join(" "), items });
      }
    } finally { await loading.destroy(); }
    await writeFile(path.join(directory, `${name}-text.json`), JSON.stringify(pages, null, 2));
    return { result, pages };
  } finally { await typst.dispose(); }
}

test("rejects previously successful microscopic display and inline formulas before PDF compilation", async () => {
  const evidence: unknown[] = [];
  for (const [tex, display] of [[extremeDisplay, true], [roots(16), false]] as const) {
    let compileCalls = 0;
    const markdown = "\uFEFF" + ["---", "title: metadata", "---", "", ...(display ? ["$$", tex, "$$"] : [`中文前 $${tex}$ 中文后`])].join("\r\n");
    await assert.rejects(markdownToPdf({
      source: { markdown, documentUri: "file:///unreadable.md" }, resources,
      typst: { compilePdf: async () => { compileCalls++; return { data: new TextEncoder().encode("%PDF-unreadable"), diagnostics: [] }; } } as unknown as Parameters<typeof markdownToPdf>[0]["typst"]
    }), error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "math-layout-overflow");
      assert.equal(error.line, 4);
      assert.match(error.message, /3\.96pt|5\.18pt/);
      assert.match(error.message, /8\.40pt/);
      assert.match(error.message, /standard LaTeX aligned/);
      evidence.push({ display, code: error.code, line: error.line, message: error.message });
      return true;
    });
    assert.equal(compileCalls, 0);
  }
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "rejected-extreme.json"), JSON.stringify(evidence, null, 2));
});

test("reports actual MathJax base size without treating normal scripts as body text", async () => {
  const svg = await renderMarkdownMathSvg(roots(9), { display: false });
  const size = measureMarkdownMathSvg(svg, DEFAULT_EXPORT_PAPER);
  assert.equal(size.constrained, true);
  assert.ok(size.effectiveBaseFontPt > 9 && size.effectiveBaseFontPt < 9.2);
  assert.equal(size.minimumBaseFontPt, 8.4);
  const small = await renderMarkdownMathSvg("x_i^2", { display: false });
  for (const [fontSizePt, minimum] of [[6, 6], [8, 8], [10.5, 8.4], [24, 19.2]]) {
    const measured = measureMarkdownMathSvg(small, { ...DEFAULT_EXPORT_PAPER, fontSizePt: fontSizePt! });
    assert.ok(Math.abs(measured.minimumBaseFontPt - minimum!) < 1e-9);
    assert.ok(measured.effectiveBaseFontPt >= measured.minimumBaseFontPt);
  }
});

test("promotes readable constrained inline math without stretching the preceding Chinese", {
  timeout: 180_000
}, async () => {
  const markdown = ["# Readable inline", "", `INLINEPREFIX 中文行内公式前 $${roots(9)}$ 中文行内公式后 INLINESUFFIX`, "", "正常段落继续使用原来的两端对齐规则。".repeat(14), "", "INLINEFINAL"].join("\n");
  const { result, pages } = await exportPdf(markdown, "readable-inline");
  assert.equal(pages.length, 1);
  assert.equal(result.assets.length, 1);
  assert.equal(result.sourceHash, createHash("sha256").update(markdown).digest("hex"));
  assert.match(result.typstSource, /#set par\(justify: true/);
  assert.match(result.typstSource, /#block\(width: 100%, breakable: false\)/);
  const prefix = pages[0]!.items.find(item => item.text === "INLINEPREFIX")!;
  assert.ok(prefix);
  const before = pages[0]!.items.filter(item => item.text.trim() && Math.abs(item.y - prefix.y) < 0.1).sort((a, b) => a.x - b.x);
  const span = Math.max(...before.map(item => item.x + item.width)) - Math.min(...before.map(item => item.x));
  assert.ok(span < 230, `preceding line unexpectedly stretched to ${span}pt`);
  for (let i = 1; i < before.length; i++) assert.ok(before[i]!.x - before[i - 1]!.x - before[i - 1]!.width < 19);
  const text = pages.map(page => page.text).join("").replace(/\s/g, "");
  for (const expected of ["INLINEPREFIX中文行内公式前", "中文行内公式后INLINESUFFIX", "INLINEFINAL"]) assert.ok(text.includes(expected));
  const size = measureMarkdownMathSvg(new TextDecoder().decode(result.assets[0]!.data), result.paper);
  assert.ok(size.effectiveBaseFontPt >= size.minimumBaseFontPt);
  await writeFile(path.join(directory, "inline-layout-evidence.json"), JSON.stringify({ prefixSpanPt: span, effectiveBaseFontPt: size.effectiveBaseFontPt, minimumBaseFontPt: size.minimumBaseFontPt, pages: pages.length, allMarkers: true, sourceHash: result.sourceHash }, null, 2));
});

test("accepts explicitly authored aligned rows and a larger paper without changing LaTeX", {
  timeout: 180_000
}, async () => {
  const rows = Array.from({ length: 4 }, (_, i) => "&" + fractions.slice(i * 6, i * 6 + 6).join("+"));
  rows[3] += String.raw`+\boxed{\Omega_{\mathrm{TAIL}}=997}`;
  const aligned = String.raw`\begin{aligned}` + rows.join(String.raw`\\`) + String.raw`\end{aligned}`;
  const markdown = ["# Explicit aligned", "", "ALIGNEDBEFORE", "", "$$", aligned, "$$", "", "ALIGNEDAFTER"].join("\n");
  const { result, pages } = await exportPdf(markdown, "explicit-aligned");
  assert.equal(pages.length, 1);
  const svg = new TextDecoder().decode(result.assets[0]!.data);
  assert.equal((svg.match(/data-mml-node="mfrac"/g) ?? []).length, 24);
  assert.match(svg, /data-mml-node="mtable"/);
  assert.ok(pages[0]!.text.includes("ALIGNEDAFTER"));
  assert.equal(result.sourceHash, createHash("sha256").update(markdown).digest("hex"));
  const largerSource = `LARGEBEFORE\n\n$$\n${roots(10)}\n$$\n\nLARGEAFTER`;
  await assert.rejects(exportPdf(largerSource, "borderline-a4"), { code: "math-layout-overflow", line: 2 });
  const larger = await exportPdf(largerSource, "larger-paper", { pageSize: "a3" });
  assert.equal(larger.pages.length, 1);
  const size = measureMarkdownMathSvg(new TextDecoder().decode(larger.result.assets[0]!.data), larger.result.paper);
  assert.equal(size.constrained, false);
  assert.ok(size.effectiveBaseFontPt >= size.minimumBaseFontPt);
});

test("keeps styled prefixes and suffixes around a promoted inline formula", { timeout: 180_000 }, async () => {
  const { pages } = await exportPdf(`**BOLDBEFORE $${roots(7)}$ BOLDAFTER**\n\n[LINKBEFORE $${roots(7)}$ LINKAFTER](https://example.com)\n\nSTYLEFINAL`, "styled-inline");
  const text = pages.map(page => page.text).join("").replace(/\s/g, "");
  for (const marker of ["BOLDBEFORE", "BOLDAFTER", "LINKBEFORE", "LINKAFTER", "STYLEFINAL"]) assert.ok(text.includes(marker));
});

test("rejects actual nested-container overflow with a typed source line", { timeout: 180_000 }, async () => {
  const markdown = ["- outer", "  - inner", "    - third", "      - fourth", "", `        中文前 $${roots(9)}$ 中文后`].map(line => "> " + line).join("\n");
  const typst = createTypstRuntime({ readAsset: p => readFile(p) });
  let evidence: unknown;
  try {
    await assert.rejects(markdownToPdf({ source: { markdown, documentUri: "file:///nested-math.md" }, resources, typst }), error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "math-layout-overflow");
      assert.equal(error.line, 5);
      assert.match(error.message, /aligned/);
      evidence = { code: error.code, line: error.line, message: error.message };
      return true;
    });
  } finally { await typst.dispose(); }
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "rejected-container.json"), JSON.stringify(evidence, null, 2));
  assert.equal(readMathLayoutError(new Error("unrelated error")), undefined);
});
