import * as vscode from "vscode";
import { copySpreadsheet, tableInsertion, type Separator } from "../document/spreadsheet";
import { activeSourceEditor } from "./table-editing-service";

async function transfer(separator: Separator, copy: boolean) {
  try {
    const editor = activeSourceEditor();
    if (!editor || editor.selections.length !== 1) throw new Error(vscode.l10n.t("Use one Markdown source selection."));
    const { document, selection } = editor;
    const version = document.version;
    const source = document.getText();
    if (copy) {
      const text = copySpreadsheet(source, selection.active.line, separator);
      await vscode.env.clipboard.writeText(text);
      void vscode.window.showInformationMessage(vscode.l10n.t("Copied table as {0}", separator === "," ? "CSV" : "TSV"));
      return;
    }
    const data = selection.isEmpty ? await vscode.env.clipboard.readText() : document.getText(selection);
    if (document.version !== version || activeSourceEditor() !== editor ||
        editor.selections.length !== 1 || !editor.selection.isEqual(selection)) return;
    const edit = tableInsertion(source, document.offsetAt(selection.start), document.offsetAt(selection.end), data, separator);
    const applied = await editor.edit(builder => builder.replace(
      new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end)), edit.newText
    ));
    if (!applied) throw new Error(vscode.l10n.t("The table edit was rejected."));
  } catch (error) {
    void vscode.window.showWarningMessage("one-markdown: " + (error instanceof Error ? error.message : String(error)));
  }
}

export function registerSpreadsheet() {
  return vscode.Disposable.from(
    vscode.commands.registerCommand("mde.table.fromCsv", () => transfer(",", false)),
    vscode.commands.registerCommand("mde.table.fromTsv", () => transfer("\t", false)),
    vscode.commands.registerCommand("mde.table.copyCsv", () => transfer(",", true)),
    vscode.commands.registerCommand("mde.table.copyTsv", () => transfer("\t", true))
  );
}
