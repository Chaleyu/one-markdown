import * as vscode from "vscode";

import {
  planTypstFormulaConversion,
  textStillMatches,
  type TypstFormulaSelection,
  type TypstMathConverter
} from "../integration/typst-formula-edit";
import type { ReplacementEdit } from "../document/text-lines";
import { getActiveDocumentUri } from "./tab-document";
import { applyDocumentEdits } from "./workspace-edit";

type CapturedSelection = TypstFormulaSelection;
type CapturedEditorSelection = Pick<
  TypstFormulaSelection,
  "start" | "end" | "originalSelectedText"
>;

export async function convertSelectedTypstFormula(
  argument: unknown,
  convert: TypstMathConverter
): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }
  const editor = sourceEditorFor(document);
  if (!editor) {
    showSourceEditorRequirement("Converting selected Typst formulas");
    return;
  }

  const captured = captureSelections(document, editor);
  if (!captured.ok) {
    void vscode.window.showWarningMessage(
      `one-markdown: ${captured.message}`
    );
    return;
  }
  const selections: CapturedSelection[] = captured.selections.map(
    selection => ({
      ...selection,
      conversionInput: selection.originalSelectedText
    })
  );
  await applyConversion(
    document,
    editor,
    selections,
    convert,
    "Typst formula"
  );
}

export async function pasteTypstAsLatex(
  argument: unknown,
  convert: TypstMathConverter
): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }
  const editor = sourceEditorFor(document);
  if (!editor) {
    showSourceEditorRequirement("Pasting a Typst formula");
    return;
  }

  const captured = captureSelections(document, editor, true);
  if (!captured.ok) {
    void vscode.window.showWarningMessage(
      `one-markdown: ${captured.message}`
    );
    return;
  }
  const documentVersion = document.version;
  const editorSnapshot = editor;

  const clipboard = await vscode.env.clipboard.readText();
  if (!clipboard.trim()) {
    void vscode.window.showWarningMessage(
      "one-markdown: the clipboard does not contain Typst formula source."
    );
    return;
  }

  if (
    document.version !== documentVersion ||
    sourceEditorFor(document) !== editorSnapshot ||
    !editorSelectionsStillMatch(document, editor, captured.selections)
  ) {
    void vscode.window.showWarningMessage(
      "one-markdown: the clipboard Typst formula was not pasted because the document version or source Editor selection changed while reading the clipboard."
    );
    return;
  }

  const selections: CapturedSelection[] = captured.selections.map(
    selection => ({
      ...selection,
      conversionInput: clipboard
    })
  );
  await applyConversion(
    document,
    editor,
    selections,
    convert,
    "Clipboard Typst formula",
    documentVersion
  );
}

async function applyConversion(
  document: vscode.TextDocument,
  editor: vscode.TextEditor,
  captured: readonly CapturedSelection[],
  convert: TypstMathConverter,
  label: string,
  expectedDocumentVersion = document.version
): Promise<void> {
  const formulas = captured;
  const planned = planTypstFormulaConversion(formulas, convert);
  if (!planned.ok) {
    void vscode.window.showWarningMessage(
      `one-markdown: ${label} was not changed. ${planned.message}`
    );
    return;
  }

  if (
    document.version !== expectedDocumentVersion ||
    !textStillMatches(document.getText(), formulas)
  ) {
    void vscode.window.showWarningMessage(
      `one-markdown: ${label} was not changed because the document changed during conversion.`
    );
    return;
  }

  const edits: ReplacementEdit[] = planned.plan.replacements.map(item => ({
    start: item.start,
    end: item.end,
    newText: item.newText
  }));
  const applied = await applyDocumentEdits(document, edits);
  if (!applied) {
    void vscode.window.showErrorMessage(
      `one-markdown: ${label} could not be written to the document.`
    );
    return;
  }

  editor.selections = planned.plan.cursorEnds.map(offset => {
    const position = document.positionAt(
      Math.min(Math.max(offset, 0), document.getText().length)
    );
    return new vscode.Selection(position, position);
  });
  void vscode.window.showInformationMessage(
    `one-markdown: converted ${edits.length} Typst formula${edits.length === 1 ? "" : "s"} to LaTeX. Undo restores the original Typst source in one step.`
  );
}

function captureSelections(
  document: vscode.TextDocument,
  editor: vscode.TextEditor,
  includeEmpty = false
):
  | { readonly ok: true; readonly selections: CapturedEditorSelection[] }
  | { readonly ok: false; readonly message: string } {
  const selections = includeEmpty
    ? editor.selections
    : editor.selections.filter(selection => !selection.isEmpty);
  if (!selections.length) {
    return {
      ok: false,
      message:
        includeEmpty
          ? "the source Editor does not have an insertion point."
          : "select the Typst formula source first."
    };
  }

  return {
    ok: true,
    selections: selections.map(original => {
      const start = document.offsetAt(original.start);
      const end = document.offsetAt(original.end);
      return {
        start,
        end,
        originalSelectedText: document.getText(
          new vscode.Range(original.start, original.end)
        )
      };
    })
  };
}

function editorSelectionsStillMatch(
  document: vscode.TextDocument,
  editor: vscode.TextEditor,
  expected: readonly CapturedEditorSelection[]
): boolean {
  if (editor.selections.length !== expected.length) {
    return false;
  }
  return editor.selections.every((selection, index) => {
    const item = expected[index];
    return item !== undefined &&
      document.offsetAt(selection.start) === item.start &&
      document.offsetAt(selection.end) === item.end;
  });
}

function sourceEditorFor(
  document: vscode.TextDocument
): vscode.TextEditor | undefined {
  const activeInput = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  const editor = vscode.window.activeTextEditor;
  if (
    !(activeInput instanceof vscode.TabInputText) ||
    activeInput.uri.toString() !== document.uri.toString() ||
    !editor ||
    editor.document.uri.toString() !== document.uri.toString()
  ) {
    return undefined;
  }
  return editor;
}

function showSourceEditorRequirement(action: string): void {
  void vscode.window.showWarningMessage(
    `one-markdown: ${action} requires a source Markdown Editor selection. VS Code 1.144 does not expose the native visual Editor's cursor or selection to extensions, so this command does not patch private Editor DOM.`
  );
}

async function resolveMarkdownDocument(
  argument: unknown
): Promise<vscode.TextDocument | undefined> {
  const uri = argument instanceof vscode.Uri
    ? argument
    : getActiveDocumentUri();
  if (!uri) {
    void vscode.window.showWarningMessage(
      "one-markdown: could not resolve a Markdown document from the active tab."
    );
    return undefined;
  }
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    if (document.languageId !== "markdown") {
      void vscode.window.showWarningMessage(
        "one-markdown: the active tab is not a Markdown document."
      );
      return undefined;
    }
    return document;
  } catch (error) {
    void vscode.window.showErrorMessage(
      `one-markdown: could not open the active document. ${error instanceof Error ? error.message : String(error)}`
    );
    return undefined;
  }
}
