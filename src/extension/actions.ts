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
  const recentKey="oneMarkdown.recentActions";
  const recent=context.workspaceState.get<string[]>(recentKey,[]);
  const pinnedLabel=vscode.l10n.t("Pinned"),recentLabel=vscode.l10n.t("Recent actions");
  const groups: [string,RegExp][] = [
    [vscode.l10n.t("Technical publishing"),/^mde\.writing\.(numberAll|report|crossReference|captions|chapters)$/],
    [vscode.l10n.t("Writing and review"), /^mde\.(writing|tasks|lint|fix)/],
    [vscode.env.language==="zh-cn"?"书稿与出版":"Book publishing",/^mde\.(workspace\.bookTools|exportBook|exportSource|exportCompiler)$/],
    [vscode.l10n.t("Headings and workspace"), /^mde\.(heading|section|workspace|links|toc)/],
    [vscode.l10n.t("Tables"), /^mde\.(table|formatTable)/],
    [vscode.l10n.t("Image resources"), /^mde\.(images|insertImage)/],
    [vscode.l10n.t("Waveforms and diagrams"), /^mde\.(wavedrom|exportDiagram)/],
    [vscode.l10n.t("Equations and references"), /^mde\.(equations|typst|footnote)/],
    [vscode.l10n.t("Editing and formatting"), /^mde\.(editing|format)/],
    [vscode.l10n.t("Export and themes"), /^mde\.(export|theme)/]
  ];
  const lists = new Map<string,Choice[]>([[pinnedLabel,[]],[recentLabel,[]],...groups.map(([key]):[string,Choice[]] => [key,[]])]);
  // Settings only change order. Never execute an arbitrary configured command.
  for (const action of commands) {
    const id = action.command;
    if (id === "mde.actions" || !id.startsWith("mde.")) continue;
    if (!vscode.workspace.isTrusted && /^mde\.(workspace|images|links\.check|exportSource|exportBook|exportPdf|exportPreview)/.test(id)) continue;
    if (editor.document.uri.scheme !== "file" && /^mde\.(workspace|images|links\.check)/.test(id)) continue;
    const group = pinned.includes(id) ? pinnedLabel : recent.includes(id) ? recentLabel : groups.find(([,pattern]) => pattern.test(id))?.[0];
    if (!group) continue;
    lists.get(group)!.push({id,label:typeof action.title === "string" ? action.title : action.title.value,description:id});
  }
  const items: Choice[] = [];
  for (const [label,choices] of lists) {
    const order=label===pinnedLabel?pinned:label===recentLabel?recent:undefined;
    if(order)choices.sort((a,b)=>order.indexOf(a.id!)-order.indexOf(b.id!));
    if (choices.length) items.push({kind:vscode.QuickPickItemKind.Separator,label},...choices);
  }
  items.push({kind:vscode.QuickPickItemKind.Separator,label:vscode.l10n.t("Extension settings")});
  for (const query of ["", "oneMarkdown.book.chapters","oneMarkdown.images", "oneMarkdown.terms", "oneMarkdown.chineseHints", "oneMarkdown.technicalDiagnostics", "oneMarkdown.diagnosticSeverity", "oneMarkdown.reviewMovedLinks", "oneMarkdown.bibliographyFiles", "oneMarkdown.ignoredChecks", "mde.export", "mde.table.persistDrafts", "oneMarkdown.pinnedActions"]) {
    items.push({label:"$(settings-gear) " + (query || vscode.l10n.t("Extension settings")),query});
  }
  items.push({label:"$(settings-gear) markdown.math.macros",query:"markdown.math.macros"});
  const item = await vscode.window.showQuickPick(items,{title:"One Markdown",matchOnDescription:true,
    placeHolder:vscode.l10n.t("Find an action by name or command ID")});
  if (!item || activeSourceEditor() !== editor) return;
  if (item.id) {
    await vscode.commands.executeCommand(item.id);
    await context.workspaceState.update(recentKey,[item.id,...recent.filter(id=>id!==item.id)].slice(0,5));
  }
  else if (item.query !== undefined) await vscode.commands.executeCommand("workbench.action.openSettings",
    item.query==="markdown.math.macros"?"@id:markdown.math.macros":"@ext:" + context.extension.id + " " + item.query);
}
