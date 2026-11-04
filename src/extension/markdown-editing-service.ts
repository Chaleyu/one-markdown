import * as vscode from "vscode";

import {
  planMarkdownEditing,
  type MarkdownEditingOperation,
  type MarkdownEditingPlan,
  type MarkdownEditingPlanResult
} from "../document/markdown-editing";

export const MARKDOWN_EDITING_CONTEXT_KEY =
  "oneMarkdown.markdownEditingContext";

export type MarkdownEditingCommandId =
  | "mde.editing.toggleBold"
  | "mde.editing.toggleItalic"
  | "mde.editing.toggleStrikethrough"
  | "mde.editing.toggleCodeSpan"
  | "mde.editing.toggleCodeBlock"
  | "mde.editing.toggleHeadingUp"
  | "mde.editing.toggleHeadingDown"
  | "mde.editing.toggleLink"
  | "mde.editing.toggleTask";

export interface MarkdownEditingCommand {
  readonly id: MarkdownEditingCommandId;
  readonly title: string;
  readonly operation: MarkdownEditingOperation;
  readonly defaultKey?: {
    readonly key: string;
    readonly mac?: string;
    readonly when?: string;
  };
}

export const MARKDOWN_EDITING_COMMANDS: readonly MarkdownEditingCommand[] = [
  {
    id: "mde.editing.toggleBold",
    title: "Toggle Bold",
    operation: { kind: "inline", style: "bold" },
    defaultKey: { key: "ctrl+b", mac: "cmd+b" }
  },
  {
    id: "mde.editing.toggleItalic",
    title: "Toggle Italic",
    operation: { kind: "inline", style: "italic" },
    defaultKey: { key: "ctrl+i", mac: "cmd+i" }
  },
  {
    id: "mde.editing.toggleStrikethrough",
    title: "Toggle Strikethrough",
    operation: { kind: "inline", style: "strikethrough" },
    defaultKey: {
      key: "alt+s",
      when: "!isMac"
    }
  },
  {
    id: "mde.editing.toggleCodeSpan",
    title: "Toggle Inline Code",
    operation: { kind: "inline", style: "codeSpan" }
  },
  {
    id: "mde.editing.toggleCodeBlock",
    title: "Toggle Code Block",
    operation: { kind: "codeBlock" }
  },
  {
    id: "mde.editing.toggleHeadingUp",
    title: "Increase Heading Level",
    operation: { kind: "heading", direction: "up" },
    defaultKey: { key: "ctrl+shift+]", mac: "ctrl+shift+]" }
  },
  {
    id: "mde.editing.toggleHeadingDown",
    title: "Decrease Heading Level",
    operation: { kind: "heading", direction: "down" },
    defaultKey: { key: "ctrl+shift+[", mac: "ctrl+shift+[" }
  },
  {
    id: "mde.editing.toggleLink",
    title: "Toggle Inline Link",
    operation: { kind: "link" }
  },
  {
    id: "mde.editing.toggleTask",
    title: "Toggle Task List",
    operation: { kind: "task" },
    defaultKey: {
      key: "alt+c",
      when: "!isMac"
    }
  }
] as const;

export type MarkdownEditingRunResult =
  | {
      readonly status: "applied";
      readonly plan: MarkdownEditingPlan;
    }
  | {
      readonly status: "unchanged";
      readonly plan: MarkdownEditingPlan;
    }
  | {
      readonly status: "unavailable";
      readonly message: string;
    }
  | {
      readonly status: "rejected";
      readonly message: string;
    };

export interface MarkdownEditingService {
  execute(
    operation: MarkdownEditingOperation,
    editor?: vscode.TextEditor
  ): Promise<MarkdownEditingRunResult>;
}

export class DefaultMarkdownEditingService
implements MarkdownEditingService {
  async execute(
    operation: MarkdownEditingOperation,
    requestedEditor?: vscode.TextEditor
  ): Promise<MarkdownEditingRunResult> {
    const editor = requestedEditor ?? vscode.window.activeTextEditor;
    if (!editor) {
      return unavailable();
    }
    if (!isActiveSourceMarkdownEditor(editor)) {
      return unavailable();
    }

    const document = editor.document;
    const version = document.version;
    const result: MarkdownEditingPlanResult = planMarkdownEditing({
      source: document.getText(),
      selections: editor.selections.map(selection => ({
        anchor: document.offsetAt(selection.anchor),
        active: document.offsetAt(selection.active)
      })),
      operation
    });
    if (!result.ok) {
      return {
        status: "rejected",
        message: result.message
      };
    }
    if (!result.plan.changed) {
      return {
        status: "unchanged",
        plan: result.plan
      };
    }
    if (document.version !== version) {
      return {
        status: "rejected",
        message: "The Markdown document changed before the edit was applied."
      };
    }

    let applied = false;
    try {
      applied = await editor.edit(edit => {
        for (const item of result.plan.edits) {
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
        message: "VS Code declined the atomic Markdown edit."
      };
    }

    editor.selections = result.plan.selections.map(selection =>
      new vscode.Selection(
        document.positionAt(selection.anchor),
        document.positionAt(selection.active)
      )
    );
    return {
      status: "applied",
      plan: result.plan
    };
  }
}

export class MarkdownEditingHost implements vscode.Disposable {
  readonly #service: MarkdownEditingService;
  readonly #disposables: vscode.Disposable[];
  #contextUpdate = 0;

  constructor(
    service: MarkdownEditingService = new DefaultMarkdownEditingService()
  ) {
    this.#service = service;
    this.#disposables = [
      ...MARKDOWN_EDITING_COMMANDS.map(command =>
        vscode.commands.registerCommand(
          command.id,
          () => this.#execute(command.operation)
        )
      ),
      vscode.window.onDidChangeActiveTextEditor(() => {
        void this.updateContext();
      }),
      vscode.extensions.onDidChange(() => {
        void this.updateContext();
      })
    ];
    void this.updateContext();
  }

  async #execute(
    operation: MarkdownEditingOperation
  ): Promise<MarkdownEditingRunResult> {
    const result = await this.#service.execute(operation);
    if (result.status === "unavailable" || result.status === "rejected") {
      void vscode.window.showWarningMessage(
        `one-markdown: ${result.message}`
      );
    }
    return result;
  }

  async updateContext(): Promise<void> {
    const generation = ++this.#contextUpdate;
    const editor = vscode.window.activeTextEditor;
    const available = Boolean(
      editor &&
      isActiveSourceMarkdownEditor(editor) &&
      !vscode.extensions.getExtension("yzhang.markdown-all-in-one")
    );
    if (generation === this.#contextUpdate) {
      await vscode.commands.executeCommand(
        "setContext",
        MARKDOWN_EDITING_CONTEXT_KEY,
        available
      );
    }
  }

  dispose(): void {
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
    void vscode.commands.executeCommand(
      "setContext",
      MARKDOWN_EDITING_CONTEXT_KEY,
      false
    );
  }
}

export function createMarkdownEditingService(): MarkdownEditingService {
  return new DefaultMarkdownEditingService();
}

export function isActiveSourceMarkdownEditor(
  editor: vscode.TextEditor
): boolean {
  if (editor.document.languageId !== "markdown") {
    return false;
  }
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof vscode.TabInputText &&
    input.uri.toString() === editor.document.uri.toString();
}

function unavailable(): MarkdownEditingRunResult {
  return {
    status: "unavailable",
    message:
      "one-markdown editing commands require the active source Markdown TextEditor."
  };
}
