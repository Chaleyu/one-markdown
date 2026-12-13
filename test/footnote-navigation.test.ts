import assert from "node:assert/strict";
import test from "node:test";

import {
  findFootnoteAt,
  findFootnoteDefinition,
  findFootnoteReferences,
  inspectFootnoteProblems,
  inspectFootnotes,
  planFootnoteRename,
  type FootnoteIndex
} from "../src/document/footnote-navigation";

test("indexes footnotes while excluding front matter, escapes, links and code", () => {
  const source = [
    "---",
    "title: [^front]",
    "---",
    "",
    "Text[^note] and again[^note].",
    "Escaped \\[^escaped] and `[^inline]`.",
    "<span title=\"[^html]\">visible</span>",
    "[text][^referenceStyle] and ![^image](image.png).",
    "[page](https://example.com/[^destination]).",
    "",
    "```md",
    "[^note]: literal fence",
    "```",
    "",
    "[^note]: First paragraph.",
    "",
    "    Second paragraph stays part of the definition.",
    ""
  ].join("\r\n");
  const index = inspectFootnotes(source);

  assert.deepEqual(
    index.references.map(reference => reference.label),
    ["note", "note"]
  );
  assert.deepEqual(
    index.definitions.map(definition => definition.label),
    ["note"]
  );
  assert.equal(
    inspectFootnoteProblems(index).length,
    0
  );

  const reference = index.references[0];
  const definition = index.definitions[0];
  assert.ok(reference);
  assert.ok(definition);
  assert.equal(
    findFootnoteAt(index, reference.labelStart + 1)?.kind,
    "reference"
  );
  assert.equal(
    findFootnoteDefinition(index, "note")?.line,
    definition.line
  );
  assert.equal(findFootnoteReferences(index, "note").length, 2);
});

test("reports only explicit missing and duplicate definition problems", () => {
  const source = [
    "Used[^used] and missing[^missing].",
    "",
    "[^used]: One definition.",
    "[^unused]: Unused definitions are not reported here.",
    "[^duplicate]: First.",
    "[^duplicate]: Second."
  ].join("\n");
  const problems = inspectFootnoteProblems(source);

  assert.deepEqual(
    problems.map(problem => [problem.kind, problem.label]),
    [
      ["missing-definition", "missing"],
      ["duplicate-definition", "duplicate"]
    ]
  );
  assert.equal(
    problems.find(problem => problem.label === "used"),
    undefined
  );
  assert.equal(
    problems.find(problem => problem.label === "unused"),
    undefined
  );
});

test("renames all effective references and one definition atomically", () => {
  const source = [
    "---",
    "title: [^note]",
    "---",
    "",
    "One[^note], two[^note], escaped \\[^note].",
    "Inline `[^note]`.",
    "",
    "[^note]: First paragraph.",
    "",
    "    Second paragraph with body text.",
    "",
    "[^other]: Untouched."
  ].join("\r\n");
  const cursor = source.indexOf("One[^note]") + 4;
  const result = planFootnoteRename(source, cursor, "long-note");

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.equal(result.changed, true);
  assert.equal(result.edits.length, 3);
  const renamed = applyEdits(source, result.edits);
  assert.match(renamed, /One\[\^long-note\], two\[\^long-note\]/);
  assert.match(renamed, /\[\^long-note\]: First paragraph\./);
  assert.match(renamed, /Second paragraph with body text\./);
  assert.match(renamed, /title: \[\^note\]/);
  assert.match(renamed, /escaped \\\[\^note\]/);
  assert.match(renamed, /Inline `\[\^note\]`/);
  assert.match(renamed, /\[\^other\]: Untouched\./);
  assert.equal(/(?<!\r)\n/.test(renamed), false);
});

test("rename refuses missing, duplicate, existing and invalid labels", () => {
  const missing = "Text[^missing].\n";
  const missingResult = planFootnoteRename(
    missing,
    missing.indexOf("[^missing]"),
    "renamed"
  );
  assert.equal(missingResult.ok, false);

  const duplicate = [
    "Text[^note].",
    "[^note]: One.",
    "[^note]: Two."
  ].join("\n");
  const duplicateResult = planFootnoteRename(
    duplicate,
    duplicate.indexOf("[^note]"),
    "renamed"
  );
  assert.equal(duplicateResult.ok, false);

  const existing = [
    "Text[^note].",
    "",
    "[^note]: One.",
    "[^taken]: Existing."
  ].join("\n");
  const existingResult = planFootnoteRename(
    existing,
    existing.indexOf("[^note]"),
    "taken"
  );
  assert.equal(existingResult.ok, false);

  const invalid = planFootnoteRename(
    existing,
    existing.indexOf("[^note]"),
    "two words"
  );
  assert.equal(invalid.ok, false);
});

test("rename is unchanged for the same label and leaves unused definitions alone", () => {
  const source = [
    "Text[^note].",
    "",
    "[^note]: Definition.",
    "[^unused]: Preserve."
  ].join("\n");
  const same = planFootnoteRename(
    source,
    source.indexOf("[^note]"),
    "note"
  );
  assert.equal(same.ok, true);
  if (same.ok) {
    assert.equal(same.changed, false);
    assert.deepEqual(same.edits, []);
  }
});

test("definition lookup is case-sensitive and reference labels remain exact", () => {
  const source = [
    "Lower[^note] and upper[^Note].",
    "",
    "[^note]: lower definition",
    "[^Note]: upper definition"
  ].join("\n");
  const index = inspectFootnotes(source);

  assert.equal(findFootnoteDefinition(index, "note")?.line, 2);
  assert.equal(findFootnoteDefinition(index, "Note")?.line, 3);
  assert.deepEqual(referenceLines(index), [0, 0]);
});

test("recognizes footnote definitions used inside blockquotes and list items", () => {
  const source = [
    "Quote[^quoted] and list[^listed].",
    "",
    "> [^quoted]: Quoted definition.",
    "",
    "- [^listed]: List definition."
  ].join("\n");
  const index = inspectFootnotes(source);

  assert.deepEqual(
    index.definitions.map(definition => definition.label),
    ["quoted", "listed"]
  );
  assert.equal(inspectFootnoteProblems(index).length, 0);
});

function referenceLines(index: FootnoteIndex): number[] {
  return index.references.map(reference => reference.line);
}

function applyEdits(
  source: string,
  edits: readonly {
    readonly start: number;
    readonly end: number;
    readonly newText: string;
  }[]
): string {
  let result = source;
  for (const edit of [...edits].sort(
    (left, right) => right.start - left.start
  )) {
    result =
      result.slice(0, edit.start) +
      edit.newText +
      result.slice(edit.end);
  }
  return result;
}

test("indexes thousands of footnotes with exact CRLF lines while excluding math", () => {
  const text = "$[^fake]$\r\n" + "text [^a]\r\n".repeat(4000);
  const index = inspectFootnotes(text);
  assert.equal(index.references.length, 4000);
  assert.equal(index.references.at(-1)?.line, 4000);
});

test("YAML fences cannot hide body footnotes after the ellipsis delimiter", () => {
  const source = "---\r\n~~~\r\n[^hidden]: metadata\r\n...\r\nbody[^ok]\r\n\r\n[^ok]: definition";
  const index = inspectFootnotes(source);
  assert.deepEqual(index.references.map(x => x.line), [4]);
  assert.deepEqual(index.definitions.map(x => x.line), [6]);
});
