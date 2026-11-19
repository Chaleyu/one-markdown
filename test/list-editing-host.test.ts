import assert from "node:assert/strict";
import test from "node:test";

import {
  ListEditingContextResolver,
  ListEditingHost
} from "../src/extension/list-editing-host";
import {
  commandApi,
  contextValues,
  MockTextEditor,
  Position,
  resetListMock,
  setActiveTabInput,
  Selection,
  TabInputCustom
} from "./support/vscode-list-mock";

test("continues source bullets and resets task items through commands", async () => {
  const bullet = resetListMock("- item");
  const bulletHost = new ListEditingHost();
  await execute("mde.list.onEnter");
  assert.equal(bullet.document.getText(), "- item\n- ");
  bulletHost.dispose();

  const task = resetListMock("- [x] done");
  const taskHost = new ListEditingHost();
  await execute("mde.list.onEnter");
  assert.equal(task.document.getText(), "- [x] done\n- [ ] ");
  taskHost.dispose();
});

test("continues and renumbers ordered source lists", async () => {
  const editor = resetListMock("5. first\n5. second");
  const cursor = new Position(0, 8);
  editor.selections = [new Selection(cursor, cursor)];
  const host = new ListEditingHost();

  await execute("mde.list.onEnter");

  assert.equal(
    editor.document.getText(),
    "5. first\n6. \n7. second"
  );
  host.dispose();
});

test("does not renumber unrelated lists during a bullet Enter", async () => {
  const editor = resetListMock(
    "5. untouched\n6. untouched\n\n- bullet"
  );
  const cursor = editor.document.positionAt(editor.document.getText().length);
  editor.selections = [new Selection(cursor, cursor)];
  const host = new ListEditingHost();

  await execute("mde.list.onEnter");

  assert.equal(
    editor.document.getText(),
    "5. untouched\n6. untouched\n\n- bullet\n- "
  );
  host.dispose();
});

test("falls back to default Enter for a non-empty selection", async () => {
  const editor = resetListMock("- selected");
  editor.selections = [
    new Selection(new Position(0, 2), new Position(0, 10))
  ];
  const host = new ListEditingHost();

  await execute("mde.list.onEnter");

  assert.equal(editor.document.getText(), "- \n");
  host.dispose();
});

test("indents and outdents the active source list line", async () => {
  const editor = resetListMock("- parent\n- child");
  const cursor = new Position(1, 3);
  editor.selections = [new Selection(cursor, cursor)];
  const host = new ListEditingHost();

  await execute("mde.list.onTab");
  assert.equal(editor.document.getText(), "- parent\n  - child");

  editor.selections = [
    new Selection(new Position(1, 4), new Position(1, 4))
  ];
  await execute("mde.list.onShiftTab");
  assert.equal(editor.document.getText(), "- parent\n- child");
  host.dispose();
});

test("does not enable list interception in code, visual editors or with All in One", async () => {
  const fenced = resetListMock("```md\n- literal\n```");
  const cursor = new Position(1, 9);
  fenced.selections = [new Selection(cursor, cursor)];
  const fencedHost = new ListEditingHost();
  await fencedHost.updateContext();
  assert.equal(contextValues.get("oneMarkdown.listEditingContext"), false);
  fencedHost.dispose();

  const visual = resetListMock("- source");
  const visualCursor = new Position(0, 8);
  visual.selections = [new Selection(visualCursor, visualCursor)];
  setActiveTabInput(new TabInputCustom(visual.document.uri));
  const visualHost = new ListEditingHost();
  await visualHost.updateContext();
  assert.equal(contextValues.get("oneMarkdown.listEditingContext"), false);
  visualHost.dispose();

  const allInOne = resetListMock("- source", {
    allInOneInstalled: true
  });
  const allInOneHost = new ListEditingHost();
  await allInOneHost.updateContext();
  assert.equal(
    contextValues.get("oneMarkdown.listEditingContext"),
    false
  );
  allInOneHost.dispose();
});

async function execute(command: string): Promise<void> {
  await commandApi.executeCommand(command);
}

test("clamps a stale selection line after the document shrinks", () => {
  const editor = resetListMock("only line");
  editor.selections = [
    new Selection(new Position(8, 0), new Position(8, 0))
  ];
  const resolver = new ListEditingContextResolver();
  const resolution = resolver.resolve(editor as never);
  assert.equal(resolution.enabled, false);
});
