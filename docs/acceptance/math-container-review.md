# Nested-container inline math PDF review

- Reviewed: 2026-11-01
- Baseline package: one-markdown 0.0.4
- Package SHA-256:
  `2F83D54815B8D20014BC165549CC98AC8CCCE447829B7D5AA0DA5C4F205AA04D`
- Baseline runtime: packaged `ExportHost` and `export-worker.cjs`

## Scope

This review tests the suspected unconstrained inline-math branch:

```typst
#box(image(..., height: ...))
```

The concern is that a formula can be narrower than the page body
(`493.23pt` at A4 with `18mm` margins) but wider than the actual paragraph
inside deeply nested lists and a blockquote. The page-wide test uses natural SVG
width, while this local-container test uses the width actually available at the
inline insertion point.

No product source, root build output, package, or user setting was changed
while collecting this baseline package evidence.

## Fixtures

Two standard LaTeX formulas were rendered by the actual 0.0.4 package:

- short control: `\sqrt{x}`, natural width `16.93pt`;
- six-root formula: six terms of
  `\sqrt{\alpha_i^2+\beta_i^2}`, natural width `380.58pt`;
- seven-root formula: the same structure with seven terms, natural width
  `446.43pt`;
- nine-root measurement: natural width `578.13pt`, which enters the existing
  page-constrained `renderSizedMathBlock` branch.

The six- and seven-root formulas were placed inline between distinctive text
markers in a blockquote inside standard Markdown lists at 8, 9, and 10 levels.
The short formula was placed in the same 10-level container as a control.

## Measured result

| Scenario | Roots | Natural width | Available container | Result |
| --- | ---: | ---: | ---: | --- |
| Flat | 6 | 380.58pt | 493.23pt | complete |
| Flat | 7 | 446.43pt | 493.23pt | complete |
| Depth 8 | 6 | 380.58pt | 356.73pt | edges clipped |
| Depth 8 | 7 | 446.43pt | 356.73pt | only 5 of 7 radicals visible |
| Depth 9 | 6 | 380.58pt | 340.98pt | edges clipped |
| Depth 9 | 7 | 446.43pt | 340.98pt | only 5 of 7 radicals visible |
| Depth 10 | 6 | 380.58pt | 325.23pt | only 5 of 6 radicals visible |
| Depth 10 | 7 | 446.43pt | 325.23pt | only 5 of 7 radicals visible |
| Depth 10 | 1 short | 16.93pt | 325.23pt | complete |

All PDFs compiled successfully and remained one-page A4 files. No rendered
pixel exceeded the paper or body right boundary. The failure is content
clipping inside the deep container, not page overflow.

For the 8-level and 9-level six-root cases, all six radical bars remain
detectable but the PNG shows the leading radical and trailing content clipped.
For the seven-root cases, only five radical bars are visible. The ten-level
six-root case also loses one complete radical.

## Evidence

Main machine-readable result:

```text
.acceptance/math-container-audit/latest.json
```

Latest run:

```text
.acceptance/math-container-audit/audit-runs/2026-10-31T16-51-01-129Z
```

Representative evidence:

- flat seven-root PDF:
  `flat-seven/report.pdf`
- depth-8 seven-root PDF and crop:
  `depth8-seven/report.pdf`, `depth8-seven/formula-band.png`
- depth-10 six-root PDF and crop:
  `depth10-six/report.pdf`, `depth10-six/formula-band.png`
- depth-10 seven-root PDF and crop:
  `depth10-seven/report.pdf`, `depth10-seven/formula-band.png`
- depth-10 short-formula control:
  `depth10-short/report.pdf`, `depth10-short/page-1.png`

Paths above are relative to the latest run directory.

The parent-provided helper independently re-exported the same depth-10,
seven-root source with the fixed package:

```text
.acceptance/math-container-audit/helper-root/helper-depth10-seven.pdf
.acceptance/math-container-audit/helper-root/helper-depth10-seven-page.png
```

The direct audit and helper renders have the identical PNG SHA-256:

```text
CB41262A7300ABC1DDF481CF0DAABC4D314103BEEFC6C174486893B0D672A1F0
```

All ten audit source hashes remained unchanged before and after export.

## Finding

**Confirmed defect.** For ordinary inline formulas below the page-body width,
the current non-constrained branch renders only `#box(image(..., height: ...))`
and does not guard the current layout width. Typst clips the oversized inline
image to the deeper list/quote container while still producing a successful
PDF. A local-container guard or an explicit `math-layout-overflow` rejection is
required.

The baseline review above did not implement the product fix. Neither the
baseline nor the source candidate adds another math renderer or accesses
private editor DOM.

## Source fix candidate

The source fix keeps this 0.0.4 package finding above as the failing baseline.
It does not rebuild or replace the package, so this section describes the
current source candidate and must not be read as a packaged release result.

The converter now carries a local layout width through blockquotes, lists,
headings, links, table cells, and footnote definitions. The estimate uses
Typst's observed defaults:

- default list indentation of `1.5em` per level;
- quote inset of `1em` on each side, `2em` in total.

The estimate is still used for early readability rejection, but every inline
formula-containing text container gets an actual-width check. Paragraphs,
headings, and footnote definitions are rendered inside:

```typst
#block(width: 100%)[
  #layout(mde-inline-math-area => [
    BEFORE #if mde-inline-math-area.width + 0.01pt < MINIMUM {
      panic("MDE_MATH_LAYOUT_OVERFLOW(...)")
    } else {
      box(image(..., width: calc.min(NATURAL, mde-inline-math-area.width)))
    } AFTER
  ])
]
```

The layout wraps the text container, so short formulas remain in the same text
run. If the actual width can hold the formula, its image uses the actual width;
otherwise the image uses its natural size. If the actual width is below the
readability threshold, compilation fails with a typed `math-layout-overflow`
carrying the Markdown source line.

Rich table cells reuse the already-measured `mde-table-width` rather than
creating a nested layout with an incorrect intrinsic width.

Short formulas that already fit retain the original height-sized inline box.
Normal display formulas retain their existing layout. The height-sized branch
is now behind the actual-width check, so it is no longer an unchecked shortcut.
The existing page-width and table-cell guards remain.

An earlier candidate guarded only formulas that the JavaScript estimate marked
as constrained. Parent review found the hole: for 10 ordered-list levels with
multi-digit markers, actual width is `273.99pt` while the estimate is
`314.73pt`. A formula with natural width between those values still used the
unguarded height-sized branch. The permanent boundary regression uses a
`313.10pt` formula and reproduces that exact interval.

## Fix regression

The permanent regression is in `test/export-math-container.test.ts`. It
reproduces the old failure with real Typst runtime output, not pixel
assumptions:

| Scenario | Measured result | Outcome |
| --- | --- | --- |
| Six roots, 10 bullet-list levels plus quote | natural `380.58pt`; actual-checked container `314.73pt`; effective base `9.82pt` | compiles; all six radicals visible |
| Seven roots, same 10-level container | effective base `8.37pt`, below the `8.40pt` minimum | typed rejection before PDF compilation |
| Six roots, 10 ordered-list levels with multi-digit markers | JS estimate `314.73pt`; actual Typst width `273.99pt`; natural `380.58pt` | adapts to actual width; all six radicals visible |
| Boundary formula, same ordered list | natural `313.10pt`, between actual `273.99pt` and estimate `314.73pt` | red source PDF clips leading/trailing content; fixed PDF adapts and shows all five radicals |
| Short `\sqrt{x}` in heading, link, table cell, and footnote | short control `16.93pt` | remains a height-sized inline image; PDF text extraction places the surrounding labels on the same line |
| Malformed nested math | invalid TeX | remains `invalid-math`; no layout fallback |

The BOM and CRLF fixtures retain the same source hash before and after export.
Existing macro-isolation tests also pass, including same-formula definitions and
rejection of leaked definitions in later formulas.

The depth-10 six-root raster was inspected directly at 144 DPI. It shows all
six radicals, including both the leading `\sqrt` and the trailing
`\sqrt{\alpha_6^2+\beta_6^2}`. The formula stays inside the current quoted-list
container and does not cross the page body boundary. This is a manual visual
inspection, separate from the machine assertions.

The intermediate-width pair was also inspected directly. The pre-fix
`ordered-boundary-red.png` loses the leading part of the first root and the
trailing end of the fifth root. The fixed `ordered-boundary-raster.png` shows
all five radicals and the complete trailing expression inside the actual
quoted ordered-list container.

Generated fix evidence:

```text
.acceptance/math-container-fix/
  deep-six.md
  deep-six.pdf
  deep-six-raster.pdf
  deep-six-raster.pgm
  deep-six-raster.png
  deep-seven.md
  short-containers.md
  short-containers.pdf
  short-containers-page.png
  evidence.json
  ordered-six.pdf
  ordered-six-raster.png
  ordered-layout-adaptation.json
  ordered-boundary.pdf
  ordered-boundary-raster.png
  ordered-boundary-layout-guard.json
  ordered-boundary-red.pdf
  ordered-boundary-red.png
```

`evidence.json` records source hashes, natural and local widths, effective font
size, radical count, page-bound checks, rejection line, and same-line checks.
`ordered-layout-adaptation.json` records the six-root ordered-list adaptation.
`ordered-boundary-layout-guard.json` records the intermediate-width PDF result.
The `ordered-boundary-red` files are from the pre-fix isolated bundle and
are retained only as the red visual baseline.
No `deep-seven.pdf` is produced by the fix run because that fixture is rejected
before Typst compilation.

The isolated checks used for this source candidate were:

```text
pnpm exec tsc --ignoreConfig --noEmit --strict --skipLibCheck
  --target ES2022 --module ESNext --moduleResolution Bundler
  --lib DOM,DOM.Iterable,ES2024 --types node,vscode
  src/types.d.ts src/export/markdown-math.ts
  src/export/markdown-to-typst.ts
  test/export-math-rendering.test.ts
  test/export-math-container.test.ts

pnpm exec esbuild test/export-math-container.test.ts
  --bundle --platform=node --format=cjs --target=node22 --sourcemap
  --outfile=.acceptance/math-container-fix/test-build/export-math-container.test.cjs
node --test .acceptance/math-container-fix/test-build/export-math-container.test.cjs

pnpm exec esbuild test/export-math-rendering.test.ts
  --bundle --platform=node --format=cjs --target=node22 --sourcemap
  --outfile=.acceptance/math-container-fix/test-build/export-math-rendering.test.cjs
node --test .acceptance/math-container-fix/test-build/export-math-rendering.test.cjs
```

The final isolated result was 14/14 tests passing across the new container
suite and the existing math-rendering suite. A further isolated export suite
covering Markdown conversion, PDF export, table layout, math engine boundaries,
and math readability passed 23/23 tests. `pnpm check` also passed.

## Independent packaged acceptance

The coordinator rebuilt and passed `pnpm check` and all 245 root tests, then
checked the fixed 0.0.5 package: 21,712,930 bytes, SHA-256
`AB95A6974DD14D972AF177DE327EB63361EA7FAAC23ED5C8467D6E4EB9E7A9DD`.
All 23 packaged files matched the checkout/build, with the expected
`LICENSE.txt` mapping; manifest identity, contributions and capabilities matched.

The actual extracted worker exported the deep six-root fixture and the ordered
intermediate-width fixture. The coordinator inspected the latter's third-page
PNG: all five radicals and both text markers are present without clipping.
The seven-root fixture was rejected with `math-layout-overflow` at source line
14; malformed `frac` remained `invalid-math` at line 2. The unchanged M01–M10
sample produced 13 assets and a two-page, 97,158-byte PDF. Both pages were
inspected, including inline prose, matrices, cases, Chinese and the final marker.
The isolated installed writing host also reported success.

Evidence: `.acceptance/parent-container-056-root-tests-final.log`,
`.acceptance/parent-package-056/`, and `.acceptance/parent-writing-056.log`.
The prior 0.0.4 package remains unchanged. This acceptance makes no claim about
native visual editor interactions or other operating systems.
