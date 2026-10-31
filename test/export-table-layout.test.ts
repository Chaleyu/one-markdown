import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { MarkdownExportError, markdownToPdf, markdownToTypst } from "../src/export";
import { readTableLayoutError } from "../src/export/table-layout";
import { createTypstRuntime } from "../src/typst";

const directory = path.resolve(".acceptance/table-layout-fix");
const resources = { readImage: async () => { throw new Error("unexpected image"); } };
const columns = Array.from({ length: 18 }, (_, i) => String(i + 1).padStart(2, "0"));
const wide = [
  "# Wide table", "", "| " + columns.map(c => `H${c}`).join(" | ") + " |",
  "| " + columns.map(() => "---").join(" | ") + " |",
  ...Array.from({ length: 8 }, (_, i) => "| " + columns.map(c => `W${String(i + 1).padStart(2, "0")}C${c}`).join(" | ") + " |"),
  "", "WIDETABLEEND 宽表后的中文正文完整。"
].join("\n");

interface PdfItem { text: string; x: number; y: number; width: number; height: number }
async function inspect(data: Uint8Array) {
  const moduleName = "pdfjs-dist/legacy/build/pdf.mjs";
  const pdfjs = await import(moduleName) as typeof import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = pdfjs.getDocument({ data: data.slice() });
  const document = await loading.promise;
  const pages: Array<{ text: string; items: PdfItem[] }> = [];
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
  return pages;
}

async function exportPdf(markdown: string, name: string) {
  const typst = createTypstRuntime({ readAsset: p => readFile(p) });
  try {
    const result = await markdownToPdf({ source: { markdown, documentUri: `file:///workspace/${name}.md` }, resources, typst });
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, `${name}.pdf`), result.pdf);
    await writeFile(path.join(directory, `${name}.typ`), result.typstSource);
    const pages = await inspect(result.pdf);
    await writeFile(path.join(directory, `${name}-text.json`), JSON.stringify(pages, null, 2));
    return { result, pages };
  } finally { await typst.dispose(); }
}

test("wraps the 18-column regression without shrinking, overlapping or losing split cell text", {
  timeout: 180_000
}, async () => {
  const { result, pages } = await exportPdf(wide, "wide-fixed");
  assert.equal(pages.length, 1);
  assert.equal(result.sourceHash, createHash("sha256").update(wide).digest("hex"));
  const page = pages[0]!;
  const header = page.items.find(item => item.text === "H01")!;
  const footer = page.items.find(item => item.text.startsWith("WIDETABLEEND"))!;
  assert.ok(header && footer, "header and final paragraph must both be present");
  const tableItems = page.items.filter(item => item.text.trim() && item.y <= header.y + 0.1 && item.y > footer.y + 3);
  const bodyItems = tableItems.filter(item => item.y < header.y - 3);
  const margin = 18 * 72 / 25.4;
  const pitch = (595.2756 - 2 * margin) / 18;
  const grouped: PdfItem[][] = Array.from({ length: 18 }, () => []);
  for (const item of tableItems) {
    const col = Math.floor((item.x - margin) / pitch);
    assert.ok(col >= 0 && col < 18, JSON.stringify(item));
    assert.ok(item.x >= margin + col * pitch + 2 - 0.05);
    assert.ok(item.x + item.width <= margin + (col + 1) * pitch - 2 + 0.05, JSON.stringify(item));
    assert.ok(item.height >= 10.4, "table text must retain the 10.5pt body size");
    if (bodyItems.includes(item)) grouped[col]!.push(item);
  }
  let overlaps = 0;
  for (let a = 0; a < tableItems.length; a++) for (let b = a + 1; b < tableItems.length; b++) {
    const left = tableItems[a]!, right = tableItems[b]!;
    if (Math.abs(left.y - right.y) < 0.25 && Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x) > 0.25) overlaps++;
  }
  assert.equal(overlaps, 0);
  // Reassemble by column then visual line order: wrapped fragments must not be
  // mistaken for missing cells merely because they are separate PDF text runs.
  grouped.forEach((items, index) => {
    const actual = items.sort((a, b) => b.y - a.y || a.x - b.x).map(item => item.text).join("").replace(/\s/g, "");
    const expected = Array.from({ length: 8 }, (_, row) => `W${String(row + 1).padStart(2, "0")}C${columns[index]}`).join("");
    assert.equal(actual, expected);
  });
  await writeFile(path.join(directory, "wide-fixed-evidence.json"), JSON.stringify({
    sourceSha256: result.sourceHash, pages: pages.length, reconstructedCells: 144,
    columnHeaders: 18, overlaps, minimumFontPt: Math.min(...tableItems.map(item => item.height)),
    finalMarkerPresent: true, allGlyphRunsInsideTheirColumns: true
  }, null, 2));
});

test("keeps ordinary long tables breakable with repeated headers and all 180 rows", {
  timeout: 180_000
}, async () => {
  const markdown = ["# Long table", "", "| LongHeaderA | LongHeaderB | LongHeaderC |", "| --- | --- | --- |",
    ...Array.from({ length: 180 }, (_, row) => `| L${String(row + 1).padStart(3, "0")}A 中文行${row + 1} | L${String(row + 1).padStart(3, "0")}B detail | L${String(row + 1).padStart(3, "0")}C 末列 |`), "", "LONGTABLEEND 中文末段保留。"].join("\n");
  const { pages } = await exportPdf(markdown, "long-table-fixed");
  assert.equal(pages.length, 5);
  for (const page of pages) for (const header of ["LongHeaderA", "LongHeaderB", "LongHeaderC"]) assert.ok(page.text.includes(header));
  const compact = pages.map(page => page.text).join("").replace(/\s/g, "");
  for (let row = 1; row <= 180; row++) for (const column of ["A", "B", "C"]) assert.equal(compact.split(`L${String(row).padStart(3, "0")}${column}`).length, 2);
  assert.ok(compact.includes("LONGTABLEEND中文末段保留。"));
});

test("preserves short rich cells and wraps code, Chinese and combining graphemes", {
  timeout: 180_000
}, async () => {
  const markdown = ["# Mixed table", "", "| Plain | Code | Rich | Math | Unicode |", "| :--- | --- | :---: | ---: | --- |",
    "| 中文内容必须完整保留且可以换行中文内容必须完整保留 | `identifier0123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZ` | **粗体** [链接](https://example.com) | $x_i^2$ | Café ENDUNICODE |",
    "", "> - | NestedA | NestedB |", ">   | --- | --- |", ">   | SOURCEKEEP | NESTEDEND |",
    "", "MIXEDTABLEEND"].join("\r\n");
  const { pages, result } = await exportPdf(markdown, "mixed-table-fixed");
  assert.equal(pages.length, 1);
  const compact = pages[0]!.text.replace(/\s/g, "");
  for (const value of ["中文内容必须完整保留且可以换行中文内容必须完整保留", "identifier0123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZ", "粗体", "链接", "Café", "ENDUNICODE", "SOURCEKEEP", "NESTEDEND", "MIXEDTABLEEND"]) assert.ok(compact.normalize("NFC").includes(value.normalize("NFC")), value);
  assert.doesNotMatch(compact, /[\u0000\uFFFD]/);
  assert.match(result.typstSource, /code: true/);
  assert.match(result.typstSource, /#link\("https:\/\/example.com"\)/);
  assert.equal(result.assets.length, 1);
});

test("rejects unsupported emoji instead of returning missing glyphs or splitting emoji sequences", async () => {
  for (const emoji of ["☕", "😀", "👩‍💻", "🇨🇳", "1️⃣"]) {
    let calls = 0;
    await assert.rejects(markdownToPdf({
      source: { markdown: `| A | B |\n| --- | --- |\n| ${emoji} | keep |`, documentUri: "file:///emoji.md" }, resources,
      typst: { compilePdf: async () => { calls++; throw new Error("must not compile"); } } as unknown as Parameters<typeof markdownToPdf>[0]["typst"]
    }), error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "table-glyph-unsupported");
      assert.equal(error.line, 2);
      return true;
    });
    assert.equal(calls, 0);
  }
});

test("rejects excessive columns before PDF compilation and retains original Markdown lines", async () => {
  const table = "| " + Array.from({ length: 40 }, () => "A").join(" | ") + " |\r\n| " + Array.from({ length: 40 }, () => "---").join(" | ") + " |";
  let calls = 0;
  await assert.rejects(markdownToPdf({
    source: { markdown: "\uFEFF---\r\ntitle: meta\r\n---\r\n\r\n" + table, documentUri: "file:///wide.md" }, resources,
    typst: { compilePdf: async () => { calls++; throw new Error("must not compile"); } } as unknown as Parameters<typeof markdownToPdf>[0]["typst"]
  }), error => {
    assert.ok(error instanceof MarkdownExportError);
    assert.equal(error.code, "table-layout-overflow");
    assert.equal(error.line, 4);
    return true;
  });
  assert.equal(calls, 0);
});

test("rejects rich overflow and actual nested-container overflow with a specific source diagnostic", {
  timeout: 180_000
}, async () => {
  const rich = "| A | B |\n| --- | --- |\n| **" + "W".repeat(120) + "** | keep |";
  const nested = ["- outer", "  - inner", "    - third", "      - fourth", "",
    ...wide.split("\n").slice(2).map(line => "        " + line)].map(line => "> " + line).join("\n");
  const evidence: Array<{ code: string; line: number | undefined; message: string }> = [];
  for (const [markdown, expectedLine] of [[rich, 2], [nested, 5]] as const) {
    const typst = createTypstRuntime({ readAsset: p => readFile(p) });
    try {
      await assert.rejects(markdownToPdf({ source: { markdown, documentUri: "file:///overflow.md" }, resources, typst }), error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "table-layout-overflow");
        assert.equal(error.line, expectedLine);
        assert.match(error.message, /cannot fit/);
        evidence.push({ code: error.code, line: error.line, message: error.message });
        return true;
      });
    } finally { await typst.dispose(); }
  }
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "typed-error-evidence.json"), JSON.stringify(evidence, null, 2));
});

test("does not reinterpret arbitrary compiler failures as table overflow", async () => {
  assert.equal(readTableLayoutError(new Error("unrelated compiler error")), undefined);
  const error = readTableLayoutError(new Error('Typst error: MDE_TABLE_LAYOUT_OVERFLOW(line=19): Cannot fit this cell.\"'));
  assert.ok(error instanceof MarkdownExportError);
  assert.equal(error.code, "table-layout-overflow");
  assert.equal(error.line, 19);
  assert.equal(error.message, "Cannot fit this cell.");
  // The conversion API keeps its source hash tied to the unmodified Markdown.
  const typst = createTypstRuntime({ readAsset: p => readFile(p) });
  const source = "| A | B |\n| --- | --- |\n| x | y |";
  try {
    const result = await markdownToTypst({ source: { markdown: source, documentUri: "file:///plain.md" }, resources, typst });
    assert.equal(result.sourceHash, createHash("sha256").update(source).digest("hex"));
    assert.equal(typst.state, "idle");
  } finally { await typst.dispose(); }
});
