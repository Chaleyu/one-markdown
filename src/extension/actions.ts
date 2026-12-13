import * as vscode from "vscode";
import { activeSourceEditor } from "./table-editing-service";

interface Action {
  command: string;
  title: string | {value: string};
  enablement?: string;
}
type Choice = vscode.QuickPickItem & { id?: string; query?: string };

export async function showActions(context: vscode.ExtensionContext) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const commands: Action[] = context.extension.packageJSON.contributes.commands;
  const config = vscode.workspace.getConfiguration("oneMarkdown", editor.document.uri);
  const pinned = config.get<string[]>("pinnedActions", []);
  const groups: [string,RegExp][] = [
    [vscode.l10n.t("Writing and review"), /^mde\.(writing|tasks|lint|fix)/],
    [vscode.l10n.t("Headings and workspace"), /^mde\.(heading|section|workspace|links|toc)/],
    [vscode.l10n.t("Tables"), /^mde\.(table|formatTable)/],
    [vscode.l10n.t("Images and diagrams"), /^mde\.(images|insertImage|wavedrom|exportDiagram)/],
    [vscode.l10n.t("Equations and references"), /^mde\.(equations|typst|footnote)/],
    [vscode.l10n.t("Editing and formatting"), /^mde\.(editing|format)/],
    [vscode.l10n.t("Export and themes"), /^mde\.(export|theme)/]
  ];
  const lists = new Map<string,Choice[]>([[vscode.l10n.t("Pinned"),[]],...groups.map(([key]):[string,Choice[]] => [key,[]])]);
  // Settings only change order. Never execute an arbitrary configured command.
  for (const action of commands) {
    const id = action.command;
    if (id === "mde.actions" || !id.startsWith("mde.")) continue;
    if (!vscode.workspace.isTrusted && /^mde\.(workspace|images|links\.check|exportBook)/.test(id)) continue;
    if (editor.document.uri.scheme !== "file" && /^mde\.(workspace|images|links\.check)/.test(id)) continue;
    const group = pinned.includes(id) ? vscode.l10n.t("Pinned") : groups.find(([,pattern]) => pattern.test(id))?.[0];
    if (!group) continue;
    lists.get(group)!.push({id,label:typeof action.title === "string" ? action.title : action.title.value,description:id});
  }
  const items: Choice[] = [];
  for (const [label,choices] of lists) {
    if (choices.length) items.push({kind:vscode.QuickPickItemKind.Separator,label},...choices);
  }
  items.push({kind:vscode.QuickPickItemKind.Separator,label:vscode.l10n.t("Extension settings")});
  for (const query of ["", "oneMarkdown.images", "oneMarkdown.terms", "mde.export", "oneMarkdown.pinnedActions"]) {
    items.push({label:"$(settings-gear) " + (query || vscode.l10n.t("Extension settings")),query});
  }
  const item = await vscode.window.showQuickPick(items,{title:"One Markdown",matchOnDescription:true,
    placeHolder:vscode.l10n.t("Find an action by name or command ID")});
  if (!item || activeSourceEditor() !== editor) return;
  if (item.id) await vscode.commands.executeCommand(item.id);
  else if (item.query !== undefined) await vscode.commands.executeCommand("workbench.action.openSettings",
    "@ext:" + context.extension.id + " " + item.query);
}
