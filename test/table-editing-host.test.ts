import assert from "node:assert/strict";
import test from "node:test";

import type {
  TableEditingContext,
  TableEditOperation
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
  resetListMock,
  Selection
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
