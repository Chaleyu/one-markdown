import * as vscode from "vscode";
import { referenceAt, numberedEquations, numberEquations } from "../document/equations";
import { activeSourceEditor } from "./table-editing-service";

export async function editEquations(insert: boolean, id?: unknown) {
  try {
    const editor = activeSourceEditor();
    if (!editor || editor.selections.length !== 1) throw new Error(vscode.l10n.t("Use one Markdown source cursor."));
    const { document, selection } = editor;
    const version = document.version;
    const source = document.getText();
    if (insert) {
      if (!selection.isEmpty) throw new Error(vscode.l10n.t("Place a cursor where the reference should go."));
      const items = numberedEquations(source).map(equation => ({
        label: "(" + equation.number + ") " + equation.preview,
        description: "Line " + (equation.line + 1), equation
      }));
      if (!items.length) throw new Error(vscode.l10n.t("Run Number Display Equations first."));
      const target = items.find(item => item.equation.id === id) ??
        await vscode.window.showQuickPick(items, { placeHolder: vscode.l10n.t("Select an equation") });
      if (!target || document.version !== version || activeSourceEditor() !== editor ||
          editor.selections.length !== 1 || !editor.selection.isEqual(selection)) return;
      const text = referenceAt(source, document.offsetAt(selection.active), target.equation);
      const applied = await editor.edit(edit => edit.insert(selection.active, text));
      if (!applied) throw new Error(vscode.l10n.t("The editor rejected the reference."));
      return;
    }
    const edits = numberEquations(source);
    if (!edits.length) {
      void vscode.window.showInformationMessage(vscode.l10n.t("No unnumbered equations or stale references found."));
      return;
    }
    const applied = await editor.edit(builder => {
      for (const edit of edits) {
        builder.replace(new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end)), edit.newText);
      }
    });
    if (!applied) throw new Error(vscode.l10n.t("The editor rejected equation numbering."));
  } catch (error) {
    void vscode.window.showWarningMessage("one-markdown: " + (error instanceof Error ? error.message : String(error)));
  }
}
