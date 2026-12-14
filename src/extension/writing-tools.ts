import {conversionHistory,registerImagePaste,convertImages} from "./convert-images";
import {bookTools} from "./chapters";
import {formula} from "./formula";
import { compilerInfo, type Backend } from "../typst/compiler";
import { fixProse } from "./chinese-hints";
import { openGrid } from "./grid";
import { technical } from "./technical";
import { manageWaveTemplate } from "./wave-input";
import { analyze, disposeAnalysis } from "./writing-worker";
import { writingStatus } from "./writing-status";
import { navigateEquations } from "./equations";
import { spreadsheetFile, transfer } from "./spreadsheet";
import { editSourceTable } from "./table-editing-service";
import {mapOutput,vcdSignals,importVcd,registerCode,waveBody, registerTable, tableRegister} from "../document/wave-form";
import { gridSnapshot, activeCell, columnSummary } from "../document/table-editing";
import { sectionCommand } from "./sections";
import { anchorDestination, planLinkRepair } from "../document/local-links";
import { collectHeadings } from "../document/toc";
import * as vscode from "vscode";
import {
  brokenDocumentLinks, documentTasks, headingLink, moveSection, nextOpenTask, reviewBeforeExport,
  selectedTaskChanges, writingStats, type MarkdownTask
} from "../document/writing-tools";
import { activeSourceEditor } from "./table-editing-service";

import { starters } from "../document/starters";

async function newFromTemplate() {
  const selected = await vscode.window.showQuickPick(starters(vscode.env.language === "zh-cn"));
  if (!selected) return;
  const document = await vscode.workspace.openTextDocument({language:"markdown",content:selected.content});
  await vscode.window.showTextDocument(document,{preview:false});
}

import { registerFamily } from "./command-family";
import { showActions } from "./actions";

export function registerWritingTools(
  context: vscode.ExtensionContext, exportSource: () => Promise<void>, aliases: Map<string, string>
) {
  const family = registerFamily.bind(undefined, context, aliases);
  return vscode.Disposable.from(
    family("mde.table.insert", {
      insertRowBefore: [vscode.l10n.t("Insert Table Row Before"), arg => editSourceTable({ kind: "insert-row", side: "before" }, arg)],
      insertRowAfter: [vscode.l10n.t("Insert Table Row After"), arg => editSourceTable({ kind: "insert-row", side: "after" }, arg)],
      insertColumnBefore: [vscode.l10n.t("Insert Table Column Before"), arg => editSourceTable({ kind: "insert-column", side: "before" }, arg)],
      insertColumnAfter: [vscode.l10n.t("Insert Table Column After"), arg => editSourceTable({ kind: "insert-column", side: "after" }, arg)]
    }),
    family("mde.table.align", {
      alignLeft: [vscode.l10n.t("Align Table Column Left"), arg => editSourceTable({ kind: "align-column", alignment: "left" }, arg)],
      alignCenter: [vscode.l10n.t("Align Table Column Center"), arg => editSourceTable({ kind: "align-column", alignment: "center" }, arg)],
      alignRight: [vscode.l10n.t("Align Table Column Right"), arg => editSourceTable({ kind: "align-column", alignment: "right" }, arg)]
    }),
    family("mde.table.cells", {
      cell: [vscode.l10n.t("Edit Table Cell"), () => tableInput("cell")],
      fill: [vscode.l10n.t("Fill Blank Cells in Column"), () => tableInput("fill")]
    }),
    family("mde.writing.numbering", {
      captions: [vscode.l10n.t("Number Figures and Tables"), () => technical("captions")],
      numberAll: [vscode.l10n.t("Refresh Figure, Table and Equation Numbers"), () => technical("all")]
    }),
    family("mde.wavedrom.registers", {
      registerMap: [vscode.l10n.t("Generate Register Map"), showMap],
      convertRegister: [vscode.l10n.t("Convert Register or Field Table in New Document"), convertRegister],
      exportRegister: [vscode.l10n.t("Generate Register Constants"), exportRegister]
    }),
    family("mde.table.transfer", {
      fromCsv: [vscode.l10n.t("Convert CSV Selection or Clipboard to Table"), () => transfer(",", false)],
      fromTsv: [vscode.l10n.t("Convert Excel TSV Selection or Clipboard to Table"), () => transfer("\t", false)],
      copyCsv: [vscode.l10n.t("Copy Table as CSV"), () => transfer(",", true)],
      copyTsv: [vscode.l10n.t("Copy Table for Excel (TSV)"), () => transfer("\t", true)],
      importFile: [vscode.l10n.t("Import CSV or TSV File"), () => spreadsheetFile(false)],
      exportFile: [vscode.l10n.t("Export Table to New CSV or TSV File"), () => spreadsheetFile(true)]
    }),
    family("mde.table.sort", {
      sortAscending: [vscode.l10n.t("Sort Table by Column Ascending"), arg => editSourceTable({ kind: "sort", direction: "ascending" }, arg)],
      sortDescending: [vscode.l10n.t("Sort Table by Column Descending"), arg => editSourceTable({ kind: "sort", direction: "descending" }, arg)],
      sortKeys: [vscode.l10n.t("Sort Table by Multiple Columns"), () => tableInput("sort")]
    }),
    family("mde.tasks.setStatus", {
      completeSelected: [vscode.l10n.t("Complete Selected Tasks"), () => changeSelectedTasks(true)],
      reopenSelected: [vscode.l10n.t("Reopen Selected Tasks"), () => changeSelectedTasks(false)]
    }),
    family("mde.tasks.browse", {
      goTo: [vscode.l10n.t("Go to a Task"), () => reviewTasks(false)],
      next: [vscode.l10n.t("Go to Next Unfinished Task"), goToNextTask],
      toggle: [vscode.l10n.t("Toggle Task from List"), () => reviewTasks(true)]
    }),
    family("mde.section.move", {
      up: [vscode.l10n.t("Move Section Up"), () => shiftSection(-1)],
      down: [vscode.l10n.t("Move Section Down"), () => shiftSection(1)]
    }),
    family("mde.heading.link", {
      insertLink: [vscode.l10n.t("Insert Heading Link"), slug => chooseHeading(false, slug)],
      copyLink: [vscode.l10n.t("Copy Heading Link"), () => chooseHeading(true)]
    }),
    family("mde.equations.browse", {
      goTo: [vscode.l10n.t("Go to Equation"), () => navigateEquations(false)],
      check: [vscode.l10n.t("Check Equation Numbers and References"), () => navigateEquations(true)]
    }),
    family("mde.writing.preflight", {
      review: [vscode.l10n.t("Review Before Export"), () => preflight(false)],
      nextReview: [vscode.l10n.t("Go to Next Export Review Line"), () => preflight(true)]
    }),
    family("mde.wavedrom.templates", {
      saveTemplate: [vscode.l10n.t("Save WaveDrom Template in Workspace"), () => manageWaveTemplate(context,false)],
      removeTemplate: [vscode.l10n.t("Remove Saved WaveDrom Template"), () => manageWaveTemplate(context,true)]
    }),
    vscode.commands.registerCommand("mde.writing.newFromTemplate", newFromTemplate),
    vscode.commands.registerCommand("mde.wavedrom.importVcd", vcdWindow),
    registerImagePaste(),
    vscode.commands.registerCommand("mde.exportSource", exportSource),
    vscode.commands.registerCommand("mde.workspace.bookTools", ()=>bookTools(context.workspaceState)),
    vscode.commands.registerCommand("mde.images.convert", ()=>convertImages(context)),
    vscode.commands.registerCommand("mde.equations.edit", ()=>formula(context)),
    vscode.commands.registerCommand("mde.exportCompiler", inspectCompiler),
    vscode.commands.registerCommand("mde.writing.report", () => technical("report")),
    vscode.commands.registerCommand("mde.writing.fixProse", fixProse),
    vscode.commands.registerCommand("mde.table.grid", () => openGrid(context)),
    vscode.commands.registerCommand("mde.actions", () => showActions(context, aliases)),
    vscode.commands.registerCommand("mde.writing.crossReference", () => technical("reference")),
    vscode.commands.registerCommand("mde.writing.chapters", () => technical("chapters")),
    vscode.commands.registerCommand("mde.writing.terms", () => technical("terms")),
    vscode.commands.registerCommand("mde.images.manage", ()=>manageImages(context)),
    new vscode.Disposable(disposeAnalysis),
    writingStatus(),
    vscode.commands.registerCommand("mde.table.summary", summarizeColumn),
    vscode.commands.registerCommand("mde.table.numberRows", () => editSourceTable({ kind: "number-rows" })),
    vscode.commands.registerCommand("mde.table.transpose", () => editSourceTable({ kind: "transpose" })),
    vscode.commands.registerCommand("mde.heading.rename", () => sectionCommand("rename")),
    vscode.commands.registerCommand("mde.heading.references", () => sectionCommand("references")),
    vscode.commands.registerCommand("mde.section.select", () => sectionCommand("select")),
    vscode.commands.registerCommand("mde.links.repairDocument", repairDocumentLink),
    vscode.commands.registerCommand("mde.writing.stats", showStats),
  );
}

async function showStats() {
  const editor = activeSourceEditor();
  if (!editor) return;
  const selection = editor.selection;
  const source = editor.document.getText(selection.isEmpty ? undefined : selection);
  const version = editor.document.version;
  let stats;
  try {
    stats = source.length < 32768 ? writingStats(source) :
      (await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: vscode.l10n.t("Counting Markdown"), cancellable: true
      }, (_, token) => analyze("summary", source, token))).stats;
  } catch (error) {
    if (!(error instanceof vscode.CancellationError)) void vscode.window.showWarningMessage(String(error));
    return;
  }
  if (!current(editor, version) || !editor.selection.isEqual(selection)) return;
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

const taskCache = new WeakMap<vscode.TextDocument, { version: number; tasks: MarkdownTask[] }>();

function tasksFor(document: vscode.TextDocument) {
  const cached = taskCache.get(document);
  if (cached?.version === document.version) return cached.tasks;
  const tasks = documentTasks(document.getText());
  taskCache.set(document, { version: document.version, tasks });
  return tasks;
}

function goToNextTask() {
  const editor = activeSourceEditor();
  if (!editor) return;
  const task = nextOpenTask(tasksFor(editor.document), editor.selection.active.line);
  if (task) reveal(editor, task.line, task.column);
  else void vscode.window.showInformationMessage(vscode.l10n.t("No unfinished tasks found."));
}

async function changeSelectedTasks(done: boolean) {
  const editor = activeSourceEditor();
  if (!editor) return;
  if (editor.selections.every(selection => selection.isEmpty)) {
    void vscode.window.showInformationMessage(vscode.l10n.t("Select the task lines to update."));
    return;
  }
  const changes = selectedTaskChanges(tasksFor(editor.document), editor.selections, done);
  if (!changes.length) {
    void vscode.window.showInformationMessage(vscode.l10n.t("No tasks need updating in the selection."));
    return;
  }
  const applied = await editor.edit(edit => {
    for (const { line, column } of changes) {
      edit.replace(new vscode.Range(line, column, line, column + 1), done ? "x" : " ");
    }
  }, { undoStopBefore: true, undoStopAfter: true });
  if (!applied) {
    void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
  }
}

async function reviewTasks(toggle: boolean) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document } = editor;
  const version = document.version;
  const tasks = tasksFor(document);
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

const reviewCache = new WeakMap<vscode.TextDocument, {
  version: number;
  options: string;
  items: ReturnType<typeof reviewBeforeExport>;
}>();

async function preflight(next: boolean) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document } = editor;
  const version = document.version;
  const config = vscode.workspace.getConfiguration("oneMarkdown", document.uri);
  const options = {
    maxDepth: config.get<number>("toc.maxDepth", 6),
    numbered: config.get<boolean>("toc.numbered", false),
    title: config.get<string>("toc.title", "")
  };
  const key = JSON.stringify(options);
  const cached = reviewCache.get(document);
  let items = cached?.version === version && cached.options === key ? cached.items : undefined;
  if (!items) {
    const source = document.getText();
    try {
      items = source.length < 65536 ? reviewBeforeExport(source, options) :
        await vscode.window.withProgress({
          location: vscode.ProgressLocation.Notification,
          title: vscode.l10n.t("Reviewing Markdown"), cancellable: true
        }, (_, token) => analyze("review", source, token, options));
    } catch (error) {
      if (!(error instanceof vscode.CancellationError)) void vscode.window.showWarningMessage(String(error));
      return;
    }
    if (!current(editor, version)) return;
  }
  reviewCache.set(document, { version, options: key, items });
  if (!items.length) {
    void vscode.window.showInformationMessage(vscode.l10n.t("No export review items found."));
    return items;
  }
  const labels = {
    "duplicate-anchor": vscode.l10n.t("Duplicate anchor"),
    anchor: vscode.l10n.t("Missing link target in this document"),
    heading: vscode.l10n.t("Skipped heading level"),
    image: vscode.l10n.t("Image with empty alternative text"),
    task: vscode.l10n.t("Incomplete task"),
    toc: vscode.l10n.t("one-markdown: TOC is out of date"),
    "missing-definition": vscode.l10n.t("Missing footnote definition"),
    "duplicate-definition": vscode.l10n.t("Duplicate footnote definition")
  };
  if (next) {
    const line = editor.selection.active.line;
    const index = items.findIndex(item => item.line > line);
    const first = index < 0 ? 0 : index;
    const target = items[first]!;
    const messages = new Set<string>();
    for (let i = first; i < items.length && items[i]!.line === target.line; i++) {
      messages.add(labels[items[i]!.kind]);
    }
    reveal(editor, target.line);
    vscode.window.setStatusBarMessage("One Markdown · " + [...messages].join(" · "), 5000);
    return target.line;
  }
  const selected = await vscode.window.showQuickPick(items.map(item => ({
    label: labels[item.kind],
    description: vscode.l10n.t("Line {0}", item.line + 1),
    detail: item.detail,
    line: item.line
  })), {
    title: vscode.l10n.t("Review before export · {0} items", items.length),
    placeHolder: vscode.l10n.t("Select an item to go to its source"),
    matchOnDescription: true, matchOnDetail: true
  });
  if (selected && current(editor, version)) reveal(editor, selected.line);
  return items;
}

async function repairDocumentLink() {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document } = editor;
  const version = document.version;
  const source = document.getText();
  if (Buffer.byteLength(source) > 2 * 1024 * 1024) {
    void vscode.window.showWarningMessage(vscode.l10n.t("Link check limit is 2 MiB."));
    return;
  }
  const { issues, links, targets } = brokenDocumentLinks(source);
  if (!issues.length || !targets.length) {
    void vscode.window.showInformationMessage(!issues.length
      ? vscode.l10n.t("No broken same-document links found.")
      : vscode.l10n.t("Add a heading or HTML anchor before repairing links."));
    return;
  }

  const issue = issues.length === 1 ? issues[0] : (await vscode.window.showQuickPick(
    issues.map(item => ({
      label: "#" + item.link.fragment,
      description: vscode.l10n.t("Line {0}", item.link.line + 1),
      detail: document.lineAt(item.link.line).text.trim().slice(0, 180),
      item
    })),
    { placeHolder: vscode.l10n.t("Choose a broken link to repair"), matchOnDetail: true }
  ))?.item;
  if (!issue || !current(editor, version)) return;
  reveal(editor, issue.link.line);
  const choice = await vscode.window.showQuickPick(targets.map(target => ({
    label: target.text || "#" + target.slug,
    description: vscode.l10n.t("Line {0}", target.line + 1),
    detail: "#" + target.slug,
    target
  })), {
    title: vscode.l10n.t("Replace link to {0}", "#" + issue.link.fragment),
    placeHolder: vscode.l10n.t("Select a replacement heading or anchor"),
    matchOnDetail: true
  });
  if (!choice || !current(editor, version)) return;
  const replacement = anchorDestination(issue.link.href, choice.target.slug);
  const repair = planLinkRepair(source, links, issue.index, replacement);
  if (!repair) {
    void vscode.window.showWarningMessage(vscode.l10n.t("Cannot safely isolate this destination. Edit it manually."));
    return;
  }
  const { edit, count } = repair;
  const range = new vscode.Selection(document.positionAt(edit.start), document.positionAt(edit.end));
  editor.selection = range;
  editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  const confirm = await vscode.window.showQuickPick([{
    label: vscode.l10n.t("Replace"),
    description: vscode.l10n.t("Line {0}", range.start.line + 1),
    detail: document.getText(range) + " → " + edit.newText
  }], {
    title: count > 1 ? vscode.l10n.t("Update the shared definition used by {0} links?", count)
      : vscode.l10n.t("Replace this Markdown destination?"),
    placeHolder: vscode.l10n.t("Press Enter to apply or Escape to cancel")
  });
  if (!confirm || !current(editor, version)) return;
  if (!await editor.edit(builder => builder.replace(range, edit.newText))) {
    void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
  }
}

function summarizeColumn() {
  const editor = activeSourceEditor();
  if (!editor) return;
  const s = columnSummary(editor.document.getText(), editor.document.offsetAt(editor.selection.active));
  void vscode.window.showInformationMessage(s ? vscode.l10n.t(
    "Count {0}, sum {1}, average {2}, min {3}, max {4}, skipped {5}",
    s.count, s.sum, s.mean, s.min, s.max, s.skipped) : vscode.l10n.t("Choose a numeric table column."));
}

async function manageImages(context:vscode.ExtensionContext) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const item = await vscode.window.showQuickPick([
    {label:vscode.env.language==="zh-cn"?"浏览图片与引用":"Browse images and references",command:"browse"},
    {label:vscode.env.language==="zh-cn"?"查看转换记录":"Conversion history",command:"history"},
    {label:vscode.env.language==="zh-cn"?"转换与裁剪":"Convert and crop",command:"mde.images.convert"},
    {label:vscode.env.language==="zh-cn"?"重命名与更新引用":"Rename and update references",command:"mde.images.rename"},
    {label: vscode.l10n.t("Copy and consolidate images"), command: "mde.images.organize"},
    {label: vscode.l10n.t("Number and consolidate images"), command: "mde.images.batchName"},
    {label: vscode.l10n.t("Review workspace images"), command: "mde.images.review"},
    {label: vscode.l10n.t("Configure image copies"), command: "workbench.action.openSettings"}
  ]);
  if (item && activeSourceEditor() === editor) {
    if(item.command==="history")return conversionHistory(context);
    if(item.command==="browse"){
      const resources=require(require("node:path").join(__dirname,"resource-commands.cjs")) as typeof import("./resource-commands");
      await resources.browseImages(editor.document);return;
    }
    await vscode.commands.executeCommand(item.command, ...(item.command.startsWith("workbench.") ? ["oneMarkdown.images"] : []));
  }
}

async function tableInput(kind: "cell" | "fill" | "sort") {
  const editor = activeSourceEditor();
  if (!editor || editor.selections.length !== 1) return;
  const { document, selection } = editor;
  const version = document.version;
  const cell = activeCell(document.getText(), document.offsetAt(selection.active));
  if (!cell || (kind === "cell" && cell.row === 1)) {
    void vscode.window.showInformationMessage(vscode.l10n.t("Place the cursor inside a table cell."));
    return;
  }
  const prompt = kind === "sort" ? vscode.l10n.t("Use column numbers from 1 to {0}. Example 1,-2 sorts the second column descending within the first.", cell.columnCount) :
    kind === "fill" ? vscode.l10n.t("Fill empty body cells in this column") : vscode.l10n.t("Edit cell as Markdown");
  const value = await vscode.window.showInputBox({
    prompt, value: kind === "cell" ? cell.value : "",
    validateInput: kind === "sort" ? s => {
      const keys = s.split(",").map(Number);
      return /^-?\d+(?:\s*,\s*-?\d+)*$/.test(s) && keys.every(k => k && Math.abs(k) <= cell.columnCount) &&
        new Set(keys.map(Math.abs)).size === keys.length ? undefined : prompt;
    } : undefined
  });
  if (value === undefined || !current(editor, version) || !selection.isEqual(editor.selection)) return;
  const result = await editSourceTable(kind === "sort" ? {kind:"sort-keys", keys:value.split(",").map(Number)} : {kind, value});
  if ("message" in result) void vscode.window.showWarningMessage(result.message);
}

async function inspectCompiler(){
  if(!vscode.workspace.isTrusted)return vscode.window.showWarningMessage(vscode.l10n.t("Open a trusted local workspace folder."));
  const config=vscode.workspace.getConfiguration("mde.export");
  const mode=config.get<Backend>("compiler","auto");
  let info:string;
  try{
    const found=await compilerInfo(vscode.extensions.getExtension("myriad-dreamin.tinymist")?.extensionPath,mode);
    info=found.version+" · "+found.file;
  }catch(e){info=String(e);}
  const selected=await vscode.window.showQuickPick(["auto","tinymist","typst"].map(label=>({label,description:label===mode?"✓":""})),
    {title:info,placeHolder:vscode.l10n.t("Select PDF compiler")});
  if(selected)await config.update("compiler",selected.label,vscode.ConfigurationTarget.Global);
}

async function convertRegister(){
  const editor=activeSourceEditor();
  if(!editor)return;
  const {document,selection:{active}}=editor,text=document.getText();
  try{
    const wave=waveBody(text,active.line);
    const content=wave?registerTable(wave.text):tableRegister(gridSnapshot(text,document.offsetAt(active))?.values??[]);
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({language:"markdown",content}),vscode.ViewColumn.Beside);
  }catch(error){void vscode.window.showWarningMessage(String(error));}
}

async function exportRegister(){
  const editor=activeSourceEditor();
  if(!editor)return;
  try{
    const body=waveBody(editor.document.getText(),editor.selection.active.line);
    if(!body)throw Error("Expected WaveDrom register");
    const language=await vscode.window.showQuickPick(["C Header","SystemVerilog"]);
    if(!language)return;
    const c=language==="C Header";
    const content=registerCode(body.text,c?"c":"sv");
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({language:c?"c":"systemverilog",content}),vscode.ViewColumn.Beside);
  }catch(error){void vscode.window.showWarningMessage(String(error));}
}

async function vcdWindow(){
  const uri=(await vscode.window.showOpenDialog({filters:{VCD:["vcd"]},canSelectMany:false}))?.[0];
  if(uri?.scheme!=="file")return;
  const input=await vscode.window.showInputBox({title:vscode.env.language==="zh-cn"?"起始时间、步长、采样点数（最多 1024）":"Start tick, step, samples (max 1024)",value:"0,1,64"});
  if(!input)return;
  try{
    if(!/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(input))throw Error("Expected start,step,count");
    if((await vscode.workspace.fs.stat(uri)).size>4194304)throw Error("VCD limit 4 MiB");
    const [a,b,c]=input.split(",").map(Number);
    const text=new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
    const signals=vcdSignals(text);
    const picked=await vscode.window.showQuickPick([...signals].map(([id,{name,width}],i)=>({id,label:name,description:width+" bit",picked:i<64})),
      {canPickMany:true,title:vscode.env.language==="zh-cn"?"选择信号（最多 64 路，支持 1–256 位）":"Choose signals (up to 64, 1–256 bits)"});
    if(!picked?.length)return;
    const radix=picked.some(p=>signals.get(p.id)!.width>1)?await vscode.window.showQuickPick(["HEX","DEC","BIN"]):"HEX";
    if(!radix)return;
    const model=importVcd(text,a!,b!,c!,picked.map(p=>p.id),radix==="BIN"?2:radix==="DEC"?10:16);
    const content="~~~wavedrom\n"+JSON.stringify(model,null,2)+"\n~~~";
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({language:"markdown",content}),vscode.ViewColumn.Beside);
  }catch(e){void vscode.window.showWarningMessage(String(e));}
}

import {exportSvd,importSvd} from "../document/svd";
async function showMap(){
  const document=activeSourceEditor()?.document;
  if(!document)return;
  const format=await vscode.window.showQuickPick(["markdown","c","sv","rust","gaps","Export SVD","Export flat SVD","Import SVD"] as const,{title:vscode.env.language==="zh-cn"?"寄存器地址表与代码":"Register map and constants"});
  if(!format)return;
  try{
    if(format==="Import SVD"){
      const uri=(await vscode.window.showOpenDialog({filters:{SVD:["svd","xml"]},canSelectMany:false}))?.[0];
      if(!uri||uri.scheme!=="file")return;
      if((await vscode.workspace.fs.stat(uri)).size>2097152)throw Error("SVD limit 2 MiB");
      const content=importSvd(new TextDecoder("utf-8",{fatal:true}).decode(await vscode.workspace.fs.readFile(uri)));
      return await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({content,language:"markdown"}),vscode.ViewColumn.Beside);
    }
    if(format==="Export SVD"||format==="Export flat SVD"){
      const content=exportSvd(document.getText(),format==="Export flat SVD");
      return await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({content,language:"xml"}),vscode.ViewColumn.Beside);
    }
    if(format!=="c"&&format!=="sv"&&format!=="rust"&&format!=="gaps"&&format!=="markdown")return;
    const content=mapOutput(document.getText(),format);
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({content,language:format==="gaps"?"markdown":format==="sv"?"systemverilog":format}),vscode.ViewColumn.Beside);
  }catch(error){void vscode.window.showWarningMessage(String(error));}
}
