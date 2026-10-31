import * as vscode from "vscode";

import type { TypstMathConverter } from "./typst-formula-edit";
import {
  TypstInputSession,
  type CompletedTypstInput
} from "../extension/typst-input-session";
import { applyDocumentEdits } from "../extension/workspace-edit";

const MARKDOWN_LANGUAGE_ID = "markdown";
const AUTO_CONVERT_SETTING = "typstInput.mode";
const AUTO_CONVERT_NAMESPACE = "oneMarkdown";
const LEGACY_AUTO_CONVERT_NAMESPACE = "oenMd";

interface ExpectedConversion {
  readonly version: number;
  readonly text: string;
}

/**
 * Converts only a delimiter pair typed in the active source editor. It never
 * scans the document for an existing formula.
 *
 * The native visual Markdown Editor exposes its TextDocument but not its
 * selection, composition state, or formula-completion event. Automatic
 * conversion is therefore intentionally not claimed there.
 */
export class TypstInputHost implements vscode.Disposable {
  readonly #sessions = new Map<string, TypstInputSession>();
  readonly #expected = new Map<string, ExpectedConversion>();
  readonly #inFlight = new Set<string>();
  readonly #getConverter: () => TypstMathConverter;
  readonly #disposables: vscode.Disposable[];
  #disposed = false;

  constructor(getConverter: () => TypstMathConverter) {
    this.#getConverter = getConverter;
    this.#disposables = [
      vscode.workspace.onDidChangeTextDocument(event => {
        void this.#handleChange(event);
      }),
      vscode.workspace.onDidCloseTextDocument(document => {
        const key = document.uri.toString();
        this.#sessions.delete(key);
        this.#expected.delete(key);
        this.#inFlight.delete(key);
      })
    ];
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
    this.#sessions.clear();
    this.#expected.clear();
    this.#inFlight.clear();
  }

  async #handleChange(
    event: vscode.TextDocumentChangeEvent
  ): Promise<void> {
    // VS Code can emit a metadata-only event immediately after a real edit.
    if (event.contentChanges.length === 0) {
      return;
    }
    if (this.#disposed || event.document.languageId !== MARKDOWN_LANGUAGE_ID) {
      return;
    }

    const key = event.document.uri.toString();
    const existingSession = this.#sessions.get(key);
    if (
      !existingSession &&
      !event.contentChanges.some(change => change.text.includes("$"))
    ) {
      return;
    }
    if (!autoConvertEnabled(event.document.uri)) {
      existingSession?.reset();
      return;
    }
    const session = this.#getSession(key);
    const currentText = event.document.getText();
    const expected = this.#expected.get(key);
    if (expected) {
      if (
        event.document.version === expected.version &&
        currentText === expected.text
      ) {
        this.#expected.delete(key);
        this.#sessions.get(key)?.reset();
        return;
      }
      this.#expected.delete(key);
    }

    if (this.#inFlight.has(key)) {
      session.reset();
      return;
    }

    const candidate = session.observe(
      currentText,
      event.contentChanges.map(change => ({
        rangeOffset: change.rangeOffset,
        rangeLength: change.rangeLength,
        text: change.text
      }))
    );
    if (!candidate) {
      return;
    }

    const version = event.document.version;
    this.#inFlight.add(key);
    try {
      // The document change event can arrive before the TextEditor selection
      // has moved past the just-typed delimiter. Let that associated event
      // settle, then verify both the caret and document version.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      const document = currentDocument(event.document.uri);
      if (
        !document ||
        document.version !== version ||
        document.getText(candidateRange(document, candidate)) !==
          candidate.source
      ) {
        session.reset();
        return;
      }
      if (!isCandidateAtActiveSourceCursor(document, candidate)) {
        session.reset();
        return;
      }

      const result = this.#getConverter()(candidate.source);
      if (!result.ok) {
        session.reset();
        void vscode.window.setStatusBarMessage(
          `$(warning) one-markdown: Typst formula left unchanged — ${result.message}`,
          5_000
        );
        return;
      }

      const expectedText =
        currentText.slice(0, candidate.start) +
        result.markdown +
        currentText.slice(candidate.end);
      this.#expected.set(key, {
        version: version + 1,
        text: expectedText
      });
      const applied = await applyDocumentEdits(document, [{
        start: candidate.start,
        end: candidate.end,
        newText: result.markdown
      }]);
      if (!applied) {
        this.#expected.delete(key);
        void vscode.window.setStatusBarMessage(
          "$(warning) one-markdown: Typst formula conversion could not be applied.",
          5_000
        );
      }
    } finally {
      this.#inFlight.delete(key);
      if (this.#expected.get(key)?.version !== version + 1) {
        this.#expected.delete(key);
      }
    }
  }

  #getSession(key: string): TypstInputSession {
    let session = this.#sessions.get(key);
    if (!session) {
      session = new TypstInputSession();
      this.#sessions.set(key, session);
    }
    return session;
  }
}

export function autoConvertEnabled(uri: vscode.Uri): boolean {
  const configuration = vscode.workspace.getConfiguration(undefined, uri);
  const setting = `${AUTO_CONVERT_NAMESPACE}.${AUTO_CONVERT_SETTING}`;
  const inspected = configuration.inspect<string>(setting);
  const explicit = inspected?.workspaceFolderValue ??
    inspected?.workspaceValue ??
    inspected?.globalValue;
  if (explicit !== undefined) {
    return explicit === "sourceEditor";
  }
  return configuration.get<string>(
    `${LEGACY_AUTO_CONVERT_NAMESPACE}.${AUTO_CONVERT_SETTING}`,
    configuration.get<string>(`mde.${AUTO_CONVERT_SETTING}`, "off")
  ) === "sourceEditor";
}

export function isCandidateAtActiveSourceCursor(
  document: vscode.TextDocument,
  candidate: CompletedTypstInput
): boolean {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (
    !(input instanceof vscode.TabInputText) ||
    input.uri.toString() !== document.uri.toString()
  ) {
    return false;
  }
  const editor = vscode.window.activeTextEditor;
  const selection = editor?.selections[0];
  return Boolean(
    editor &&
    editor.document.uri.toString() === document.uri.toString() &&
    editor.selections.length === 1 &&
    selection &&
    selection.isEmpty &&
    document.offsetAt(selection.active) === candidate.end
  );
}

function currentDocument(
  uri: vscode.Uri
): vscode.TextDocument | undefined {
  return vscode.workspace.textDocuments.find(document =>
    document.uri.toString() === uri.toString()
  );
}

function candidateRange(
  document: vscode.TextDocument,
  candidate: CompletedTypstInput
): vscode.Range {
  return new vscode.Range(
    document.positionAt(candidate.start),
    document.positionAt(candidate.end)
  );
}
