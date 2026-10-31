import * as vscode from "vscode";

export function getActiveDocumentUri(): vscode.Uri | undefined {
  const activeInput = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  const fromActiveTab = uriFromTabInput(activeInput);
  if (fromActiveTab) {
    return fromActiveTab;
  }

  const markdownTabs = vscode.window.tabGroups.all
    .flatMap(group => group.tabs)
    .map(tab => uriFromTabInput(tab.input))
    .filter((uri): uri is vscode.Uri => Boolean(uri))
    .filter(uri => uri.path.toLowerCase().endsWith(".md"));
  const uniqueUris = new Map(
    markdownTabs.map(uri => [uri.toString(), uri])
  );
  return uniqueUris.size === 1 ? uniqueUris.values().next().value : undefined;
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
