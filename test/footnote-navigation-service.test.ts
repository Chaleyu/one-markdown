import assert from "node:assert/strict";
import test from "node:test";
import * as vscode from "vscode";

import {
  FootnoteDefinitionProvider,
  FootnoteNavigationHost,
  FootnoteReferenceProvider,
  FootnoteRenameProvider,
  DefaultFootnoteNavigationService
} from "../src/extension/footnote-navigation-service";
import {
  cancellationToken,
  getMessage,
  getRegisteredProvider,
  Location,
  Position,
  resetFootnoteMock,
  Selection,
  setInputBox,
  WorkspaceEdit
} from "./footnote-navigation-vscode-mock.test";

test("resolves a footnote reference to its definition and definition to references", () => {
  const source = [
    "First[^note] and second[^note].",
    "",
    "[^note]: Definition.",
    "",
    "```md",
    "[^note]: literal",
    "```"
  ].join("\r\n");
  const { document } = resetFootnoteMock(source);
  const service = new DefaultFootnoteNavigationService();
  const referencePosition = document.positionAt(
    source.indexOf("[^note]") + 3
  );
  const definitionPosition = document.positionAt(
    source.indexOf("[^note]:") + 3
  );

  const definition = service.definitionAt(
    asTextDocument(document),
    referencePosition
  );
  assert.ok(definition instanceof Location);
  assert.equal(definition.range.start.line, 2);

  const references = service.referencesAt(
    asTextDocument(document),
    definitionPosition,
    true
  );
  assert.equal(references.length, 3);
  assert.deepEqual(
    references.slice(1).map(location => location.range.start.line),
    [0, 0]
  );
});

test("applies a rename across refs and one definition with one undoable edit", async () => {
  const source = [
    "One[^note], two[^note], escaped \\[^note].",
    "",
    "[^note]: First paragraph.",
    "",
    "    Second paragraph remains.",
    "",
    "[^other]: Untouched."
  ].join("\r\n");
  const { document, editor } = resetFootnoteMock(source, {
    cursor: source.indexOf("[^note]") + 3
  });
  const result = await new DefaultFootnoteNavigationService().renameActive(
    "long-note"
  );

  assert.equal(result.status, "applied");
  assert.match(
    document.getText(),
    /^One\[\^long-note\], two\[\^long-note\], escaped \\\[\^note\]\./
  );
  assert.match(document.getText(), /\[\^long-note\]: First paragraph\./);
  assert.match(document.getText(), /Second paragraph remains\./);
  assert.match(document.getText(), /\[\^other\]: Untouched\./);
  assert.equal(editor.editCalls, 1);
  assert.deepEqual(editor.lastEditOptions, {
    undoStopBefore: true,
    undoStopAfter: true
  });
});

test("rejects rename when the version or selection changes during input", async () => {
  const source = "Text[^note].\n\n[^note]: Definition.";
  const { document, editor } = resetFootnoteMock(source, {
    cursor: source.indexOf("[^note]") + 3
  });
  setInputBox(() => {
    document.replaceFromTest(`${document.getText()}\nChanged.`);
    return Promise.resolve("renamed");
  });

  const result = await new DefaultFootnoteNavigationService().renameActive();

  assert.equal(result.status, "rejected");
  assert.equal(editor.editCalls, 0);
  assert.match(document.getText(), /\[\^note\]: Definition\./);
});

test("does not apply duplicate or missing-definition renames", async () => {
  const duplicate = [
    "Text[^note].",
    "[^note]: One.",
    "[^note]: Two."
  ].join("\n");
  const duplicateCase = resetFootnoteMock(duplicate, {
    cursor: duplicate.indexOf("[^note]") + 2
  });
  const duplicateResult = await new DefaultFootnoteNavigationService().renameActive(
    "renamed"
  );
  assert.equal(duplicateResult.status, "rejected");
  assert.equal(duplicateCase.editor.editCalls, 0);

  const missing = "Text[^missing].";
  const missingCase = resetFootnoteMock(missing, {
    cursor: missing.indexOf("[^missing]") + 2
  });
  const missingResult = await new DefaultFootnoteNavigationService().renameActive(
    "renamed"
  );
  assert.equal(missingResult.status, "rejected");
  assert.equal(missingCase.editor.editCalls, 0);
});

test("providers are source-only and return host-native locations and edits", async () => {
  const source = "Text[^note].\n\n[^note]: Definition.";
  const { document } = resetFootnoteMock(source, {
    cursor: source.indexOf("[^note]") + 3,
    customTab: true
  });
  const service = new DefaultFootnoteNavigationService();
  const definitionProvider = new FootnoteDefinitionProvider(service);
  const referenceProvider = new FootnoteReferenceProvider(service);
  const renameProvider = new FootnoteRenameProvider(service);
  const position = document.positionAt(source.indexOf("[^note]") + 3);

  assert.equal(
    definitionProvider.provideDefinition(
      asTextDocument(document),
      position,
      cancellationToken
    ),
    undefined
  );
  assert.equal(
    referenceProvider.provideReferences(
      asTextDocument(document),
      position,
      { includeDeclaration: true },
      cancellationToken
    ),
    undefined
  );

  const active = resetFootnoteMock(source, {
    cursor: source.indexOf("[^note]") + 3
  });
  const definition = definitionProvider.provideDefinition(
    asTextDocument(active.document),
    position,
    cancellationToken
  );
  assert.ok(definition instanceof Location);

  const rename = renameProvider.provideRenameEdits(
    asTextDocument(active.document),
    position,
    "renamed",
    cancellationToken
  );
  assert.ok(rename instanceof WorkspaceEdit);
  assert.equal(rename.replacements.length, 2);
});

test("registers providers and explicit commands without adding default diagnostics", async () => {
  const source = "Text[^note].\n\n[^note]: Definition.";
  const { document, editor } = resetFootnoteMock(source, {
    cursor: source.indexOf("[^note]") + 3
  });
  const host = new FootnoteNavigationHost();

  assert.ok(getRegisteredProvider("definition"));
  assert.ok(getRegisteredProvider("reference"));
  assert.ok(getRegisteredProvider("rename"));

  await vscode.commands.executeCommand("mde.footnote.check");
  assert.equal(getMessage()?.level, "information");
  host.dispose();
  assert.equal(editor.editCalls, 0);
  assert.equal(document.getText(), source);
});

test("footnote rename command shows only unavailable and rejected reasons", async () => {
  const unavailable = resetFootnoteMock("Text[^note].", {
    customTab: true
  });
  const unavailableHost = new FootnoteNavigationHost();

  const unavailableResult = await vscode.commands.executeCommand(
    "mde.footnote.rename"
  ) as {
    readonly status: string;
    readonly message: string;
  };

  assert.deepEqual(unavailableResult, {
    status: "unavailable",
    message:
      "Footnote rename requires the active source Markdown TextEditor."
  });
  assert.equal(unavailableResult.status, "unavailable");
  assert.deepEqual(getMessage(), {
    level: "warning",
    text: `one-markdown: ${unavailableResult.message}`
  });
  assert.equal(unavailable.editor.editCalls, 0);
  unavailableHost.dispose();

  const rejected = resetFootnoteMock("Text without a footnote.", {
    cursor: 0
  });
  const rejectedHost = new FootnoteNavigationHost();
  const rejectedResult = await vscode.commands.executeCommand(
    "mde.footnote.rename"
  ) as {
    readonly status: string;
    readonly message: string;
  };

  assert.deepEqual(rejectedResult, {
    status: "rejected",
    message:
      "Place the cursor inside a footnote reference or definition label."
  });
  assert.equal(rejectedResult.status, "rejected");
  assert.deepEqual(getMessage(), {
    level: "warning",
    text: `one-markdown: ${rejectedResult.message}`
  });
  assert.match(rejectedResult.message, /cursor inside a footnote/i);
  assert.equal(rejected.editor.editCalls, 0);
  rejectedHost.dispose();
});

test("footnote rename command returns success without a toast", async () => {
  const source = "Text[^note].\n\n[^note]: Definition.";
  const { document, editor } = resetFootnoteMock(source, {
    cursor: source.indexOf("[^note]") + 3
  });
  setInputBox(() => Promise.resolve("renamed"));
  const host = new FootnoteNavigationHost();

  const result = await vscode.commands.executeCommand("mde.footnote.rename");

  assert.deepEqual(result, {
    status: "applied",
    label: "note",
    newLabel: "renamed"
  });
  assert.equal(getMessage(), undefined);
  assert.equal(editor.editCalls, 1);
  assert.match(document.getText(), /Text\[\^renamed\]\./);
  host.dispose();
});

test("preserves selection direction when a renamed label changes length", async () => {
  const source = "A[^n]Z\n\n[^n]: Definition.";
  const { document, editor } = resetFootnoteMock(source, {
    cursor: source.indexOf("[^n]") + 4
  });
  editor.selections = [
    new Selection(new Position(0, 5), new Position(0, 2))
  ];

  const result = await new DefaultFootnoteNavigationService().renameActive(
    "long-name"
  );

  assert.equal(result.status, "applied");
  assert.equal(
    document.getText(),
    "A[^long-name]Z\n\n[^long-name]: Definition."
  );
  assert.ok(editor.selection.anchor.character > editor.selection.active.character);
});

function asTextDocument(
  document: import("./footnote-navigation-vscode-mock.test").MockTextDocument
): vscode.TextDocument {
  return document as unknown as vscode.TextDocument;
}
