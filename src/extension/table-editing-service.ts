import * as vscode from "vscode";

import {
  getTableEditingContext,
  planTableEdit,
  type TableEditingContext,
  type TableEditOperation
} from "../document/table-editing";
import { applyReplacementEdits } from "../document/table-formatter";

export type SourceTableEditResult =
  | { readonly status: "applied" | "unchanged" }
  | { readonly status: "not-applicable" | "stale" | "failed"; readonly message: string };

/** Pure context query for source-editor menu visibility; does not register UI. */
export function getActiveSourceTableContext(): TableEditingContext | undefined {
  const editor = activeSourceEditor();
  if (!editor || editor.selections.length !== 1) return undefined;
  return getTableEditingContext(editor.document.getText(), {
    start: editor.document.offsetAt(editor.selection.start),
    end: editor.document.offsetAt(editor.selection.end)
  });
}

/** One TextEditor.edit transaction with explicit undo boundaries. */
export async function editSourceTable(
  operation: TableEditOperation,
  argument?: unknown
): Promise<SourceTableEditResult> {
  const editor = activeSourceEditor();
  if (!editor || editor.selections.length !== 1 ||
      (argument instanceof vscode.Uri && argument.toString() !== editor.document.uri.toString())) {
    return notify("not-applicable", "Table source commands require one selection in the active Markdown source Editor. Use the host's table controls in the native visual Editor.");
  }
  const document = editor.document;
  const version = document.version;
  const text = document.getText();
  const selection = editor.selection;
  const anchor = document.offsetAt(selection.anchor);
  const active = document.offsetAt(selection.active);
  const result = planTableEdit(text, {
    start: document.offsetAt(selection.start),
    end: document.offsetAt(selection.end)
  }, operation);
  if (!result.ok) return notify("not-applicable", result.message);
  const expectedText = applyReplacementEdits(text, result.edits);

  const current = (): boolean => activeSourceEditor() === editor && document.version === version &&
    document.getText() === text && editor.selections.length === 1 &&
    document.offsetAt(editor.selection.anchor) === anchor && document.offsetAt(editor.selection.active) === active;
  if (!current()) return notify("stale", "The table was not changed because the source document or selection changed.");
  if (!result.edits.length) return { status: "unchanged" };
  let stale = false;
  let selectionMovedByUser = false;
  const selectionListener = vscode.window.onDidChangeTextEditorSelection(event => {
    if (event.textEditor === editor && event.kind !== undefined) {
      selectionMovedByUser = true;
    }
  });
  try {
    const applied = await editor.edit(builder => {
      if (!current()) { stale = true; return; }
      for (const edit of result.edits) {
        builder.replace(new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end)), edit.newText);
      }
    }, { undoStopBefore: true, undoStopAfter: true });
    if (stale) return notify("stale", "The table was not changed because the source document or selection changed.");
    if (!applied) return notify("failed", "The source Editor could not apply the table edit. Retry with the current document.");
    if (
      !selectionMovedByUser &&
      activeSourceEditor() === editor &&
      document.version > version &&
      document.getText() === expectedText &&
      editor.selections.length === 1
    ) {
      const nextContext = getTableEditingContext(expectedText, {
        start: result.cursorOffset,
        end: result.cursorOffset
      });
      if (
        nextContext?.row === result.context.row &&
        nextContext.column === result.context.column
      ) {
        const position = document.positionAt(result.cursorOffset);
        editor.selections = [new vscode.Selection(position, position)];
      }
    }
    return { status: "applied" };
  } catch (error) {
    return notify("failed", `The table edit could not be applied: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    selectionListener.dispose();
  }
}

export function activeSourceEditor(): vscode.TextEditor | undefined {
  const editor = vscode.window.activeTextEditor;
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (!editor || editor.document.isClosed || editor.document.languageId !== "markdown" ||
      !(input instanceof vscode.TabInputText) || input.uri.toString() !== editor.document.uri.toString()) return undefined;
  return editor;
}

function notify(
  status: "not-applicable" | "stale" | "failed",
  message: string
): SourceTableEditResult {
  void vscode.window.showWarningMessage(`one-markdown: ${message}`);
  return { status, message };
}
