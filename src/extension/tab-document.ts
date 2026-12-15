import * as vscode from "vscode";

import { markdownFile } from "../document/local-files";

const maxDescriptionPathComponents = 3;

// Visual and diff tabs expose documents, but their selections are not source cursors.
export function sourceEditorFor(editor: vscode.TextEditor | undefined, uri?: string): vscode.TextEditor | undefined {
  const input = vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
  if (!editor || !(input instanceof vscode.TabInputText)) return;
  const key = editor.document.uri.toString();
  return (uri === undefined || key === uri) && input.uri.toString() === key ? editor : undefined;
}

export function isActiveSourceMarkdownEditor(editor: vscode.TextEditor): boolean {
  return editor.document.languageId === "markdown" && sourceEditorFor(editor) === editor;
}

export function getActiveDocumentUri(): vscode.Uri | undefined {
  const activeInput = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return uriFromTabInput(activeInput);
}

export async function resolveMarkdownCommandUri(
  argument?: unknown
): Promise<vscode.Uri | undefined> {
  if (argument instanceof vscode.Uri) {
    return argument;
  }

  const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
  if (!activeTab) {
    return undefined;
  }

  const directUri = uriFromTabInput(activeTab.input);
  if (directUri) {
    return directUri;
  }

  const candidates = collectMarkdownCandidates();
  if (!candidates.length) {
    return undefined;
  }

  const choice = await vscode.window.showQuickPick(
    markdownQuickPickItems(candidates),
    {
      matchOnDescription: true,
      placeHolder: "Select the Markdown document for this command"
    }
  );
  return choice?.uri;
}

function collectMarkdownCandidates(): vscode.Uri[] {
  const documents = new Map<string, vscode.Uri>();
  for (const doc of vscode.workspace.textDocuments) {
    if (doc.languageId === "markdown") documents.set(doc.uri.toString(), doc.uri);
  }
  const candidates = new Map<string, vscode.Uri>();
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const uri = uriFromTabInput(tab.input);
      if (!uri) continue;
      const key = uri.toString();
      if (markdownFile.test(uri.path) || documents.has(key)) candidates.set(key, uri);
    }
  }
  for (const [key, uri] of documents) candidates.set(key, uri);
  return [...candidates.values()];
}

interface MarkdownQuickPickItem extends vscode.QuickPickItem {
  readonly uri: vscode.Uri;
}

function markdownQuickPickItems(
  candidates: readonly vscode.Uri[]
): MarkdownQuickPickItem[] {
  const segments = candidates.map(uriPathSegments);
  const descriptions = segments.map((parts, index) =>
    uniqueTrailingPath(candidates, segments, parts, index)
  );

  return candidates.map((uri, index) => ({
    label: segments[index]?.at(-1) ?? uri.scheme,
    description: descriptions[index],
    uri
  }));
}

function uriPathSegments(uri: vscode.Uri): string[] {
  const segments = uri.path
    .replace(/\\/g, "/")
    .split("/")
    .filter(segment => Boolean(segment) && !/^[A-Za-z]:$/.test(segment));
  return segments.length ? segments : [uri.scheme];
}

function uniqueTrailingPath(
  candidates: readonly vscode.Uri[],
  allSegments: readonly string[][],
  segments: readonly string[],
  index: number
): string {
  const minimumDepth = Math.min(2, segments.length);
  const maximumDepth = Math.min(
    maxDescriptionPathComponents,
    segments.length
  );
  for (let depth = minimumDepth; depth <= maximumDepth; depth += 1) {
    const suffix = segments.slice(-depth).join("/");
    const collides = allSegments.some((other, otherIndex) =>
      otherIndex !== index && other.slice(-depth).join("/") === suffix
    );
    if (!collides) {
      return suffix;
    }
  }

  const boundedSuffix = segments.slice(-maximumDepth).join("/");
  const scheme = candidates[index]?.scheme ?? "resource";
  return `${scheme} document ${index + 1}: ${boundedSuffix}`;
}

export function uriFromTabInput(input: unknown): vscode.Uri | undefined {
  if (input instanceof vscode.TabInputText) {
    return input.uri;
  }
  if (input instanceof vscode.TabInputCustom) {
    return input.uri;
  }
  if (input instanceof vscode.TabInputTextDiff) {
    return input.modified;
  }
  return undefined;
}
