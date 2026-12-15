import * as vscode from "vscode";

import {
  analyzeMarkdown,
  applySafeMarkdownlintFixes,
  type MarkdownlintAnalysis,
  type SafeFixResult
} from "../document/markdownlint";
import { loadMarkdownlintConfig } from "./config-loader";

export interface PublishedLintSnapshot {
  readonly documentVersion: number;
  readonly analysis: MarkdownlintAnalysis;
  readonly configWarning?: string;
}

export interface SafeFixRun {
  readonly documentVersion: number;
  readonly result: SafeFixResult;
  readonly configWarning?: string;
}

export class MarkdownlintService implements vscode.Disposable {
  readonly #diagnostics: vscode.DiagnosticCollection;
  readonly #output = vscode.window.createOutputChannel("one-markdown");
  readonly #snapshots = new Map<string, PublishedLintSnapshot>();
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  #disposed = false;
  readonly #disposables: vscode.Disposable[] = [];

  constructor() {
    this.#diagnostics = vscode.languages.createDiagnosticCollection(
      "one-markdown-markdownlint"
    );
    this.#disposables.push(
      this.#diagnostics,
      this.#output,
      vscode.workspace.onDidOpenTextDocument(document => {
        this.schedule(document);
      }),
      vscode.workspace.onDidChangeTextDocument(event => {
        if (event.contentChanges.length) this.schedule(event.document);
      }),
      vscode.workspace.onDidSaveTextDocument(document => {
        this.schedule(document);
      }),
      vscode.workspace.onDidCloseTextDocument(document => {
        this.clear(document.uri);
      }),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (
          event.affectsConfiguration("markdownlint") ||
          event.affectsConfiguration("mde.markdownlint")
        ) {
          for (const document of vscode.workspace.textDocuments) {
            this.schedule(document, 0);
          }
        }
      }),
      vscode.languages.registerCodeActionsProvider(
        { language: "markdown" },
        {
          provideCodeActions: document => this.provideSafeFixAction(document)
        },
        { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
      )
    );

    for (const document of vscode.workspace.textDocuments) {
      this.schedule(document);
    }
  }

  async lintDocument(
    document: vscode.TextDocument,
    explicit = false
  ): Promise<PublishedLintSnapshot> {
    this.cancelPending(document.uri.toString());
    return this.runLint(document, explicit, () => !this.#disposed);
  }

  private async runLint(document: vscode.TextDocument, explicit: boolean, current: () => boolean): Promise<PublishedLintSnapshot> {
    const version = document.version;
    const valid = () => current() && !document.isClosed && document.version === version;
    const disposition = await this.analyze(document, valid);
    if (!disposition || !valid()) {
      return {
        documentVersion: document.version,
        analysis: {
          errors: [],
          safeFixableErrors: [],
          appliedRules: []
        },
        configWarning: "The document changed while linting; results were discarded."
      };
    }

    const snapshot = {
      documentVersion: version,
      analysis: disposition.analysis,
      configWarning: disposition.configWarning
    };
    this.#snapshots.set(document.uri.toString(), snapshot);
    this.outputSummary(document, snapshot);

    if (explicit || this.shouldPublishDiagnostics(document.uri)) {
      this.publish(document, snapshot);
    }
    return snapshot;
  }

  async createSafeFixRun(document: vscode.TextDocument): Promise<SafeFixRun> {
    const version = document.version;
    const loaded = await loadMarkdownlintConfig(document.uri);
    if (loaded.warning) {
      const warningAnalysis: MarkdownlintAnalysis = {
        errors: [],
        safeFixableErrors: [],
        appliedRules: []
      };
      return {
        documentVersion: version,
        configWarning: loaded.warning,
        result: {
          ...warningAnalysis,
          output: document.getText(),
          edits: []
        }
      };
    }

    const result = await applySafeMarkdownlintFixes(
      document.getText(),
      loaded.config
    );
    return { documentVersion: version, result };
  }

  getSnapshot(document: vscode.TextDocument): PublishedLintSnapshot | undefined {
    return this.#snapshots.get(document.uri.toString());
  }

  dispose(): void {
    for (const timer of this.#timers.values()) {
      clearTimeout(timer);
    }
    this.#disposed = true;
    this.#timers.clear();
    this.#snapshots.clear();
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
  }

  private async analyze(
    document: vscode.TextDocument, valid: () => boolean
  ): Promise<undefined | {
    analysis: MarkdownlintAnalysis;
    configWarning?: string;
  }> {
    const loaded = await loadMarkdownlintConfig(document.uri);
    if (!valid()) return;
    if (loaded.warning) {
      return {
        analysis: {
          errors: [],
          safeFixableErrors: [],
          appliedRules: []
        },
        configWarning: loaded.warning
      };
    }
    return {
      analysis: await analyzeMarkdown(document.getText(), loaded.config)
    };
  }

  private schedule(
    document: vscode.TextDocument,
    delay = 300
  ): void {
    if (document.languageId !== "markdown") {
      return;
    }
    if (!this.shouldPublishDiagnostics(document.uri)) {
      this.clear(document.uri);
      return;
    }
    const key = document.uri.toString();
    this.cancelPending(key);
    // The timer identifies this run until analysis settles. A newer edit,
    // explicit check or close invalidates it without another per-file map.
    const timer = setTimeout(() => {
      const current = () => this.#timers.get(key) === timer;
      void this.runLint(document, false, current).catch(error => {
        if (current()) this.reportError(document, error);
      }).finally(() => {
        if (current()) this.#timers.delete(key);
      });
    }, delay);
    this.#timers.set(key, timer);
  }

  private cancelPending(key: string): void {
    clearTimeout(this.#timers.get(key));
    this.#timers.delete(key);
  }

  private publish(
    document: vscode.TextDocument,
    snapshot: PublishedLintSnapshot
  ): void {
    if (snapshot.configWarning) {
      const message = snapshot.configWarning;
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, Math.max(1, document.lineAt(0).text.length)),
        message,
        vscode.DiagnosticSeverity.Warning
      );
    diagnostic.code = "one-markdown-CONFIG";
    diagnostic.source = "one-markdown markdownlint";
      this.#diagnostics.set(document.uri, [diagnostic]);
      return;
    }
    this.#diagnostics.set(
      document.uri,
      snapshot.analysis.errors.map(error => this.toDiagnostic(document, error))
    );
  }

  private toDiagnostic(
    document: vscode.TextDocument,
    error: MarkdownlintAnalysis["errors"][number]
  ): vscode.Diagnostic {
    const lineIndex = Math.min(
      Math.max(0, error.lineNumber - 1),
      Math.max(0, document.lineCount - 1)
    );
    const line = document.lineAt(lineIndex);
    const requestedColumn = Math.max(0, (error.errorRange?.[0] ?? 1) - 1);
    const requestedLength = Math.max(1, error.errorRange?.[1] ?? 1);
    const start = Math.min(requestedColumn, line.text.length);
    const end = Math.min(line.text.length, start + requestedLength);
    const range = new vscode.Range(lineIndex, start, lineIndex, end);
    const rule = error.ruleNames[0] ?? "markdownlint";
    const detail = error.errorDetail ? ` ${error.errorDetail}` : "";
    const diagnostic = new vscode.Diagnostic(
      range,
      `${rule}: ${error.ruleDescription}${detail}`,
      vscode.DiagnosticSeverity.Warning
    );
    diagnostic.source = "one-markdown markdownlint";
    diagnostic.code = error.ruleInformation
      ? { value: rule, target: vscode.Uri.parse(error.ruleInformation) }
      : rule;
    return diagnostic;
  }

  private provideSafeFixAction(
    document: vscode.TextDocument
  ): vscode.CodeAction[] {
    const snapshot = this.#snapshots.get(document.uri.toString());
    if (
      !snapshot ||
      snapshot.documentVersion !== document.version ||
      !snapshot.analysis.safeFixableErrors.length
    ) {
      return [];
    }

    const action = new vscode.CodeAction(
      "one-markdown: Apply safe markdownlint fixes",
      vscode.CodeActionKind.QuickFix
    );
    action.command = {
      command: "mde.fixMarkdownlintSafe",
      title: "Apply safe markdownlint fixes",
      arguments: [document.uri]
    };
    action.diagnostics = snapshot.analysis.safeFixableErrors.map(error =>
      this.toDiagnostic(document, error)
    );
    return [action];
  }

  private shouldPublishDiagnostics(uri: vscode.Uri): boolean {
    const mode = vscode.workspace
      .getConfiguration("mde.markdownlint", uri)
      .get<"auto" | "always" | "never">("diagnosticsMode", "auto");
    if (mode === "never") {
      return false;
    }
    if (mode === "always") {
      return true;
    }
    return !vscode.extensions.getExtension(
      "DavidAnson.vscode-markdownlint"
    );
  }

  private clear(uri: vscode.Uri): void {
    const key = uri.toString();
    this.cancelPending(key);
    this.#snapshots.delete(key);
    this.#diagnostics.delete(uri);
  }

  private outputSummary(
    document: vscode.TextDocument,
    snapshot: PublishedLintSnapshot
  ): void {
    if (snapshot.configWarning) {
      this.#output.appendLine(
        `${document.uri.toString()}: ${snapshot.configWarning}`
      );
      return;
    }
    const safeCount = snapshot.analysis.safeFixableErrors.length;
    this.#output.appendLine(
      `${document.uri.toString()}: ${snapshot.analysis.errors.length} finding(s), ${safeCount} safely fixable`
    );
  }

  private reportError(document: vscode.TextDocument, error: unknown): void {
    this.#output.appendLine(
      `${document.uri.toString()}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`
    );
  }
}
