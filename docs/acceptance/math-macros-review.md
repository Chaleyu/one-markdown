# PDF math macro review

Updated: 2026-11-16 (Asia/Shanghai)

Candidate: `one-markdown 0.0.13` (local, not published).

## Scope and root cause

VS Code's built-in `markdown-math` extension reads the resource-scoped
`markdown.math.macros` setting and gives it to KaTeX for Preview. one-markdown
PDF export used an independent MathJax instance and passed only `display`, so a
formula such as `\RR` or `\vect{x}` could render in Preview and fail in PDF as
`Undefined control sequence`. The previous front-matter investigation confirmed
the feasibility of MathJax `configmacros` but intentionally did not implement
it.

Version 0.0.13 implements the PDF side without changing native Preview or the
native visual Markdown Editor.

## Implementation

- `src/extension.ts` reads `markdown.math.macros` for the document's resource
  scope and passes it through `host.exportPdf`.
- `src/integration/export-host.ts` carries `mathMacros` in
  `PdfExportRunOptions` and the worker request.
- `src/typst/worker-protocol.ts` and `src/typst/pdf-worker.ts` preserve the
  field across the worker boundary and into `markdownToPdf`.
- `src/export/types.ts` and `src/export/markdown-to-typst.ts` expose
  `mathMacros`, validate the setting before parsing, and pass it to every
  formula renderer.
- `src/export/math-macros.ts` converts the KaTeX-shaped map to MathJax
  `configmacros`: one optional leading backslash is removed, expansions with
  `#1`–`#9` become `[expansion, argumentCount]`, and the result is frozen.
- `src/export/markdown-math.ts` and `src/export/mathjax.ts` install the
  normalized definitions in the fresh per-formula TeX instance.

No dependency was added. MathJax already ships `configmacros`.

## Validation and failure behavior

`normalizeMathMacros` rejects:

- a non-object setting, arrays, or non-string expansions;
- empty expansions, control characters, names that are not letters optionally
  after one leading backslash, and names longer than 64 characters;
- more than 256 entries, expansions longer than 2,000 characters, or a 64 KiB
  total;
- equivalent names after normalization (for example `\R` and `R`);
- `#0`, an unnumbered `#`, or a trailing `#`;
- direct and indirect cycles among configured macro names; a TeX control
  symbol such as `\#` or `\\` is not mistaken for a macro dependency.

These fail with `invalid-math-macros` before Markdown parsing or Typst
compilation, so no PDF is written. Undefined commands, malformed TeX, and
unreadable layouts still fail as `invalid-math`/`math-layout-overflow` with the
source line supplied by the export wrapper.

Each formula still creates its own MathJax `TeX` configuration, so explicit
`\newcommand`/`\def` inside one formula does not leak into another. Configured
macros are explicit per-export input, not a global process cache. Macros are
TeX expansions; the PDF path reads no files or network for them.

## Tests and evidence

- `test/math-macros.test.ts`: normalization, argument counting, escaped `#`,
  control-symbol handling, all rejection classes, fail-before-compile, and
  undefined-command behavior.
- `test/export-math-rendering.test.ts`: real MathJax + Typst PDF with two
  configured macros, three self-contained SVG assets, no `merror`, and artifact
  writing.
- `test/export-host.test.ts`: fake-worker request passthrough and a real-worker
  export with configured macros.
- `test/extension.test.ts`: source-level wiring assertion for the setting and
  token handoff.

The complete root suite is 310 tests: 307 pass and 3 Poppler-dependent raster
cases skip explicitly on this macOS host because `pdftoppm` is not installed.

Artifacts under `.acceptance/math/`:

| File | Evidence |
| --- | --- |
| `math-macros.pdf` | 9,849-byte PDF; three formula assets; `\RR` and `\vect{x}` |
| `math-macros.png` | macOS `sips` render of page 1; inline `ℝ` and display `ℝ + y` visible |
| `math-macros-evidence.json` | macros, asset paths, byte count and SHA-256 |
| `macro-isolation-evidence.json` | existing explicit-macro isolation checks |

The packaged check copies the extracted `dist/one-markdown-0.0.13.vsix`
payload, blocks `fetch`/http module loads, exports the ordinary sample and a
macro sample through the packaged worker, and writes
`.acceptance/performance/packaged-*/metrics.json`:

- package version `0.0.13`, 29 ZIP entries, 20.85 MiB;
- packed macro PDF is 10,468 bytes with two assets and zero `merror` nodes;
- 0 observed network API uses;
- normal PDF remains 16,759 bytes and keeps the nested list text.

Reproduce the main checks:

```sh
pnpm check
pnpm test
pnpm package
unzip -q dist/one-markdown-0.0.13.vsix -d /tmp/one-markdown-065
node scripts/measure-packaged-runtime.mjs /tmp/one-markdown-065/extension
```

## Package

The 0.0.13 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.13.vsix`
- Bytes: 21,858,539 (20.85 MiB)
- SHA-256: `d2c9b3ebb33caa332fb080c5f517cad151e7f764c419cb9a953bc84ee613d69e`
- 29 ZIP entries; every rebuilt runtime bundle compared byte-for-byte with the
  packaged payload.

## Boundaries

- Only the bounded expansion subset MathJax can represent is supported. KaTeX
  constructs without a MathJax equivalent still fail explicitly, rather than
  being silently rewritten.
- The check is core, real-worker and packaged-runtime evidence. It is not an
  installed VS Code host check, and it does not compare Preview pixels with PDF
  pixels.
- Native Preview behavior and the native visual Markdown Editor are unchanged.
- macOS, Linux, later VS Code releases, physical UI and a genuinely offline
  fresh-machine installation remain separate acceptance items.
