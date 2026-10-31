import assert from "node:assert/strict";
import test from "node:test";

import { convertTypstMath } from "../src/document/typst-converter";
import {
  planTypstFormulaConversion,
  textStillMatches,
  type TypstMathConverter
} from "../src/integration/typst-formula-edit";

test("plans one atomic edit batch for multiple explicit selections", () => {
  const source = "A $frac(1, 2)$ B $sqrt(x^2 + 1)$ C";
  const first = "$frac(1, 2)$";
  const second = "$sqrt(x^2 + 1)$";
  const firstStart = source.indexOf(first);
  const secondStart = source.indexOf(second);
  const result = planTypstFormulaConversion([
    {
      start: firstStart,
      end: firstStart + first.length,
      originalSelectedText: first,
      conversionInput: first
    },
    {
      start: secondStart,
      end: secondStart + second.length,
      originalSelectedText: second,
      conversionInput: second
    }
  ], convertTypstMath);

  assert.equal(result.ok, true);
  if (!result.ok) {
    assert.fail("expected a valid conversion plan");
  }
  assert.deepEqual(
    result.plan.replacements.map(replacement => replacement.newText),
    [String.raw`$\frac{1}{2}$`, String.raw`$\sqrt{x^2 + 1}$`]
  );
  assert.equal(result.plan.cursorEnds.length, 2);
});

test("supports a collapsed paste insertion without replacing surrounding text", () => {
  const clipboard = "frac(a, b)";
  const result = planTypstFormulaConversion([{
    start: 3,
    end: 3,
    originalSelectedText: "",
    conversionInput: clipboard
  }], convertTypstMath);

  assert.equal(result.ok, true);
  if (!result.ok) {
    assert.fail("expected a valid paste insertion plan");
  }
  assert.deepEqual(result.plan.replacements, [{
    start: 3,
    end: 3,
    newText: String.raw`$\frac{a}{b}$`
  }]);
  assert.equal(
    textStillMatches("abc", [{
      start: 3,
      end: 3,
      originalSelectedText: ""
    }]),
    true
  );
});

test("keeps the document selection separate from clipboard conversion input", () => {
  const clipboard = "frac(1, 2)";
  const originalSelectedText = "REPLACE!";
  const selections = [{
    start: 0,
    end: originalSelectedText.length,
    originalSelectedText,
    conversionInput: clipboard
  }];
  const result = planTypstFormulaConversion(selections, convertTypstMath);

  assert.equal(result.ok, true);
  assert.equal(
    textStillMatches(originalSelectedText, selections),
    true
  );
  assert.equal(
    textStillMatches("changed!", selections),
    false
  );
  if (!result.ok) {
    assert.fail("expected a valid paste-over-selection plan");
  }
  assert.deepEqual(result.plan.replacements, [{
    start: 0,
    end: originalSelectedText.length,
    newText: String.raw`$\frac{1}{2}$`
  }]);
});

test("rejects the whole batch when one selected formula is unsupported", () => {
  const result = planTypstFormulaConversion([
    {
      start: 0,
      end: 7,
      originalSelectedText: "$x + y$",
      conversionInput: "$x + y$"
    },
    {
      start: 9,
      end: 20,
      originalSelectedText: "$table()$",
      conversionInput: "$table()$"
    }
  ], convertTypstMath);

  assert.equal(result.ok, false);
  if (result.ok) {
    assert.fail("expected unsupported input to reject the batch");
  }
  assert.match(result.message, /Unsupported Typst identifier "table"/);
});

test("rejects converter output for different source or malformed Markdown", () => {
  const wrongSource: TypstMathConverter = () => ({
    ok: true,
    source: "different",
    kind: "inline",
    latex: "x",
    markdown: "$x$"
  });
  assert.equal(planTypstFormulaConversion([{
    start: 0,
    end: 3,
    originalSelectedText: "$x$",
    conversionInput: "$x$"
  }], wrongSource).ok, false);

  const malformed: TypstMathConverter = input => ({
    ok: true,
    source: input,
    kind: "bare",
    latex: "x",
    markdown: "x"
  });
  assert.equal(planTypstFormulaConversion([{
    start: 0,
    end: 3,
    originalSelectedText: "$x$",
    conversionInput: "$x$"
  }], malformed).ok, false);
});

test("rejects overlapping source selections and changed source", () => {
  const overlapping = planTypstFormulaConversion([
    {
      start: 0,
      end: 5,
      originalSelectedText: "$x$",
      conversionInput: "$x$"
    },
    {
      start: 3,
      end: 8,
      originalSelectedText: "$x$",
      conversionInput: "$x$"
    }
  ], convertTypstMath);
  assert.equal(overlapping.ok, false);

  assert.equal(textStillMatches("changed", [{
    start: 0,
    end: 3,
    originalSelectedText: "$x$"
  }]), false);
});
