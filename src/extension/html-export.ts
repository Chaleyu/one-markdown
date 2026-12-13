import { checkExportTarget } from "../document/local-files";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import * as vscode from "vscode";

import type { HtmlRequest } from "../export/html";
import { maxDocumentBytes } from "../document/resource-audit";

let busy = false;

export async function exportHtml(
  context: vscode.ExtensionContext, document: vscode.TextDocument,
  settings: () => Pick<HtmlRequest, "paper" | "macros">
) {
  if (busy) {
    void vscode.window.showWarningMessage(vscode.l10n.t("An HTML export is already running."));
    return;
  }
  busy = true;
  try {
    if (!vscode.workspace.isTrusted || document.uri.scheme !== "file") {
      throw new Error(vscode.l10n.t("Open a saved Markdown file in a trusted local folder."));
    }
    const file = document.uri.fsPath;
    const target = await vscode.window.showSaveDialog({
      title: vscode.l10n.t("Export Standalone HTML"), filters: { HTML: ["html", "htm"] },
      defaultUri: vscode.Uri.file(path.join(path.dirname(file), path.parse(file).name + ".html"))
    });
    if (!target) return;
    if (target.scheme !== "file" || !/\.html?$/i.test(target.fsPath) || target.fsPath === file) {
      throw new Error(vscode.l10n.t("Choose a separate local HTML file."));
    }
    const version = document.version;
    const source = document.getText();
    if (Buffer.byteLength(source) > maxDocumentBytes) throw new Error(vscode.l10n.t("HTML input exceeds 2 MiB."));
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    const root = await realpath(folder?.uri.fsPath ?? path.dirname(file));
    const request: HtmlRequest = { file, source, root, ...settings() };
    await vscode.window.withProgress({
      title: vscode.l10n.t("Exporting standalone HTML"), location: vscode.ProgressLocation.Notification, cancellable: true
    }, async (_, token) => {
      const workerPath = vscode.Uri.joinPath(context.extensionUri, "out", "html-worker.cjs").fsPath;
      const bytes = await runWorker(workerPath, request, token);
      if (token.isCancellationRequested) return;
      if (document.isClosed || document.version !== version) throw new Error(vscode.l10n.t("Markdown changed during export."));
      await checkExportTarget(target.fsPath, "html");
      await vscode.workspace.fs.writeFile(target, bytes);
      void vscode.window.showInformationMessage(vscode.l10n.t("Exported {0}", path.basename(target.fsPath)));
    });
  } catch (error) {
    if (!(error instanceof vscode.CancellationError)) {
      void vscode.window.showErrorMessage(vscode.l10n.t("HTML export failed. {0}", error instanceof Error ? error.message : String(error)));
    }
  } finally {
    busy = false;
  }
}

async function runWorker(file: string, request: HtmlRequest, token: vscode.CancellationToken) {
  if (token.isCancellationRequested) throw new vscode.CancellationError();
  const worker = new Worker(file, { workerData: request, resourceLimits: { maxOldGenerationSizeMb: 384 } });
  let timer: NodeJS.Timeout | undefined;
  let cancellation: vscode.Disposable | undefined;
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(vscode.l10n.t("HTML export timed out."))), 60_000);
      cancellation = token.onCancellationRequested(() => reject(new vscode.CancellationError()));
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error("HTML worker exited with code " + code)));
      worker.once("message", message => {
        if (message.bytes instanceof Uint8Array) resolve(message.bytes);
        else reject(new Error(message.error ?? "Invalid worker response."));
      });
    });
  } finally {
    clearTimeout(timer);
    cancellation?.dispose();
    await worker.terminate();
  }
}
