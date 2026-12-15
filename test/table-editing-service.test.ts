import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { buildSync } from "esbuild";

import { getTableEditingContext } from "../src/document/table-editing";
import type * as TableService from "../src/extension/table-editing-service";

// Exercise the real bundled service with only the public VS Code API replaced.
// No root build plugin or new mock module is needed for this test entry.
const built = buildSync({
  entryPoints: ["src/extension/table-editing-service.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "es2022",
  external: ["vscode"],
  write: false
}).outputFiles[0]!.text;

class Uri {
  constructor(readonly value: string) {}
  toString() { return this.value; }
}
class TabInputText { constructor(readonly uri: Uri) {} }
class TabInputCustom { constructor(readonly uri: Uri) {} }
class Range {
  constructor(readonly start: number, readonly end: number) {}
}
class Selection {
  readonly start: number;
  readonly end: number;
  constructor(readonly anchor: number, readonly active: number) {
    this.start = Math.min(anchor, active);
    this.end = Math.max(anchor, active);
  }
}
const table = "BEFORE\r\n\r\n| A | B | C |\r\n| --- | --- | --- |\r\n| one | two | three |\r\n\r\nAFTER";

function setup() {
  const warnings: string[] = [];
  const batches: Array<{ edits: Array<{ range: Range; text: string }>; options: unknown }> = [];
  const undos: string[] = [];
  const selectionListeners = new Set<(event: {
    textEditor: unknown;
    selections: Selection[];
    kind: number | undefined;
  }) => void>();
  const document = {
    text: table,
    version: 7,
    uri: new Uri("file:///table.md"),
    languageId: "markdown",
    isClosed: false,
    getText() { return this.text; },
    offsetAt(position: number) { return position; },
    positionAt(offset: number) { return offset; }
  };
  const offset = table.indexOf("two");
  const select = (anchor: number, active = anchor) =>
    new Selection(anchor, active);
  const editor = {
    document,
    selections: [select(offset)],
    get selection() { return this.selections[0]!; },
    beforeEdit: undefined as (() => void) | undefined,
    pendingComplete: undefined as (() => void) | undefined,
    applied: true,
    throwEdit: false,
    async edit(callback: (builder: { replace(range: Range, text: string): void }) => void, options: unknown) {
      this.beforeEdit?.();
      const edits: Array<{ range: Range; text: string }> = [];
      callback({ replace: (range, text) => edits.push({ range, text }) });
      batches.push({ edits, options });
      if (this.throwEdit) throw new Error("editor disposed");
      if (!this.applied) return false;
      if (edits.length) {
        undos.push(document.text);
        for (const edit of [...edits].sort((a, b) => b.range.start - a.range.start)) {
          document.text = document.text.slice(0, edit.range.start) + edit.text + document.text.slice(edit.range.end);
        }
        document.version++;
      }
      this.pendingComplete?.();
      return true;
    }
  };
  const window = {
    activeTextEditor: editor as typeof editor | undefined,
    tabGroups: { activeTabGroup: { activeTab: { input: new TabInputText(document.uri) as unknown } } },
    onDidChangeTextEditorSelection(
      listener: (event: { textEditor: unknown; kind: number | undefined }) => void
    ) {
      selectionListeners.add(listener);
      return {
        dispose() {
          selectionListeners.delete(listener);
        }
      };
    },
    fireSelection(kind: number | undefined) {
      for (const listener of selectionListeners) {
        listener({ textEditor: editor, kind, selections: editor.selections });
      }
    },
    showWarningMessage(message: string) { warnings.push(message); return Promise.resolve(undefined); }
  };
  const api = {
    Uri,
    TabInputText,
    TabInputCustom,
    Range,
    Selection,
    TextEditorSelectionChangeKind: {
      Keyboard: 1,
      Mouse: 2,
      Command: 3
    },
    window
  };
  const localRequire = createRequire(path.resolve("package.json"));
  const module = { exports: {} };
  new Function("require", "module", "exports", built)(
    (name: string) => name === "vscode" ? api : localRequire(name), module, module.exports
  );
  return { service: module.exports as typeof TableService, window, editor, document, warnings, batches, undos, select };
}

test("applies one table-local Editor transaction with explicit single-undo boundaries", async () => {
  const host = setup();
  assert.equal(host.service.getActiveSourceTableContext()?.column, 1);
  const result = await host.service.editSourceTable({ kind: "delete-column" });
  assert.equal(result.status, "applied");
  assert.equal(host.batches.length, 1);
  assert.equal(host.batches[0]!.edits.length, 1);
  assert.deepEqual(host.batches[0]!.options, { undoStopBefore: true, undoStopAfter: true });
  const range = host.batches[0]!.edits[0]!.range;
  assert.ok(range.start >= table.indexOf("| A"));
  assert.ok(range.end <= table.indexOf("\r\n\r\nAFTER"));
  assert.ok(host.document.text.startsWith("BEFORE\r\n\r\n"));
  assert.ok(host.document.text.endsWith("\r\n\r\nAFTER"));
  assert.doesNotMatch(host.document.text, /two/);
  assert.equal(host.undos.length, 1);
  host.document.text = host.undos.pop()!;
  assert.equal(host.document.text, table);
});

test("requires the active source tab, matching URI, Markdown and one selection", async () => {
  for (const change of [
    (h: ReturnType<typeof setup>) => { h.window.tabGroups.activeTabGroup.activeTab.input = new TabInputCustom(h.document.uri); },
    (h: ReturnType<typeof setup>) => { h.window.tabGroups.activeTabGroup.activeTab.input = new TabInputText(new Uri("file:///other.md")); },
    (h: ReturnType<typeof setup>) => { h.window.activeTextEditor = undefined; },
    (h: ReturnType<typeof setup>) => { h.document.languageId = "plaintext"; },
    (h: ReturnType<typeof setup>) => { h.document.isClosed = true; },
    (h: ReturnType<typeof setup>) => { h.editor.selections.push(h.editor.selection); }
  ]) {
    const host = setup();
    change(host);
    assert.equal(host.service.getActiveSourceTableContext(), undefined);
    assert.equal((await host.service.editSourceTable({ kind: "delete-row" })).status, "not-applicable");
    assert.equal(host.batches.length, 0);
    assert.equal(host.document.text, table);
  }
  const host = setup();
  assert.equal((await host.service.editSourceTable({ kind: "delete-row" }, new Uri("file:///other.md"))).status, "not-applicable");
  assert.equal(host.batches.length, 0);
});

test("refuses stale document versions, selection direction and active editors before applying", async () => {
  for (const change of [
    (h: ReturnType<typeof setup>) => { h.document.version++; },
    (h: ReturnType<typeof setup>) => { h.document.text += " changed"; },
    (h: ReturnType<typeof setup>) => { h.editor.selections = [h.select(0)]; },
    (h: ReturnType<typeof setup>) => { const s = h.editor.selection; h.editor.selections = [h.select(s.active, s.anchor)]; },
    (h: ReturnType<typeof setup>) => { h.window.tabGroups.activeTabGroup.activeTab.input = new TabInputCustom(h.document.uri); }
  ]) {
    const host = setup();
    const offset = table.indexOf("two");
    host.editor.selections = [host.select(offset, offset + 2)];
    host.editor.beforeEdit = () => change(host);
    assert.equal((await host.service.editSourceTable({ kind: "delete-row" })).status, "stale");
    assert.equal(host.batches[0]?.edits.length, 0);
    assert.equal(host.undos.length, 0);
  }
});

test("honors host edit failures and never overwrites a later live selection", async () => {
  for (const throwEdit of [false, true]) {
    const host = setup();
    host.editor.applied = false;
    host.editor.throwEdit = throwEdit;
    assert.equal((await host.service.editSourceTable({ kind: "delete-row" })).status, "failed");
    assert.equal(host.document.text, table);
  }
  const host = setup();
  host.editor.pendingComplete = () => {
    host.editor.selections = [host.select(0)];
    host.window.fireSelection(2);
  };
  assert.equal((await host.service.editSourceTable({ kind: "insert-row", side: "after" })).status, "applied");
  assert.equal(host.editor.selection.active, 0);
});

test("invalid or cross-cell selections never open an edit transaction", async () => {
  const host = setup();
  host.editor.selections = [host.select(table.indexOf("one"), table.indexOf("three"))];
  assert.equal((await host.service.editSourceTable({ kind: "delete-row" })).status, "not-applicable");
  assert.equal(host.batches.length, 0);
  assert.ok(host.warnings.length > 0);
});

test("an already formatted alignment returns unchanged without creating an undo step", async () => {
  const host = setup();
  assert.equal((await host.service.editSourceTable({ kind: "align-column", alignment: "center" })).status, "applied");
  const offset = host.document.text.indexOf("two");
  host.editor.selections = [host.select(offset)];
  const count = host.batches.length;
  assert.equal((await host.service.editSourceTable({ kind: "align-column", alignment: "center" })).status, "unchanged");
  assert.equal(host.batches.length, count);
  assert.equal(host.undos.length, 1);
});

test("restores the planned table column after the host remaps the replacement selection", async () => {
  const host = setup();
  assert.equal(host.service.getActiveSourceTableContext()?.column, 1);
  host.editor.pendingComplete = () => {
    host.editor.selections = [
      host.select(host.document.text.indexOf("one") + 2)
    ];
  };

  assert.equal(
    (await host.service.editSourceTable({
      kind: "align-column",
      alignment: "center"
    })).status,
    "applied"
  );
  const active = host.document.offsetAt(host.editor.selection.active);
  const context = getTableEditingContext(host.document.text, {
    start: active,
    end: active
  });
  assert.equal(context?.row, 2);
  assert.equal(context?.column, 1);
});

test("does not restore a table cursor over a concurrent document change", async () => {
  const host = setup();
  host.editor.pendingComplete = () => {
    host.document.text += " changed";
    host.document.version++;
    host.editor.selections = [host.select(0)];
  };

  assert.equal(
    (await host.service.editSourceTable({
      kind: "insert-row",
      side: "after"
    })).status,
    "applied"
  );
  assert.equal(host.editor.selection.active, 0);
});

test("a delayed command echo must not move continuous alignment to the first column", async () => {
  const host = setup();
  host.editor.beforeEdit = () => host.window.fireSelection(3);
  host.editor.pendingComplete = () => {
    host.editor.selections = [host.select(host.document.text.indexOf("one"))];
  };
  for (const alignment of ["center", "right"] as const) {
    const result = await host.service.editSourceTable({ kind: "align-column", alignment });
    assert.equal(result.status, "applied");
    assert.equal(host.service.getActiveSourceTableContext()?.column, 1);
  }
  assert.match(host.document.text, /^\| --- \| ---: \| ---+ \|/m);
  assert.equal(host.undos.length, 2);
});
