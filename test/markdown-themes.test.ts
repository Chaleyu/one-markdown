import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import {
  markdownToPdf,
  resolvePaperTheme
} from "../src/export";
import { createTypstRuntime } from "../src/typst";
import {
  applyThemeOverrides,
  isMarkdownThemeName,
  MARKDOWN_THEME_OPTIONS,
  MARKDOWN_THEMES,
  MARKDOWN_THEME_PALETTE_KEYS,
  normalizeThemeOverrides,
  parseCustomTheme,
  parseCustomThemeCollection,
  previewThemeSelection,
  resolveExportPalette,
  themePaper
} from "../src/theme/markdown-themes";

test("defines complete light and dark palettes for every embedded theme", () => {
  for (const [name, theme] of Object.entries(MARKDOWN_THEMES)) {
    for (const scheme of ["light", "dark"] as const) {
      const palette = theme[scheme];
      assert.equal(palette.colorScheme, scheme);
      for (const key of MARKDOWN_THEME_PALETTE_KEYS) {
        assert.match(
          palette[key],
          /^#[0-9a-f]{6}$/i,
          `${name}/${scheme}/${key}`
        );
      }
      assert.notEqual(palette.background, palette.foreground);
      assert.notEqual(palette.codeBackground, palette.codeForeground);
      resolvePaperTheme(themePaper(theme.name, scheme));
    }
  }
});

test("auto follows the requested light or dark scheme", () => {
  const light = themePaper("auto", "light");
  const dark = themePaper("auto", "dark");
  assert.equal(light.background, "#ffffff");
  assert.equal(light.foreground, "#1f2328");
  assert.equal(dark.background, "#1e1e1e");
  assert.equal(dark.foreground, "#d4d4d4");
  assert.notDeepEqual(light, dark);
  assert.equal(resolveExportPalette("auto", "dark").colorScheme, "dark");
});

test("exposes theme options and validates only known names", () => {
  assert.deepEqual(
    MARKDOWN_THEME_OPTIONS.map(option => option.name),
    ["auto", "drake", "vue", "claude", "gitbook", "custom"]
  );
  assert.equal(isMarkdownThemeName("drake"), true);
  assert.equal(isMarkdownThemeName("auto"), true);
  assert.equal(isMarkdownThemeName("custom"), true);
  assert.equal(isMarkdownThemeName("solarized"), false);
  assert.equal(isMarkdownThemeName(undefined), false);
});

test("auto Preview keeps native VS Code styling while named themes provide both schemes", () => {
  assert.deepEqual(previewThemeSelection("auto"), { name: "auto" });
  const drake = previewThemeSelection("drake");
  assert.equal(drake.light?.colorScheme, "light");
  assert.equal(drake.dark?.colorScheme, "dark");
});

test("preview stylesheet consumes every theme palette variable", async () => {
  const css = await readFile("media/preview-theme.css", "utf8");
  for (const key of MARKDOWN_THEME_PALETTE_KEYS) {
    const kebab = key.replace(/[A-Z]/g, character => `-${character.toLowerCase()}`);
    assert.match(css, new RegExp(`--mde-theme-${kebab}\\b`), key);
  }
  assert.match(css, /body\[data-mde-theme\]/);
  assert.match(css, /\.mde-theme-marker\s*\{[\s\S]*?display:\s*none/);
});

test("exports a real dark PDF with themed code and diagram colors", {
  timeout: 300_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  const paper = themePaper("drake", "dark");
  const markdown = [
    "# DARK_HEADING",
    "",
    "Body with a [DARK_LINK](https://example.com) and `DARK_CODE`.",
    "",
    "> DARK_QUOTE",
    "",
    "| A | B |",
    "| --- | --- |",
    "| DARK_TABLE | VALUE |",
    "",
    "```javascript",
    "const DARK_BLOCK = true;",
    "```",
    "",
    "```mermaid",
    "flowchart LR",
    "  DARK_NODE --> END_NODE",
    "```",
    "",
    "```wavedrom",
    "{ signal: [{ name: 'clk', wave: 'p....' }] }",
    "```",
    ""
  ].join("\n");
  try {
    const result = await markdownToPdf({
      source: {
        markdown,
        documentUri: "file:///workspace/dark-theme.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      paper
    });
    assert.equal(
      new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
      "%PDF-"
    );
    assert.ok(result.typstSource.includes(paper.background ?? ""));
    assert.ok(result.typstSource.includes(paper.foreground ?? ""));
    assert.ok(result.typstSource.includes(paper.codeForeground ?? ""));
    assert.ok(result.typstSource.includes(paper.inlineCode ?? ""));
    assert.ok(result.typstSource.includes(paper.heading ?? ""));
    const diagram = result.assets.find(asset => asset.mediaType === "image/svg+xml");
    assert.ok(diagram);
    const svg = new TextDecoder().decode(diagram.data);
    assert.match(svg, new RegExp(paper.diagramBackground ?? "", "i"));
    assert.match(svg, new RegExp(paper.foreground ?? "", "i"));
    const text = await extractPdfText(result.pdf);
    assert.match(text, /DARK_HEADING/);
    assert.match(text, /DARK_TABLE/);
    assert.match(text, /DARK_NODE/);
    const acceptanceDirectory = path.resolve(
      ".acceptance/theme-preview"
    );
    await mkdir(acceptanceDirectory, { recursive: true });
    await writeFile(
      path.join(acceptanceDirectory, "drake-dark.pdf"),
      result.pdf
    );
    await writeFile(
      path.join(acceptanceDirectory, "drake-dark-pdf-evidence.json"),
      `${JSON.stringify({
        theme: "drake",
        scheme: "dark",
        paper,
        pdfMagic: "%PDF-",
        pdfBytes: result.pdf.byteLength,
        pdfSha256: createHash("sha256").update(result.pdf).digest("hex"),
        assetCount: result.assets.length,
        typstSource: result.typstSource
      }, null, 2)}\n`
    );
  } finally {
    await typst.dispose();
  }
});

async function extractPdfText(data: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs") as {
    readonly GlobalWorkerOptions: { workerSrc: string };
    getDocument(input: {
      readonly data: Uint8Array;
      readonly disableFontFace: boolean;
      readonly useSystemFonts: boolean;
    }): {
      readonly promise: Promise<{
        readonly numPages: number;
        getPage(pageNumber: number): Promise<{
          getTextContent(): Promise<{
            readonly items: ReadonlyArray<{ readonly str?: string }>;
          }>;
        }>;
      }>;
    };
  };
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs")
  ).href;
  const document = await pdfjs.getDocument({
    data: data.slice(),
    disableFontFace: true,
    useSystemFonts: false
  }).promise;
  const pages: string[] = [];
  for (let page = 1; page <= document.numPages; page++) {
    const content = await (await document.getPage(page)).getTextContent();
    pages.push(content.items.map(item => item.str ?? "").join(" "));
  }
  return pages.join("\n");
}

test("normalizes and applies valid light/dark theme overrides", () => {
  const overrides = normalizeThemeOverrides({
    light: {
      accent: "#123456",
      background: "not-a-color",
      unknown: "#abcdef"
    },
    dark: {
      background: "#101112",
      accent: "#fedcba"
    },
    other: { accent: "#000000" }
  });
  assert.deepEqual(overrides, {
    light: { accent: "#123456" },
    dark: { background: "#101112", accent: "#fedcba" }
  });
  const light = applyThemeOverrides(
    MARKDOWN_THEMES.drake.light,
    overrides
  );
  assert.equal(light.accent, "#123456");
  assert.equal(light.background, MARKDOWN_THEMES.drake.light.background);
  assert.equal(
    previewThemeSelection("drake", overrides).dark?.accent,
    "#fedcba"
  );
  assert.equal(
    themePaper("drake", "dark", overrides).background,
    "#101112"
  );
  assert.deepEqual(normalizeThemeOverrides([]), {});
  assert.deepEqual(normalizeThemeOverrides("bad"), {});
});

test("parses and resolves a complete custom theme file", () => {
  const custom = parseCustomTheme({
    name: "My Theme",
    light: MARKDOWN_THEMES.drake.light,
    dark: MARKDOWN_THEMES.vue.dark,
    extra: true
  });
  assert.equal(custom.label, "My Theme");
  assert.equal(custom.light.colorScheme, "light");
  assert.equal(custom.dark.colorScheme, "dark");
  assert.equal(
    resolveExportPalette("custom", "light", {}, custom).accent,
    MARKDOWN_THEMES.drake.light.accent
  );
  assert.equal(
    themePaper("custom", "dark", {}, custom).background,
    MARKDOWN_THEMES.vue.dark.background
  );
  const selection = previewThemeSelection("custom", {}, custom);
  assert.equal(selection.name, "custom");
  assert.equal(selection.light?.accent, MARKDOWN_THEMES.drake.light.accent);
  assert.equal(
    previewThemeSelection("custom").name,
    "auto",
    "a missing custom theme falls back to auto Preview"
  );
});

test("rejects incomplete or malformed custom theme files", () => {
  assert.throws(
    () => parseCustomTheme({ light: MARKDOWN_THEMES.drake.light }),
    /missing its dark palette/
  );
  assert.throws(
    () => parseCustomTheme({
      light: MARKDOWN_THEMES.drake.light,
      dark: { ...MARKDOWN_THEMES.drake.dark, accent: "red" }
    }),
    /dark.accent/
  );
  assert.throws(() => parseCustomTheme(null), /JSON object/);
});

test("parses single-theme files and theme collections", () => {
  const make = (
    name: string,
    source: (typeof MARKDOWN_THEMES)[keyof typeof MARKDOWN_THEMES]
  ) => ({
    name,
    light: source.light,
    dark: source.dark
  });
  const single = parseCustomThemeCollection(
    make("Single", MARKDOWN_THEMES.drake)
  );
  assert.deepEqual(single.map(theme => theme.label), ["Single"]);

  const collection = parseCustomThemeCollection({
    themes: [
      make("One", MARKDOWN_THEMES.drake),
      make("Two", MARKDOWN_THEMES.vue)
    ]
  });
  assert.deepEqual(collection.map(theme => theme.label), ["One", "Two"]);
  assert.equal(collection[1]?.light.accent, MARKDOWN_THEMES.vue.light.accent);
  assert.throws(
    () => parseCustomThemeCollection({ themes: [] }),
    /at least one theme/
  );
});
