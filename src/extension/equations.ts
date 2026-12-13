import * as vscode from "vscode";
import { equationReview, referenceAt, numberedEquations, numberEquations } from "../document/equations";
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
        description: vscode.l10n.t("Line {0}", equation.line + 1), equation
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

export async function navigateEquations(problemsOnly: boolean) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const {document} = editor;
  const version = document.version;
  const types = {
    formula: vscode.l10n.t("Equation"), duplicate: vscode.l10n.t("Duplicate number or anchor"),
    unnumbered: vscode.l10n.t("Unnumbered equation"), stale: vscode.l10n.t("Outdated number"),
    missing: vscode.l10n.t("Missing equation")
  };
  const entries = equationReview(document.getText()).filter(e => !problemsOnly || e.kind !== "formula");
  if (!entries.length) {
    void vscode.window.showInformationMessage(vscode.l10n.t("No matching equations or references."));
    return;
  }
  const pick = await vscode.window.showQuickPick(entries.map(e => ({
    label: e.text, line: e.line, description: types[e.kind] + " · " + vscode.l10n.t("Line {0}", e.line + 1)
  })), { matchOnDescription: true });
  if (!pick || version !== document.version || editor !== activeSourceEditor()) return;
  editor.selection = new vscode.Selection(pick.line, 0, pick.line, 0);
  editor.revealRange(editor.selection);
}
