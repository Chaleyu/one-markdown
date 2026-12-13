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

export async function spreadsheetFile(output: boolean) {
  const editor = activeSourceEditor();
  if (!editor || editor.selections.length !== 1) return;
  const { document, selection } = editor;
  const version = document.version;
  const filters = { CSV: ["csv"], TSV: ["tsv"] };
  try {
    const uri = output ? await vscode.window.showSaveDialog({ filters }) :
      (await vscode.window.showOpenDialog({ filters, canSelectMany: false }))?.[0];
    if (!uri) return;
    if (!/\.(csv|tsv)$/i.test(uri.path) || uri.scheme !== "file") throw new Error(vscode.l10n.t("Choose a local .csv or .tsv file."));
    const separator = /\.csv$/i.test(uri.path) ? "," : "\t";
    const valid = () => activeSourceEditor() === editor && document.version === version &&
      editor.selections.length === 1 && editor.selection.isEqual(selection);
    if (!valid()) return;
    if (output) {
      const text = copySpreadsheet(document.getText(), selection.active.line, separator);
      const { writeFile } = await import("node:fs/promises");
      try {
        await writeFile(uri.fsPath, text, { flag: "wx" });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        throw new Error(vscode.l10n.t("Choose a new filename. The existing file was not overwritten."));
      }
      void vscode.window.showInformationMessage(vscode.l10n.t("Exported table to {0}", uri.fsPath));
      return;
    }
    if ((await vscode.workspace.fs.stat(uri)).size > 2 * 1024 * 1024) throw new Error(vscode.l10n.t("File exceeds 2 MiB."));
    const data = new TextDecoder("utf-8", { fatal: true }).decode(await vscode.workspace.fs.readFile(uri));
    if (!valid()) return;
    const edit = tableInsertion(document.getText(), document.offsetAt(selection.start),
      document.offsetAt(selection.end), data, separator);
    const label=vscode.env.language==="zh-cn"?"导入":"Import";
    if(await vscode.window.showInformationMessage(uri.fsPath,{modal:true,detail:edit.newText.slice(0,1200)+(edit.newText.length>1200?"…":"")},label)!==label||!valid())return;
    if (!await editor.edit(b => b.replace(new vscode.Range(document.positionAt(edit.start),
      document.positionAt(edit.end)), edit.newText))) throw new Error(vscode.l10n.t("The table edit was rejected."));
  } catch (error) {
    void vscode.window.showWarningMessage(error instanceof Error ? error.message : String(error));
  }
}
