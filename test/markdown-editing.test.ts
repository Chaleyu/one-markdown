import assert from "node:assert/strict";
import test from "node:test";

import {
  planMarkdownEditing,
  type MarkdownEditingOperation,
  type MarkdownEditingPlan,
  type MarkdownEditingSelection
} from "../src/document/markdown-editing";

test("toggles bold around a selection and removes the exact wrapper", () => {
  const on = plan("text", [range(0, 4)], inline("bold"));
  assert.equal(on.changed, true);
  assert.equal(applyEdits("text", on), "**text**");
  assert.equal(selectedText("text", [range(0, 4)], on), "text");

  const wrapped = "**text**";
  const off = plan(wrapped, [range(0, wrapped.length)], inline("bold"));
  assert.equal(applyEdits(wrapped, off), "text");
  assert.deepEqual(off.selections, [{ anchor: 0, active: 4 }]);
});

test("quick-styles a word at a cursor while preserving cursor direction", () => {
  const inside = plan("text", [range(2, 2)], inline("bold"));
  assert.equal(applyEdits("text", inside), "**text**");
  assert.deepEqual(inside.selections, [{ anchor: 4, active: 4 }]);

  const atEnd = plan("text", [range(4, 4)], inline("bold"));
  assert.equal(applyEdits("text", atEnd), "**text**");
  assert.deepEqual(atEnd.selections, [{ anchor: 8, active: 8 }]);

  const insideWrapped = plan(
    "**text**",
    [range(6, 6)],
    inline("bold")
  );
  assert.equal(applyEdits("**text**", insideWrapped), "text");
  assert.deepEqual(insideWrapped.selections, [{ anchor: 4, active: 4 }]);

  const reversed = plan(
    "**text**",
    [{ anchor: 6, active: 2 }],
    inline("bold")
  );
  assert.equal(applyEdits("**text**", reversed), "text");
  assert.deepEqual(reversed.selections, [{ anchor: 4, active: 0 }]);
});

test("supports italic, strikethrough and safe inline code delimiters", () => {
  const italic = plan("value", [range(0, 5)], inline("italic"));
  assert.equal(applyEdits("value", italic), "*value*");

  const strike = plan("value", [range(0, 5)], inline("strikethrough"));
  assert.equal(applyEdits("value", strike), "~~value~~");

  const code = plan("a`b", [range(0, 3)], inline("codeSpan"));
  assert.equal(applyEdits("a`b", code), "``a`b``");

  const unwrap = plan("``a`b``", [range(0, 7)], inline("codeSpan"));
  assert.equal(applyEdits("``a`b``", unwrap), "a`b");

  const edge = plan("`edge", [range(0, 5)], inline("codeSpan"));
  assert.equal(applyEdits("`edge", edge), "`` `edge ``");
});

test("uses suffix-aware quick styling for a list or task body", () => {
  const source = "- [ ] first second";
  const result = plan(
    source,
    [range(source.length, source.length)],
    inline("strikethrough")
  );
  assert.equal(
    applyEdits(source, result),
    "- [ ] ~~first second~~"
  );
});

test("plans multiple selections as one non-overlapping edit batch", () => {
  const source = "one and two";
  const result = plan(
    source,
    [range(0, 3), range(8, 11)],
    inline("bold")
  );
  assert.equal(applyEdits(source, result), "**one** and **two**");
  assert.equal(result.edits.length, 2);
  assert.deepEqual(
    result.selections.map(selection =>
      applyEdits(source, result).slice(selection.anchor, selection.active)
    ),
    ["**one**", "**two**"]
  );
});

test("refuses inline formatting across separate Markdown blocks", () => {
  for (const source of [
    "first\n\nsecond",
    "first\r\n\r\nsecond",
    "- first\n- second",
    "# heading\ntext"
  ]) {
    const result = planMarkdownEditing({
      source,
      selections: [range(0, source.length)],
      operation: inline("bold")
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "unsafe-inline-selection");
    }
  }

  const softBreak = plan(
    "first\nsecond",
    [range(0, 12)],
    inline("bold")
  );
  assert.equal(applyEdits("first\nsecond", softBreak), "**first\nsecond**");
});

test("rejects overlapping or invalid selections before producing edits", () => {
  const overlap = planMarkdownEditing({
    source: "abcdef",
    selections: [range(0, 4), range(3, 5)],
    operation: inline("bold")
  });
  assert.equal(overlap.ok, false);
  if (!overlap.ok) {
    assert.equal(overlap.code, "overlapping-selections");
  }

  const invalid = planMarkdownEditing({
    source: "abc",
    selections: [{ anchor: -1, active: 0 }],
    operation: inline("bold")
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.code, "invalid-selection");
  }
});

test("changes ATX heading levels without normalizing CRLF", () => {
  const source = "# One\r\nTwo\r\n";
  const up = plan(
    source,
    [range(0, source.length)],
    { kind: "heading", direction: "up" }
  );
  assert.equal(applyEdits(source, up), "## One\r\n# Two\r\n");

  const raised = "## One\r\n# Two\r\n";
  const down = plan(
    raised,
    [range(0, raised.length)],
    { kind: "heading", direction: "down" }
  );
  assert.equal(applyEdits(raised, down), "# One\r\nTwo\r\n");
});

test("toggles task checkboxes and adds checkboxes to selected list items", () => {
  const source = "- [ ] first\n- [x] second\n- plain";
  const result = plan(
    source,
    [range(0, source.length)],
    { kind: "task" }
  );
  assert.equal(
    applyEdits(source, result),
    "- [x] first\n- [x] second\n- [ ] plain"
  );

  const back = plan(
    "- [x] first\n- [ ] second",
    [range(0, "- [x] first\n- [ ] second".length)],
    { kind: "task" }
  );
  assert.equal(
    applyEdits("- [x] first\n- [ ] second", back),
    "- [ ] first\n- [ ] second"
  );
});

test("wraps and unwraps fenced code blocks with the source line ending", () => {
  const source = "before\r\nchosen\r\nafter";
  const start = source.indexOf("chosen");
  const end = start + "chosen".length;
  const wrapped = plan(source, [range(start, end)], { kind: "codeBlock" });
  const result = applyEdits(source, wrapped);
  assert.equal(result, "before\r\n```\r\nchosen\r\n```\r\nafter");

  const fenceStart = result.indexOf("```");
  const closingEnd = result.lastIndexOf("```") + 3;
  const unwrapped = plan(
    result,
    [range(fenceStart, closingEnd)],
    { kind: "codeBlock" }
  );
  assert.equal(applyEdits(result, unwrapped), source);
});

test("wraps and unwraps inline links while placing the caret in the URL", () => {
  const source = "docs";
  const wrapped = plan(source, [range(0, 4)], { kind: "link" });
  assert.equal(applyEdits(source, wrapped), "[docs]()");
  assert.deepEqual(wrapped.selections, [{ anchor: 7, active: 7 }]);

  const unwrapped = plan(
    "[docs](guide.md)",
    [range(0, 16)],
    { kind: "link" }
  );
  assert.equal(applyEdits("[docs](guide.md)", unwrapped), "docs");

  const cursorLink = plan(
    "[docs](guide.md)",
    [range(3, 3)],
    { kind: "link" }
  );
  assert.equal(applyEdits("[docs](guide.md)", cursorLink), "docs");
  assert.deepEqual(cursorLink.selections, [{ anchor: 2, active: 2 }]);

  const nestedDestination =
    "[docs](https://example.com/a_(b))";
  const nested = plan(
    nestedDestination,
    [range(0, nestedDestination.length)],
    { kind: "link" }
  );
  assert.equal(applyEdits(nestedDestination, nested), "docs");

  const image = "![alt](image.png)";
  const imageResult = planMarkdownEditing({
    source: image,
    selections: [range(0, image.length)],
    operation: { kind: "link" }
  });
  assert.equal(imageResult.ok, false);
});

test("protects fenced, indented, inline, HTML and front-matter literals", () => {
  const fenced = "```md\n- literal\n```";
  const fencedResult = planMarkdownEditing({
    source: fenced,
    selections: [range(7, 14)],
    operation: inline("bold")
  });
  assert.equal(fencedResult.ok, false);

  const inlineResult = planMarkdownEditing({
    source: "before `literal` after",
    selections: [range(10, 10)],
    operation: inline("bold")
  });
  assert.equal(inlineResult.ok, false);

  const html = "<pre>\nliteral\n</pre>\n";
  const htmlResult = planMarkdownEditing({
    source: html,
    selections: [range(6, 13)],
    operation: inline("italic")
  });
  assert.equal(htmlResult.ok, false);

  const frontMatter = "---\ntitle: literal\n---\n# Heading\n";
  const frontMatterResult = planMarkdownEditing({
    source: frontMatter,
    selections: [range(4, 17)],
    operation: inline("strikethrough")
  });
  assert.equal(frontMatterResult.ok, false);

  const indented = "paragraph\n\n    literal\n";
  const indentedResult = planMarkdownEditing({
    source: indented,
    selections: [range(15, 17)],
    operation: inline("bold")
  });
  assert.equal(indentedResult.ok, false);

  const headingInCode = planMarkdownEditing({
    source: "before `literal` after",
    selections: [range(10, 10)],
    operation: { kind: "heading", direction: "up" }
  });
  assert.equal(headingInCode.ok, false);

  const taskInCode = planMarkdownEditing({
    source: "- [ ] before `literal` after",
    selections: [range(14, 14)],
    operation: { kind: "task" }
  });
  assert.equal(taskInCode.ok, false);

  const inlineHtmlTag = planMarkdownEditing({
    source: "<span title=\"literal\">text</span>",
    selections: [range(8, 15)],
    operation: inline("bold")
  });
  assert.equal(inlineHtmlTag.ok, false);

  const setextHeading = planMarkdownEditing({
    source: "Setext title\n---\n",
    selections: [range(2, 2)],
    operation: { kind: "heading", direction: "up" }
  });
  assert.equal(setextHeading.ok, false);
});

test("inline-code toggling unwraps a code span at a cursor without double wrapping", () => {
  const source = "before `literal` after";
  const cursor = source.indexOf("literal") + 3;
  const result = plan(
    source,
    [range(cursor, cursor)],
    inline("codeSpan")
  );
  assert.equal(applyEdits(source, result), "before literal after");
  assert.deepEqual(result.selections, [{ anchor: 10, active: 10 }]);
});

test("returns an unchanged plan for inapplicable heading-down or task edits", () => {
  const heading = plan(
    "plain text",
    [range(0, 0)],
    { kind: "heading", direction: "down" }
  );
  assert.equal(heading.changed, false);
  assert.deepEqual(heading.edits, []);

  const task = plan(
    "plain text",
    [range(0, 0)],
    { kind: "task" }
  );
  assert.equal(task.changed, false);
  assert.deepEqual(task.edits, []);
});

function inline(
  style: "bold" | "italic" | "strikethrough" | "codeSpan"
): MarkdownEditingOperation {
  return { kind: "inline", style };
}

function range(start: number, end: number): MarkdownEditingSelection {
  return { anchor: start, active: end };
}

function plan(
  source: string,
  selections: readonly MarkdownEditingSelection[],
  operation: MarkdownEditingOperation
): MarkdownEditingPlan {
  const result = planMarkdownEditing({
    source,
    selections,
    operation
  });
  if (!result.ok) {
    assert.fail(`${result.code}: ${result.message}`);
  }
  return result.plan;
}

function applyEdits(source: string, planResult: MarkdownEditingPlan): string {
  let result = source;
  for (const edit of [...planResult.edits].sort(
    (left, right) => right.start - left.start
  )) {
    result =
      result.slice(0, edit.start) +
      edit.newText +
      result.slice(edit.end);
  }
  return result;
}

function selectedText(
  source: string,
  selections: readonly MarkdownEditingSelection[],
  planResult: MarkdownEditingPlan
): string {
  assert.equal(selections.length, planResult.selections.length);
  const selection = planResult.selections[0];
  assert.ok(selection);
  return source.slice(
    Math.min(selection.anchor, selection.active),
    Math.max(selection.anchor, selection.active)
  );
}

test("quick styles protect ellipsis-delimited front matter", () => {
  const source = "---\ntitle: text\n...\nbody";
  const result = planMarkdownEditing({ source, selections: [range(11, 15)], operation: inline("bold") });
  assert.equal(result.ok, false);
});

test("heading changes stop before the trailing line at column zero", () => {
  const text = "one\r\ntwo\r\nthree";
  const change = plan(text, [range(0, text.indexOf("three"))], { kind: "heading", direction: "up" });
  assert.equal(applyEdits(text, change), "# one\r\n# two\r\nthree");
});

test("opposite selections retain direction after independent inline changes", () => {
  const text = "one two";
  const change = plan(text, [range(3, 0), range(4, 7)], inline("bold"));
  assert.equal(applyEdits(text, change), "**one** **two**");
  assert.ok(change.selections[0]!.anchor > change.selections[0]!.active);
  assert.ok(change.selections[1]!.anchor < change.selections[1]!.active);
});
