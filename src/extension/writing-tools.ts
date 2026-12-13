import { collectHeadings } from "../document/toc";
import * as vscode from "vscode";
import { documentTasks, headingLink, moveSection, writingStats } from "../document/writing-tools";
import { activeSourceEditor } from "./table-editing-service";

export function registerWritingTools() {
  return vscode.Disposable.from(
    vscode.commands.registerCommand("mde.section.down", () => shiftSection(1)),
    vscode.commands.registerCommand("mde.section.up", () => shiftSection(-1)),
    vscode.commands.registerCommand("mde.heading.insertLink", (slug?: unknown) => chooseHeading(false, slug)),
    vscode.commands.registerCommand("mde.heading.copyLink", () => chooseHeading(true)),
    vscode.commands.registerCommand("mde.tasks.toggle", () => reviewTasks(true)),
    vscode.commands.registerCommand("mde.tasks.goTo", () => reviewTasks(false)),
    vscode.commands.registerCommand("mde.writing.stats", showStats),
  );
}

function showStats() {
  const editor = activeSourceEditor();
  if (!editor) return;
  const selection = editor.selection;
  const source = editor.document.getText(selection.isEmpty ? undefined : selection);
  const stats = writingStats(source);
  const scope = selection.isEmpty ? vscode.l10n.t("Document") : vscode.l10n.t("Selection");
  void vscode.window.showInformationMessage(vscode.l10n.t(
    "{0}: {1} Han characters, {2} other words · {3} min · {4} headings, {5} tables, {6} code fences",
    scope, stats.han, stats.words, stats.minutes, stats.headings, stats.tables, stats.fences
  ));
  return stats;
}

function current(editor: vscode.TextEditor, version: number) {
  if (activeSourceEditor() === editor && editor.document.version === version) return true;
  void vscode.window.showWarningMessage(vscode.l10n.t("The editor changed. Run the command again."));
  return false;
}

function reveal(editor: vscode.TextEditor, line: number, column = 0) {
  const position = new vscode.Position(line, column);
  editor.selection = new vscode.Selection(position, position);
  editor.revealRange(editor.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

async function reviewTasks(toggle: boolean) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document } = editor;
  const version = document.version;
  const tasks = documentTasks(document.getText());
  if (!tasks.length) {
    void vscode.window.showInformationMessage(vscode.l10n.t("No Markdown tasks found."));
    return;
  }
  const done = tasks.filter(task => task.done).length;
  const choice = await vscode.window.showQuickPick(tasks.map(task => ({
    label: (task.done ? "$(pass) " : "$(circle-outline) ") + task.text,
    description: vscode.l10n.t("Line {0}", task.line + 1),
    task
  })), {
    title: vscode.l10n.t("{0} of {1} tasks completed", done, tasks.length),
    placeHolder: toggle ? vscode.l10n.t("Choose a task to toggle") : vscode.l10n.t("Go to a task"),
    matchOnDescription: true
  });
  if (!choice || !current(editor, version)) return;
  const { line, column, done: wasDone } = choice.task;
  if (toggle) {
    const applied = await editor.edit(edit =>
      edit.replace(new vscode.Range(line, column, line, column + 1), wasDone ? " " : "x"));
    if (!applied) {
      void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
      return;
    }
  }
  if (activeSourceEditor() === editor) reveal(editor, line, column);
}

async function chooseHeading(copy: boolean, slug?: unknown) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document, selection } = editor;
  const version = document.version;
  if (!copy && (editor.selections.length !== 1 || !selection.isSingleLine)) {
    void vscode.window.showInformationMessage(vscode.l10n.t("Use a single cursor or a single-line selection."));
    return;
  }
  const headings = collectHeadings(document.getText());
  if (!headings.length) {
    void vscode.window.showInformationMessage(vscode.l10n.t("one-markdown: no Markdown headings were found."));
    return;
  }
  const target = typeof slug === "string" ? headings.find(item => item.slug === slug)
    : (await vscode.window.showQuickPick(headings.map(heading => ({
      label: "#".repeat(heading.level) + " " + heading.text,
      description: "#" + heading.slug + " · " + vscode.l10n.t("Line {0}", heading.line + 1),
      heading
    })), { placeHolder: vscode.l10n.t("Select a heading to link to"), matchOnDescription: true }))?.heading;
  if (!target || !current(editor, version)) return;
  if (copy) {
    await vscode.env.clipboard.writeText(headingLink(target));
    void vscode.window.showInformationMessage(vscode.l10n.t("Copied the Markdown heading link."));
    return;
  }
  if (editor.selections.length !== 1 || !selection.isEqual(editor.selection)) return;
  const link = headingLink(target, document.getText(selection));
  if (!await editor.edit(edit => edit.replace(selection, link))) {
    void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
  }
}

async function shiftSection(direction: -1 | 1) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document, selection } = editor;
  const plan = editor.selections.length === 1 && selection.isEmpty
    ? moveSection(document.getText(), selection.active.line, direction) : undefined;
  if (!plan) {
    void vscode.window.showInformationMessage(vscode.l10n.t(
      "Place one cursor in a section with an adjacent sibling. Heading anchors must stay unchanged."
    ));
    return;
  }
  const range = new vscode.Range(document.positionAt(plan.start), document.positionAt(plan.end));
  if (!await editor.edit(edit => edit.replace(range, plan.newText))) {
    void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
    return;
  }
  if (activeSourceEditor() === editor) reveal(editor, plan.line);
}
