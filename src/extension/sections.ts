import * as vscode from "vscode";
import { analyze } from "./writing-worker";
import { lookupSection, renameHeading } from "../document/sections";
import { activeSourceEditor } from "./table-editing-service";

export async function sectionCommand(action: "select" | "rename" | "references") {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document } = editor;
  const file = document.uri.scheme === "file" ? document.uri.fsPath : undefined;
  const version = document.version;
  const source = document.getText();
  const line = editor.selection.active.line;
  const valid = () => activeSourceEditor() === editor && version === document.version &&
    editor.selection.active.line === line;
  async function background<T extends "lookup" | "rename">(action: T, name?: string) {
    return vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification, title: vscode.l10n.t("Analyzing sections"), cancellable: true
    }, (_, token) => analyze(action, source, token, { line, name, file }));
  }
  const large = source.length >= 32768;
  try {
    const section = large ? await background("lookup") : lookupSection(source, line);
    if (!valid()) return;
    if (!section) {
      void vscode.window.showInformationMessage(vscode.l10n.t("Place the cursor in a section."));
      return;
    }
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
      const plan = large ? await background("rename", name) : renameHeading(source, line, name, undefined, file);
      if (!valid()) return;
      if (!plan) {
        void vscode.window.showWarningMessage(vscode.l10n.t("Use a plain heading and resolve ambiguous anchors first."));
        return;
      }
      if (!await editor.edit(builder => {
        for (const e of plan) builder.replace(new vscode.Range(document.positionAt(e.start), document.positionAt(e.end)), e.newText);
      })) void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
    }
  } catch (error) {
    if (!(error instanceof vscode.CancellationError)) void vscode.window.showWarningMessage(String(error));
  }
}
