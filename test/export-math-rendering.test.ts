import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  DEFAULT_EXPORT_PAPER,
  MarkdownExportError,
  markdownToPdf,
  measureMarkdownMathSvg,
  renderMarkdownMathSvg
} from "../src/export";
import { assertValidMathJaxSvg } from "../src/export/math-diagnostics";
import { renderTexToSvg } from "../src/export/mathjax";
import { createTypstRuntime } from "../src/typst";

interface FormulaFixture {
  readonly name: string;
  readonly source: string;
}

const FORMULAS: readonly FormulaFixture[] = [
  { name: "fraction", source: String.raw`\frac{1}{2}` },
  { name: "square-root", source: String.raw`\sqrt{x^2+y^2}` },
  { name: "summation", source: String.raw`\sum_{k=1}^{n} k` },
  { name: "integral", source: String.raw`\int_{0}^{1} x^2\,dx` },
  {
    name: "pmatrix",
    source: String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`
  },
  {
    name: "cases",
    source: String.raw`\begin{cases}x,&x>0\\-x,&x\le0\end{cases}`
  },
  {
    name: "aligned",
    source: String.raw`\begin{aligned}a&=b+c\\d&=e-f\end{aligned}`
  },
  {
    name: "greek",
    source: String.raw`\alpha+\beta+\Gamma+\Omega`
  }
];

const LONG_FORMULA = Array.from(
  { length: 8 },
  (_, index) =>
    String.raw`\frac{k^2+${index + 1}k+${index + 1}}{k^2+${index + 2}k+${index + 2}}`
).join(" + ");

test("renders representative LaTeX into self-contained assets and a real PDF", {
  timeout: 300_000
}, async () => {
  const acceptanceDirectory = path.resolve(
    process.env.MDE_MATH_ACCEPTANCE_DIR ?? ".acceptance/math"
  );
  await mkdir(acceptanceDirectory, { recursive: true });

  const displayBlocks = FORMULAS.map(formula => [
    "$$",
    formula.source,
    "$$",
    ""
  ]).flat();
  const markdown = [
    "# Math acceptance",
    "",
    "Inline before $x_i^2$ and after.",
    "",
    ...displayBlocks,
    "$$",
    LONG_FORMULA,
    "$$",
    ""
  ].join("\n");
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });

  try {
    const result = await markdownToPdf({
      source: {
        markdown,
        documentUri: "file:///workspace/math-acceptance.md",
        documentVersion: 1
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    });

    assert.equal(
      new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
      "%PDF-"
    );
    assert.ok(result.pdf.byteLength > 5_000);
    assert.equal(result.assets.length, FORMULAS.length + 2);
    assert.equal(new Set(result.assets.map(asset => asset.path)).size, result.assets.length);
    assert.ok(
      result.assets.every((asset, index) =>
        asset.path === `/assets/export-${index + 1}.svg`
      )
    );
    assert.ok(
      result.assets.every(asset =>
        asset.mediaType === "image/svg+xml" &&
        asset.source === "LaTeX math formula"
      )
    );

    assert.match(
      result.typstSource,
      /#layout\(mde-inline-math-area => \[[\s\S]*?Inline before #if mde-inline-math-area\.width [\s\S]*?calc\.min\([0-9.]+pt, mde-inline-math-area\.width\)[\s\S]*?height: [0-9.]+pt[\s\S]*?and after\./
    );

    const evidence: Array<{
      readonly name: string;
      readonly source: string;
      readonly assetPath: string;
      readonly byteLength: number;
      readonly sha256: string;
      readonly width: string;
      readonly height: string;
      readonly viewBox: string;
      readonly naturalWidthPt: number;
      readonly naturalHeightPt: number;
      readonly constrained: boolean;
      readonly mathMlNodes: readonly string[];
      readonly glyphs: readonly string[];
    }> = [];
    for (const [index, asset] of result.assets.entries()) {
      const svg = new TextDecoder().decode(asset.data);
      assert.match(svg, /^<svg\b/);
      assert.match(svg, /\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      assert.doesNotMatch(svg, /data-mml-node="merror"/);
      assert.doesNotMatch(svg, /<foreignObject\b/i);
      assertInternalSvgReferences(svg);

      const size = measureMarkdownMathSvg(svg, DEFAULT_EXPORT_PAPER);
      assert.ok(size.naturalWidthPt > 0);
      assert.ok(size.naturalHeightPt > 0);
      assert.ok(size.widthPt <= size.maxWidthPt);

      const width = readAttribute(svg, "width");
      const height = readAttribute(svg, "height");
      const viewBox = readAttribute(svg, "viewBox");
      assert.ok(width && height && viewBox);
      const fixture = index === 0
        ? {
            name: "inline-subsuperscript",
            source: "x_i^2"
          }
        : index === FORMULAS.length + 1
          ? { name: "long", source: LONG_FORMULA }
          : {
              name: FORMULAS[index - 1]?.name ?? `formula-${index}`,
              source: FORMULAS[index - 1]?.source ?? ""
            };
      evidence.push({
        name: fixture.name,
        source: fixture.source,
        assetPath: asset.path,
        byteLength: asset.data.byteLength,
        sha256: createHash("sha256").update(asset.data).digest("hex"),
        width,
        height,
        viewBox,
        naturalWidthPt: size.naturalWidthPt,
        naturalHeightPt: size.naturalHeightPt,
        constrained: size.constrained,
        mathMlNodes: uniqueMatches(svg, /data-mml-node="([^"]+)"/g),
        glyphs: uniqueMatches(svg, /data-c="([^"]+)"/g)
      });
      await writeFile(
        path.join(acceptanceDirectory, `${String(index + 1).padStart(2, "0")}-${fixture.name}.svg`),
        svg
      );
    }

    const longEvidence = evidence.find(item => item.name === "long");
    assert.ok(longEvidence, "the long formula must have rendering evidence");
    assert.equal(longEvidence.constrained, true);
    const longAsset = result.assets[result.assets.length - 1];
    assert.ok(longAsset);
    const longSize = measureMarkdownMathSvg(
      new TextDecoder().decode(longAsset.data),
      DEFAULT_EXPORT_PAPER
    );
    assert.match(
      result.typstSource,
      new RegExp(
        `#image\\("${escapeRegExp(longEvidence.assetPath)}", width: ${formatNumber(longSize.widthPt)}pt\\)`
      )
    );

    const pdfEvidence = {
      pdfMagic: "%PDF-",
      pdfBytes: result.pdf.byteLength,
      pdfSha256: createHash("sha256").update(result.pdf).digest("hex"),
      assetCount: result.assets.length,
      inlineEvidence: evidence[0],
      formulas: evidence
    };
    await writeFile(path.join(acceptanceDirectory, "valid-math.pdf"), result.pdf);
    await writeFile(
      path.join(acceptanceDirectory, "rendering-evidence.json"),
      `${JSON.stringify(pdfEvidence, null, 2)}\n`
    );
  } finally {
    await typst.dispose();
  }
});

test("rejects malformed and unknown TeX before creating PDF success", async () => {
  const cases = [
    {
      source: String.raw`\frac{1}`,
      reason: String.raw`Missing argument for \frac`
    },
    {
      source: String.raw`\oenUnknown{1}`,
      reason: String.raw`Undefined control sequence \oenUnknown`
    },
    {
      source: String.raw`\frac{1}{2`,
      reason: "Missing close brace"
    }
  ];
  for (const { source, reason } of cases) {
    let compileCalls = 0;
    const typst = {
      compilePdf: async () => {
        compileCalls++;
        return {
          data: new TextEncoder().encode("%PDF-success-that-must-not-exist"),
          diagnostics: []
        };
      }
    } as unknown as Parameters<typeof markdownToPdf>[0]["typst"];

    await assert.rejects(
      markdownToPdf({
        source: {
          markdown: ["$$", source, "$$"].join("\n"),
          documentUri: "file:///workspace/invalid-math.md"
        },
        resources: {
          readImage: () => Promise.reject(new Error("unexpected image"))
        },
        typst
      }),
      error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "invalid-math");
        assert.match(error.message, new RegExp(escapeRegExp(reason)));
        return true;
      },
      `invalid TeX must fail export: ${source}`
    );
    assert.equal(compileCalls, 0, `Typst must not create a PDF for: ${source}`);
  }
});

test("result validation rejects hidden MathJax merror nodes and unusable dimensions", () => {
  assert.throws(
    () => assertValidMathJaxSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1ex" height="1ex">' +
      '<g data-mml-node="merror"></g></svg>'
    ),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "invalid-math");
      assert.match(error.message, /error node/);
      return true;
    }
  );
  assert.throws(
    () => assertValidMathJaxSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="0ex" height="1ex"></svg>'
    ),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "invalid-math");
      assert.match(error.message, /dimensions/);
      return true;
    }
  );
});

test("attaches a wrapper-provided Markdown line without swallowing math errors", async () => {
  const evidence: Array<{
    readonly source: string;
    readonly display: boolean;
    readonly code: string;
    readonly line: number | undefined;
    readonly message: string;
  }> = [];
  await assert.rejects(
    renderMarkdownMathSvg(
      String.raw`\frac{1}`,
      { display: true, line: 48 }
    ),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "invalid-math");
      assert.equal(error.line, 48);
      assert.match(
        error.message,
        /MathJax could not render the formula: Missing argument for \\frac\./
      );
      evidence.push({
        source: String.raw`\frac{1}`,
        display: true,
        code: error.code,
        line: error.line,
        message: error.message
      });
      return true;
    }
  );
  await assert.rejects(
    renderMarkdownMathSvg(
      String.raw`\oenUnknown{1}`,
      { display: false, line: 12 }
    ),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "invalid-math");
      assert.equal(error.line, 12);
      assert.match(
        error.message,
        /MathJax could not render the formula: Undefined control sequence \\oenUnknown\./
      );
      evidence.push({
        source: String.raw`\oenUnknown{1}`,
        display: false,
        code: error.code,
        line: error.line,
        message: error.message
      });
      return true;
    }
  );
  const acceptanceDirectory = path.resolve(
    process.env.MDE_MATH_ACCEPTANCE_DIR ?? ".acceptance/math"
  );
  await mkdir(acceptanceDirectory, { recursive: true });
  await writeFile(
    path.join(acceptanceDirectory, "source-line-evidence.json"),
    `${JSON.stringify({
      convention: "zero-based MarkdownExportError.line",
      displayAndInline: evidence
    }, null, 2)}\n`
  );
});

test("keeps explicit same-expression user macros and isolates later formulas", async () => {
  const newCommand = String.raw`\newcommand{\isolatedsquare}[1]{#1^2}\isolatedsquare{3}`;
  const def = String.raw`\def\isolatedcube#1{#1^3}\isolatedcube{2}`;
  const rejectedLeaks: Array<{
    readonly source: string;
    readonly code: string;
    readonly message: string;
  }> = [];

  const [newCommandSvg, defSvg] = await Promise.all([
    renderTexToSvg(newCommand, { display: true }),
    renderTexToSvg(def, { display: true })
  ]);
  assert.match(newCommandSvg, /data-mml-node="msup"/);
  assert.match(defSvg, /data-mml-node="msup"/);

  for (const leakedUse of [
    String.raw`\isolatedsquare{4}`,
    String.raw`\isolatedcube{3}`
  ]) {
    await assert.rejects(
      renderTexToSvg(leakedUse, { display: true }),
      error => {
        assert.ok(error instanceof MarkdownExportError);
        assert.equal(error.code, "invalid-math");
        rejectedLeaks.push({
          source: leakedUse,
          code: error.code,
          message: error.message
        });
        return true;
      },
      `a later independent formula must not inherit: ${leakedUse}`
    );
  }

  const acceptanceDirectory = path.resolve(
    process.env.MDE_MATH_ACCEPTANCE_DIR ?? ".acceptance/math"
  );
  await mkdir(acceptanceDirectory, { recursive: true });
  await writeFile(
    path.join(acceptanceDirectory, "macro-isolation-evidence.json"),
    `${JSON.stringify({
      accepted: [
        {
          source: newCommand,
          scope: "newcommand define and use in one formula"
        },
        {
          source: def,
          scope: "def define and use in one formula"
        }
      ],
      rejectedLeaks
    }, null, 2)}\n`
  );
});

test("does not carry user macros from one document export into the next", async () => {
  let compileCalls = 0;
  let rejectedSecondDocument: {
    readonly code: string;
    readonly message: string;
  } | undefined;
  const typst = {
    compilePdf: async () => {
      compileCalls++;
      return {
        data: new TextEncoder().encode("%PDF-document"),
        diagnostics: []
      };
    }
  } as unknown as Parameters<typeof markdownToPdf>[0]["typst"];
  const resources = {
    readImage: () => Promise.reject(new Error("unexpected image"))
  };

  const first = await markdownToPdf({
    source: {
      markdown: [
        "$$",
        String.raw`\newcommand{\exportdocmacro}{x}\exportdocmacro`,
        "$$"
      ].join("\n"),
      documentUri: "file:///workspace/first-document.md"
    },
    resources,
    typst
  });
  assert.equal(new TextDecoder().decode(first.pdf), "%PDF-document");
  assert.equal(compileCalls, 1);

  await assert.rejects(
    markdownToPdf({
      source: {
        markdown: ["$$", String.raw`\exportdocmacro`, "$$"].join("\n"),
        documentUri: "file:///workspace/second-document.md"
      },
      resources,
      typst
    }),
    error => {
      assert.ok(error instanceof MarkdownExportError);
      assert.equal(error.code, "invalid-math");
      rejectedSecondDocument = {
        code: error.code,
        message: error.message
      };
      return true;
    },
    "the second document must not inherit a macro from the first document"
  );
  assert.equal(compileCalls, 1, "the invalid second document must not create a PDF");
  assert.ok(rejectedSecondDocument);
  const acceptanceDirectory = path.resolve(
    process.env.MDE_MATH_ACCEPTANCE_DIR ?? ".acceptance/math"
  );
  await mkdir(acceptanceDirectory, { recursive: true });
  await writeFile(
    path.join(acceptanceDirectory, "cross-document-macro-evidence.json"),
    `${JSON.stringify({
      firstDocument: {
        macro: String.raw`\exportdocmacro`,
        definitionAndUseSucceeded: true,
        pdfMagic: "%PDF-"
      },
      secondDocument: {
        inheritedUseAccepted: false,
        typstCompileCalls: compileCalls,
        rejection: rejectedSecondDocument
      }
    }, null, 2)}\n`
  );
});

test("applies configured math macros to every formula and creates a real PDF", {
  timeout: 300_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const result = await markdownToPdf({
      source: {
        markdown: [
          "Inline $\\RR$ and $\\vect{x}$.",
          "",
          "$$",
          "\\RR + \\vect{y}",
          "$$",
          ""
        ].join("\n"),
        documentUri: "file:///workspace/macros.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      mathMacros: {
        "\\RR": "\\mathbb{R}",
        "\\vect": "\\mathbf{#1}"
      }
    });

    assert.equal(result.assets.length, 3);
    for (const asset of result.assets) {
      const svg = new TextDecoder().decode(asset.data);
      assert.doesNotMatch(svg, /data-mml-node="merror"/);
      assert.match(svg, /<svg\b/);
    }
    assert.equal(
      new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
      "%PDF-"
    );
    assert.ok(result.pdf.byteLength > 5_000);

    const acceptanceDirectory = path.resolve(
      process.env.MDE_MATH_ACCEPTANCE_DIR ?? ".acceptance/math"
    );
    await mkdir(acceptanceDirectory, { recursive: true });
    await writeFile(
      path.join(acceptanceDirectory, "math-macros.pdf"),
      result.pdf
    );
    await writeFile(
      path.join(acceptanceDirectory, "math-macros-evidence.json"),
      `${JSON.stringify({
        setting: "markdown.math.macros",
        macros: {
          "\\RR": "\\mathbb{R}",
          "\\vect": "\\mathbf{#1}"
        },
        assetCount: result.assets.length,
        assetPaths: result.assets.map(asset => asset.path),
        pdfMagic: "%PDF-",
        pdfBytes: result.pdf.byteLength,
        pdfSha256: createHash("sha256").update(result.pdf).digest("hex")
      }, null, 2)}\n`
    );
  } finally {
    await typst.dispose();
  }
});

test("keeps the parent-owned 0.4.2 math acceptance document exportable", {
  timeout: 300_000
}, async () => {
  const markdown = await readFile("docs/acceptance/pdf-math.md", "utf8");
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const result = await markdownToPdf({
      source: {
        markdown,
        documentUri: "file:///workspace/pdf-math.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    });

    assert.equal(result.assets.length, 13);
    assert.ok(result.assets.every(asset => asset.source === "LaTeX math formula"));
    for (const asset of result.assets) {
      const svg = new TextDecoder().decode(asset.data);
      assert.doesNotMatch(svg, /data-mml-node="merror"/);
      const size = measureMarkdownMathSvg(svg, DEFAULT_EXPORT_PAPER);
      assert.ok(size.naturalWidthPt > 0);
      assert.ok(size.naturalHeightPt > 0);
    }
    assert.equal(
      new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
      "%PDF-"
    );

    const acceptanceDirectory = path.resolve(
      process.env.MDE_MATH_ACCEPTANCE_DIR ?? ".acceptance/math"
    );
    await mkdir(acceptanceDirectory, { recursive: true });
    await writeFile(
      path.join(acceptanceDirectory, "parent-pdf-math-regression.pdf"),
      result.pdf
    );
    await writeFile(
      path.join(acceptanceDirectory, "parent-pdf-math-evidence.json"),
      `${JSON.stringify({
        source: "docs/acceptance/pdf-math.md",
        mathAssetCount: result.assets.length,
        assetPaths: result.assets.map(asset => asset.path),
        pdfMagic: "%PDF-",
        pdfBytes: result.pdf.byteLength,
        pdfSha256: createHash("sha256").update(result.pdf).digest("hex")
      }, null, 2)}\n`
    );
  } finally {
    await typst.dispose();
  }
});

function assertInternalSvgReferences(svg: string): void {
  for (const match of svg.matchAll(/\b(?:href|xlink:href)\s*=\s*(["'])(.*?)\1/gi)) {
    assert.match(match[2] ?? "", /^#.+/, "SVG href must be self-contained");
  }
  for (const match of svg.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)) {
    assert.match(match[2] ?? "", /^#.+/, "SVG url() must be self-contained");
  }
}

function readAttribute(svg: string, name: string): string | undefined {
  return svg.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];
}

function uniqueMatches(value: string, pattern: RegExp): string[] {
  return Array.from(
    new Set(Array.from(value.matchAll(pattern), match => match[1] ?? "").filter(Boolean))
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatNumber(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}
