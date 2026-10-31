import assert from "node:assert/strict";
import test from "node:test";

import {
  isLineInCodeContext,
  parseListMarker,
  planListEnter,
  planListIndent,
  planOrderedListRenumber
} from "../src/document/list-editing";

test("continues bullet and task-list items with the same indentation", () => {
  const bullet = planListEnter("- item", 6);
  assert.equal(bullet?.kind, "continue");
  assert.equal(bullet?.newText, "\n- ");
  assert.equal(bullet?.cursorOffset, 9);

  const task = planListEnter("  - [x] done", 12);
  assert.equal(task?.newText, "\n  - [ ] ");
});

test("ends top-level empty items and outdents nested empty items", () => {
  assert.deepEqual(planListEnter("- ", 2), {
    kind: "end",
    start: 0,
    end: 2,
    newText: "",
    cursorOffset: 0
  });

  assert.equal(
    planListEnter("    - ", 6, "  ")?.newText,
    "  - "
  );
});

test("continues ordered lists and renumbers sibling items", () => {
  const continuation = planListEnter("9. item", 7);
  assert.equal(continuation?.newText, "\n10. ");

  const text = [
    "5. first",
    "1. second",
    "1. third",
    "",
    "# Break",
    "",
    "9. independent",
    "2. independent second",
    ""
  ].join("\n");
  assert.deepEqual(planOrderedListRenumber(text, 0), [
    { line: 1, startCharacter: 0, endCharacter: 3, newText: "6. " },
    { line: 2, startCharacter: 0, endCharacter: 3, newText: "7. " }
  ]);
  assert.deepEqual(
    planOrderedListRenumber("5. first\n6. second", 0),
    []
  );
});

test("indents and outdents selected source list lines", () => {
  const text = "- parent\n- child\n- sibling";
  assert.deepEqual(
    planListIndent(text, 1, [1], "indent", "  "),
    [{
      line: 1,
      startCharacter: 0,
      endCharacter: 7,
      newText: "  - child"
    }]
  );
  assert.deepEqual(
    planListIndent(text, 1, [1], "outdent", "  "),
    []
  );
  assert.deepEqual(
    planListIndent(
      "- parent\n  - child",
      1,
      [1],
      "outdent",
      "  "
    ),
    [{
      line: 1,
      startCharacter: 0,
      endCharacter: 9,
      newText: "- child"
    }]
  );
});

test("recognizes list markers but rejects thematic breaks and code lines", () => {
  assert.equal(parseListMarker("- item")?.body, "item");
  assert.equal(parseListMarker("1) item")?.ordered, true);
  assert.equal(parseListMarker("- [x] task")?.task, "[x]");
  assert.equal(parseListMarker("---"), undefined);

  const markdown = [
    "before",
    "```md",
    "- literal",
    "```",
    "",
    "    - indented code"
  ].join("\n");
  assert.equal(isLineInCodeContext(markdown, 2), true);
  assert.equal(isLineInCodeContext(markdown, 5), true);
  assert.equal(isLineInCodeContext(markdown, 0), false);
});

test("excludes HTML, front matter and multiline inline-code literals", () => {
  const html = "<pre>\n9. literal\n9. another\n</pre>";
  assert.equal(isLineInCodeContext(html, 1), true);
  assert.equal(isLineInCodeContext(html, 2), true);
  assert.deepEqual(planOrderedListRenumber(html), []);

  const frontMatter = "---\nitems:\n  - first\n  - second\n---\n\n# Body";
  assert.equal(isLineInCodeContext(frontMatter, 2), true);
  assert.equal(isLineInCodeContext(frontMatter, 3), true);
  assert.deepEqual(planOrderedListRenumber(frontMatter), []);

  const inline = "`literal\n9. fake\nend`";
  assert.equal(isLineInCodeContext(inline, 1), true);
  assert.deepEqual(planOrderedListRenumber(inline), []);
});

test("preserves CRLF when continuing a source list item", () => {
  assert.equal(
    planListEnter("1. item\r\n", 7, "  ", "\r\n")?.newText,
    "\r\n2. "
  );
});
