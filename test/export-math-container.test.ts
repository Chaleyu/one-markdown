import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import {
  DEFAULT_EXPORT_PAPER,
  MarkdownExportError,
  markdownToPdf,
  markdownToTypst,
  measureMarkdownMathSvg
} from "../src/export";
import {
  fitMarkdownMathSizeToWidth,
  markdownMathPageContentWidthPt
} from "../src/export/markdown-math";
import { createTypstRuntime } from "../src/typst";

const SIX_ROOT_FORMULA = Array.from(
  { length: 6 },
  (_, index) =>
    String.raw`\sqrt{\alpha_{${index + 1}}^2+\beta_{${index + 1}}^2}`
).join("+");
const SEVEN_ROOT_FORMULA = Array.from(
  { length: 7 },
  (_, index) =>
    String.raw`\sqrt{\alpha_{${index + 1}}^2+\beta_{${index + 1}}^2}`
).join("+");
// Raster assertions need Poppler's pdftoppm, which is not bundled. Hosts
// without it still exercise the non-raster suites; these three cases make the
// external dependency explicit instead of failing with ENOENT.
const RASTER_TESTS_AVAILABLE = (() => {
  const probe = spawnSync("pdftoppm", ["-v"], {
    stdio: "ignore",
    windowsHide: true
  });
  return probe.error === undefined && probe.status === 0;
})();
if (process.env.ONE_MARKDOWN_REQUIRE_RASTER === "1" && !RASTER_TESTS_AVAILABLE) {
  throw new Error("PDF raster checks require pdftoppm on PATH.");
}
const rasterTest = RASTER_TESTS_AVAILABLE ? test : test.skip;

const BOUNDARY_FORMULA = [
  ...Array.from(
    { length: 4 },
    (_, index) =>
      String.raw`\sqrt{\alpha_{${index + 1}}^2+\beta_{${index + 1}}^2}`
  ),
  String.raw`\sqrt{\alpha_5^2+b_5^2}`
].join("+");

test("fits readable six-root inline math at depth ten and guards the actual Typst width", async () => {
  const depth = 10;
  const source = nestedMarkdown(depth, SIX_ROOT_FORMULA);
  const result = await markdownToTypst({
    source: {
      markdown: source,
      documentUri: "file:///workspace/deep-six.md"
    },
    resources: {
      readImage: () => Promise.reject(new Error("unexpected image"))
    },
    typst: {} as never
  });
  const asset = result.assets[0];
  assert.ok(asset);
  const size = measureMarkdownMathSvg(
    new TextDecoder().decode(asset.data),
    DEFAULT_EXPORT_PAPER
  );
  const availableWidthPt = bulletContainerWidth(depth);
  const fitted = fitMarkdownMathSizeToWidth(size, availableWidthPt);
  const markerLine = source
    .split("\n")
    .findIndex(line => line.includes("LXBEFORE"));

  assert.ok(fitted.effectiveBaseFontPt >= fitted.minimumBaseFontPt);
  assert.equal(fitted.widthPt, availableWidthPt);
  assert.match(
    result.typstSource,
    new RegExp(
      `#block\\(width: 100%\\)\\[#layout\\(mde-inline-math-area => \\[[\\s\\S]*?` +
        `LXBEFORE #if mde-inline-math-area\\.width \\+ 0\\.01pt < ` +
        `${formatNumber(size.widthPt * size.minimumBaseFontPt / size.effectiveBaseFontPt)}pt ` +
        `\\{ panic\\("MDE_MATH_LAYOUT_OVERFLOW\\(line=${markerLine}\\):` +
        `[\\s\\S]*?calc\\.min\\(${formatNumber(size.naturalWidthPt)}pt, mde-inline-math-area\\.width\\)` +
        `[\\s\\S]*?LXAFTER`
    )
  );
});

test("rejects seven-root inline math below the readable minimum with BOM and CRLF", async () => {
  const source = `\uFEFF${nestedMarkdown(10, SEVEN_ROOT_FORMULA, "\r\n")}`;
  const markerLine = source
    .split("\r\n")
    .findIndex(line => line.includes("LXBEFORE"));
  let compileCalls = 0;
  const typst = {
    compilePdf: async () => {
      compileCalls += 1;
      return {
        data: new TextEncoder().encode("%PDF-must-not-exist"),
        diagnostics: []
      };
    }
  } as unknown as Parameters<typeof markdownToPdf>[0]["typst"];

  await assert.rejects(
    markdownToPdf({
      source: {
        markdown: source,
        documentUri: "file:///workspace/deep-seven.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    }),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "math-layout-overflow");
      assert.equal(error.line, markerLine);
      assert.match(error.message, /below the 8\.40pt readable base size/);
      return true;
    }
  );
  assert.equal(compileCalls, 0);
});

rasterTest("actual Typst layout width adapts six roots in a multi-digit ordered list", {
  timeout: 300_000
}, async () => {
  const source = orderedListMarkdown(10, SIX_ROOT_FORMULA);
  const outputDirectory = path.resolve(
    process.env.MDE_MATH_CONTAINER_ACCEPTANCE_DIR ??
      ".acceptance/math-container-fix"
  );
  await mkdir(outputDirectory, { recursive: true });
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  let pdf: Uint8Array | undefined;
  try {
    const result = await markdownToPdf({
      source: {
        markdown: source,
        documentUri: "file:///workspace/ordered-layout-adapt.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    });
    pdf = result.pdf;
  } finally {
    await typst.dispose();
  }
  assert.ok(pdf);
  await writeFile(path.join(outputDirectory, "ordered-six.md"), source);
  await writeFile(path.join(outputDirectory, "ordered-six.pdf"), pdf);
  const page = await findTextPage(pdf, "LXBEFORE");
  const raster = await inspectPgm(
    pdf,
    outputDirectory,
    "ordered-six",
    source,
    10,
    SIX_ROOT_FORMULA,
    page
  );
  assert.equal(raster.detectedLongHorizontalRuns, 6);
  assert.equal(raster.beyondBody, false);
  await writeFile(
    path.join(outputDirectory, "ordered-layout-adaptation.json"),
    `${JSON.stringify({
      page,
      estimatedWidthPt: bulletContainerWidth(10),
      naturalWidthPt: raster.naturalWidthPt,
      visibleRadicalCount: raster.detectedLongHorizontalRuns,
      beyondBody: raster.beyondBody,
      result: "adapted to the actual Typst container width"
    }, null, 2)}\n`,
    "utf8"
  );
});

rasterTest("actual Typst width adapts math between ordered actual width and JS estimate", {
  timeout: 300_000
}, async () => {
  const source = orderedListMarkdown(10, BOUNDARY_FORMULA);
  const converted = await markdownToTypst({
    source: {
      markdown: source,
      documentUri: "file:///workspace/ordered-boundary-guard.md"
    },
    resources: {
      readImage: () => Promise.reject(new Error("unexpected image"))
    },
    typst: {} as never
  });
  const size = measureMarkdownMathSvg(
    new TextDecoder().decode(converted.assets[0]?.data),
    DEFAULT_EXPORT_PAPER
  );
  const estimatedWidthPt = bulletContainerWidth(10);
  assert.ok(size.naturalWidthPt > 274);
  assert.ok(size.naturalWidthPt < estimatedWidthPt);

  assert.match(
    converted.typstSource,
    /#layout\(mde-inline-math-area => \[[\s\S]*?mde-inline-math-area\.width[\s\S]*?calc\.min\([0-9.]+pt, mde-inline-math-area\.width\)/
  );

  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  let pdf: Uint8Array | undefined;
  try {
    const result = await markdownToPdf({
      source: {
        markdown: source,
        documentUri: "file:///workspace/ordered-boundary-guard.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    });
    pdf = result.pdf;
  } finally {
    await typst.dispose();
  }
  assert.ok(pdf);
  const outputDirectory = path.resolve(
    process.env.MDE_MATH_CONTAINER_ACCEPTANCE_DIR ??
      ".acceptance/math-container-fix"
  );
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, "ordered-boundary.md"),
    source,
    "utf8"
  );
  await writeFile(
    path.join(outputDirectory, "ordered-boundary.pdf"),
    pdf
  );
  const page = await findTextPage(pdf, "LXBEFORE");
  const raster = await inspectPgm(
    pdf,
    outputDirectory,
    "ordered-boundary",
    source,
    10,
    BOUNDARY_FORMULA,
    page,
    24
  );
  assert.equal(raster.detectedLongHorizontalRuns, 5);
  assert.equal(raster.beyondBody, false);
  await writeFile(
    path.join(outputDirectory, "ordered-boundary-layout-guard.json"),
    `${JSON.stringify({
      naturalWidthPt: size.naturalWidthPt,
      estimatedWidthPt,
      page,
      visibleRadicalCount: raster.detectedLongHorizontalRuns,
      beyondBody: raster.beyondBody,
      formulaLeft: raster.formulaLeft,
      formulaRight: raster.formulaRight,
      bodyRight: raster.bodyRight,
      result: "adapted through the actual Typst layout width"
    }, null, 2)}\n`,
    "utf8"
  );
});

test("keeps short inline math in headings, links, table cells, and footnotes", async () => {
  const source = [
    "# HEADINGBEFORE $\\sqrt{x}$ HEADINGAFTER",
    "",
    "[LINKBEFORE $\\sqrt{x}$ LINKAFTER](https://example.com)",
    "",
    "| Value |",
    "| --- |",
    "| TABLEBEFORE $\\sqrt{x}$ TABLEAFTER |",
    "",
    "FOOTNOTE root[^note].",
    "",
    "[^note]: FOOTNOTE BEFORE $\\sqrt{x}$ FOOTNOTE AFTER"
  ].join("\n");
  const result = await markdownToTypst({
    source: {
      markdown: source,
      documentUri: "file:///workspace/short-containers.md"
    },
    resources: {
      readImage: () => Promise.reject(new Error("unexpected image"))
    },
    typst: {} as never
  });

  assert.match(
    result.typstSource,
    new RegExp(
      "#layout\\(mde-inline-heading-area => \\[[\\s\\S]*?" +
        "= HEADINGBEFORE #if mde-inline-heading-area\\.width " +
        "\\+ 0\\.01pt < [0-9.]+pt [\\s\\S]*?" +
        "calc\\.min\\([0-9.]+pt, mde-inline-heading-area\\.width\\)" +
        "[^\\n]*HEADINGAFTER"
    )
  );
  assert.match(
    result.typstSource,
    new RegExp(
      "#layout\\(mde-inline-math-area => \\[[\\s\\S]*?" +
        "#link\\(\"https://example\\.com\"\\)" +
        "\\[LINKBEFORE #if mde-inline-math-area\\.width " +
        "\\+ 0\\.01pt < [0-9.]+pt [\\s\\S]*?" +
        "calc\\.min\\([0-9.]+pt, mde-inline-math-area\\.width\\)" +
        "[^\\n]*LINKAFTER\\]"
    )
  );
  assert.match(
    result.typstSource,
    new RegExp(
      "mde-table-atom\\(\\[TABLEBEFORE #if mde-table-width " +
        "\\+ 0\\.01pt < [0-9.]+pt [\\s\\S]*?" +
        "calc\\.min\\([0-9.]+pt, mde-table-width\\)" +
        "[^\\n]*TABLEAFTER\\]"
    )
  );
  assert.match(
    result.typstSource,
    new RegExp(
      "#footnote\\[#block\\(width: 100%\\)" +
        "\\[#layout\\(mde-inline-math-area => \\[" +
        "[\\s\\S]*?FOOTNOTE BEFORE #if mde-inline-math-area\\.width " +
        "\\+ 0\\.01pt < [0-9.]+pt [\\s\\S]*?" +
        "calc\\.min\\([0-9.]+pt, mde-inline-math-area\\.width\\)" +
        "[^\\n]*FOOTNOTE AFTER"
    )
  );
});

rasterTest("renders fitted six-root math and same-line short math into real PDFs", {
  timeout: 300_000
}, async () => {
  const outputDirectory = path.resolve(
    process.env.MDE_MATH_CONTAINER_ACCEPTANCE_DIR ??
      ".acceptance/math-container-fix"
  );
  await mkdir(outputDirectory, { recursive: true });
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const sixSource = nestedMarkdown(10, SIX_ROOT_FORMULA);
    const sixPath = path.join(outputDirectory, "deep-six.md");
    await writeFile(sixPath, sixSource, "utf8");
    const sixHash = hash(sixSource);
    const sixPdf = await markdownToPdf({
      source: {
        markdown: sixSource,
        documentUri: `file:///${sixPath.replaceAll("\\", "/")}`
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    });
    const sixPdfPath = path.join(outputDirectory, "deep-six.pdf");
    await writeFile(sixPdfPath, sixPdf.pdf);
    assert.equal(hash(await readFile(sixPath, "utf8")), sixHash);
    assert.equal(sixPdf.sourceHash, sixHash);
    assert.equal(pdfMagic(sixPdf.pdf), "%PDF-");
    const sixRaster = await inspectPgm(
      sixPdf.pdf,
      outputDirectory,
      "deep-six",
      sixSource,
      10,
      SIX_ROOT_FORMULA
    );
    assert.equal(sixRaster.detectedLongHorizontalRuns, 6);
    assert.equal(sixRaster.beyondBody, false);
    assert.ok(sixRaster.formulaLeft >= sixRaster.bodyLeft);
    assert.ok(sixRaster.formulaRight <= sixRaster.bodyRight + 2);

    const sevenSource = nestedMarkdown(10, SEVEN_ROOT_FORMULA);
    const sevenPath = path.join(outputDirectory, "deep-seven.md");
    await writeFile(sevenPath, sevenSource, "utf8");
    const sevenHash = hash(sevenSource);
    await rm(path.join(outputDirectory, "deep-seven.pdf"), { force: true });
    let sevenError: MarkdownExportError | undefined;
    await assert.rejects(
      markdownToPdf({
        source: {
          markdown: sevenSource,
          documentUri: `file:///${sevenPath.replaceAll("\\", "/")}`
        },
        resources: {
          readImage: () => Promise.reject(new Error("unexpected image"))
        },
        typst
      }),
      error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "math-layout-overflow");
        sevenError = error;
        return true;
      }
    );
    assert.equal(hash(await readFile(sevenPath, "utf8")), sevenHash);
    assert.ok(sevenError);

    const shortSource = [
      "\uFEFFSource with BOM and CRLF.",
      "",
      "# HEADINGBEFORE $\\sqrt{x}$ HEADINGAFTER",
      "",
      "[LINKBEFORE $\\sqrt{x}$ LINKAFTER](https://example.com)",
      "",
      "| Value |",
      "| --- |",
      "| TABLEBEFORE $\\sqrt{x}$ TABLEAFTER |",
      "",
      "FOOTNOTE root[^note].",
      "",
      "[^note]: FOOTNOTE BEFORE $\\sqrt{x}$ FOOTNOTE AFTER"
    ].join("\r\n");
    const shortPath = path.join(outputDirectory, "short-containers.md");
    await writeFile(shortPath, shortSource, "utf8");
    const shortHash = hash(shortSource);
    const shortPdf = await markdownToPdf({
      source: {
        markdown: shortSource,
        documentUri: `file:///${shortPath.replaceAll("\\", "/")}`
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    });
    const shortPdfPath = path.join(outputDirectory, "short-containers.pdf");
    await writeFile(shortPdfPath, shortPdf.pdf);
    assert.equal(hash(await readFile(shortPath, "utf8")), shortHash);
    assert.equal(shortPdf.sourceHash, shortHash);
    assert.equal(pdfMagic(shortPdf.pdf), "%PDF-");
    await writePngPreview(
      shortPdf.pdf,
      outputDirectory,
      "short-containers-page"
    );

    const positions = await textPositions(shortPdf.pdf);
    assert.ok(positions.headingBefore);
    assert.ok(positions.headingAfter);
    assert.equal(positions.headingBefore[5], positions.headingAfter[5]);
    assert.ok(positions.linkBefore);
    assert.ok(positions.linkAfter);
    assert.equal(positions.linkBefore[5], positions.linkAfter[5]);
    assert.ok(positions.tableBefore);
    assert.ok(positions.tableAfter);
    assert.equal(positions.tableBefore[5], positions.tableAfter[5]);
    assert.ok(positions.footnoteBefore);
    assert.ok(positions.footnoteAfter);
    assert.equal(positions.footnoteBefore[5], positions.footnoteAfter[5]);

    await writeFile(
      path.join(outputDirectory, "evidence.json"),
      `${JSON.stringify({
        deepSix: {
          sourceHash: sixHash,
          pdfBytes: sixPdf.pdf.byteLength,
          naturalWidthPt: sixRaster.naturalWidthPt,
          availableWidthPt: sixRaster.availableWidthPt,
          minimumBaseFontPt: sixRaster.minimumBaseFontPt,
          effectiveBaseFontPt: sixRaster.effectiveBaseFontPt,
          visibleRadicalCount: sixRaster.detectedLongHorizontalRuns,
          beyondBody: sixRaster.beyondBody,
          formulaLeft: sixRaster.formulaLeft,
          formulaRight: sixRaster.formulaRight,
          bodyRight: sixRaster.bodyRight,
          png: "deep-six-raster.png"
        },
        deepSeven: {
          sourceHash: sevenHash,
          result: "typed math-layout-overflow before Typst compilation",
          line: sevenError?.line,
          message: sevenError?.message
        },
        shortContainers: {
          sourceHash: shortHash,
          pdfBytes: shortPdf.pdf.byteLength,
          headingSameLine:
            positions.headingBefore?.[5] === positions.headingAfter?.[5],
          linkSameLine:
            positions.linkBefore?.[5] === positions.linkAfter?.[5],
          tableSameLine:
            positions.tableBefore?.[5] === positions.tableAfter?.[5],
          footnoteSameLine:
            positions.footnoteBefore?.[5] === positions.footnoteAfter?.[5],
          png: "short-containers-page.png"
        }
      }, null, 2)}\n`,
      "utf8"
    );
  } finally {
    await typst.dispose();
  }
});

test("does not replace malformed math with a layout fallback", async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    await assert.rejects(
      markdownToPdf({
        source: {
          markdown: `# Bad\n\n- nested\n  - value $\\frac{1}$`,
          documentUri: "file:///workspace/malformed-nested.md"
        },
        resources: {
          readImage: () => Promise.reject(new Error("unexpected image"))
        },
        typst
      }),
      error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "invalid-math");
        assert.equal(error.line, 3);
        return true;
      }
    );
  } finally {
    await typst.dispose();
  }
});

function nestedMarkdown(
  depth: number,
  formula: string,
  eol = "\n"
): string {
  const lines = [
    "# Nested math",
    "",
    "OUTER before.",
    ""
  ];
  for (let level = 1; level <= depth; level += 1) {
    lines.push(`${"  ".repeat(level - 1)}- LEVEL ${level}`);
  }
  lines.push(
    `${"  ".repeat(depth)}> LXBEFORE $${formula}$ LXAFTER`,
    "",
    "OUTER after."
  );
  return lines.join(eol);
}

function orderedListMarkdown(depth: number, formula: string): string {
  const lines = ["# Ordered nested math", ""];
  let indent = "";
  for (let level = 1; level <= depth; level += 1) {
    for (let item = 1; item <= 9; item += 1) {
      lines.push(`${indent}${item}. LEVEL ${level} ITEM ${item}`);
    }
    lines.push(`${indent}10. LEVEL ${level}`);
    indent += "    ";
  }
  lines.push(`${indent}> LXBEFORE $${formula}$ LXAFTER`, "");
  return lines.join("\n");
}

function bulletContainerWidth(depth: number): number {
  return markdownMathPageContentWidthPt(DEFAULT_EXPORT_PAPER) -
    depth * 1.5 * DEFAULT_EXPORT_PAPER.fontSizePt -
    2 * DEFAULT_EXPORT_PAPER.fontSizePt;
}

async function inspectPgm(
  pdf: Uint8Array,
  outputDirectory: string,
  name: string,
  source = nestedMarkdown(10, SIX_ROOT_FORMULA),
  depth = 10,
  formula = SIX_ROOT_FORMULA,
  pageNumber = 1,
  minimumRunPixels = 24
): Promise<{
  readonly detectedLongHorizontalRuns: number;
  readonly beyondBody: boolean;
  readonly formulaLeft: number;
  readonly formulaRight: number;
  readonly bodyLeft: number;
  readonly bodyRight: number;
  readonly naturalWidthPt: number;
  readonly availableWidthPt: number;
  readonly minimumBaseFontPt: number;
  readonly effectiveBaseFontPt: number;
}> {
  const pdfPath = path.join(outputDirectory, `${name}-raster.pdf`);
  await writeFile(pdfPath, pdf);
  const prefix = path.join(outputDirectory, `${name}-raster`);
  await run("pdftoppm", [
    "-f", String(pageNumber), "-l", String(pageNumber),
    "-singlefile", "-gray", "-r", "144",
    pdfPath, prefix
  ]);
  await run("pdftoppm", [
    "-f", String(pageNumber), "-l", String(pageNumber),
    "-singlefile", "-png", "-r", "144",
    pdfPath, prefix
  ]);
  const raster = parsePgm(await readFile(`${prefix}.pgm`));
  const pageWidthPt = 595.276;
  const marginPx = 18 * 72 / 25.4 * raster.width / pageWidthPt;
  const bodyLeftPx = marginPx;
  const bodyRightPx =
    (pageWidthPt - 18 * 72 / 25.4) * raster.width / pageWidthPt;
  const { maxX, maxLongRuns, formulaBandY } = scanRadicals(raster, minimumRunPixels);
  let formulaLeft = raster.width;
  let formulaRight = -1;
  for (
    let y = Math.max(0, formulaBandY - 3);
    y <= Math.min(raster.height - 1, formulaBandY + 3);
    y += 1
  ) {
    for (let x = 0; x < raster.width; x += 1) {
      if (raster.pixels[y * raster.width + x]! < 245) {
        formulaLeft = Math.min(formulaLeft, x);
        formulaRight = Math.max(formulaRight, x);
      }
    }
  }
  const convert = (await import("../src/export/markdown-to-typst"))
    .markdownToTypst;
  const plain = await convert({
    source: {
      markdown: source,
      documentUri: "file:///workspace/metrics.md"
    },
    resources: {
      readImage: () => Promise.reject(new Error("unexpected image"))
    },
    typst: {} as never
  });
  const svg = new TextDecoder().decode(plain.assets[0]?.data);
  const size = measureMarkdownMathSvg(svg, DEFAULT_EXPORT_PAPER);
  const availableWidthPt = bulletContainerWidth(depth);
  const fitted = fitMarkdownMathSizeToWidth(size, availableWidthPt);
  return {
    detectedLongHorizontalRuns: maxLongRuns,
    beyondBody: maxX > bodyRightPx + 2,
    formulaLeft,
    formulaRight,
    bodyLeft: bodyLeftPx,
    bodyRight: bodyRightPx,
    naturalWidthPt: size.naturalWidthPt,
    availableWidthPt,
    minimumBaseFontPt: fitted.minimumBaseFontPt,
    effectiveBaseFontPt: fitted.effectiveBaseFontPt
  };
}

// Poppler can snap adjacent overbars to opposite sides of a pixel
// boundary. Project each two-row band onto x so a thick bar counts once.
function scanRadicals(raster: ReturnType<typeof parsePgm>, minimumRunPixels: number) {
  const { pixels, width, height } = raster;
  let maxX = -1, maxLongRuns = 0, formulaBandY = -1;
  for (let y = 0; y < height; y++) {
    let run = 0, runs = 0;
    const start = y * width;
    for (let x = 0; x < width; x++) {
      if (pixels[start + x]! < 245 || (y + 1 < height && pixels[start + width + x]! < 245)) {
        if (++run === minimumRunPixels) runs++;
        maxX = Math.max(maxX, x);
      } else {
        run = 0;
      }
    }
    if (runs > maxLongRuns) {
      maxLongRuns = runs;
      formulaBandY = y;
    }
  }
  return { maxX, maxLongRuns, formulaBandY };
}

test("radical counting tolerates a one-pixel baseline split but detects missing overbars", () => {
  const width = 240, height = 6;
  const pixels = Buffer.alloc(width * height, 255);
  const raster = { width, height, pixels };
  for (let i = 0; i < 6; i++) {
    const start = (2 + i % 2) * width + i * 40;
    pixels.fill(0, start, start + 26);
  }
  assert.equal(scanRadicals(raster, 24).maxLongRuns, 6);
  pixels.fill(255, 3 * width + 200, 3 * width + 226);
  assert.equal(scanRadicals(raster, 24).maxLongRuns, 5);
  pixels.fill(0, 5 * width + 200, 5 * width + 226);
  assert.equal(scanRadicals(raster, 24).maxLongRuns, 5);
});

function parsePgm(buffer: Buffer): {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
} {
  let index = 0;
  const tokens: string[] = [];
  while (tokens.length < 4) {
    while (
      index < buffer.length &&
      /\s/.test(String.fromCharCode(buffer[index]!))
    ) {
      index += 1;
    }
    if (buffer[index] === 0x23) {
      while (buffer[index] !== 0x0a) {
        index += 1;
      }
      continue;
    }
    const start = index;
    while (index < buffer.length && !/\s/.test(
      String.fromCharCode(buffer[index]!)
    )) {
      index += 1;
    }
    tokens.push(buffer.subarray(start, index).toString("ascii"));
  }
  index += 1;
  if (tokens[0] !== "P5") {
    throw new Error(`Expected binary PGM, received ${tokens[0]}`);
  }
  const width = Number(tokens[1]);
  const height = Number(tokens[2]);
  const pixels = buffer.subarray(index, index + width * height);
  if (pixels.length !== width * height) {
    throw new Error("Truncated PGM raster");
  }
  return { width, height, pixels };
}

async function findTextPage(
  pdfData: Uint8Array,
  needle: string
): Promise<number> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs")
  ).href;
  const loading = pdfjs.getDocument({
    data: pdfData.slice(),
    disableFontFace: true,
    useSystemFonts: false
  });
  const pdf = await loading.promise;
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const content = await (await pdf.getPage(pageNumber)).getTextContent();
      if (
        content.items.some(
          item => "str" in item && item.str.includes(needle)
        )
      ) {
        return pageNumber;
      }
    }
  } finally {
    await loading.destroy();
  }
  throw new Error(`Text marker not found in PDF: ${needle}`);
}

async function textPositions(
  pdfData: Uint8Array
): Promise<Record<string, readonly number[] | null>> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs")
  ).href;
  const loading = pdfjs.getDocument({
    data: pdfData.slice(),
    disableFontFace: true,
    useSystemFonts: false
  });
  const pdf = await loading.promise;
  try {
    const content = await (await pdf.getPage(1)).getTextContent();
    const find = (needle: string) => {
      const item = content.items.find(candidate =>
        "str" in candidate && candidate.str.includes(needle)
      );
      return item && "transform" in item
        ? item.transform
        : null;
    };
    return {
      headingBefore: find("HEADINGBEFORE"),
      headingAfter: find("HEADINGAFTER"),
      linkBefore: find("LINKBEFORE"),
      linkAfter: find("LINKAFTER"),
      tableBefore: find("TABLEBEFORE"),
      tableAfter: find("TABLEAFTER"),
      footnoteBefore: find("FOOTNOTE BEFORE"),
      footnoteAfter: find("FOOTNOTE AFTER")
    };
  } finally {
    await loading.destroy();
  }
}

async function writePngPreview(
  pdf: Uint8Array,
  outputDirectory: string,
  name: string
): Promise<void> {
  const pdfPath = path.join(outputDirectory, `${name}.pdf`);
  await writeFile(pdfPath, pdf);
  await run("pdftoppm", [
    "-f", "1", "-l", "1", "-singlefile", "-png", "-r", "144",
    pdfPath, path.join(outputDirectory, name)
  ]);
}

function pdfMagic(pdf: Uint8Array): string {
  return new TextDecoder("ascii").decode(pdf.subarray(0, 5));
}

function hash(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function formatNumber(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function run(command: string, args: readonly string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"]
    });
    let stderr = "";
    child.stderr.on("data", chunk => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", code => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited ${code}: ${stderr}`));
      }
    });
  });
}
