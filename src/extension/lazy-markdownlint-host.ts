import * as vscode from "vscode";

import type { MarkdownlintService } from "./markdownlint-service";

/**
 * Keeps Markdownlint off the cold activation path while preserving automatic
 * Markdown diagnostics once a Markdown document becomes active.
 */
export class LazyMarkdownlintHost implements vscode.Disposable {
  readonly #load: () => MarkdownlintService;
  #pending: vscode.Disposable | undefined;
  #service: MarkdownlintService | undefined;
  #disposed = false;

  constructor(load: () => MarkdownlintService) {
    this.#load = load;
    // VS Code also fires open when a document changes language. The service
    // scans already open documents and takes over all subsequent events.
    this.#pending = vscode.workspace.onDidOpenTextDocument(document => {
      if (document.languageId === "markdown") this.getService();
    });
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
    if (this.#disposed) throw new Error("Markdownlint host disposed");
    if (!this.#service) {
      this.#service = this.#load();
      this.#pending?.dispose();
      this.#pending = undefined;
    }
    return this.#service;
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    this.#pending?.dispose();
    this.#pending = undefined;
    this.#service?.dispose();
    this.#service = undefined;
  }
}
