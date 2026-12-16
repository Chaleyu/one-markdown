import * as vscode from "vscode";
import type { Action } from "../integration/action-groups";
import { activeSourceEditor } from "./table-editing-service";

type Operation = [label: string, run: (argument?: unknown) => unknown];

export function registerFamily(
  context: vscode.ExtensionContext,
  id: string,
  operations: Record<string, Operation>
) {
  const run = (mode: string, argument?: unknown) =>
    Object.hasOwn(operations, mode) ? operations[mode]![1](argument) : undefined;
  return vscode.commands.registerCommand(id, async (mode?: unknown, argument?: unknown) => {
    if (typeof mode === "string") return run(mode, argument);
    const editor = activeSourceEditor();
    if (!editor || (mode !== undefined && (!(mode instanceof vscode.Uri) ||
        mode.toString() !== editor.document.uri.toString()))) return;

    const { selections, document: { version } } = editor;
    const actions: Action[] = context.extension.packageJSON.contributes.commands;
    const title = actions.find(action => action.command === id)?.title;
    const choice = await vscode.window.showQuickPick(
      Object.entries(operations).map(([key, [label]]) => ({ key, label, description: key })),
      { title: typeof title === "string" ? title : title?.value, matchOnDescription: true }
    );
    if (!choice || activeSourceEditor() !== editor || editor.document.version !== version) return;
    const current = editor.selections;
    if (current.length !== selections.length || selections.some((selection, i) =>
      !selection.anchor.isEqual(current[i]!.anchor) || !selection.active.isEqual(current[i]!.active))) return;
    return run(choice.key);
  });
}
