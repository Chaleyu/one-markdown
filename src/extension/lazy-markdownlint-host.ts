import * as vscode from "vscode";

import type { MarkdownlintService } from "./markdownlint-service";

/**
 * Keeps Markdownlint off the cold activation path while preserving automatic
 * Markdown diagnostics once a Markdown document becomes active.
 */
export class LazyMarkdownlintHost implements vscode.Disposable {
  readonly #load: () => MarkdownlintService;
  readonly #disposables: vscode.Disposable[];
  #service: MarkdownlintService | undefined;
  #disposed = false;

  constructor(load: () => MarkdownlintService) {
    this.#load = load;
    this.#disposables = [
      vscode.workspace.onDidOpenTextDocument(document => {
        if (document.languageId === "markdown") {
          this.getService();
        }
      }),
      vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document.languageId === "markdown") {
          this.getService();
        }
      }),
      vscode.workspace.onDidSaveTextDocument(document => {
        if (document.languageId === "markdown") {
          this.getService();
        }
      }),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (
          event.affectsConfiguration("markdownlint") ||
          event.affectsConfiguration("mde.markdownlint")
        ) {
          this.getService();
        }
      })
    ];
    if (vscode.workspace.textDocuments.some(
      document => document.languageId === "markdown"
    )) {
      queueMicrotask(() => {
        if (!this.#disposed) {
          this.getService();
        }
      });
    }
  }

  getService(): MarkdownlintService {
    this.#service ??= this.#load();
    return this.#service;
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
    this.#service?.dispose();
    this.#service = undefined;
  }
}
