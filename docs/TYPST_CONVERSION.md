# Typst math to LaTeX conversion

Status: core implementation and focused acceptance tests are complete. Root
package, build, extension, and user-interface integration are still owned by
the integration agent and are not claimed as complete.

This module converts one explicitly selected Typst math expression to
Markdown-compatible LaTeX. It does not render Typst, crawl Markdown, select a
syntax mode, edit documents, manage versions, or participate in the undo
stack. The host owns those decisions. The retained Typst dependency in the PDF
pipeline remains an internal compiler and is unrelated to this converter.

## Dependency decision

Version and package checks were performed against the npm registry on
2026-10-31.

| Package | Exact version | License | Purpose | Size and failure behavior |
| --- | --- | --- | --- | --- |
| `tex2typst` | `0.6.2` | Apache-2.0 | `typst2tex(source, { blockMathMode })` | 455,540 B unpacked, 109,537 B package tarball. Parser errors throw, but unknown functions can be guessed as LaTeX control sequences. |
| `katex` | `0.19.1` | MIT | Strict `renderToString` validation | Used only after conversion; `throwOnError: true`, `strict: "error"`, and `trust: false`. |

`tex2typst@0.6.2` is the current latest release. It is newer than the minimum
Apache-licensed release (`0.3.15`) and exports synchronous `typst2tex`.
Root dependency installation, lockfile changes, extension wiring, and build
changes belong to the integration agent.

Integration requires both
packages at the exact versions above to the root manifest and lockfile. This
core does not install dependencies, modify scripts, or update the extension.

## API

```ts
convertTypstMath(input: string): TypstMathConversionResult
```

The input must be exactly one of:

- a bare formula, such as `frac(1, 2)`;
- an inline candidate wrapped as `$...$`;
- a display candidate wrapped as `$$...$$`.

Leading and trailing whitespace around the selected candidate is accepted.
The core never searches for or changes formulas around the input.

Successful result:

```ts
{
  ok: true,
  source: "$frac(1, 2)$",
  kind: "inline",
  latex: "\\frac{1}{2}",
  markdown: "$\\frac{1}{2}$"
}
```

Failed result:

```ts
{
  ok: false,
  source: "table(columns: 2)",
  kind: "bare",
  latex: null,
  markdown: null,
  code: "unsupported-syntax",
  message: "Unsupported Typst identifier \"table\"..."
}
```

Hosts must write only when `ok` is true, use `markdown` for a replacement, and
retain `source` on failure. Failure codes are `invalid-input`,
`unsupported-syntax`, `conversion-failed`, and `latex-invalid`.

## Supported mathematical subset

- Numbers, single Latin-letter variables, arithmetic and relation operators.
- Scripts with `_` and `^`, including parenthesized script expressions.
- `+`, `-`, `*`, `/`, and explicit `frac(left, right)`.
- `sqrt(value)` and `root(index, value)`.
- `sum`, `prod`, `product`, `integral`, `int`, `lim`, and common function
  names such as `sin`, `cos`, `log`, `ln`, and `exp`.
- Common Greek symbol names, `infinity`/`oo`, and the standard number-set
  symbols `NN`, `ZZ`, `QQ`, `RR`, and `CC`.
- Row matrices written as `mat(a, b; c, d)`, plus `vec(...)`, `binom(...)`,
  `cal(...)`, `bb(...)`, `norm(...)`, and a small conservative set of accent
  and enclosure functions.

Every successful conversion is rendered by KaTeX with errors enabled. A
converter output that KaTeX does not understand is returned as a failure.

The core intentionally rejects unknown or multi-letter identifiers, comments,
member access, strings, bracket/code syntax, `#` programs, custom definitions,
full Typst documents, tables, and top-level commas or semicolons. It also
rejects empty, partial, nested-dollar, or surrounded candidates. These inputs
are never guessed, simplified, or returned as partially converted output.

The converter also enforces these deterministic resource and grammar bounds:

- raw input is limited to `TYPST_MATH_MAX_INPUT_LENGTH` (4,096 characters);
- parentheses may nest at most 32 levels;
- a matrix may contain at most 256 cells, with non-empty cells and equal row
  widths;
- documented functions require their conservative argument count and
  parentheses, including scripted calls such as `log_2(x)`;
- decimal points are accepted only between digits;
- leading, trailing, member-access-style, escaped-dollar, and nested-dollar
  forms are rejected before they can reach the conversion library.

## Host integration contract

The host should:

1. require an explicit Typst input mode;
2. pass only the completed candidate or selected formula to this API;
3. avoid invoking it for normal LaTeX, currency text, code blocks, or IME
   composition;
4. check the current document version after an asynchronous host workflow and
   avoid replacing changed source;
5. apply the smallest source-range edit only for an `ok: true` result;
6. provide one undoable edit for automatic conversion;
7. ignore its own source change events to avoid conversion loops.

The simplest internal integration is:

```ts
import {
  convertTypstMath,
  type TypstMathConversionResult
} from "./document/typst-converter";

const result: TypstMathConversionResult = convertTypstMath(candidate);
if (result.ok) {
  // Replace the host-selected candidate with result.markdown.
} else {
  // Keep result.source unchanged and show result.message.
}
```

The result is synchronous. A host may await its own document/version workflow,
but it must still re-check the document version before applying the edit.

## Acceptance cases

The focused test suite covers 14 cases:

- bare, inline, and display formulas;
- fractions, roots, sums, scripts, and matrices;
- exact delimiter preservation;
- unknown identifiers, `#let`, `#set`, full documents, tables, strings, and
  custom directives;
- escaped dollars, nested or multiple delimiter pairs, decimals, dangling
  operators, partial candidates, unmatched groups, top-level separators,
  converter exceptions, and strict KaTeX rejection;
- nested functions inside matrices, matrix cell/shape limits, nesting depth,
  and oversized-input rejection;
- the invariant that every failed result has `latex` and `markdown` set to
  `null` and retains the original source.

## Verification record

Verified on 2026-10-31:

- `pnpm check` passed for the repository TypeScript project.
- The focused test was bundled under
  `.acceptance/typst-converter-work/out/typst-converter.test.cjs`.
- `node --test` passed all 14 focused tests.
- `frac(1, 2)` converted to `\frac{1}{2}`.
- `root(3, x + 1)` converted to `\sqrt[3]{x + 1}`.
- `x_(i + 1)^2` converted to `x_{i + 1}^2`.
- `sum_(k=1)^n k` converted to a KaTeX-valid display sum.
- `mat(1, 2; 3, 4)` converted to a KaTeX-valid `pmatrix`.
- Inline and display candidates retained their requested delimiters.
- Unknown identifiers, programs, documents, tables, directives, malformed
  candidates, invalid arity, ragged matrices, and library failures returned
  non-writable results with the source retained.
- `fraktur(A)` exercised the final KaTeX gate: the library emitted
  `\fraktur(A)`, KaTeX rejected it, and the core returned `latex-invalid`
  instead of writable Markdown.
- Inputs above 4,096 characters are rejected before conversion; the focused
  test asserts rejection within 250 ms and uses a much larger source to
  exercise the early length guard.

The focused bundle contains both converter libraries for test purposes and is
not evidence that the extension entry point has been integrated.

## Integration status on 2026-10-31

- Implemented API: `convertTypstMath(input: string):
  TypstMathConversionResult` in `src/document/typst-converter.ts`.
- Implemented focused tests: `test/typst-converter.test.ts`.
- API and dependency research are documented above.
- Passed: repository `pnpm check`.
- Passed: isolated focused bundle, 14/14 tests, at
  `.acceptance/typst-converter-work/out/typst-converter.test.cjs`.
- Shared-worktree integration now contains the exact root dependencies, the
  focused test in the root test list, source-Editor automatic conversion, and
  explicit selection/paste services.
- The root tests passed before this final core hardening. The full
  root `pnpm test`, build/package, and VS Code/UI acceptance have not been run
  independently after the latest core changes and are not claimed complete.
- Native visual Editor automatic conversion and IME composition remain
  unverified and are explicitly not claimed.
