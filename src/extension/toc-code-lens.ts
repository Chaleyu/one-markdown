import * as vscode from "vscode";

import { inspectToc } from "../document/toc";

const ALL_IN_ONE_EXTENSION_ID = "yzhang.markdown-all-in-one";
const TOC_START = "<!-- mde:toc -->";

export class TocCodeLensProvider implements vscode.CodeLensProvider, vscode.Disposable {
  readonly #onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  readonly #registrations: vscode.Disposable[];
  readonly onDidChangeCodeLenses = this.#onDidChangeCodeLenses.event;

  constructor() {
    this.#registrations = [
      vscode.languages.registerCodeLensProvider(
        { language: "markdown" },
        this
      ),
      // VS Code already schedules CodeLens updates when the editor model changes.
      vscode.extensions.onDidChange(() => {
        this.#onDidChangeCodeLenses.fire();
      })
    ];
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    if (vscode.extensions.getExtension(ALL_IN_ONE_EXTENSION_ID)) {
      return [];
    }
    const source = document.getText();
    if (!source.includes(TOC_START)) return [];
    const configuration = vscode.workspace.getConfiguration(
      "oneMarkdown",
      document.uri
    );
    const inspection = inspectToc(source, {
      maxDepth: configuration.get<number>("toc.maxDepth", 6),
      numbered: configuration.get<boolean>("toc.numbered", false),
      title: configuration.get<string>("toc.title", "")
    });
    if (
      !inspection.hasToc ||
      !inspection.outdated ||
      inspection.startLine === undefined
    ) {
      return [];
    }
    return [
      new vscode.CodeLens(
        new vscode.Range(
          inspection.startLine,
          0,
          inspection.startLine,
          0
        ),
        {
          title: vscode.l10n.t("one-markdown: TOC is out of date"),
          tooltip: vscode.l10n.t("Update the table of contents from the current headings."),
          command: "mde.toc.createOrUpdate",
          arguments: [document.uri]
        }
      )
    ];
  }

  dispose(): void {
    for (const registration of this.#registrations) {
      registration.dispose();
    }
    this.#onDidChangeCodeLenses.dispose();
  }
}
