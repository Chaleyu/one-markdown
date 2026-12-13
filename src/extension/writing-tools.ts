import * as vscode from "vscode";
import { writingStats } from "../document/writing-tools";
import { activeSourceEditor } from "./table-editing-service";

export function registerWritingTools() {
  return vscode.Disposable.from(
    vscode.commands.registerCommand("mde.writing.stats", showStats),
  );
}

function showStats() {
  const editor = activeSourceEditor();
  if (!editor) return;
  const selection = editor.selection;
  const source = editor.document.getText(selection.isEmpty ? undefined : selection);
  const stats = writingStats(source);
  const scope = selection.isEmpty ? vscode.l10n.t("Document") : vscode.l10n.t("Selection");
  void vscode.window.showInformationMessage(vscode.l10n.t(
    "{0}: {1} Han characters, {2} other words · {3} min · {4} headings, {5} tables, {6} code fences",
    scope, stats.han, stats.words, stats.minutes, stats.headings, stats.tables, stats.fences
  ));
  return stats;
}
