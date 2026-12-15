import * as vscode from "vscode";

import {
  isLineInCodeContext,
  lineNumberAt,
  parseListMarker,
  planListEnter,
  planListIndent,
  planOrderedListRenumber
} from "../document/list-editing";

const ALL_IN_ONE_EXTENSION_ID = "yzhang.markdown-all-in-one";
const LIST_CONTEXT_KEY = "oneMarkdown.listEditingContext";

export class ListEditingHost implements vscode.Disposable {
  readonly #disposables: vscode.Disposable[];
  #disposed = false;
  #contextUpdate = 0;
  #contextRefresh: ReturnType<typeof setTimeout> | undefined;
  #currentContext: boolean | undefined;
  readonly #contextResolver = new ListEditingContextResolver();

  constructor() {
    this.#disposables = [
      vscode.commands.registerCommand(
        "mde.list.onEnter",
        () => this.#enter()
      ),
      vscode.commands.registerCommand(
        "mde.list.onTab",
        () => this.#tab("indent")
      ),
      vscode.commands.registerCommand(
        "mde.list.onShiftTab",
        () => this.#tab("outdent")
      ),
      vscode.window.onDidChangeActiveTextEditor(() => {
        void this.updateContext();
      }),
      vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => {
        if (textEditor === vscode.window.activeTextEditor && textEditor.document.languageId === "markdown") {
          void this.updateContext();
        }
      }),
      vscode.workspace.onDidChangeTextDocument(event => {
        if (event.contentChanges.length && event.document.languageId === "markdown" &&
            event.document === vscode.window.activeTextEditor?.document) {
          void this.updateContext(event);
        }
      }),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration("oneMarkdown.listEditing")) {
          void this.updateContext();
        }
      }),
      vscode.extensions.onDidChange(() => {
        void this.updateContext();
      })
    ];
    void this.updateContext();
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    if (this.#contextRefresh !== undefined) {
      clearTimeout(this.#contextRefresh);
      this.#contextRefresh = undefined;
    }
    this.#contextResolver.reset();
    this.#currentContext = false;
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
    void vscode.commands.executeCommand("setContext", LIST_CONTEXT_KEY, false);
  }

  async updateContext(
    change?: vscode.TextDocumentChangeEvent,
    force = false
  ): Promise<void> {
    const generation = ++this.#contextUpdate;
    const editor = vscode.window.activeTextEditor;
    const available = Boolean(
      editor &&
      isActiveSourceMarkdownEditor(editor) &&
      !extensionInstalled(ALL_IN_ONE_EXTENSION_ID) &&
      listEditingEnabled(editor.document.uri)
    );
    if (!available || !editor) {
      this.#contextResolver.reset();
      await this.#applyContext(generation, false);
      return;
    }

    const resolution = this.#contextResolver.resolve(
      editor,
      change,
      force
    );
    await this.#applyContext(generation, resolution.enabled);
    if (resolution.scheduleRefresh) {
      this.#scheduleRefresh();
    }
  }

  #scheduleRefresh(): void {
    if (this.#contextRefresh !== undefined) {
      clearTimeout(this.#contextRefresh);
    }
    this.#contextRefresh = setTimeout(() => {
      this.#contextRefresh = undefined;
      if (!this.#disposed) {
        void this.updateContext(undefined, true);
      }
    }, 120);
  }

  async #applyContext(
    generation: number,
    enabled: boolean
  ): Promise<void> {
    if (
      generation !== this.#contextUpdate ||
      enabled === this.#currentContext
    ) {
      return;
    }
    await vscode.commands.executeCommand(
      "setContext",
      LIST_CONTEXT_KEY,
      enabled
    );
    this.#currentContext = enabled;
  }

  async #enter(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !isEditableListContext(editor)) {
      await defaultEnter();
      return;
    }
    if (
      editor.selections.length !== 1 ||
      !editor.selection.isEmpty
    ) {
      await defaultEnter();
      return;
    }
    const document = editor.document;
    const cursor = document.offsetAt(editor.selection.active);
    const sourceLine = lineNumberAt(
      document.getText(),
      cursor
    );
    const indentUnit = resolveIndentUnit(editor, sourceLine);
    const lineEnding = document.eol === vscode.EndOfLine.CRLF
      ? "\r\n"
      : "\n";
    const plan = planListEnter(
      document.getText(),
      cursor,
      indentUnit,
      lineEnding
    );
    if (!plan) {
      await defaultEnter();
      return;
    }
    const applied = await editor.edit(edit => {
      edit.replace(
        new vscode.Range(
          document.positionAt(plan.start),
          document.positionAt(plan.end)
        ),
        plan.newText
      );
    }, {
      undoStopBefore: true,
      undoStopAfter: false
    });
    if (!applied) {
      return;
    }
    const position = document.positionAt(plan.cursorOffset);
    editor.selection = new vscode.Selection(position, position);
    const markerLine = plan.kind === "end" && plan.newText === ""
      ? Math.max(0, sourceLine - 1)
      : lineNumberAt(document.getText(), plan.cursorOffset);
    await fixOrderedMarkers(editor, markerLine);
  }

  async #tab(direction: "indent" | "outdent"): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !isEditableListContext(editor)) {
      await defaultTab(direction);
      return;
    }
    const document = editor.document;
    const text = document.getText();
    const primaryLine = editor.selection.active.line;
    const selected = new Set<number>();
    for (const selection of editor.selections) {
      const endLine = selection.end.character === 0 &&
        selection.end.line > selection.start.line
        ? selection.end.line - 1
        : selection.end.line;
      for (
        let line = selection.start.line;
        line <= endLine;
        line += 1
      ) {
        selected.add(line);
      }
    }
    const edits = planListIndent(
      text,
      primaryLine,
      [...selected],
      direction,
      resolveIndentUnit(editor, primaryLine)
    );
    if (!edits) {
      await defaultTab(direction);
      return;
    }
    const applied = await editor.edit(edit => {
      for (const item of edits) {
        edit.replace(
          new vscode.Range(
            item.line,
            item.startCharacter,
            item.line,
            item.endCharacter
          ),
          item.newText
        );
      }
    }, {
      undoStopBefore: true,
      undoStopAfter: false
    });
    if (applied) {
      await fixOrderedMarkers(editor, primaryLine);
    }
  }
}

export interface ListEditingContextResolution {
  readonly enabled: boolean;
  readonly scheduleRefresh: boolean;
}

export class ListEditingContextResolver {
  #lastContext: ListContextSnapshot | undefined;

  resolve(
    editor: vscode.TextEditor,
    change?: vscode.TextDocumentChangeEvent,
    force = false
  ): ListEditingContextResolution {
    const lineNumber = safeActiveLine(editor);
    const lineText = editor.document.lineAt(lineNumber).text;
    const marker = parseListMarker(lineText);
    if (!marker) {
      this.reset();
      return { enabled: false, scheduleRefresh: false };
    }

    if (!force && this.#canReuse(editor, lineNumber, lineText)) {
      return {
        enabled: this.#lastContext!.enabled,
        scheduleRefresh: false
      };
    }

    if (!force && this.#canUseStickyBody(
      editor,
      lineNumber,
      lineText,
      marker,
      change
    )) {
      this.#lastContext = snapshotFor(
        editor,
        lineNumber,
        lineText,
        marker.markerEnd,
        true
      );
      return { enabled: true, scheduleRefresh: true };
    }

    const inCode = isLineInCodeContext(
      editor.document.getText(),
      lineNumber
    );
    this.#lastContext = snapshotFor(
      editor,
      lineNumber,
      lineText,
      marker.markerEnd,
      !inCode
    );
    return { enabled: !inCode, scheduleRefresh: false };
  }

  reset(): void {
    this.#lastContext = undefined;
  }

  #canReuse(
    editor: vscode.TextEditor,
    lineNumber: number,
    lineText: string
  ): boolean {
    const previous = this.#lastContext;
    return Boolean(
      previous &&
      previous.uri === editor.document.uri.toString() &&
      previous.version === editor.document.version &&
      previous.line === lineNumber &&
      previous.lineText === lineText
    );
  }

  #canUseStickyBody(
    editor: vscode.TextEditor,
    lineNumber: number,
    lineText: string,
    marker: ReturnType<typeof parseListMarker>,
    change: vscode.TextDocumentChangeEvent | undefined
  ): boolean {
    const previous = this.#lastContext;
    if (
      !previous?.enabled ||
      !change ||
      change.document !== editor.document ||
      change.contentChanges.length !== 1 ||
      previous.uri !== editor.document.uri.toString() ||
      previous.line !== lineNumber ||
      !marker ||
      !lineText.startsWith(previous.markerPrefix) ||
      editor.selection.active.character < previous.markerPrefix.length
    ) {
      return false;
    }
    const edit = change.contentChanges[0]!;
    return edit.range.start.line === lineNumber &&
      edit.range.end.line === lineNumber &&
      edit.range.start.character >= previous.markerPrefix.length &&
      edit.range.end.character >= previous.markerPrefix.length &&
      edit.rangeLength <= 1 &&
      edit.text.length <= 1;
  }
}

export async function fixOrderedMarkers(
  editor: vscode.TextEditor,
  anchorLine: number
): Promise<void> {
  const edits = planOrderedListRenumber(
    editor.document.getText(),
    anchorLine
  );
  if (!edits.length) {
    return;
  }
  await editor.edit(edit => {
    for (const item of edits) {
      edit.replace(
        new vscode.Range(
          item.line,
          item.startCharacter,
          item.line,
          item.endCharacter
        ),
        item.newText
      );
    }
  }, {
    undoStopBefore: false,
    undoStopAfter: true
  });
}

function safeActiveLine(editor: vscode.TextEditor): number {
  const document = editor.document;
  const line = editor.selection.active.line;
  return Math.max(0, Math.min(line, Math.max(0, document.lineCount - 1)));
}

export function isActiveSourceMarkdownEditor(
  editor: vscode.TextEditor
): boolean {
  if (
    editor.document.languageId !== "markdown"
  ) {
    return false;
  }
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof vscode.TabInputText &&
    input.uri.toString() === editor.document.uri.toString();
}

export function isListAtPrimarySelection(
  editor: vscode.TextEditor
): boolean {
  const line = safeActiveLine(editor);
  const lineText = editor.document.lineAt(line).text;
  if (!parseListMarker(lineText)) {
    return false;
  }
  return !isLineInCodeContext(editor.document.getText(), line);
}

interface ListContextSnapshot {
  readonly uri: string;
  readonly version: number;
  readonly line: number;
  readonly lineText: string;
  readonly markerPrefix: string;
  readonly enabled: boolean;
}

function snapshotFor(
  editor: vscode.TextEditor,
  line: number,
  lineText: string,
  markerEnd: number,
  enabled: boolean
): ListContextSnapshot {
  return {
    uri: editor.document.uri.toString(),
    version: editor.document.version,
    line,
    lineText,
    markerPrefix: lineText.slice(0, markerEnd),
    enabled
  };
}

function isEditableListContext(editor: vscode.TextEditor): boolean {
  return isActiveSourceMarkdownEditor(editor) &&
    !extensionInstalled(ALL_IN_ONE_EXTENSION_ID) &&
    listEditingEnabled(editor.document.uri) &&
    isListAtPrimarySelection(editor);
}

function extensionInstalled(id: string): boolean {
  return Boolean(vscode.extensions.getExtension(id));
}

function listEditingEnabled(uri: vscode.Uri): boolean {
  const configuration = vscode.workspace.getConfiguration(
    "oneMarkdown",
    uri
  );
  return configuration.get<boolean>("listEditing.enabled", true);
}

function resolveIndentUnit(
  editor: vscode.TextEditor,
  lineNumber: number
): string {
  const document = editor.document;
  const safeLine = Math.max(
    0,
    Math.min(lineNumber, Math.max(0, document.lineCount - 1))
  );
  const configuration = vscode.workspace.getConfiguration(
    "oneMarkdown",
    document.uri
  );
  const mode = configuration.get<string>(
    "listEditing.indentation",
    "adaptive"
  );
  const tabSize = typeof editor.options.tabSize === "number"
    ? editor.options.tabSize
    : 4;
  const insertSpaces = typeof editor.options.insertSpaces === "boolean"
    ? editor.options.insertSpaces
    : true;
  if (mode === "inherit") {
    return insertSpaces ? " ".repeat(tabSize) : "\t";
  }
  const marker = parseListMarker(document.lineAt(safeLine).text);
  if (!marker) {
    return insertSpaces ? " ".repeat(tabSize) : "\t";
  }
  return " ".repeat(Math.max(2, marker.marker.length + marker.spacing.length));
}

async function defaultEnter(): Promise<void> {
  await vscode.commands.executeCommand("type", {
    source: "keyboard",
    text: "\n"
  });
}

async function defaultTab(direction: "indent" | "outdent"): Promise<void> {
  await vscode.commands.executeCommand(
    direction === "indent"
      ? "tab"
      : "editor.action.outdentLines"
  );
}
