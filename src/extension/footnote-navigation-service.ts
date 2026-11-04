import * as vscode from "vscode";

import {
  findFootnoteAt,
  findFootnoteDefinition,
  findFootnoteReferences,
  inspectFootnoteProblems,
  inspectFootnotes,
  planFootnoteRename,
  type FootnoteOccurrence,
  type FootnoteProblem,
  type FootnoteRenamePlanResult
} from "../document/footnote-navigation";
import {
  isActiveSourceMarkdownEditor
} from "./markdown-editing-service";

export const FOOTNOTE_NAVIGATION_COMMANDS = [
  {
    id: "mde.footnote.check",
    title: "Check Footnote Definitions"
  },
  {
    id: "mde.footnote.rename",
    title: "Rename Footnote"
  }
] as const;

export type FootnoteNavigationCommandId =
  typeof FOOTNOTE_NAVIGATION_COMMANDS[number]["id"];

export interface FootnoteNavigationService {
  definitionAt(
    document: vscode.TextDocument,
    position: vscode.Position
  ): vscode.Location | undefined;

  referencesAt(
    document: vscode.TextDocument,
    position: vscode.Position,
    includeDeclaration: boolean
  ): readonly vscode.Location[];

  check(document: vscode.TextDocument): readonly FootnoteProblem[];

  planRename(
    document: vscode.TextDocument,
    position: vscode.Position,
    newLabel: string
  ): FootnoteRenamePlanResult;

  renameActive(newLabel?: string): Promise<FootnoteRenameResult>;
}

export type FootnoteRenameResult =
  | {
      readonly status: "applied" | "unchanged";
      readonly label: string;
      readonly newLabel: string;
    }
  | {
      readonly status: "cancelled";
    }
  | {
      readonly status: "unavailable" | "rejected";
      readonly message: string;
    };

export class DefaultFootnoteNavigationService
implements FootnoteNavigationService {
  definitionAt(
    document: vscode.TextDocument,
    position: vscode.Position
  ): vscode.Location | undefined {
    const index = inspectFootnotes(document.getText());
    const occurrence = findFootnoteAt(index, document.offsetAt(position));
    if (!occurrence || occurrence.kind !== "reference") {
      return undefined;
    }
    const definition = findFootnoteDefinition(index, occurrence.label);
    return definition
      ? locationFor(document, definition)
      : undefined;
  }

  referencesAt(
    document: vscode.TextDocument,
    position: vscode.Position,
    includeDeclaration: boolean
  ): readonly vscode.Location[] {
    const index = inspectFootnotes(document.getText());
    const occurrence = findFootnoteAt(index, document.offsetAt(position));
    if (!occurrence) {
      return [];
    }
    const references = findFootnoteReferences(index, occurrence.label);
    const definitions = includeDeclaration
      ? [findFootnoteDefinition(index, occurrence.label)].filter(
          (definition): definition is FootnoteOccurrence =>
            definition !== undefined
        )
      : [];
    return [...definitions, ...references].map(item =>
      locationFor(document, item)
    );
  }

  check(document: vscode.TextDocument): readonly FootnoteProblem[] {
    return inspectFootnoteProblems(document.getText());
  }

  planRename(
    document: vscode.TextDocument,
    position: vscode.Position,
    newLabel: string
  ): FootnoteRenamePlanResult {
    return planFootnoteRename(
      document.getText(),
      document.offsetAt(position),
      newLabel
    );
  }

  async renameActive(newLabel?: string): Promise<FootnoteRenameResult> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !isActiveSourceMarkdownEditor(editor)) {
      return {
        status: "unavailable",
        message:
          "Footnote rename requires the active source Markdown TextEditor."
      };
    }
    const document = editor.document;
    const source = document.getText();
    const version = document.version;
    const capturedSelections = editor.selections.map(selection => ({
      anchor: document.offsetAt(selection.anchor),
      active: document.offsetAt(selection.active)
    }));
    const cursor = capturedSelections[0]?.active;
    if (cursor === undefined) {
      return {
        status: "unavailable",
        message: "Place the cursor inside a footnote label."
      };
    }
    const initialIndex = inspectFootnotes(source);
    const initial = findFootnoteAt(initialIndex, cursor);
    if (!initial) {
      return {
        status: "rejected",
        message:
          "Place the cursor inside a footnote reference or definition label."
      };
    }
    const requested = newLabel ?? await vscode.window.showInputBox({
      title: "Rename Footnote",
      prompt: "Enter a new footnote label.",
      value: initial.label
    });
    if (requested === undefined) {
      return { status: "cancelled" };
    }
    if (
      vscode.window.activeTextEditor !== editor ||
      document.version !== version ||
      !selectionsMatch(editor, capturedSelections, document)
    ) {
      return {
        status: "rejected",
        message:
          "The Markdown document version or source Editor selection changed while entering the new label."
      };
    }

    const plan = planFootnoteRename(source, cursor, requested);
    if (!plan.ok) {
      return {
        status: "rejected",
        message: plan.message
      };
    }
    if (!plan.changed) {
      return {
        status: "unchanged",
        label: plan.label,
        newLabel: plan.newLabel
      };
    }

    let applied = false;
    try {
      applied = await editor.edit(edit => {
        for (const item of plan.edits) {
          edit.replace(
            new vscode.Range(
              document.positionAt(item.start),
              document.positionAt(item.end)
            ),
            item.newText
          );
        }
      }, {
        undoStopBefore: true,
        undoStopAfter: true
      });
    } catch (error) {
      return {
        status: "rejected",
        message: error instanceof Error ? error.message : String(error)
      };
    }
    if (!applied) {
      return {
        status: "rejected",
        message: "VS Code declined the footnote rename edit."
      };
    }

    editor.selections = capturedSelections.map(selection =>
      new vscode.Selection(
        document.positionAt(
          projectOffset(selection.anchor, plan.edits)
        ),
        document.positionAt(
          projectOffset(selection.active, plan.edits)
        )
      )
    );
    return {
      status: "applied",
      label: plan.label,
      newLabel: plan.newLabel
    };
  }
}

export class FootnoteDefinitionProvider
implements vscode.DefinitionProvider {
  readonly #service: FootnoteNavigationService;

  constructor(service: FootnoteNavigationService) {
    this.#service = service;
  }

  provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.Definition> {
    if (token.isCancellationRequested || !isCurrentSourceDocument(document)) {
      return undefined;
    }
    return this.#service.definitionAt(document, position);
  }
}

export class FootnoteReferenceProvider
implements vscode.ReferenceProvider {
  readonly #service: FootnoteNavigationService;

  constructor(service: FootnoteNavigationService) {
    this.#service = service;
  }

  provideReferences(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.ReferenceContext,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.Location[]> {
    if (token.isCancellationRequested || !isCurrentSourceDocument(document)) {
      return undefined;
    }
    return [...this.#service.referencesAt(
      document,
      position,
      context.includeDeclaration
    )];
  }
}

export class FootnoteRenameProvider implements vscode.RenameProvider {
  readonly #service: FootnoteNavigationService;

  constructor(service: FootnoteNavigationService) {
    this.#service = service;
  }

  prepareRename(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<
    vscode.Range | { readonly range: vscode.Range; readonly placeholder: string }
  > {
    if (token.isCancellationRequested || !isCurrentSourceDocument(document)) {
      return undefined;
    }
    const index = inspectFootnotes(document.getText());
    const occurrence = findFootnoteAt(index, document.offsetAt(position));
    if (!occurrence) {
      return undefined;
    }
    const definitions = index.definitions.filter(definition =>
      definition.label === occurrence.label
    );
    if (definitions.length > 1) {
      throw new Error(
        `Cannot rename footnote "${occurrence.label}" because the label has multiple definitions.`
      );
    }
    return {
      range: new vscode.Range(
        document.positionAt(occurrence.labelStart),
        document.positionAt(occurrence.labelEnd)
      ),
      placeholder: occurrence.label
    };
  }

  provideRenameEdits(
    document: vscode.TextDocument,
    position: vscode.Position,
    newName: string,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.WorkspaceEdit> {
    if (token.isCancellationRequested || !isCurrentSourceDocument(document)) {
      return undefined;
    }
    const plan = this.#service.planRename(document, position, newName);
    if (!plan.ok) {
      throw new Error(plan.message);
    }
    if (!plan.changed) {
      return undefined;
    }
    const edit = new vscode.WorkspaceEdit();
    for (const item of plan.edits) {
      edit.replace(
        document.uri,
        new vscode.Range(
          document.positionAt(item.start),
          document.positionAt(item.end)
        ),
        item.newText
      );
    }
    return edit;
  }
}

export class FootnoteNavigationHost implements vscode.Disposable {
  readonly #service: FootnoteNavigationService;
  readonly #disposables: vscode.Disposable[];

  constructor(
    service: FootnoteNavigationService =
      new DefaultFootnoteNavigationService()
  ) {
    this.#service = service;
    this.#disposables = [
      vscode.languages.registerDefinitionProvider(
        { language: "markdown" },
        new FootnoteDefinitionProvider(service)
      ),
      vscode.languages.registerReferenceProvider(
        { language: "markdown" },
        new FootnoteReferenceProvider(service)
      ),
      vscode.languages.registerRenameProvider(
        { language: "markdown" },
        new FootnoteRenameProvider(service)
      ),
      vscode.commands.registerCommand(
        "mde.footnote.check",
        () => this.#check()
      ),
      vscode.commands.registerCommand(
        "mde.footnote.rename",
        () => this.#rename()
      )
    ];
  }

  async #rename(): Promise<FootnoteRenameResult> {
    const result = await this.#service.renameActive();
    if (result.status === "unavailable" || result.status === "rejected") {
      void vscode.window.showWarningMessage(
        `one-markdown: ${result.message}`
      );
    }
    return result;
  }

  dispose(): void {
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
  }

  async #check(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !isActiveSourceMarkdownEditor(editor)) {
      void vscode.window.showWarningMessage(
        "one-markdown: footnote checks require the active source Markdown TextEditor."
      );
      return;
    }
    const problems = this.#service.check(editor.document);
    if (!problems.length) {
      void vscode.window.showInformationMessage(
        "one-markdown: all footnote references have one unambiguous definition."
      );
      return;
    }
    const selection = await vscode.window.showQuickPick(
      problems.map(problem => ({
        label: `${problem.kind === "missing-definition" ? "Missing" : "Duplicate"}: ${problem.label}`,
        description: `line ${(problem.occurrences[0]?.line ?? 0) + 1}`,
        problem
      })),
      {
        title: "Footnote problems",
        placeHolder: "Select a problem to reveal its location."
      }
    );
    const occurrence = selection?.problem.occurrences[0];
    if (!occurrence) {
      return;
    }
    const range = new vscode.Range(
      editor.document.positionAt(occurrence.start),
      editor.document.positionAt(occurrence.end)
    );
    editor.selection = new vscode.Selection(range.start, range.end);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }
}

export function createFootnoteNavigationService(): FootnoteNavigationService {
  return new DefaultFootnoteNavigationService();
}

function locationFor(
  document: vscode.TextDocument,
  occurrence: FootnoteOccurrence
): vscode.Location {
  return new vscode.Location(
    document.uri,
    new vscode.Range(
      document.positionAt(occurrence.start),
      document.positionAt(occurrence.end)
    )
  );
}

function isCurrentSourceDocument(document: vscode.TextDocument): boolean {
  const editor = vscode.window.activeTextEditor;
  return Boolean(
    editor &&
    editor.document.uri.toString() === document.uri.toString() &&
    isActiveSourceMarkdownEditor(editor)
  );
}

function selectionsMatch(
  editor: vscode.TextEditor,
  expected: readonly { readonly anchor: number; readonly active: number }[],
  document: vscode.TextDocument
): boolean {
  return editor.selections.length === expected.length &&
    editor.selections.every((selection, index) =>
      expected[index]?.anchor === document.offsetAt(selection.anchor) &&
      expected[index]?.active === document.offsetAt(selection.active)
    );
}

function projectOffset(
  offset: number,
  edits: readonly {
    readonly start: number;
    readonly end: number;
    readonly newText: string;
  }[]
): number {
  let delta = 0;
  for (const edit of edits) {
    if (offset < edit.start) {
      break;
    }
    if (offset === edit.start) {
      return edit.start + delta;
    }
    if (offset < edit.end) {
      return edit.start +
        delta +
        Math.min(offset - edit.start, edit.newText.length);
    }
    if (offset === edit.end) {
      return edit.start + delta + edit.newText.length;
    }
    delta += edit.newText.length - (edit.end - edit.start);
  }
  return Math.max(0, offset + delta);
}
