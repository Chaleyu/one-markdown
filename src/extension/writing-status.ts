import * as vscode from "vscode";
import { analyze } from "./writing-worker";
import { updateCheckbox, writingSnapshot } from "../document/writing-tools";
import { activeSourceEditor } from "./table-editing-service";

export function writingStatus() {
  const item = vscode.window.createStatusBarItem("oneMarkdown.writing", vscode.StatusBarAlignment.Right, 10);
  item.name = "One Markdown";
  item.command = "mde.writing.stats";
  item.tooltip = vscode.l10n.t("Show statistics for the selection or document");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cache = new WeakMap<vscode.TextDocument, {version: number; data: ReturnType<typeof writingSnapshot>}>();
  let pending: vscode.CancellationTokenSource | undefined;
  function cancel() {
    pending?.cancel();
    pending?.dispose();
    pending = undefined;
    clearTimeout(timer);
  }
  let shown: vscode.TextDocument | undefined;
  function schedule() {
    cancel();
    const doc = activeSourceEditor()?.document;
    if (!doc || !vscode.workspace.getConfiguration("oneMarkdown", doc.uri).get("writingStatus", false)) {
      shown = undefined;
      return item.hide();
    }
    if (shown !== doc) item.hide();
    const version = doc.version;
    timer = setTimeout(async () => {
      if (activeSourceEditor()?.document !== doc || doc.version !== version) return;
      const cached = cache.get(doc);
      let data = cached?.version === version ? cached.data : undefined;
      if (!data) {
        const source = doc.getText();
        if (source.length > 512 * 1024) return item.hide();
        const job = pending = new vscode.CancellationTokenSource();
        try {
          data = source.length < 32768 ? writingSnapshot(source) : await analyze("summary", source, job.token);
        } catch (error) {
          if (!(error instanceof vscode.CancellationError)) console.warn("One Markdown statistics", error);
          return;
        }
        if (pending !== job || activeSourceEditor()?.document !== doc || doc.version !== version) return;
        cache.set(doc, {version, data});
      }
      const s = data.stats;
      const tasks = s.total ? "  $(checklist) " + s.completed + "/" + s.total : "";
      item.text = "$(book) " + vscode.l10n.t("{0} Han · {1} words · {2} min", s.han, s.words, s.minutes) + tasks;
      shown = doc;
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
      if (!event.contentChanges.length || event.document !== vscode.window.activeTextEditor?.document) return;
      const cached = cache.get(event.document);
      const edit = event.contentChanges[0]!;
      if (cached && cached.version + 1 === event.document.version && event.contentChanges.length === 1 &&
          updateCheckbox(cached.data, edit.range.start.line, edit.range.start.character, edit.rangeLength, edit.text)) {
        cached.version = event.document.version;
      }
      schedule();
    }),
    new vscode.Disposable(cancel));
}
