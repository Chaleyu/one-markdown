import type * as vscode from "vscode";

import type { PdfExportResult } from "../export";

export interface PdfExportProgress {
  report(value: { readonly message: string }): void;
}

export interface PdfExportServiceDependencies {
  resolveDocument(
    argument: unknown
  ): Promise<vscode.TextDocument | undefined>;
  chooseDestination(
    document: vscode.TextDocument,
    combined?: boolean
  ): Promise<vscode.Uri | undefined>;
  runWithProgress<T>(
    task: (
      progress: PdfExportProgress,
      token: vscode.CancellationToken
    ) => Promise<T>
  ): Promise<T>;
  exportPdf(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
    chapters?: readonly vscode.TextDocument[]
  ): Promise<PdfExportResult>;
  writeFile(uri: vscode.Uri, data: Uint8Array): Promise<void>;
  showInformationMessage(message: string): void;
  showFailure(
    document: vscode.TextDocument,
    error: unknown
  ): Promise<void>;
}

export class PdfExportService {
  readonly #dependencies: PdfExportServiceDependencies;
  #inProgress = false;

  constructor(dependencies: PdfExportServiceDependencies) {
    this.#dependencies = dependencies;
  }

  async run(argument?: unknown, chapters?: readonly vscode.TextDocument[]): Promise<void> {
    if (this.#inProgress) {
      this.#dependencies.showInformationMessage(
        "one-markdown: a PDF export is already running."
      );
      return;
    }

    this.#inProgress = true;
    try {
      const document =
        await this.#dependencies.resolveDocument(argument);
      if (!document) {
        return;
      }
      const destination =
        await this.#dependencies.chooseDestination(document, Boolean(chapters?.length));
      if (!destination) {
        return;
      }

      try {
        const result = await this.#dependencies.runWithProgress(
          async (progress, token) => {
            if (chapters?.some(chapter => chapter.isClosed)) {
              throw new Error("One of the selected chapters was closed. Select the files again.");
            }
            progress.report({
              message: "converting Markdown and diagrams..."
            });
            const output = await this.#dependencies.exportPdf(
              document,
              token,
              chapters
            );
            if (token.isCancellationRequested) {
              throw new PdfCommandCancelledError();
            }
            if (
              !(output.pdf instanceof Uint8Array) ||
              output.pdf.byteLength === 0
            ) {
              throw new Error("PDF export produced no content.");
            }
            progress.report({ message: "writing PDF..." });
            await this.#dependencies.writeFile(destination, output.pdf);
            return output;
          }
        );
        this.#dependencies.showInformationMessage(
          `one-markdown: exported ${Math.ceil(result.pdf.byteLength / 1024).toLocaleString()} KiB PDF.`
        );
      } catch (error) {
        if (isPdfCancellation(error)) {
          this.#dependencies.showInformationMessage(
            "one-markdown: PDF export cancelled."
          );
          return;
        }
        const match = error instanceof Error && /^Chapter (\d+) \(/.exec(error.message);
        const failed = match && chapters ? chapters[Number(match[1]) - 2] : undefined;
        await this.#dependencies.showFailure(failed ?? document, error);
      }
    } finally {
      this.#inProgress = false;
    }
  }
}

class PdfCommandCancelledError extends Error {
  readonly code = "pdf-export-cancelled";

  constructor() {
    super("The PDF export was cancelled.");
    this.name = "PdfCommandCancelledError";
  }
}

function isPdfCancellation(error: unknown): boolean {
  return Boolean(error) &&
    typeof error === "object" &&
    (error as Record<string, unknown>).code === "pdf-export-cancelled";
}
