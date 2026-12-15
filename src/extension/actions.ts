import * as vscode from "vscode";
import { groupActions, filterTableActions, type ActionGroup } from "../integration/action-groups";
import { activeSourceEditor } from "./table-editing-service";

const recentKey = "oneMarkdown.recentActions";
const settings = [
  "", "oneMarkdown.book.chapters", "oneMarkdown.images", "oneMarkdown.terms",
  "oneMarkdown.chineseHints", "oneMarkdown.technicalDiagnostics", "oneMarkdown.diagnosticSeverity",
  "oneMarkdown.reviewMovedLinks", "oneMarkdown.bibliographyFiles", "oneMarkdown.ignoredChecks",
  "mde.export", "oneMarkdown.pinnedActions", "markdown.math.macros"
];

export async function showActions(
  context: vscode.ExtensionContext,
  aliases: ReadonlyMap<string, string>,
  tableFlags: ReadonlyMap<string, boolean>
) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const config = vscode.workspace.getConfiguration("oneMarkdown", editor.document.uri);
  const pinned = config.get<string[]>("pinnedActions", []);
  const canonical = (id: string) => aliases.get(id) ?? id;
  const recent = () => context.workspaceState.get<string[]>(recentKey, []).map(canonical);
  const { commands, menus } = context.extension.packageJSON.contributes;
  const groups = groupActions(filterTableActions(commands, menus["mde.table.edit"], tableFlags),
    Array.isArray(pinned) ? pinned.map(canonical) : [], recent(), vscode.workspace.isTrusted, editor.document.uri.scheme === "file");
  const labels: Record<ActionGroup, string> = {
    pinned: vscode.l10n.t("Pinned"),
    recent: vscode.l10n.t("Recent actions"),
    technical: vscode.l10n.t("Technical publishing"),
    writing: vscode.l10n.t("Writing and review"),
    book: vscode.l10n.t("Book publishing"),
    headings: vscode.l10n.t("Headings and workspace"),
    tables: vscode.l10n.t("Tables"),
    images: vscode.l10n.t("Image resources"),
    diagrams: vscode.l10n.t("Waveforms and diagrams"),
    equations: vscode.l10n.t("Equations and references"),
    editing: vscode.l10n.t("Editing and formatting"),
    export: vscode.l10n.t("Export and themes")
  };
  const items: (vscode.QuickPickItem & { id?: string })[] = [];
  for (const [label, actions] of groups) {
    items.push({ kind: vscode.QuickPickItemKind.Separator, label: labels[label] });
    for (const { command, title } of actions) {
      items.push({ id: command, label: typeof title === "string" ? title : title.value, description: command });
    }
  }

  const settingsLabel = vscode.l10n.t("Extension settings");
  items.push({ kind: vscode.QuickPickItemKind.Separator, label: "" });
  items.push({ label: "$(settings-gear) " + settingsLabel + "…" });
  const item = await vscode.window.showQuickPick(items, {
    title: "One Markdown", matchOnDescription: true,
    placeHolder: vscode.l10n.t("Find an action by name or command ID")
  });
  if (!item || activeSourceEditor() !== editor) return;
  if (item.id) {
    await vscode.commands.executeCommand(item.id);
    const latest = new Set([item.id, ...recent()]);
    await context.workspaceState.update(recentKey, [...latest].slice(0, 5));
    return;
  }

  const choice = await vscode.window.showQuickPick(
    settings.map(query => ({ label: query || settingsLabel, query })), { title: settingsLabel });
  if (!choice || activeSourceEditor() !== editor) return;
  const filter = choice.query === "markdown.math.macros" ? "@id:markdown.math.macros"
    : ["@ext:" + context.extension.id, choice.query].filter(Boolean).join(" ");
  await vscode.commands.executeCommand("workbench.action.openSettings", filter);
}
