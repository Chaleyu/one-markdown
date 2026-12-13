import assert from "node:assert/strict";
import test from "node:test";

import {
  convertTypstMath,
  TYPST_MATH_MAX_INPUT_LENGTH,
  type TypstMathConversionFailure,
  type TypstMathConversionSuccess
} from "../src/document/typst-converter";

test("converts bare Typst math and produces writable Markdown", () => {
  const result = success(convertTypstMath("frac(1, 2)"));

  assert.equal(result.kind, "bare");
  assert.equal(result.source, "frac(1, 2)");
  assert.equal(result.latex, String.raw`\frac{1}{2}`);
  assert.equal(result.markdown, String.raw`$\frac{1}{2}$`);
});

test("preserves inline and display delimiters after conversion", () => {
  const inline = success(convertTypstMath("$sqrt(x^2 + 1)$"));
  assert.equal(inline.kind, "inline");
  assert.equal(inline.markdown, String.raw`$\sqrt{x^2 + 1}$`);

  const display = success(convertTypstMath("$$ sum_(k=1)^n k $$"));
  assert.equal(display.kind, "display");
  assert.equal(display.markdown, String.raw`$$\sum_{k = 1}^n k$$`);
});

test("converts the required common math subset", () => {
  const fraction = success(convertTypstMath("(a + b) / (c + d)"));
  assert.equal(fraction.latex, String.raw`\frac{a + b}{c + d}`);

  const root = success(convertTypstMath("root(3, x + 1)"));
  assert.equal(root.latex, String.raw`\sqrt[3]{x + 1}`);

  const scripts = success(convertTypstMath("x_(i + 1)^2"));
  assert.equal(scripts.latex, String.raw`x_{i + 1}^2`);

  const sum = success(convertTypstMath("sum_(k=1)^n k"));
  assert.match(sum.latex, /^\\sum_\{k = 1\}\^n k$/);

  const matrix = success(convertTypstMath("mat(1, 2; 3, 4)"));
  assert.match(matrix.latex, /^\\begin\{pmatrix\}/);
  assert.match(matrix.latex, /1 & 2 \\\\ 3 & 4/);
  assert.match(matrix.latex, /\\end\{pmatrix\}$/);
});

test("accepts documented function, operator, and symbol words", () => {
  const examples = [
    "sin(x)",
    "log_2(x)",
    "binom(n, k)",
    "vec(1, 2, 3)",
    "norm(x + y)",
    "cal(A)",
    "bb(R)",
    "alpha + beta <= infinity",
    "integral_0^1 x dif x"
  ];

  for (const source of examples) {
    assert.equal(
      convertTypstMath(source).ok,
      true,
      `expected ${source} to convert`
    );
  }
});

test("accepts decimals and rejects dotted commands", () => {
  const decimal = success(convertTypstMath("1.25 * x - 0.5"));
  assert.match(decimal.latex, /1\.25/);
  assert.match(decimal.latex, /0\.5/);

  rejected(convertTypstMath("a.b"), "unsupported-syntax");
  rejected(convertTypstMath(".5 + x"), "unsupported-syntax");
  rejected(convertTypstMath("1. + x"), "unsupported-syntax");
  rejected(convertTypstMath("alpha(x)"), "unsupported-syntax");
});

test("rejects unknown identifiers before conversion can guess", () => {
  const failure = rejected(
    convertTypstMath("mystery(x) + y"),
    "unsupported-syntax"
  );

  assert.equal(failure.source, "mystery(x) + y");
  assert.equal(failure.latex, null);
  assert.equal(failure.markdown, null);
  assert.match(failure.message, /Unsupported Typst identifier "mystery"/);

  rejected(convertTypstMath("x + hello"), "unsupported-syntax");
  rejected(convertTypstMath("alpha + 中文"), "unsupported-syntax");
});

test("rejects full documents, programs, tables, and text directives", () => {
  const unsupported = [
    "#let x = 1; x",
    "#set text(size: 20pt)",
    "table(columns: 2, [A], [B])",
    'text("hello")',
    'mat(delim: "[", 1, 2; 3, 4)',
    "x + typst-program",
    "= A Typst document",
    "x + nothing"
  ];

  for (const source of unsupported) {
    const result = convertTypstMath(source);
    assert.equal(result.ok, false, `expected ${source} to be rejected`);
    assert.equal(result.latex, null);
    assert.equal(result.markdown, null);
    assert.equal(result.source, source);
  }
});

test("rejects partial candidates and nested or unmatched delimiters", () => {
  rejected(convertTypstMath("prefix $x$ suffix"), "invalid-input");
  rejected(convertTypstMath("$x$ suffix"), "invalid-input");
  rejected(convertTypstMath("$x"), "invalid-input");
  rejected(convertTypstMath("$x$$"), "invalid-input");
  rejected(convertTypstMath("$$\nfrac(1, 2)\n$"), "invalid-input");
  rejected(convertTypstMath("$$frac(1, 2)$$ trailing"), "invalid-input");
  rejected(convertTypstMath("   "), "invalid-input");
});

test("reports converter failures without inventing output", () => {
  rejected(convertTypstMath("sqrt(x"), "unsupported-syntax");
  rejected(convertTypstMath("x_"), "conversion-failed");
});

test("requires converted LaTeX to pass strict KaTeX validation", () => {
  rejected(convertTypstMath("fraktur(A)"), "latex-invalid");
});

test("only permits matrix semicolons and nested function parentheses", () => {
  rejected(convertTypstMath("x; y"), "unsupported-syntax");
  rejected(convertTypstMath("frac(1, 2; 3, 4)"), "unsupported-syntax");
  rejected(convertTypstMath("x, y"), "unsupported-syntax");

  const nested = success(convertTypstMath("mat(sin(x), 2; 3, cos(y))"));
  assert.match(nested.latex, /\\sin\(x\)/);
  assert.match(nested.latex, /\\cos\(y\)/);

  const nestedFraction = success(
    convertTypstMath("mat(frac(1, 2), sqrt(x); 3, 4)")
  );
  assert.match(nestedFraction.latex, /\\frac\{1\}\{2\}/);
  assert.match(nestedFraction.latex, /\\sqrt\{x\}/);

  rejected(
    convertTypstMath("mat(nested(x), 2; 3, 4)"),
    "unsupported-syntax"
  );
});

test("validates conservative function arity and matrix shape", () => {
  rejected(convertTypstMath("sqrt()"), "unsupported-syntax");
  rejected(convertTypstMath("frac(1)"), "unsupported-syntax");
  rejected(convertTypstMath("frac(1, 2, 3)"), "unsupported-syntax");
  rejected(convertTypstMath("root(3)"), "unsupported-syntax");
  rejected(convertTypstMath("mat()"), "unsupported-syntax");
  rejected(convertTypstMath("mat(1, 2; 3)"), "unsupported-syntax");
  rejected(convertTypstMath("log_2()"), "unsupported-syntax");
  rejected(convertTypstMath("log_2(x, y)"), "unsupported-syntax");
  rejected(convertTypstMath("x +"), "unsupported-syntax");
  rejected(convertTypstMath("= x"), "unsupported-syntax");
  rejected(convertTypstMath("sqrt(x +)"), "unsupported-syntax");
});

test("handles escaped and nested dollar delimiters conservatively", () => {
  rejected(convertTypstMath(String.raw`$$x\$y$$`), "invalid-input");
  rejected(convertTypstMath(String.raw`$x\$y$`), "invalid-input");
  rejected(convertTypstMath("$$x$$$"), "invalid-input");
  rejected(convertTypstMath("$$$x$$$"), "invalid-input");
  rejected(convertTypstMath("$$x$$ $$y$$"), "invalid-input");
  rejected(convertTypstMath("$x$ $y$"), "invalid-input");
  rejected(convertTypstMath(String.raw`x\_1`), "unsupported-syntax");

  const display = success(convertTypstMath("  $$ frac(1, 2) $$  "));
  assert.equal(display.kind, "display");
  assert.equal(display.source, "  $$ frac(1, 2) $$  ");
  assert.equal(display.markdown, String.raw`$$\frac{1}{2}$$`);
});

test("rejects oversized and excessively nested inputs before conversion", () => {
  const oversized = "x+".repeat(TYPST_MATH_MAX_INPUT_LENGTH) + "x";
  const started = performance.now();
  const oversizedFailure = rejected(
    convertTypstMath(oversized),
    "invalid-input"
  );
  const elapsed = performance.now() - started;

  assert.equal(oversizedFailure.source, oversized);
  assert.ok(
    elapsed < 250,
    `oversized rejection took ${elapsed.toFixed(1)} ms`
  );

  const tooManyCells = Array.from({ length: 257 }, () => "1").join(",");
  rejected(convertTypstMath(`mat(${tooManyCells})`), "unsupported-syntax");

  const deeplyNested = `${"sin(".repeat(40)}x${")".repeat(40)}`;
  rejected(convertTypstMath(deeplyNested), "unsupported-syntax");
});

function success(
  result: ReturnType<typeof convertTypstMath>
): TypstMathConversionSuccess {
  assert.equal(result.ok, true, result.ok ? undefined : result.message);
  return result as TypstMathConversionSuccess;
}

function rejected(
  result: ReturnType<typeof convertTypstMath>,
  code: TypstMathConversionFailure["code"]
): TypstMathConversionFailure {
  assert.equal(result.ok, false, "expected conversion to fail");
  assert.equal(result.code, code);
  assert.equal(result.latex, null);
  assert.equal(result.markdown, null);
  assert.equal(typeof result.source, "string");
  assert.ok(result.message.length > 0);
  return result as TypstMathConversionFailure;
}

import {typstPreview} from "../src/document/typst-converter";
test("Typst preview rejects unsupported commands and converts simple fractions",()=>{
 assert.equal(typstPreview("\\frac{1}{2}"),"1/2");
 assert.equal(typstPreview("\\href{file:x}{y}"),undefined);
});

test("empty argument slots never disappear during conversion", () => {
  for (const source of ["sqrt(,x)", "frac(x,,y)", "vec(a,,b)", "max(a, )"]) {
    rejected(convertTypstMath(source), "unsupported-syntax");
  }
});

test("each argument and matrix cell has its own operator boundaries", () => {
  for (const source of ["frac(x+,2)", "vec(a,=b)", "mat(1,2+;3,4)"]) {
    rejected(convertTypstMath(source), "unsupported-syntax");
  }
});

test("signed decimals and nested argument lists still convert", () => {
  success(convertTypstMath("frac(-1.5, 2)"));
  success(convertTypstMath("mat(-1, frac(1, 2); 3, -4)"));
});

test("matrix conversion fails atomically when the cell budget is exceeded", () => {
  const source = "mat(" + Array(17).fill(Array(16).fill("1").join(",")).join(";") + ")";
  const result = convertTypstMath(source);
  rejected(result, "unsupported-syntax");
  assert.equal(result.markdown, null);
});
