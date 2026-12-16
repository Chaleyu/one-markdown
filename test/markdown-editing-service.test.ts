import assert from "node:assert/strict";
import test from "node:test";

import {
  MARKDOWN_EDITING_COMMANDS,
  MARKDOWN_EDITING_CONTEXT_KEY,
  MarkdownEditingHost,
  DefaultMarkdownEditingService
} from "../src/extension/markdown-editing-service";
import {
  commandApi,
  contextValues,
  MockTextEditor,
  Position,
  resetListMock,
  Selection,
  setActiveTabInput,
  shownMessages,
  TabInputCustom
} from "./support/vscode-list-mock";

test("applies a multi-selection formatting command in one undoable edit", async () => {
  const editor = resetListMock("one and two");
  editor.selections = [
    new Selection(new Position(0, 0), new Position(0, 3)),
    new Selection(new Position(0, 8), new Position(0, 11))
  ];
  let editCalls = 0;
  let undoOptions: {
    readonly undoStopBefore?: boolean;
    readonly undoStopAfter?: boolean;
  } | undefined;
  const originalEdit = editor.edit.bind(editor);
  const instrumented = editor as unknown as {
    edit(
      callback: Parameters<MockTextEditor["edit"]>[0],
      options?: typeof undoOptions
    ): Promise<boolean>;
  };
  instrumented.edit = async (callback, options) => {
    editCalls += 1;
    undoOptions = options;
    return originalEdit(callback);
  };

  const result = await new DefaultMarkdownEditingService().execute({
    kind: "inline",
    style: "bold"
  });

  assert.equal(result.status, "applied");
  assert.equal(editor.document.getText(), "**one** and **two**");
  assert.equal(editCalls, 1);
  assert.deepEqual(undoOptions, {
    undoStopBefore: true,
    undoStopAfter: true
  });
  assert.equal(editor.selections.length, 2);
});

test("does not edit the native visual Markdown editor", async () => {
  const editor = resetListMock("literal");
  let editCalls = 0;
  const originalEdit = editor.edit.bind(editor);
  editor.edit = async callback => {
    editCalls += 1;
    return originalEdit(callback);
  };
  setActiveTabInput(new TabInputCustom(editor.document.uri));

  const result = await new DefaultMarkdownEditingService().execute({
    kind: "inline",
    style: "bold"
  });

  assert.equal(result.status, "unavailable");
  assert.equal(editor.document.getText(), "literal");
  assert.equal(editCalls, 0);
});

test("does not apply a rejected overlapping multi-selection", async () => {
  const editor = resetListMock("abcdef");
  editor.selections = [
    new Selection(new Position(0, 0), new Position(0, 4)),
    new Selection(new Position(0, 3), new Position(0, 5))
  ];
  let editCalls = 0;
  const originalEdit = editor.edit.bind(editor);
  editor.edit = async callback => {
    editCalls += 1;
    return originalEdit(callback);
  };

  const result = await new DefaultMarkdownEditingService().execute({
    kind: "inline",
    style: "italic"
  });

  assert.equal(result.status, "rejected");
  assert.equal(editor.document.getText(), "abcdef");
  assert.equal(editCalls, 0);
});

test("keeps the source unchanged when bold crosses a paragraph boundary", async () => {
  const source = "first\n\nsecond";
  const editor = resetListMock(source);
  editor.selections = [
    new Selection(
      new Position(0, 0),
      editor.document.positionAt(source.length)
    )
  ];
  let editCalls = 0;
  const originalEdit = editor.edit.bind(editor);
  editor.edit = async callback => {
    editCalls += 1;
    return originalEdit(callback);
  };

  const result = await new DefaultMarkdownEditingService().execute({
    kind: "inline",
    style: "bold"
  });

  assert.equal(result.status, "rejected");
  assert.match(result.message, /one Markdown inline block/);
  assert.equal(editor.document.getText(), source);
  assert.equal(editCalls, 0);
});

test("preserves CRLF and selection direction through the editor service", async () => {
  const editor = resetListMock("# One\r\nTwo\r\n");
  editor.selections = [
    new Selection(new Position(0, 0), editor.document.positionAt(
      editor.document.getText().length
    ))
  ];

  const result = await new DefaultMarkdownEditingService().execute({
    kind: "heading",
    direction: "up"
  });

  assert.equal(result.status, "applied");
  assert.equal(editor.document.getText(), "## One\r\n# Two\r\n");
  assert.equal(editor.document.getText().includes("\r\n"), true);
});

test("registers the public command set and exposes the integration context", async () => {
  const editor = resetListMock("word");
  editor.selections = [
    new Selection(new Position(0, 0), new Position(0, 4))
  ];
  const host = new MarkdownEditingHost();
  await host.updateContext();

  assert.equal(MARKDOWN_EDITING_COMMANDS.length, 9);
  assert.equal(
    new Set(MARKDOWN_EDITING_COMMANDS.map(command => command.id)).size,
    9
  );
  assert.equal(contextValues.get(MARKDOWN_EDITING_CONTEXT_KEY), true);

  const result = await commandApi.executeCommand("mde.editing.toggleBold");
  assert.equal(
    typeof result === "object" &&
      result !== null &&
      "status" in result
      ? result.status
      : undefined,
    "applied"
  );
  assert.equal(
    typeof result === "object" &&
      result !== null &&
      "plan" in result,
    true
  );
  assert.equal(editor.document.getText(), "**word**");
  assert.deepEqual(shownMessages, []);
  host.dispose();
});

test("shows only unavailable and rejected command reasons", async () => {
  const unavailableEditor = resetListMock("literal");
  const unavailableHost = new MarkdownEditingHost();
  setActiveTabInput(new TabInputCustom(unavailableEditor.document.uri));

  const unavailableResult = await commandApi.executeCommand(
    "mde.editing.toggleBold"
  ) as {
    readonly status: string;
    readonly message: string;
  };

  assert.deepEqual(unavailableResult, {
    status: "unavailable",
    message:
      "one-markdown editing commands require the active source Markdown TextEditor."
  });
  assert.equal(unavailableResult.status, "unavailable");
  assert.deepEqual(shownMessages, [{
    level: "warning",
    text: `one-markdown: ${unavailableResult.message}`
  }]);
  unavailableHost.dispose();

  const rejectedEditor = resetListMock("abcdef");
  rejectedEditor.selections = [
    new Selection(new Position(0, 0), new Position(0, 4)),
    new Selection(new Position(0, 3), new Position(0, 5))
  ];
  const rejectedHost = new MarkdownEditingHost();
  const rejectedResult = await commandApi.executeCommand(
    "mde.editing.toggleItalic"
  ) as {
    readonly status: string;
    readonly message: string;
  };

  assert.equal(rejectedResult.status, "rejected");
  assert.deepEqual(shownMessages, [{
    level: "warning",
    text: `one-markdown: ${rejectedResult.message}`
  }]);
  assert.match(rejectedResult.message, /overlapping/i);
  assert.equal(rejectedEditor.document.getText(), "abcdef");
  rejectedHost.dispose();
});

test("suppresses contributed keys with All in One while keeping explicit commands usable", async () => {
  const editor = resetListMock("word", { allInOneInstalled: true });
  editor.selections = [
    new Selection(new Position(0, 0), new Position(0, 4))
  ];
  const host = new MarkdownEditingHost();
  await host.updateContext();

  assert.equal(contextValues.get(MARKDOWN_EDITING_CONTEXT_KEY), false);

  const result = await new DefaultMarkdownEditingService().execute({
    kind: "inline",
    style: "bold"
  });
  assert.equal(result.status, "applied");
  assert.equal(editor.document.getText(), "**word**");
  assert.deepEqual(shownMessages, []);
  host.dispose();
});
