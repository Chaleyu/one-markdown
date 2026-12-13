import * as vscode from "vscode";

import {
  editSourceTable,
  type SourceTableEditResult
} from "./table-editing-service";
import {
  TableEditingContextCache,
  type TableEditingContext,
  type TableEditOperation
} from "../document/table-editing";

export const TABLE_EDITING_CONTEXT_KEY =
  "oneMarkdown.tableEditingContext";
export const TABLE_CAN_DELETE_ROW_KEY =
  "oneMarkdown.tableCanDeleteRow";
export const TABLE_CAN_DELETE_COLUMN_KEY =
  "oneMarkdown.tableCanDeleteColumn";

export interface TableEditingCommand {
  readonly id: string;
  readonly operation: TableEditOperation;
}

export const TABLE_EDITING_COMMANDS: readonly TableEditingCommand[] = [
  {
    id: "mde.table.insertRowBefore",
    operation: { kind: "insert-row", side: "before" }
  },
  {
    id: "mde.table.insertRowAfter",
    operation: { kind: "insert-row", side: "after" }
  },
  {
    id: "mde.table.deleteRow",
    operation: { kind: "delete-row" }
  },
  {
    id: "mde.table.insertColumnBefore",
    operation: { kind: "insert-column", side: "before" }
  },
  {
    id: "mde.table.insertColumnAfter",
    operation: { kind: "insert-column", side: "after" }
  },
  {
    id: "mde.table.deleteColumn",
    operation: { kind: "delete-column" }
  },
  {
    id: "mde.table.alignLeft",
    operation: { kind: "align-column", alignment: "left" }
  },
  {
    id: "mde.table.alignCenter",
    operation: { kind: "align-column", alignment: "center" }
  },
  {
    id: "mde.table.alignRight",
    operation: { kind: "align-column", alignment: "right" }
  },
  {
    id: "mde.table.sortAscending",
    operation: { kind: "sort", direction: "ascending" }
  },
  {
    id: "mde.table.sortDescending",
    operation: { kind: "sort", direction: "descending" }
  }
] as const;

type ContextProvider = () => TableEditingContext | undefined;
type OperationRunner = (
  operation: TableEditOperation,
  argument?: unknown
) => Promise<SourceTableEditResult>;

export class TableEditingHost implements vscode.Disposable {
  readonly #disposables: vscode.Disposable[];
  readonly #contextProvider: ContextProvider;
  readonly #runOperation: OperationRunner;
  readonly #contextValues = new Map<string, boolean>();
  readonly #contextCache = new TableEditingContextCache(2);
  #refreshGeneration = 0;
  #refreshTimer: ReturnType<typeof setTimeout> | undefined;
  #disposed = false;

  constructor(
    contextProvider?: ContextProvider,
    runOperation: OperationRunner = editSourceTable
  ) {
    this.#contextProvider =
      contextProvider ?? (() => this.#getCachedTableContext());
    this.#runOperation = runOperation;
    this.#disposables = [
      ...TABLE_EDITING_COMMANDS.map(command =>
        vscode.commands.registerCommand(
          command.id,
          (argument?: unknown) =>
            this.#runOperation(command.operation, argument)
        )
      ),
      vscode.window.onDidChangeActiveTextEditor(() => {
        void this.refresh();
      }),
      vscode.window.onDidChangeTextEditorSelection(() => {
        this.#scheduleRefresh();
      }),
      vscode.workspace.onDidChangeTextDocument(event => {
        if (event.contentChanges.length === 0) {
          return;
        }
        const key = event.document.uri.toString();
        const change = event.contentChanges[0];
        const applied =
          event.contentChanges.length === 1 &&
          change !== undefined &&
          this.#contextCache.applyChange(
            key,
            event.document.version,
            {
              startLine: change.range.start.line,
              endLine: change.range.end.line,
              rangeLength: change.rangeLength,
              text: change.text
            },
            () => event.document.getText()
          );
        if (!applied) {
          this.#contextCache.delete(key);
        }
        if (event.document === vscode.window.activeTextEditor?.document) {
          this.#scheduleRefresh();
        }
      }),
      vscode.workspace.onDidCloseTextDocument(document => {
        this.#contextCache.delete(document.uri.toString());
        if (document === vscode.window.activeTextEditor?.document) {
          void this.refresh();
        }
      })
    ];
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const generation = ++this.#refreshGeneration;
    const context = activeSourceLineMayContainTable()
      ? this.#contextProvider()
      : undefined;
    const values = new Map<string, boolean>([
      [TABLE_EDITING_CONTEXT_KEY, Boolean(context)],
      [TABLE_CAN_DELETE_ROW_KEY, context?.canDeleteRow === true],
      [TABLE_CAN_DELETE_COLUMN_KEY, context?.canDeleteColumn === true]
    ]);
    for (const [key, enabled] of values) {
      if (
        generation !== this.#refreshGeneration ||
        this.#contextValues.get(key) === enabled
      ) {
        continue;
      }
      await vscode.commands.executeCommand("setContext", key, enabled);
      this.#contextValues.set(key, enabled);
    }
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    this.#refreshGeneration++;
    this.#contextCache.clear();
    if (this.#refreshTimer !== undefined) {
      clearTimeout(this.#refreshTimer);
      this.#refreshTimer = undefined;
    }
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
    for (const key of [
      TABLE_EDITING_CONTEXT_KEY,
      TABLE_CAN_DELETE_ROW_KEY,
      TABLE_CAN_DELETE_COLUMN_KEY
    ]) {
      void vscode.commands.executeCommand("setContext", key, false);
    }
  }

  #scheduleRefresh(): void {
    if (this.#refreshTimer !== undefined) {
      clearTimeout(this.#refreshTimer);
    }
    this.#refreshTimer = setTimeout(() => {
      this.#refreshTimer = undefined;
      if (!this.#disposed) {
        void this.refresh();
      }
    }, 50);
  }

  #getCachedTableContext(): TableEditingContext | undefined {
    const editor = activeSourceEditor();
    if (!editor || editor.selections.length !== 1) {
      return undefined;
    }
    const document = editor.document;
    return this.#contextCache.getContext(
      document.uri.toString(),
      document.version,
      {
        start: document.offsetAt(editor.selection.start),
        end: document.offsetAt(editor.selection.end)
      },
      () => document.getText()
    );
  }
}

function activeSourceLineMayContainTable(): boolean {
  const editor = activeSourceEditor();
  if (!editor) {
    return false;
  }
  return editor.document.lineAt(
    editor.selection.active.line
  ).text.includes("|");
}

function activeSourceEditor(): vscode.TextEditor | undefined {
  const editor = vscode.window.activeTextEditor;
  if (
    !editor ||
    editor.document.isClosed ||
    editor.document.languageId !== "markdown"
  ) {
    return undefined;
  }
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof vscode.TabInputText &&
    input.uri.toString() === editor.document.uri.toString()
    ? editor
    : undefined;
}
