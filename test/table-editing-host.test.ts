import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { filterTableActions, groupActions } from "../src/integration/action-groups";
import type { ExtensionContext } from "vscode";
import { registerFamily } from "../src/extension/command-family";

import {
  getTableEditingContext,
  type TableEditingContext,
  type TableEditOperation
} from "../src/document/table-editing";
import {
  TABLE_EDITING_COMMANDS,
  TABLE_EDITING_CONTEXT_KEY,
  TABLE_CAN_DELETE_COLUMN_KEY,
  TABLE_CAN_DELETE_ROW_KEY,
  TableEditingHost
} from "../src/extension/table-editing-host";
import {
  commandApi,
  contextValues,
  Position,
  Range,
  resetListMock,
  Selection,
  window,
  windowEvents,
  workspaceEvents
} from "./support/vscode-list-mock";

test("registers table commands and publishes source table context", async () => {
  const editor = resetListMock("| A | B |\n| --- | --- |\n| one | two |");
  const cursor = new Position(2, 8);
  editor.selection = new Selection(cursor, cursor);

  const calls: Array<{ operation: TableEditOperation; argument: unknown }> = [];
  let context: TableEditingContext = {
    startLine: 0,
    endLine: 3,
    row: 2,
    rowKind: "body",
    column: 1,
    columnCount: 2,
    bodyRowCount: 1,
    canDeleteRow: true,
    canDeleteColumn: false
  };
  const host = new TableEditingHost(
    () => context,
    async (operation, argument) => {
      calls.push({ operation, argument });
      return { status: "applied" };
    }
  );

  await host.refresh();
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), true);
  assert.equal(contextValues.get(TABLE_CAN_DELETE_ROW_KEY), true);
  assert.equal(contextValues.get(TABLE_CAN_DELETE_COLUMN_KEY), false);

  for (const command of TABLE_EDITING_COMMANDS) {
    await commandApi.executeCommand(command.id, "argument");
  }
  assert.deepEqual(
    calls,
    TABLE_EDITING_COMMANDS.map(command => ({
      operation: command.operation,
      argument: "argument"
    }))
  );

  context = {
    ...context,
    row: 0,
    rowKind: "header",
    canDeleteRow: false,
    canDeleteColumn: true
  };
  await host.refresh();
  assert.equal(contextValues.get(TABLE_CAN_DELETE_ROW_KEY), false);
  assert.equal(contextValues.get(TABLE_CAN_DELETE_COLUMN_KEY), true);

  editor.document.replaceText("ordinary paragraph");
  editor.selection = new Selection(
    new Position(0, 5),
    new Position(0, 5)
  );
  await host.refresh();
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), false);
  assert.equal(contextValues.get(TABLE_CAN_DELETE_ROW_KEY), false);
  assert.equal(contextValues.get(TABLE_CAN_DELETE_COLUMN_KEY), false);
  host.dispose();
});

test("clears cached table context when the document closes", async () => {
  const editor = resetListMock("| A | B |\n| --- | --- |\n| one | two |");
  const cursor = new Position(2, 8);
  editor.selection = new Selection(cursor, cursor);
  const host = new TableEditingHost(undefined, async () => ({
    status: "unchanged"
  }));

  await host.refresh();
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), true);
  window.activeTextEditor = undefined;
  workspaceEvents.closeDocument.fire(editor.document);
  await host.refresh();
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), false);
  host.dispose();
});

test("coalesces selection-driven table context refreshes", async () => {
  const editor = resetListMock("| A | B |\n| --- | --- |\n| one | two |");
  const cursor = new Position(2, 8);
  editor.selection = new Selection(cursor, cursor);
  let context: TableEditingContext | undefined = {
    startLine: 0,
    endLine: 3,
    row: 2,
    rowKind: "body",
    column: 1,
    columnCount: 2,
    bodyRowCount: 1,
    canDeleteRow: true,
    canDeleteColumn: false
  };
  let calls = 0;
  const host = new TableEditingHost(
    () => {
      calls += 1;
      return context;
    },
    async () => ({ status: "unchanged" })
  );

  await host.refresh();
  const callsBeforeSelectionEvents = calls;
  context = undefined;
  windowEvents.selection.fire({ textEditor: editor });
  windowEvents.selection.fire({ textEditor: editor });
  assert.equal(calls, callsBeforeSelectionEvents);
  await new Promise(resolve => setTimeout(resolve, 70));
  assert.equal(calls, callsBeforeSelectionEvents + 1);
  windowEvents.selection.fire({ textEditor: {} });
  await new Promise(resolve => setTimeout(resolve, 70));
  assert.equal(calls, callsBeforeSelectionEvents + 1);
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), false);
  host.dispose();
});

test("does not apply a later cell edit after an earlier change invalidates the table", async () => {
  const source = [
    "aaa",
    "",
    "| A | B |",
    "| --- | --- |",
    "| x | y |",
    ""
  ].join("\n");
  const editor = resetListMock(source);
  const yOffset = source.indexOf("y");
  const yPosition = editor.document.positionAt(yOffset);
  editor.selection = new Selection(yPosition, yPosition);
  const host = new TableEditingHost(undefined, async () => ({
    status: "unchanged"
  }));
  await host.refresh();
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), true);

  const fenced = source.replace("aaa", "```");
  editor.document.replaceText(fenced);
  workspaceEvents.document.fire({
    document: editor.document,
    contentChanges: [{
      range: new Range(0, 0, 0, 3),
      rangeOffset: 0,
      rangeLength: 3,
      text: "```"
    }]
  });

  const changed = fenced.replace("| x | y |", "| x | z |");
  editor.document.replaceText(changed);
  workspaceEvents.document.fire({
    document: editor.document,
    contentChanges: [{
      range: new Range(4, 6, 4, 7),
      rangeOffset: changed.indexOf("z"),
      rangeLength: 1,
      text: "z"
    }]
  });
  await new Promise(resolve => setTimeout(resolve, 70));

  assert.equal(
    getTableEditingContext(changed, {
      start: changed.indexOf("z"),
      end: changed.indexOf("z")
    }),
    undefined
  );
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), false);
  host.dispose();
});

test("keeps an incremental table cache across a same-version empty document event", async () => {
  const source = [
    "aaa",
    "",
    "| A | B |",
    "| --- | --- |",
    "| one | two |",
    ""
  ].join("\n");
  const editor = resetListMock(source);
  const cursor = new Position(4, 9);
  editor.selection = new Selection(cursor, cursor);
  const readText = editor.document.getText.bind(editor.document);
  let sourceReads = 0;
  editor.document.getText = () => {
    sourceReads += 1;
    return readText();
  };
  const host = new TableEditingHost(undefined, async () => ({
    status: "unchanged"
  }));

  await host.refresh();
  const readsAfterInitialContext = sourceReads;
  assert.equal(readsAfterInitialContext, 1);
  const offsetAt = editor.document.offsetAt.bind(editor.document);
  let contextRefreshPositionReads = 0;
  editor.document.offsetAt = position => {
    contextRefreshPositionReads += 1;
    return offsetAt(position);
  };

  const changed = source.replace("two", "twx");
  editor.document.replaceText(changed);
  workspaceEvents.document.fire({
    document: editor.document,
    contentChanges: [{
      range: new Range(4, 8, 4, 11),
      rangeOffset: changed.indexOf("twx"),
      rangeLength: 3,
      text: "twx"
    }]
  });
  assert.equal(sourceReads, readsAfterInitialContext + 1);

  workspaceEvents.document.fire({
    document: editor.document,
    contentChanges: []
  });
  await new Promise(resolve => setTimeout(resolve, 70));

  assert.equal(
    sourceReads,
    readsAfterInitialContext + 1,
    "empty metadata events must preserve the last valid incremental cache"
  );
  assert.equal(
    contextRefreshPositionReads,
    2,
    "the 50 ms refresh must run and reuse the preserved cache"
  );
  assert.equal(contextValues.get(TABLE_EDITING_CONTEXT_KEY), true);
  host.dispose();
});

test("combined commands route aliases and explicit modes without a picker and reject stale choices", async t => {
  const editor = resetListMock("original");
  const context = { extension: { packageJSON: { contributes: {
    commands: [{ command: "mde.heading.link", title: "Heading link" }]
  } } } } as unknown as ExtensionContext;
  const calls: unknown[] = [];
  const aliases = new Map<string, string>();
  const family = registerFamily(context, aliases, "mde.heading.link", {
    insertLink: ["Insert", slug => calls.push(slug)],
    copyLink: ["Copy", () => calls.push("copy")]
  });
  t.after(() => family.dispose());
  assert.equal(aliases.get("mde.heading.insertLink"), "mde.heading.link");
  const execute = commandApi.executeCommand;
  assert.equal(await execute("mde.heading.insertLink", "alpha"), 1);
  assert.equal(await execute("mde.heading.link", "insertLink", "beta"), 2);
  await execute("mde.heading.link", "constructor");
  assert.deepEqual(calls, ["alpha", "beta"]);

  const picker = window as typeof window & { showQuickPick?: () => unknown };
  t.after(() => { delete picker.showQuickPick; });
  picker.showQuickPick = () => undefined;
  await execute("mde.heading.link");
  picker.showQuickPick = () => ({ key: "copyLink" });
  await execute("mde.heading.link");
  picker.showQuickPick = () => {
    editor.selection = new Selection(new Position(0, 2), new Position(0, 3));
    return { key: "insertLink" };
  };
  await execute("mde.heading.link");
  picker.showQuickPick = () => {
    editor.document.replaceText("changed");
    return { key: "insertLink" };
  };
  await execute("mde.heading.link");
  picker.showQuickPick = () => {
    resetListMock("different document");
    return { key: "insertLink" };
  };
  await execute("mde.heading.link");
  assert.deepEqual(calls, ["alpha", "beta", "copy"]);
});

test("picker follows the current table position before the debounced menu refresh", async t => {
  const { commands, menus } = JSON.parse(await readFile("package.json", "utf8")).contributes;
  const editor = resetListMock([
    "text", "", "| A | B | C |", "| --- | --- | --- |", "| one | two | three |",
    "", "| A | B |", "| --- | --- |", "| left | right |"
  ].join("\n"));
  const host = new TableEditingHost();
  t.after(() => host.dispose());
  function actions(line: number) {
    const cursor = new Position(line, 2);
    editor.selection = new Selection(cursor, cursor);
    const available = filterTableActions(commands, menus["mde.table.edit"], host.contextFlags());
    const groups = groupActions(available, ["mde.table.deleteRow"], ["mde.table.deleteColumn"], true, true);
    return new Set([...groups.values()].flat().map(item => item.command));
  }
  const body = actions(4);
  assert.ok(body.has("mde.table.deleteRow"));
  assert.ok(body.has("mde.table.deleteColumn"));
  const narrow = actions(8);
  assert.ok(narrow.has("mde.table.deleteRow"));
  assert.ok(!narrow.has("mde.table.deleteColumn"));
  const header = actions(2);
  assert.ok(!header.has("mde.table.deleteRow"));
  assert.ok(header.has("mde.table.align"));
  const prose = actions(0);
  for (const item of menus["mde.table.edit"]) assert.ok(!prose.has(item.command), item.command);
  assert.ok(prose.has("mde.table.transfer"));
  assert.ok(prose.has("mde.formatDocument"));
});
