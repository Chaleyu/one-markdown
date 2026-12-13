import * as vscode from "vscode";
import { writingSummary } from "../document/writing-tools";
import { activeSourceEditor } from "./table-editing-service";

export function writingStatus() {
  const item = vscode.window.createStatusBarItem("oneMarkdown.writing", vscode.StatusBarAlignment.Right, 10);
  item.name = "One Markdown";
  item.command = "mde.writing.stats";
  item.tooltip = vscode.l10n.t("Show statistics for the selection or document");
  let timer: ReturnType<typeof setTimeout> | undefined;
  function schedule() {
    clearTimeout(timer);
    item.hide();
    const doc = activeSourceEditor()?.document;
    if (!doc || !vscode.workspace.getConfiguration("oneMarkdown", doc.uri).get("writingStatus", false)) return;
    const version = doc.version;
    timer = setTimeout(() => {
      if (activeSourceEditor()?.document !== doc || doc.version !== version) return;
      const source = doc.getText();
      if (source.length > 512 * 1024) return;
      const s = writingSummary(source);
      const tasks = s.total ? "  $(checklist) " + s.completed + "/" + s.total : "";
      item.text = "$(book) " + vscode.l10n.t("{0} Han · {1} words · {2} min", s.han, s.words, s.minutes) + tasks;
      item.show();
    }, 450);
  }
  schedule();
  return vscode.Disposable.from(item,
    vscode.window.onDidChangeActiveTextEditor(schedule),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration("oneMarkdown.writingStatus")) schedule();
    }),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (event.contentChanges.length && event.document === vscode.window.activeTextEditor?.document) schedule();
    }),
    new vscode.Disposable(() => clearTimeout(timer)));
}
