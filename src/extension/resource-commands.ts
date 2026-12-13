import path from "node:path";
import { realpath } from "node:fs/promises";
import * as vscode from "vscode";

import { planImages, copyImages } from "../document/organize-images";
import { isSupportedImagePath } from "../document/image-insertion";
import { inside, linkPath, replaceDestination } from "../document/local-links";
import {
  auditLinks, imageInventory, markdownFile, maxDocumentBytes, type LinkFinding
} from "../document/resource-audit";
import { applyDocumentEdits } from "./workspace-edit";

function openBuffers(root: string): Map<string, string> {
  return new Map(vscode.workspace.textDocuments
    .filter(doc => doc.uri.scheme === "file" && doc.isDirty && inside(root, doc.uri.fsPath))
    .map(doc => [doc.uri.fsPath, doc.getText()]));
}

async function scan<T>(title: string, run: (token: vscode.CancellationToken) => Promise<T>) {
  return vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification, title, cancellable: true
  }, (_, token) => run(token));
}

function check(token: vscode.CancellationToken) {
  if (token.isCancellationRequested) throw new vscode.CancellationError();
}

export async function runResourceCommand(
  document: vscode.TextDocument, action: "links" | "images" | "organize"
) {
  try {
    if (!vscode.workspace.isTrusted || document.uri.scheme !== "file") {
      throw new Error("Open a saved Markdown file in a trusted local folder.");
    }
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    const root = folder?.uri.fsPath ?? path.dirname(document.uri.fsPath);
    if (path.relative(await realpath(root), root)) {
      throw new Error("Open the real folder instead of a symbolic link.");
    }
    if (action === "organize") {
      if (!inside(root, await realpath(document.uri.fsPath))) throw new Error("Document outside workspace.");
      return await organize(document, root);
    }
    if (action === "links") return await checkLinks(document, root);
    if (!folder) throw new Error("Open a workspace folder to review its images.");
    return await reviewImages(root);
  } catch (error) {
    if (!(error instanceof vscode.CancellationError)) {
      void vscode.window.showErrorMessage("one-markdown: " + (error instanceof Error ? error.message : String(error)));
    }
  }
}

async function checkLinks(document: vscode.TextDocument, root: string) {
  const version = document.version;
  const source = document.getText();
  if (Buffer.byteLength(source) > maxDocumentBytes) throw new Error("Link check limit is 2 MiB.");
  const result = await scan("Checking local Markdown links", token =>
    auditLinks(root, document.uri.fsPath, source, openBuffers(root), () => check(token)));
  const guard = () => {
    if (document.isClosed || document.version !== version) throw new Error("Document changed. Run the check again.");
  };
  guard();
  if (!result.findings.length) {
    void vscode.window.showInformationMessage(`Checked ${result.links.length} local links and images. No issues found.`);
    return;
  }
  const picked = await vscode.window.showQuickPick(result.findings.map(item => ({
    label: `${item.reason} · ${item.link.href}`,
    description: `Block at line ${item.link.line + 1}`, item
  })), { placeHolder: "Select a link to inspect or repair", matchOnDescription: true });
  if (!picked) return;
  guard();
  const { item } = picked;
  const position = document.lineAt(item.link.line).range.start;
  await vscode.window.showTextDocument(document, { selection: new vscode.Range(position, position) });
  const replacement = await chooseTarget(item, root, document.uri.fsPath);
  if (!replacement) return;
  guard();
  const edit = replaceDestination(source, item.index, replacement);
  if (!edit) throw new Error("No unique inline destination. Edit the reference definition or link manually.");
  const accept = await vscode.window.showInformationMessage(
    "Replace this Markdown destination?", { modal: true, detail: item.link.href + " → " + replacement }, "Replace"
  );
  if (!accept) return;
  guard();
  if (!await applyDocumentEdits(document, [edit])) throw new Error("The editor rejected the link replacement.");
}

async function chooseTarget(item: LinkFinding, root: string, document: string) {
  if (item.reason === "Missing heading" && item.headings?.length) {
    const chosen = await vscode.window.showQuickPick(item.headings.map(heading => ({
      label: heading.text, description: "#" + heading.slug, slug: heading.slug
    })), { placeHolder: "Select a replacement heading" });
    return chosen && item.link.href.split("#")[0] + "#" + encodeURIComponent(chosen.slug);
  }
  if (item.reason !== "Missing file") return;
  const [uri] = await vscode.window.showOpenDialog({
    canSelectMany: false, defaultUri: vscode.Uri.file(path.dirname(document)), openLabel: "Use this file"
  }) ?? [];
  if (!uri) return;
  if (uri.scheme !== "file" || !inside(root, uri.fsPath) || !inside(root, await realpath(uri.fsPath))) {
    throw new Error("Select a file inside the current folder.");
  }
  if (item.link.image && !isSupportedImagePath(uri.fsPath)) throw new Error("Choose an image file.");
  return linkPath(document, uri.fsPath) + item.link.suffix;
}

async function inventory(root: string) {
  return scan("Checking image references and duplicates", async token => {
    const files = await vscode.workspace.findFiles(
      new vscode.RelativePattern(root, "**/*"), "**/{.git,node_modules}/**", 5001, token
    );
    check(token);
    if (files.length > 5000) throw new Error("Open a smaller folder to review images (5,000 file limit).");
    const names = files.map(uri => uri.fsPath);
    const docs = names.filter(file => markdownFile.test(file));
    const images = names.filter(isSupportedImagePath);
    const result = await imageInventory(root, docs, images, openBuffers(root), () => check(token));
    check(token);
    return { ...result, docs: docs.length, images: images.length };
  });
}

async function reviewImages(root: string) {
  const report = await inventory(root);
  const items = [
    ...report.candidates.map(file => ({
      file, label: path.relative(root, file), description: "No recognized image reference", candidate: true
    })),
    ...report.duplicates.flatMap((group, index) => group.map(file => ({
      file, label: path.relative(root, file), description: "Identical content · group " + (index + 1), candidate: false
    })))
  ];
  const summary = `${report.docs} Markdown files · ${report.images} images · ${report.candidates.length} possibly unused · ${report.duplicates.length} duplicate groups`;
  if (!items.length) {
    void vscode.window.showInformationMessage(summary);
    return;
  }
  const chosen = await vscode.window.showQuickPick(items, { title: summary, placeHolder: "Preview an image", matchOnDescription: true });
  if (!chosen) return;
  const uri = vscode.Uri.file(chosen.file);
  await vscode.commands.executeCommand("vscode.open", uri);
  if (!chosen.candidate) return;
  const confirm = await vscode.window.showWarningMessage(
    "Move this image to Trash?", {
      modal: true,
      detail: chosen.label + "\nOnly Markdown files in this folder were checked. Scripts, external files and ignored directories may still use it."
    }, "Move to Trash"
  );
  if (!confirm) return;
  const latest = await inventory(root);
  if (!latest.candidates.includes(chosen.file) ||
      latest.fingerprints.get(chosen.file) !== report.fingerprints.get(chosen.file)) {
    throw new Error("Image or usage changed. Run the review again.");
  }
  await vscode.workspace.fs.delete(uri, { recursive: false, useTrash: true });
}

async function organize(document: vscode.TextDocument, root: string) {
  const version = document.version;
  const source = document.getText();
  const file = document.uri.fsPath;
  const plan = await scan("Planning local image copies", token =>
    planImages(root, file, source, () => check(token)));
  const guard = () => {
    if (document.isClosed || document.version !== version) throw new Error("Document changed. Run the command again.");
  };
  guard();
  if (!plan.edits.length) {
    void vscode.window.showInformationMessage(`No inline images to organize. Skipped ${plan.skipped} local references.`);
    return;
  }
  const preview = plan.edits.map(edit => source.slice(edit.start, edit.end) + " → " + edit.newText);
  const confirmed = await vscode.window.showInformationMessage(
    `Update ${plan.edits.length} image references? Originals will be kept.`,
    { modal: true, detail: preview.join("\n") + `\nSkipped ${plan.skipped} local references.` }, "Copy and Update"
  );
  if (!confirmed) return;
  await copyImages(plan, guard);
  guard();
  if (!await applyDocumentEdits(document, plan.edits)) {
    throw new Error("Copies were kept. The editor rejected the reference changes.");
  }
}
