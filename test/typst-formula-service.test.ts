import assert from "node:assert/strict";
import test from "node:test";

import {
  convertSelectedTypstFormula,
  pasteTypstAsLatex
} from "../src/extension/typst-formula-service";
import {
  TypstInputHost,
  autoConvertEnabled,
  isCandidateAtActiveSourceCursor
} from "../src/integration/typst-input-host";
import type { TypstMathConverter } from "../src/integration/typst-formula-edit";
import {
  Position,
  Selection,
  TabInputCustom,
  TabInputText,
  MockTextDocument,
  getMessages,
  resetVscodeMock,
  fireChangeFromTest,
  setActiveTab,
  setActiveTextEditor,
  setClipboardReader,
  setVisibleTextEditors,
  setConfigurationValue,
  Uri
} from "./support/vscode-mock";

const convert: TypstMathConverter = source => ({
  ok: true,
  source,
  kind: "bare",
  latex: "\\frac{1}{2}",
  markdown: "$\\frac{1}{2}$"
});

test("pastes converted clipboard Typst over a non-empty selection", async () => {
  const { document } = resetVscodeMock("REPLACE!", 0, 8);
  const convertedSources: string[] = [];
  setClipboardReader(async () => "frac(1, 2)");

  await pasteTypstAsLatex(undefined, source => {
    convertedSources.push(source);
    return convert(source);
  });

  assert.equal(document.getText(), "$\\frac{1}{2}$");
  assert.deepEqual(convertedSources, ["frac(1, 2)"]);
  assert.equal(
    getMessages().some(item =>
      item.message.includes("could not be written")
    ),
    false
  );
});

test("pastes converted clipboard Typst at a collapsed cursor", async () => {
  const { document, editor } = resetVscodeMock("ab", 1, 1);
  setClipboardReader(async () => "frac(1, 2)");

  await pasteTypstAsLatex(undefined, convert);

  assert.equal(document.getText(), "a$\\frac{1}{2}$b");
  assert.equal(editor.selections[0]?.active.offset, 14);
});

test("automatic conversion refuses a visible source split while native visual is active", async () => {
  const { document, editor, uri } = resetVscodeMock("frac(1, 2)", 0, 10);
  setActiveTab(new TabInputCustom(uri, "vscode.markdown.editor"));
  setActiveTextEditor(undefined);
  setVisibleTextEditors([editor]);
  let conversions = 0;

  await convertSelectedTypstFormula(undefined, source => {
    conversions += 1;
    return convert(source);
  });

  assert.equal(document.getText(), "frac(1, 2)");
  assert.equal(conversions, 0);
  assert.ok(getMessages().some(item =>
    item.message.includes("requires a source Markdown Editor selection")
  ));
});

test("automatic conversion refuses a non-active editor for the active source tab", async () => {
  const { document, uri } = resetVscodeMock("frac(1, 2)", 0, 10);
  const other = new MockTextDocument(
    Uri.file("C:/workspace/one-markdown/.acceptance/other.md"),
    "other"
  );
  setActiveTab(new TabInputText(uri));
  setActiveTextEditor({ document: other, selections: [] } as never);

  await convertSelectedTypstFormula(undefined, convert);

  assert.equal(document.getText(), "frac(1, 2)");
  assert.ok(getMessages().some(item =>
    item.message.includes("requires a source Markdown Editor selection")
  ));
});

test("automatic input cursor validation ignores an inactive same-document split", () => {
  const { document, editor, uri } = resetVscodeMock("$frac(1, 2)$");
  const candidate = {
    start: 0,
    end: document.getText().length,
    kind: "inline" as const,
    source: document.getText()
  };
  setActiveTab(new TabInputText(uri));
  setVisibleTextEditors([editor]);
  setActiveTextEditor(undefined);
  editor.selections = [
    new Selection(
      new Position(document.getText().length),
      new Position(document.getText().length)
    )
  ];

  assert.equal(
    isCandidateAtActiveSourceCursor(document as never, candidate),
    false
  );

  setActiveTextEditor(editor);
  assert.equal(
    isCandidateAtActiveSourceCursor(document as never, candidate),
    true
  );
});

test("reads the new auto-convert namespace and falls back to the old setting", () => {
  const { uri } = resetVscodeMock("plain");

  setConfigurationValue("oenMd.typstInput.mode", "sourceEditor");
  assert.equal(autoConvertEnabled(uri as never), true);

  setConfigurationValue("oneMarkdown.typstInput.mode", "off");
  assert.equal(autoConvertEnabled(uri as never), false);

  setConfigurationValue("oneMarkdown.typstInput.mode", "sourceEditor");
  assert.equal(autoConvertEnabled(uri as never), true);
});

test("keeps automatic Typst input pending across an empty metadata event", async () => {
  const { document, editor } = resetVscodeMock("");
  setConfigurationValue("oneMarkdown.typstInput.mode", "sourceEditor");
  let converterLoads = 0;
  const host = new TypstInputHost(() => {
    converterLoads += 1;
    return convert;
  });
  try {
    document.replaceFromTest("$");
    placeCursor(editor, 1);
    fireChangeFromTest(document, [{
      rangeOffset: 0,
      rangeLength: 0,
      text: "$"
    }]);
    await delay(10);
    assert.equal(converterLoads, 0);

    fireChangeFromTest(document, []);
    await delay(10);
    assert.equal(converterLoads, 0);

    document.replaceFromTest("$frac(1, 2)");
    placeCursor(editor, 11);
    fireChangeFromTest(document, [{
      rangeOffset: 1,
      rangeLength: 0,
      text: "frac(1, 2)"
    }]);
    await delay(10);

    document.replaceFromTest("$frac(1, 2)$");
    placeCursor(editor, 12);
    fireChangeFromTest(document, [{
      rangeOffset: 11,
      rangeLength: 0,
      text: "$"
    }]);
    await delay(30);

    assert.equal(converterLoads, 1);
    assert.equal(document.getText(), "$\\frac{1}{2}$");
  } finally {
    host.dispose();
  }
});

test("still cancels automatic pending input when the document version changes", async () => {
  const { document, editor } = resetVscodeMock("");
  setConfigurationValue("oneMarkdown.typstInput.mode", "sourceEditor");
  let converterLoads = 0;
  const host = new TypstInputHost(() => {
    converterLoads += 1;
    return convert;
  });
  try {
    document.replaceFromTest("$");
    placeCursor(editor, 1);
    fireChangeFromTest(document, [{
      rangeOffset: 0,
      rangeLength: 0,
      text: "$"
    }]);
    await delay(10);

    document.replaceFromTest("$frac(1, 2)");
    placeCursor(editor, 11);
    fireChangeFromTest(document, [{
      rangeOffset: 1,
      rangeLength: 0,
      text: "frac(1, 2)"
    }]);
    await delay(10);

    document.replaceFromTest("$frac(1, 2)$");
    placeCursor(editor, 12);
    fireChangeFromTest(document, [{
      rangeOffset: 11,
      rangeLength: 0,
      text: "$"
    }]);
    document.replaceFromTest("$frac(1, 2)$x");
    await delay(30);

    assert.equal(converterLoads, 0);
    assert.equal(document.getText(), "$frac(1, 2)$x");
  } finally {
    host.dispose();
  }
});

test("rejects paste when the document changes while clipboard text is pending", async () => {
  const { document } = resetVscodeMock("REPLACE!", 0, 8);
  setClipboardReader(async () => {
    document.replaceFromTest("CHANGED!");
    return "frac(1, 2)";
  });

  await pasteTypstAsLatex(undefined, convert);

  assert.equal(document.getText(), "CHANGED!");
  assert.ok(getMessages().some(item =>
    item.message.includes("document version or source Editor selection changed")
  ));
});

test("rejects paste when the selection changes while clipboard text is pending", async () => {
  const { document, editor } = resetVscodeMock("REPLACE!", 0, 8);
  setClipboardReader(async () => {
    editor.selections = [
      new Selection(new Position(1), new Position(7))
    ];
    return "frac(1, 2)";
  });

  await pasteTypstAsLatex(undefined, convert);

  assert.equal(document.getText(), "REPLACE!");
  assert.ok(getMessages().some(item =>
    item.message.includes("document version or source Editor selection changed")
  ));
});

function placeCursor(
  editor: {
    selections: Selection[];
  },
  offset: number
): void {
  editor.selections = [
    new Selection(new Position(offset), new Position(offset))
  ];
}

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
