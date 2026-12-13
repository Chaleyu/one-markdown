import assert from "node:assert/strict";
import test from "node:test";

import { insertFootnote } from "../src/document/footnotes";

test("inserts an EOF footnote reference after the final character", () => {
  const result = insertFootnote("Text.", 5);

  assert.equal(result.text, "Text.[^note]\n\n[^note]: \n");
  assert.equal(result.edits.length, 1);
  assert.deepEqual(result.edits[0], {
    start: 5,
    end: 5,
    newText: "[^note]\n\n[^note]: \n"
  });
});

test("preserves CRLF at EOF", () => {
  const result = insertFootnote("Text.\r\nBody.", 12);

  assert.equal(
    result.text,
    "Text.\r\nBody.[^note]\r\n\r\n[^note]: \r\n"
  );
  assert.equal(result.edits.length, 1);
  assert.equal(result.text.includes("\n"), true);
  assert.equal(/(?<!\r)\n/.test(result.text), false);
});

test("inserts a usable reference and definition into an empty document", () => {
  const result = insertFootnote("", 0);

  assert.equal(result.text, "[^note]\n[^note]: \n");
  assert.equal(result.edits.length, 1);
});

test("preserves the established layout when EOF already has a newline", () => {
  const result = insertFootnote("Text.\n", 6);

  assert.equal(result.text, "Text.\n\n[^note]\n[^note]: \n");
  assert.equal(result.edits.length, 1);
});

test("a new footnote cannot silently capture an unresolved reference", () => {
  const source = "text[^Note] remaining";
  const result = insertFootnote(source, 4);
  assert.equal(result.label, "note-2");
  assert.match(result.text, /text\[\^note-2\]\[\^Note\]/);
  assert.equal(insertFootnote("", 0, "x".repeat(31) + " y").label, "x".repeat(31));
});
