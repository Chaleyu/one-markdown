import assert from "node:assert/strict";
import test from "node:test";
import { createLargeDocument } from "./fixture.mjs";
import { separateTaggedText } from "./text-evidence.mjs";

test("large fixture is deterministic, bounded and has unique content sentinels", () => {
  const fixture = createLargeDocument();
  assert.equal(fixture.markdown, createLargeDocument().markdown);
  assert.ok(fixture.sourceBytes < 2 * 1024 * 1024);
  assert.ok(fixture.expectedAssetCount < 256);
  assert.equal(fixture.paragraphs.length, 576);
  assert.equal(fixture.footnotes.length, 96);
  assert.equal(fixture.tableCells.length, 540);
  assert.equal(new Set(fixture.markers).size, fixture.markers.length);
  assert.ok(fixture.markdown.includes("LARGEDOCUMENTFINAL"));
  assert.equal(/(^|[^\r])\n/.test(fixture.markdown), false);
  for (const marker of [...fixture.markers, ...fixture.tableCells]) {
    assert.equal(fixture.markdown.split(marker).length, 2, marker);
  }
});

test("full paragraph evidence excludes only tagged footers at a page boundary", () => {
  const items = [
    { type: "beginMarkedContentProps", id: "body" }, { str: "跨页正文前半段" }, { type: "endMarkedContent" },
    { type: "beginMarkedContentProps", id: "label" }, { str: "1" }, { type: "endMarkedContent" },
    { type: "beginMarkedContentProps", id: "note" }, { str: "脚注 FN001END" }, { type: "endMarkedContent" }
  ];
  const tree = { role: "Root", children: [{ role: "P", children: [{ type: "content", id: "body" },
    { role: "Note", children: [{ role: "Lbl", children: [{ type: "content", id: "label" }] }, { type: "content", id: "note" }] }]
  }] };
  const evidence = separateTaggedText(items, tree);
  assert.equal((evidence.bodyText + "跨页正文后半段").replace(/\s/g, ""), "跨页正文前半段跨页正文后半段");
  assert.equal(evidence.noteText, "1 脚注 FN001END");
  assert.ok(evidence.text.includes("FN001END"));
  assert.equal(evidence.noteCount, 1);
  assert.equal(evidence.noteContentIds, 2);
  assert.equal(separateTaggedText([{ str: "脚注 FN001END 这是普通正文" }], tree).bodyText, "脚注 FN001END 这是普通正文");
});
