import * as vscode from "vscode";
import { markdownFile, maxDocumentBytes } from "../document/resource-audit";

export async function chooseChapters(state: vscode.Memento): Promise<vscode.TextDocument[] | undefined> {
  if (!vscode.workspace.isTrusted) throw new Error(vscode.l10n.t("Select files in a trusted workspace."));
  const files = await vscode.window.showOpenDialog({
    canSelectMany: true,
    filters: { Markdown: ["md", "markdown", "mdown", "mkd", "mdwn"] },
    openLabel: vscode.l10n.t("Select PDF chapters")
  });
  if (!files?.length) return;
  if (files.length < 2 || files.length > 64) throw new Error(vscode.l10n.t("Choose 2–64 Markdown documents."));
  const remaining = [...files].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const key = "oneMarkdown.chapterOrder";
  const saved = state.get<string[]>(key, []);
  if (saved.length === remaining.length && remaining.every(uri => saved.includes(uri.toString()))) {
    remaining.sort((a,b) => saved.indexOf(a.toString()) - saved.indexOf(b.toString()));
  }
  const ordered: vscode.Uri[] = [];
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
