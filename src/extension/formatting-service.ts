import * as vscode from "vscode";

import {
  format,
  type MarkdownFormatOptions,
  type MarkdownProseWrap
} from "../document/markdown-formatter";
import { topLevelMarkdownBlocks } from "../document/markdown-blocks";
import {
  preferredLineEnding,
  splitTextLines
} from "../document/text-lines";

export interface FormattingService {
  provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): Promise<vscode.TextEdit[]>;

  provideDocumentRangeFormattingEdits(
    document: vscode.TextDocument,
    range: vscode.Range,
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

  async provideDocumentRangeFormattingEdits(
    document: vscode.TextDocument,
    range: vscode.Range,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): Promise<vscode.TextEdit[]> {
    throwIfCancelled(token);
    const version = document.version;
    const source = document.getText();
    const lines = splitTextLines(source);
    const eol = preferredLineEnding(source);
    const bounds = selectedBlockBounds(range, lines);
    if (bounds.maxEnd <= bounds.minStart) {
      return [];
    }
    const blocks = topLevelMarkdownBlocks(source).filter(block =>
      block.startLine >= bounds.minStart &&
      block.endLine <= bounds.maxEnd
    );
    const edits: vscode.TextEdit[] = [];
    for (const block of blocks) {
      throwIfCancelled(token);
      const blockStart = lines[block.startLine]?.start ?? source.length;
      const endLine = lines[block.endLine];
      const blockEnd = endLine ? endLine.start : source.length;
      const blockSource = source.slice(blockStart, blockEnd);
      const formatted = await format(
        blockSource,
        formattingOptions(document, options)
      );
      throwIfCancelled(token);
      if (document.version !== version) {
        return [];
      }
      const replacement = normalizeBlockReplacement(
        blockSource,
        formatted,
        eol,
        block.endLine >= lines.length && !source.endsWith(eol)
      );
      if (replacement === blockSource) {
        continue;
      }
      edits.push(
        new vscode.TextEdit(
          new vscode.Range(
            document.positionAt(blockStart),
            document.positionAt(blockEnd)
          ),
          replacement
        )
      );
    }
    return edits;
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

function selectedBlockBounds(
  range: vscode.Range,
  lines: ReturnType<typeof splitTextLines>
): { readonly minStart: number; readonly maxEnd: number } {
  const startLine = Math.max(0, range.start.line);
  const endLine = Math.max(startLine, range.end.line);
  const minStart = range.start.character === 0
    ? startLine
    : startLine + 1;
  const endLineContent = lines[endLine]?.content.length ?? 0;
  const maxEnd =
    range.end.character === 0 && endLine > startLine
      ? endLine
      : range.end.character >= endLineContent
        ? endLine + 1
        : endLine;
  return { minStart, maxEnd };
}

function normalizeBlockReplacement(
  original: string,
  formatted: string,
  eol: string,
  stripFinalEol: boolean
): string {
  let replacement = formatted
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, eol);
  if (stripFinalEol && replacement.endsWith(eol)) {
    replacement = replacement.slice(0, -eol.length);
  } else if (!replacement.endsWith(eol)) {
    replacement += eol;
  }
  return replacement === original ? original : replacement;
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
