import * as vscode from "vscode";
import { sectionAt, renameHeading } from "../document/sections";
import { activeSourceEditor } from "./table-editing-service";

export async function sectionCommand(action: "select" | "rename" | "references") {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document } = editor;
  const version = document.version;
  const source = document.getText();
  const line = editor.selection.active.line;
  const section = sectionAt(source, line);
  if (!section) {
    void vscode.window.showInformationMessage(vscode.l10n.t("Place the cursor in a section."));
    return;
  }
  const valid = () => activeSourceEditor() === editor && version === document.version;
  if (action === "select") {
    editor.selection = new vscode.Selection(document.positionAt(section.start), document.positionAt(section.end));
  } else if (action === "references") {
    if (!section.references.length) {
      void vscode.window.showInformationMessage(vscode.l10n.t("No references to this heading."));
      return;
    }
    const pick = await vscode.window.showQuickPick(section.references.map(ref => ({
      label: document.lineAt(ref.line).text.trim(), description: vscode.l10n.t("Line {0}", ref.line + 1), line: ref.line
    })), { title: section.heading.text });
    if (pick && valid()) {
      editor.selection = new vscode.Selection(pick.line, 0, pick.line, 0);
      editor.revealRange(editor.selection);
    }
  } else {
    const name = await vscode.window.showInputBox({
      title: vscode.l10n.t("Rename heading and update links in this document"),
      value: section.heading.text
    });
    if (!name || !valid() || name.trim() === section.heading.text) return;
    const plan = renameHeading(source, line, name);
    if (!plan) {
      void vscode.window.showWarningMessage(vscode.l10n.t("Use a plain heading and resolve ambiguous anchors first."));
      return;
    }
    if (!await editor.edit(builder => {
      for (const e of plan) builder.replace(new vscode.Range(document.positionAt(e.start), document.positionAt(e.end)), e.newText);
    })) void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
  }
}
