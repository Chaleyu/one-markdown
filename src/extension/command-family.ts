import * as vscode from "vscode";
import type { Action } from "../integration/action-groups";
import { activeSourceEditor } from "./table-editing-service";

type Operation = [label: string, run: (argument?: unknown) => unknown];

// A mode is also the final segment of its legacy command ID. Both entry points
// dispatch through the same allowlist, without a second VS Code command call.
export function registerFamily(
  context: vscode.ExtensionContext,
  aliases: Map<string, string>,
  id: string,
  operations: Record<string, Operation>
) {
  const prefix = id.slice(0, id.lastIndexOf(".") + 1);
  const modes = new Map(Object.entries(operations));
  const run = (mode: string, argument?: unknown) => modes.get(mode)?.[1](argument);
  const command = vscode.commands.registerCommand(id, async (mode?: unknown, argument?: unknown) => {
    if (typeof mode === "string") return run(mode, argument);
    const editor = activeSourceEditor();
    if (!editor || (mode !== undefined && (!(mode instanceof vscode.Uri) ||
        mode.toString() !== editor.document.uri.toString()))) return;

    const { selections, document: { version } } = editor;
    const actions: Action[] = context.extension.packageJSON.contributes.commands;
    const title = actions.find(action => action.command === id)?.title;
    const choice = await vscode.window.showQuickPick(
      [...modes].map(([key, [label]]) => ({ key, label, description: key })),
      { title: typeof title === "string" ? title : title?.value, matchOnDescription: true }
    );
    if (!choice || activeSourceEditor() !== editor || editor.document.version !== version) return;
    const current = editor.selections;
    if (current.length !== selections.length || selections.some((selection, i) =>
      !selection.anchor.isEqual(current[i]!.anchor) || !selection.active.isEqual(current[i]!.active))) return;
    return run(choice.key);
  });
  const legacy = [...modes.keys()].map(mode => {
    const alias = prefix + mode;
    aliases.set(alias, id);
    return vscode.commands.registerCommand(alias, (argument?: unknown) => run(mode, argument));
  });
  return vscode.Disposable.from(command, ...legacy);
}
