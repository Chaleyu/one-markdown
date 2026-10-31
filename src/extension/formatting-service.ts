import * as vscode from "vscode";

import {
  format,
  type MarkdownFormatOptions,
  type MarkdownProseWrap
} from "../document/markdown-formatter";

export interface FormattingService {
  provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): Promise<vscode.TextEdit[]>;

  formatDocument(document: vscode.TextDocument): Promise<boolean>;
}

export class MarkdownFormattingService implements FormattingService {
  async provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): Promise<vscode.TextEdit[]> {
    throwIfCancelled(token);
    const version = document.version;
    const source = document.getText();
    const formatted = await format(
      source,
      formattingOptions(document, options)
    );
    throwIfCancelled(token);
    if (document.version !== version || formatted === source) {
      return [];
    }
    return [
      new vscode.TextEdit(fullDocumentRange(document), formatted)
    ];
  }

  async formatDocument(document: vscode.TextDocument): Promise<boolean> {
    const version = document.version;
    const formatted = await format(
      document.getText(),
      formattingOptions(document, explicitFormattingOptions(document))
    );
    if (document.version !== version || formatted === document.getText()) {
      return false;
    }
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      document.uri,
      fullDocumentRange(document),
      formatted
    );
    return vscode.workspace.applyEdit(edit);
  }
}

export function createMarkdownFormattingService(): FormattingService {
  return new MarkdownFormattingService();
}

function formattingOptions(
  document: vscode.TextDocument,
  options: vscode.FormattingOptions
): MarkdownFormatOptions {
  const configuration = vscode.workspace.getConfiguration(
    "oneMarkdown",
    document.uri
  );
  return {
    printWidth: configuration.get<number>("formatting.printWidth", 80),
    tabWidth: options.tabSize,
    useTabs: !options.insertSpaces,
    proseWrap: configuration.get<MarkdownProseWrap>(
      "formatting.proseWrap",
      "preserve"
    ),
    endOfLine: "auto"
  };
}

function explicitFormattingOptions(
  document: vscode.TextDocument
): vscode.FormattingOptions {
  const configuration = vscode.workspace.getConfiguration(
    "oneMarkdown",
    document.uri
  );
  return {
    tabSize: configuration.get<number>("formatting.tabWidth", 2),
    insertSpaces: !configuration.get<boolean>("formatting.useTabs", false)
  };
}

function fullDocumentRange(document: vscode.TextDocument): vscode.Range {
  return new vscode.Range(
    document.positionAt(0),
    document.positionAt(document.getText().length)
  );
}

function throwIfCancelled(token: vscode.CancellationToken): void {
  if (token.isCancellationRequested) {
    throw new vscode.CancellationError();
  }
}
