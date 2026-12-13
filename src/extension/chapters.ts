import path from "node:path";
import { realpath } from "node:fs/promises";
import { inside } from "../document/local-files";
import * as vscode from "vscode";
import { markdownFile, maxDocumentBytes } from "../document/resource-audit";

export async function chooseChapters(state: vscode.Memento): Promise<vscode.TextDocument[] | undefined> {
  if (!vscode.workspace.isTrusted) throw new Error(vscode.l10n.t("Select files in a trusted workspace."));
  const active = vscode.window.activeTextEditor?.document.uri;
  const folder = active && vscode.workspace.getWorkspaceFolder(active);
  const chapters = folder?.uri.scheme === "file"
    ? vscode.workspace.getConfiguration("oneMarkdown",folder.uri).get<string[]>("book.chapters",[]) : [];
  let configured: vscode.Uri[] | undefined;
  if (folder && Array.isArray(chapters) && chapters.length) {
    const use = vscode.l10n.t("Use configured chapters");
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t("Use {0} configured chapters in this order?",chapters.length),
      {modal:true,detail:chapters.join("\n")},use,vscode.l10n.t("Select other files"));
    if (!choice) return;
    if (choice === use) {
      if (chapters.length < 2 || chapters.length > 64) throw new Error(vscode.l10n.t("Choose 2–64 Markdown documents."));
      configured = [];
      const root = await realpath(folder.uri.fsPath);
      const seen = new Set<string>();
      const invalid = () => new Error(vscode.l10n.t("Choose distinct local chapter paths inside this folder."));
      for (const name of chapters) {
        if (typeof name !== "string" || path.isAbsolute(name) || !markdownFile.test(name)) throw invalid();
        const file = path.resolve(root,name);
        if (!inside(root,file)) throw invalid();
        const actual = await realpath(file);
        if (!inside(root,actual) || seen.has(actual)) throw invalid();
        seen.add(actual);
        configured.push(vscode.Uri.file(actual));
      }
    }
  }
  const files = configured ?? await vscode.window.showOpenDialog({
    canSelectMany: true,
    filters: { Markdown: ["md", "markdown", "mdown", "mkd", "mdwn"] },
    openLabel: vscode.l10n.t("Select PDF chapters")
  });
  if (!files?.length) return;
  if (files.length < 2 || files.length > 64) throw new Error(vscode.l10n.t("Choose 2–64 Markdown documents."));
  const remaining = configured ? [] : [...files].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const key = "oneMarkdown.chapterOrder";
  const saved = state.get<string[]>(key, []);
  if (saved.length === remaining.length && remaining.every(uri => saved.includes(uri.toString()))) {
    remaining.sort((a,b) => saved.indexOf(a.toString()) - saved.indexOf(b.toString()));
  }
  const ordered: vscode.Uri[] = configured ?? [];
  while (remaining.length > 1) {
    const choices = remaining.map((uri, index) => ({
      label: vscode.workspace.asRelativePath(uri), index
    }));
    const selected = await vscode.window.showQuickPick([
      { label: vscode.l10n.t("$(check) Use remaining files in the order shown"), index: -1 }, ...choices
    ], {
      title: vscode.l10n.t("Choose chapter {0} of {1}", ordered.length + 1, files.length),
      placeHolder: vscode.l10n.t("Choose the next chapter or accept the order below")
    });
    if (!selected) return;
    if (selected.index === -1) break;
    ordered.push(...remaining.splice(selected.index, 1));
  }
  ordered.push(...remaining);
  let size = 0;
  const documents: vscode.TextDocument[] = [];
  for (const uri of ordered) {
    if (uri.scheme !== "file" || !markdownFile.test(uri.path)) throw new Error(vscode.l10n.t("Choose local Markdown files."));
    if ((await vscode.workspace.fs.stat(uri)).size > maxDocumentBytes) throw new Error(vscode.l10n.t("Maximum document size is 2 MiB."));
    const doc = await vscode.workspace.openTextDocument(uri);
    if (doc.languageId !== "markdown") throw new Error("Expected Markdown: " + uri.fsPath);
    size += Buffer.byteLength(doc.getText());
    if (size > maxDocumentBytes) throw new Error(vscode.l10n.t("The combined Markdown exceeds 2 MiB."));
    documents.push(doc);
  }
  await state.update(key, ordered.map(uri => uri.toString()));
  return documents;
}
