import assert from "node:assert/strict";
import test from "node:test";

import { TypstInputSession } from "../src/extension/typst-input-session";

function typeFormula(
  session: TypstInputSession,
  parts: readonly string[],
  prefix = ""
): ReturnType<TypstInputSession["observe"]> {
  let source = prefix;
  let completion: ReturnType<TypstInputSession["observe"]>;
  for (const part of parts) {
    const offset = source.length;
    source += part;
    completion = session.observe(source, [{
      rangeOffset: offset,
      rangeLength: 0,
      text: part
    }]);
  }
  return completion;
}

function typeFormulaIntoContainer(
  prefix: string,
  suffix: string
): ReturnType<TypstInputSession["observe"]> {
  const session = new TypstInputSession();
  let source = prefix + suffix;
  let cursor = prefix.length;
  let completion: ReturnType<TypstInputSession["observe"]>;
  for (const part of ["$", "frac(1, 2)", "$"]) {
    source = source.slice(0, cursor) + part + source.slice(cursor);
    completion = session.observe(source, [{
      rangeOffset: cursor,
      rangeLength: 0,
      text: part
    }]);
    cursor += part.length;
  }
  return completion;
}

test("tracks an explicitly typed inline Typst formula", () => {
  const session = new TypstInputSession();
  const result = typeFormula(
    session,
    ["$", "frac(1, 2)", "$"],
    "Before "
  );

  assert.equal(result?.source, "$frac(1, 2)$");
  assert.equal(result?.kind, "inline");
  assert.equal(result?.start, 7);
});

test("keeps pending state across a zero-change metadata event", () => {
  const session = new TypstInputSession();

  assert.equal(session.observe("$", [{
    rangeOffset: 0,
    rangeLength: 0,
    text: "$"
  }]), undefined);
  assert.equal(session.hasPendingFormula, true);

  assert.equal(session.observe("$", []), undefined);
  assert.equal(session.hasPendingFormula, true);

  assert.equal(session.observe("$frac(1, 2)", [{
    rangeOffset: 1,
    rangeLength: 0,
    text: "frac(1, 2)"
  }]), undefined);
  assert.equal(session.hasPendingFormula, true);

  const result = session.observe("$frac(1, 2)$", [{
    rangeOffset: 11,
    rangeLength: 0,
    text: "$"
  }]);
  assert.equal(result?.source, "$frac(1, 2)$");
  assert.equal(session.hasPendingFormula, false);
});

test("tracks a display formula and preserves both delimiters", () => {
  const session = new TypstInputSession();
  const result = typeFormula(
    session,
    ["$", "$", "sum_(k=1)^n k", "$", "$"]
  );

  assert.equal(result?.source, "$$sum_(k=1)^n k$$");
  assert.equal(result?.kind, "display");
});

test("never claims a formula that was already present", () => {
  const session = new TypstInputSession();
  const source = "$frac(1, 2)$";

  assert.equal(session.observe(source, []), undefined);
  assert.equal(session.hasPendingFormula, false);
});

test("ignores escaped dollars", () => {
  const fenced = new TypstInputSession();
  const fence = "```md\n";
  assert.equal(fenced.observe(`${fence}$frac(1, 2)$`, [{
    rangeOffset: fence.length,
    rangeLength: 0,
    text: "$"
  }]), undefined);

  const escaped = new TypstInputSession();
  const prefix = "\\";
  assert.equal(escaped.observe(`${prefix}$`, [{
    rangeOffset: prefix.length,
    rangeLength: 0,
    text: "$"
  }]), undefined);
  assert.equal(escaped.hasPendingFormula, false);
});

test("parses closed Markdown literal contexts before claiming a formula", () => {
  const containers = [
    { prefix: "    ", suffix: "" },
    { prefix: "<pre>\n", suffix: "\n</pre>" },
    { prefix: "`literal\n", suffix: "\nend`" },
    { prefix: "> ```text\n> ", suffix: "\n> ```" }
  ];

  for (const container of containers) {
    assert.equal(
      typeFormulaIntoContainer(container.prefix, container.suffix),
      undefined,
      container.prefix
    );
  }
});

test("does not auto-complete when multiple cursors produce one change event", () => {
  const session = new TypstInputSession();

  assert.equal(session.observe("$x$", [{
    rangeOffset: 1,
    rangeLength: 0,
    text: "x"
  }, {
    rangeOffset: 3,
    rangeLength: 0,
    text: "$"
  }]), undefined);
  assert.equal(session.hasPendingFormula, false);
});

test("does not complete before both closing delimiters are typed", () => {
  const session = new TypstInputSession();

  assert.equal(
    typeFormula(session, ["$", "$", "frac(1, 2)", "$"]),
    undefined
  );
  assert.equal(session.hasPendingFormula, true);
});

test("abandons a pending formula when its opening marker is deleted", () => {
  const session = new TypstInputSession();
  assert.equal(typeFormula(session, ["$", "frac(1, 2)"]), undefined);
  assert.equal(session.hasPendingFormula, true);

  assert.equal(session.observe("frac(1, 2)", [{
    rangeOffset: 0,
    rangeLength: 1,
    text: ""
  }]), undefined);
  assert.equal(session.hasPendingFormula, false);
});
