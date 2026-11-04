import * as vscode from "vscode";

const markdownExtensions = new Set([
  ".markdown",
  ".markdn",
  ".md",
  ".mdtext",
  ".mdtxt",
  ".mdwn",
  ".mkd",
  ".mkdn",
  ".mdown",
  ".workbook"
]);
const maxDescriptionPathComponents = 3;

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
  const documentsByUri = new Map(
    vscode.workspace.textDocuments.map(document => [
      document.uri.toString(),
      document
    ])
  );
  const candidates = new Map<string, vscode.Uri>();

  for (const tab of vscode.window.tabGroups.all.flatMap(group => group.tabs)) {
    const uri = uriFromTabInput(tab.input);
    if (!uri) {
      continue;
    }
    const isMarkdown = isMarkdownPath(uri) ||
      documentsByUri.get(uri.toString())?.languageId === "markdown";
    if (isMarkdown) {
      candidates.set(uri.toString(), uri);
    }
  }

  for (const document of vscode.workspace.textDocuments) {
    if (document.languageId === "markdown") {
      candidates.set(document.uri.toString(), document.uri);
    }
  }

  return [...candidates.values()];
}

function isMarkdownPath(uri: vscode.Uri): boolean {
  const normalizedPath = uri.path.toLowerCase();
  return [...markdownExtensions].some(extension =>
    normalizedPath.endsWith(extension)
  );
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
