import * as vscode from "vscode";

import type { ReplacementEdit } from "../document/text-lines";

export async function applyDocumentEdits(
  document: vscode.TextDocument,
  edits: readonly ReplacementEdit[]
): Promise<boolean> {
  if (!edits.length) {
    return true;
  }
  const edit = new vscode.WorkspaceEdit();
  for (const replacement of edits) {
    edit.replace(
      document.uri,
      new vscode.Range(
        document.positionAt(replacement.start),
        document.positionAt(replacement.end)
      ),
      replacement.newText
    );
  }
  return vscode.workspace.applyEdit(edit);
}
