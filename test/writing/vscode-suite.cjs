"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

const commandIds = [
  "mde.theme.import",
  "mde.theme.export",
  "mde.theme.importFolder",
  "mde.theme.reloadFolder",
  "mde.writing.newFromTemplate",
  "mde.wavedrom.registerMap",
  "mde.wavedrom.importVcd",
  "mde.wavedrom.exportRegister",
  "mde.exportSource",
  "mde.workspace.bookTools",
  "mde.images.convert",
  "mde.equations.edit",
  "mde.wavedrom.convertRegister",
  "mde.exportCompiler",
  "mde.writing.report",
  "mde.writing.numberAll",
  "mde.writing.fixProse",
  "mde.exportProfiles",
  "mde.exportPreview",
  "mde.table.grid",
  "mde.wavedrom.removeTemplate",
  "mde.wavedrom.saveTemplate",
  "mde.images.rename",
  "mde.actions",
  "mde.writing.crossReference",
  "mde.writing.captions",
  "mde.writing.chapters",
  "mde.writing.terms",
  "mde.workspace.rename",
  "mde.workspace.backlinks",
  "mde.workspace.headings",
  "mde.table.sortKeys",
  "mde.table.fill",
  "mde.table.cell",
  "mde.images.manage",
  "mde.wavedrom.editForm",
  "mde.equations.check",
  "mde.equations.goTo",
  "mde.images.batchName",
  "mde.table.exportFile",
  "mde.table.importFile",
  "mde.table.summary",
  "mde.table.numberRows",
  "mde.table.transpose",
  "mde.heading.rename",
  "mde.heading.references",
  "mde.section.select",
  "mde.links.repairDocument",
  "mde.writing.nextReview",
  "mde.tasks.next",
  "mde.tasks.completeSelected",
  "mde.tasks.reopenSelected",
  "mde.writing.stats",
  "mde.tasks.goTo",
  "mde.tasks.toggle",
  "mde.heading.insertLink",
  "mde.heading.copyLink",
  "mde.section.up",
  "mde.section.down",
  "mde.table.sortAscending",
  "mde.table.sortDescending",
  "mde.writing.review",
  "mde.exportBook",
  "mde.equations.reference",
  "mde.equations.number",
  "mde.table.copyTsv",
  "mde.table.copyCsv",
  "mde.table.fromTsv",
  "mde.table.fromCsv",
  "mde.wavedrom.insert",
  "mde.exportHtml",
  "mde.images.organize",
  "mde.images.review",
  "mde.links.check",
  "mde.editing.toggleBold",
  "mde.editing.toggleItalic",
  "mde.editing.toggleStrikethrough",
  "mde.editing.toggleCodeSpan",
  "mde.editing.toggleCodeBlock",
  "mde.editing.toggleHeadingUp",
  "mde.editing.toggleHeadingDown",
  "mde.editing.toggleLink",
  "mde.editing.toggleTask",
  "mde.list.onEnter",
  "mde.list.onTab",
  "mde.list.onShiftTab",
  "mde.footnote.check",
  "mde.footnote.rename",
  "mde.table.insertRowBefore",
  "mde.table.insertRowAfter",
  "mde.table.deleteRow",
  "mde.table.insertColumnBefore",
  "mde.table.insertColumnAfter",
  "mde.table.deleteColumn",
  "mde.table.alignLeft",
  "mde.table.alignCenter",
  "mde.table.alignRight",
  "mde.formatDocument",
  "mde.insertImage"
];

async function run() {
  const resultPath = process.env.ONE_MARKDOWN_WRITING_RESULT;
  const workspacePath = process.env.ONE_MARKDOWN_WRITING_WORKSPACE;
  const listRuntimePath = process.env.ONE_MARKDOWN_LIST_RUNTIME;
  const tableRuntimePath = process.env.ONE_MARKDOWN_TABLE_RUNTIME;
  if (!resultPath || !workspacePath) {
    throw new Error("Writing acceptance paths are missing.");
  }

  const result = {
    vscodeVersion: vscode.version,
    extensionHostPid: process.pid,
    commandIds: [],
    quickEditing: {},
    listEditing: {},
    footnoteNavigation: {},
    tableEditing: {},
    tableContextCache: {},
    linkValidation: {},
    editorApi: {},
    themeFolder: {},
    failures: []
  };
  const markdownConfiguration = vscode.workspace.getConfiguration("markdown");
  const markdownlintConfiguration =
    vscode.workspace.getConfiguration("mde.markdownlint");
  const listConfiguration =
    vscode.workspace.getConfiguration("oneMarkdown");
  const { ListEditingContextResolver } = require(listRuntimePath);
  const { TableEditingContextCache } = require(tableRuntimePath);

  try {
    const extension = vscode.extensions.getExtension(
      "chale.one-markdown"
    );
    if (!extension) {
      throw new Error("one-markdown extension is not installed.");
    }
    await extension.activate();
    const markdownExtension = vscode.extensions.getExtension(
      "vscode.markdown-language-features"
    );
    if (markdownExtension) {
      await markdownExtension.activate();
    }
    result.markdownLanguageExtensionActive =
      markdownExtension?.isActive === true;
    result.nativeImageSettings = await checkNativeImageSettings();
    if (process.platform === "linux" && process.env.OM_ISOLATED_XCLIP && fs.existsSync("/inputs/sample.png")) {
      const editor = await openText(workspacePath, "clipboard.md", "");
      await delay(600);
      if (vscode.window.activeColorTheme.kind !== vscode.ColorThemeKind.HighContrast) throw Error("Expected high contrast theme");
      require("node:child_process").execFileSync(process.env.OM_ISOLATED_XCLIP,
        ["-selection","clipboard","-t","image/png","-i","/inputs/sample.png"], {stdio:"ignore",timeout:3000});
      await delay(300);
      await vscode.commands.executeCommand("editor.action.clipboardPasteAction");
      for (let n=0; n<50 && editor.document.getText()===""; n++) await delay(100);
      const match = /!\[.*?\]\((image-[0-9a-f]{16}\.png)\)/.exec(editor.document.getText());
      if (!match || fs.readFileSync(path.join(workspacePath, match[1])).subarray(0,8).toString("hex") !== "89504e470d0a1a0a")
        throw Error("PNG paste failed " + JSON.stringify([editor.document.getText().slice(0,100),vscode.workspace.isTrusted,vscode.workspace.getConfiguration("oneMarkdown",editor.document.uri).get("images.pasteCompressed"),vscode.window.state.focused]));
      result.pngPasteHighContrast = true;
    }
    const commands = new Set(await vscode.commands.getCommands(true));
    const declared = extension.packageJSON.contributes.commands.map(c => c.command);
    result.manifestCommands = declared.length;
    result.commandIds = [...new Set([...commandIds, ...declared])].map(command => ({
      command,
      available: commands.has(command)
    }));
    const missing = result.commandIds.filter(item => !item.available);
    if (missing.length) {
      throw new Error(
        `Missing commands: ${missing.map(item => item.command).join(", ")}`
      );
    }

    const htmlParserLoaded = () => Object.keys(require.cache).some(name =>
      name.endsWith(path.sep + "html-parser.cjs"));
    if (htmlParserLoaded()) throw new Error("HTML parser loaded on activation");
    const reviewEditor = await openText(workspacePath, "review-links.md",
      '# Title\n\n<a id="explicit"></a>\n\n[ok](#explicit)\n[bad](#later)\n\n- [ ] TODO');
    const nextReview = async line => {
      await vscode.commands.executeCommand("mde.writing.nextReview");
      if (reviewEditor.selection.active.line !== line) throw new Error("Unexpected review line " + reviewEditor.selection.active.line);
    };
    await nextReview(5);
    if (!htmlParserLoaded()) throw new Error("Packaged HTML parser was not loaded");
    await nextReview(7);
    await nextReview(5);
    await reviewEditor.edit(edit => edit.insert(reviewEditor.document.lineAt(7).range.end, "\n\n## Later"));
    await delay(100);
    reviewEditor.selection = new vscode.Selection(0, 0, 0, 0);
    await nextReview(7);
    result.editorApi.reviewLinks = true;

    const brokenSource = '# Target\n\n[one][ref] [two][ref]\n\n[ref]: <#missing> "keep"';
    const repairEditor = await openText(workspacePath, "repair-reference.md", brokenSource);
    const repairing = vscode.commands.executeCommand("mde.links.repairDocument");
    // Select an occurrence, its new heading and the shared-definition preview.
    for (let step = 0; step < 3; step++) {
      await delay(450);
      await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
    }
    await Promise.race([repairing, delay(3000).then(() => { throw new Error("Repair picker timed out"); })]);
    await delay(150);
    commandResult(repairEditor.document.getText(), text => text === brokenSource.replace("#missing", "#target"));
    await vscode.commands.executeCommand("undo");
    await delay(150);
    commandResult(repairEditor.document.getText(), text => text === brokenSource);
    result.editorApi.linkRepair = true;

    const sections = await openText(workspacePath, "sections-v2.md", "# A\n\n## Child\n\n# B");
    sections.selection = new vscode.Selection(0, 0, 0, 0);
    await vscode.commands.executeCommand("mde.section.select");
    await delay(100);
    commandResult(sections.document.getText(sections.selection), text => text.trim() === "# A\n\n## Child");
    result.editorApi.sectionSelection = true;

    const grid = "| Key | N |\n| --- | --- |\n| a | 2 |\n| b | 3 |";
    const matrix = await openText(workspacePath, "matrix-v2.md", grid);
    matrix.selection = new vscode.Selection(2, 2, 2, 2);
    await vscode.commands.executeCommand("mde.table.transpose");
    await delay(150);
    commandResult(matrix.document.getText(), text => /Key\s*\|\s*a\s*\|\s*b/.test(text));
    await vscode.commands.executeCommand("undo");
    await delay(150);
    commandResult(matrix.document.getText(), text => text === grid);
    result.editorApi.transposeUndo = true;

    const large = await openText(workspacePath, "large-review.md",
      "# Title\n\n" + "word ".repeat(14000) + "\n\n- [ ] pending");
    await vscode.commands.executeCommand("mde.writing.nextReview");
    if (large.selection.active.line !== 4) throw new Error("Worker missed the open task");
    result.editorApi.largeReview = true;
    await vscode.commands.executeCommand("mde.section.select");
    await delay(120);
    if (large.document.getText(large.selection) !== large.document.getText()) throw new Error("Large section lookup failed");
    const counts = await vscode.commands.executeCommand("mde.writing.stats");
    if (counts?.words !== 14002 || counts.headings !== 1) throw new Error("Worker statistics failed " + JSON.stringify(counts));
    result.editorApi.workerReuse = true;

    const prose = await openText(workspacePath,"hints-v4.md","接口10MHz\n\n\x60接口10MHz\x60");
    const previousHints = listConfiguration.inspect("chineseHints")?.workspaceValue;
    try {
      await setWorkspaceSetting("oneMarkdown","chineseHints",true);
      const issues = () => vscode.languages.getDiagnostics(prose.document.uri).filter(d=>d.source==="One Markdown");
      for(let retry=0;retry<30 && issues().length<2;retry++) await delay(100);
      if (issues().length!==2 || issues().some(d=>d.range.start.line!==0)) throw Error("Unexpected prose diagnostics");
      const actions = await vscode.commands.executeCommand("vscode.executeCodeActionProvider",
        prose.document.uri, new vscode.Range(0,4,0,5), "quickfix");
      const fix = actions?.find(a => a.edit?.get(prose.document.uri)?.some(e =>
        e.range.start.line===0 && e.range.start.character===4 && e.range.isEmpty && e.newText===" "));
      if (!fix || !await vscode.workspace.applyEdit(fix.edit)) throw Error("Missing unit Quick Fix " + JSON.stringify(actions));
      await delay(200);
      commandResult(prose.document.getText(),s=>s.startsWith("接口10 MHz"));
      await vscode.commands.executeCommand("undo");
      await delay(180);
      commandResult(prose.document.getText(),s=>s.startsWith("接口10MHz"));
      result.editorApi.chineseQuickFix = true;
    } finally {
      await setWorkspaceSetting("oneMarkdown","chineseHints",previousHints);
    }

    const taskSource = "# Tasks\n- [ ] A\n- [X] B\n- [ ] C\n- [ ] D";
    const tasks = await openText(workspacePath, "task-actions.md", taskSource);
    await vscode.commands.executeCommand("mde.tasks.browse", "next");
    if (tasks.selection.active.line !== 1) throw new Error("Next task did not select A");
    tasks.selections = [new vscode.Selection(1, 0, 2, 0), new vscode.Selection(3, 3, 3, 4)];
    await vscode.commands.executeCommand("mde.tasks.completeSelected");
    await delay(100);
    commandResult(tasks.document.getText(), text =>
      text === "# Tasks\n- [x] A\n- [X] B\n- [x] C\n- [ ] D");
    tasks.selection = new vscode.Selection(0, 0, 0, 0);
    await vscode.commands.executeCommand("mde.tasks.next");
    if (tasks.selection.active.line !== 4) throw new Error("Task cache did not refresh after editing");
    await vscode.commands.executeCommand("undo");
    await delay(150);
    commandResult(tasks.document.getText(), text => text === taskSource);
    tasks.selection = new vscode.Selection(2, 0, 3, 0);
    await vscode.commands.executeCommand("mde.tasks.setStatus", "invalid");
    commandResult(tasks.document.getText(), text => text === taskSource);
    await vscode.commands.executeCommand("mde.tasks.setStatus", "reopenSelected");
    await delay(100);
    commandResult(tasks.document.getText(), text => text === taskSource.replace("[X]", "[ ]"));
    tasks.selection = new vscode.Selection(4, 0, 4, 0);
    await vscode.commands.executeCommand("mde.tasks.next");
    if (tasks.selection.active.line !== 1) throw new Error("Next task did not wrap to A");
    result.editorApi.taskActions = true;

    const writing = await openText(workspacePath, "writing-tools.md", "# 一\n\n# Two\n\nSee ");
    const stats = await vscode.commands.executeCommand("mde.writing.stats");
    if (stats?.headings !== 2 || stats.han !== 1) throw new Error("Unexpected writing statistics");
    const review = await vscode.commands.executeCommand("mde.writing.review");
    if (review?.length !== 0) throw new Error("Expected a clean preflight");
    const combinedReview = await vscode.commands.executeCommand("mde.writing.preflight", "review");
    if (combinedReview?.length !== 0) throw new Error("Combined preflight lost its result");
    const end = writing.document.positionAt(writing.document.getText().length);
    writing.selection = new vscode.Selection(end, end);
    await vscode.commands.executeCommand("mde.heading.insertLink", "一");
    await delay(100);
    if (!writing.document.getText().endsWith("See [一](#一)")) throw new Error("Heading link failed");
    writing.selection = new vscode.Selection(2, 0, 2, 0);
    await vscode.commands.executeCommand("mde.section.up");
    await delay(100);
    commandResult(writing.document.getText(), text => text === "# Two\n\nSee [一](#一)\n\n# 一");
    await vscode.commands.executeCommand("undo");
    await delay(150);
    commandResult(writing.document.getText(), text => text === "# 一\n\n# Two\n\nSee [一](#一)");
    const tableSource = "| N | Name |\n|---|---|\n|10|b|\n|2|a|";
    const sorted = await openText(workspacePath, "sort-rows.md", tableSource);
    sorted.selection = new vscode.Selection(2, 1, 2, 1);
    await vscode.commands.executeCommand("mde.table.sortAscending");
    await delay(150);
    commandResult(sorted.document.getText(), text => text.endsWith("|2|a|\n|10|b|"));
    await vscode.commands.executeCommand("undo");
    await delay(150);
    commandResult(sorted.document.getText(), text => text === tableSource);
    sorted.selection = new vscode.Selection(2, 1, 2, 1);
    await vscode.commands.executeCommand("mde.table.sort", "sortAscending");
    await delay(150);
    commandResult(sorted.document.getText(), text => text.endsWith("|2|a|\n|10|b|"));
    await vscode.commands.executeCommand("undo");
    await delay(150);
    commandResult(sorted.document.getText(), text => text === tableSource);
    sorted.selection = new vscode.Selection(2, 1, 2, 1);
    const sorting = vscode.commands.executeCommand("mde.table.sort");
    await delay(650);
    await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
    await Promise.race([sorting, delay(3000).then(() => { throw new Error("Sort picker timed out"); })]);
    await delay(150);
    commandResult(sorted.document.getText(), text => text.endsWith("|2|a|\n|10|b|"));
    await vscode.commands.executeCommand("undo");
    await delay(150);
    commandResult(sorted.document.getText(), text => text === tableSource);
    result.editorApi.combinedCommands = true;
    result.editorApi.writingTools = true;

    const equationEditor = await openText(workspacePath, "formula.md", "$$x=1$$\n\nSee ");
    const resourceLoaded = () => Object.keys(require.cache).some(name =>
      name.endsWith(path.sep + "resource-commands.cjs"));
    if (resourceLoaded()) throw new Error("Resource commands loaded before first use.");
    await vscode.commands.executeCommand("mde.links.check", equationEditor.document.uri);
    result.editorApi.lazyResourceCommands = resourceLoaded();
    if (!result.editorApi.lazyResourceCommands) throw new Error("Packaged resource commands did not load.");
    await vscode.commands.executeCommand("mde.equations.number");
    const equationEnd = equationEditor.document.positionAt(equationEditor.document.getText().length);
    equationEditor.selection = new vscode.Selection(equationEnd, equationEnd);
    await vscode.commands.executeCommand("mde.equations.reference", "eq-1");
    result.editorApi.equationReference = equationEditor.document.getText().endsWith("See [(1)](#eq-1)");
    if (!result.editorApi.equationReference) throw new Error("Equation reference insertion failed.");

    result.editorApi.convertTsv = await runEditingCommand(
      workspacePath, "convert-tsv.md", "Name\tValue\n甲\tA|B",
      "mde.table.fromTsv", text => text === "| Name | Value |\n| --- | --- |\n| 甲 | A\\|B |"
    );
    const waveEditor = await openText(workspacePath, "wave.md", "# Timing\n\nEnd");
    waveEditor.selection = new vscode.Selection(1, 0, 1, 0);
    await vscode.commands.executeCommand("mde.wavedrom.insert", "WaveDrom · Register");
    const inserted = waveEditor.document.getText().replace(/\r\n/g, "\n");
    result.editorApi.waveTemplate = inserted.startsWith("# Timing\n```wavedrom\n") &&
      inserted.includes("bits: 8") && inserted.endsWith("```\nEnd");
    const completion = await vscode.commands.executeCommand(
      "vscode.executeCompletionItemProvider", waveEditor.document.uri, new vscode.Position(3, 2)
    );
    result.editorApi.waveCompletion = completion?.items.some(item =>
      item.label === "reg" && item.detail === "WaveDrom");
    if (!result.editorApi.waveTemplate || !result.editorApi.waveCompletion) {
      throw new Error("WaveDrom insertion or source completion failed: " + JSON.stringify(result.editorApi));
    }
    await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup");
    await delay(100);
    result.undoContext = { focused: vscode.window.state.focused, active: vscode.window.activeTextEditor?.document.fileName, dirty: waveEditor.document.isDirty };
    const insertedVersion = waveEditor.document.version;
    await vscode.commands.executeCommand("undo");
    // The extension host may receive the document delta after the command resolves.
    const deadline = Date.now() + 2000;
    while (waveEditor.document.version === insertedVersion && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    if (waveEditor.document.getText().replace(/\r\n/g, "\n") !== "# Timing\n\nEnd") {
      throw new Error("WaveDrom insertion was not undone as one edit. Content " + JSON.stringify(waveEditor.document.getText()));
    }

    result.quickEditing.bold = await runEditingCommand(
      workspacePath,
      "quick-bold.md",
      "word",
      "mde.editing.toggleBold",
      text => text === "**word**"
    );
    result.quickEditing.italic = await runEditingCommand(
      workspacePath,
      "quick-italic.md",
      "word",
      "mde.editing.toggleItalic",
      text => text === "*word*"
    );
    result.quickEditing.strikethrough = await runEditingCommand(
      workspacePath,
      "quick-strike.md",
      "word",
      "mde.editing.toggleStrikethrough",
      text => text === "~~word~~"
    );
    result.quickEditing.codeSpan = await runEditingCommand(
      workspacePath,
      "quick-code-span.md",
      "word",
      "mde.editing.toggleCodeSpan",
      text => text === "`word`"
    );
    result.quickEditing.codeBlock = await runEditingCommand(
      workspacePath,
      "quick-code-block.md",
      "word",
      "mde.editing.toggleCodeBlock",
      text => {
        const normalized = text.replace(/\r\n/g, "\n");
        return normalized.startsWith("```\n") && normalized.endsWith("\n```");
      }
    );
    result.quickEditing.headingUp = await runEditingCommand(
      workspacePath,
      "quick-heading-up.md",
      "Title",
      "mde.editing.toggleHeadingUp",
      text => text === "# Title"
    );
    result.quickEditing.headingDown = await runEditingCommand(
      workspacePath,
      "quick-heading-down.md",
      "# Title",
      "mde.editing.toggleHeadingDown",
      text => text === "Title"
    );
    result.quickEditing.link = await runEditingCommand(
      workspacePath,
      "quick-link.md",
      "word",
      "mde.editing.toggleLink",
      text => text === "[word]()"
    );
    result.quickEditing.task = await runEditingCommand(
      workspacePath,
      "quick-task.md",
      "- item",
      "mde.editing.toggleTask",
      text => text === "- [ ] item"
    );

    await markdownlintConfiguration.update(
      "diagnosticsMode",
      "never",
      vscode.ConfigurationTarget.Workspace
    );
    result.listEditing.bullet = await runCursorCommand(
      workspacePath,
      "list-bullet.md",
      "- item",
      "mde.list.onEnter",
      text => text === "- item\n- "
    );
    result.listEditing.taskReset = await runCursorCommand(
      workspacePath,
      "list-task.md",
      "- [x] done",
      "mde.list.onEnter",
      text => text === "- [x] done\n- [ ] "
    );
    result.listEditing.indent = await runCursorCommand(
      workspacePath,
      "list-indent.md",
      "- item",
      "mde.list.onTab",
      text => text === "  - item"
    );
    result.listEditing.shiftTab = await runCursorCommand(
      workspacePath,
      "list-shift-tab.md",
      "  - item",
      "mde.list.onShiftTab",
      text => text === "- item"
    );
    const footnoteSource = [
      "First[^note] and second[^note].",
      "",
      "[^note]: Definition.",
      ""
    ].join("\r\n");
    const footnoteEditor = await openText(
      workspacePath,
      "footnote-navigation.md",
      footnoteSource
    );
    const footnotePosition = footnoteEditor.document.positionAt(
      footnoteSource.indexOf("[^note]") + 3
    );
    const footnoteDefinitions = await vscode.commands.executeCommand(
      "vscode.executeDefinitionProvider",
      footnoteEditor.document.uri,
      footnotePosition
    );
    const footnoteReferences = await vscode.commands.executeCommand(
      "vscode.executeReferenceProvider",
      footnoteEditor.document.uri,
      footnotePosition,
      true
    );
    result.footnoteNavigation.definitionFound =
      Array.isArray(footnoteDefinitions) &&
      footnoteDefinitions.length === 1;
    result.footnoteNavigation.referenceCount =
      Array.isArray(footnoteReferences)
        ? footnoteReferences.length
        : 0;
    result.footnoteNavigation.referencesAndDeclaration =
      Array.isArray(footnoteReferences) &&
      footnoteReferences.length >= 3;
    if (
      !result.footnoteNavigation.definitionFound ||
      !result.footnoteNavigation.referencesAndDeclaration
    ) {
      throw new Error(
        `Footnote providers failed: ${JSON.stringify(result.footnoteNavigation)}`
      );
    }
    const tableEditor = await openText(
      workspacePath,
      "table-editing.md",
      [
        "# Table",
        "",
        "| A | B |",
        "| --- | --- |",
        "| one | two |",
        ""
      ].join("\n")
    );
    const tableBefore = tableEditor.document.getText();
    result.tableEditing.before = tableBefore;
    const tableCursor = tableEditor.document.positionAt(
      tableBefore.indexOf("two") + 1
    );
    tableEditor.selection = new vscode.Selection(tableCursor, tableCursor);
    await delay(100);
    await vscode.commands.executeCommand("mde.table.alignCenter");
    const centeredTable = tableEditor.document.getText();
    result.tableEditing.alignCenter =
      /^\|[-: ]+\| :---: \|$/m.test(centeredTable);
    await vscode.commands.executeCommand("mde.table.align", "alignRight");
    result.tableEditing.continuousSecondColumn =
      /^\| --- \| ---: \|$/m.test(tableEditor.document.getText());
    await vscode.commands.executeCommand("undo");
    await vscode.commands.executeCommand("undo");
    const tableAfterUndo = tableEditor.document.getText();
    result.tableEditing.after = tableAfterUndo;
    result.tableEditing.undoRestored = tableAfterUndo === tableBefore;
    await vscode.commands.executeCommand("mde.table.insert", "insertRowAfter");
    result.tableEditing.insertRowAfter =
      tableEditor.document.getText().split(/\r?\n/).filter(line =>
        line.startsWith("|")
      ).length === 4;
    if (!result.tableEditing.alignCenter ||
        !result.tableEditing.continuousSecondColumn ||
        !result.tableEditing.undoRestored ||
        !result.tableEditing.insertRowAfter) {
      throw new Error(`Table source commands failed: ${JSON.stringify(result.tableEditing)}`);
    }
    result.auditRegressions = await require("./audit-regressions.cjs").runAuditRegressions(workspacePath);
    result.tableContextCache = await measureTableContextCache(
      workspacePath,
      TableEditingContextCache
    );
    result.largeDocument = await measureLargeDocumentEditing(
      workspacePath,
      listConfiguration,
      ListEditingContextResolver
    );
    if (
      !result.largeDocument.thresholds.paragraphResolverBelow10ms ||
      !result.largeDocument.thresholds.listResolverBelow10ms
    ) {
      throw new Error(
        `The list context resolver exceeded its 10 ms p95 budget: ${JSON.stringify(result.largeDocument)}`
      );
    }

    const linkPath = path.join(workspacePath, "link-validation.md");
    await write(
      linkPath,
      [
        "# Links",
        "",
        "[missing file](./does-not-exist.md)",
        "",
        "[missing fragment](#missing-header)",
        ""
      ].join("\n")
    );
    const linkDocument = await openSource(linkPath);
    result.linkValidation.defaultEnabled = markdownConfiguration.get(
      "validate.enabled",
      null
    );
    if (result.linkValidation.defaultEnabled !== true) {
      throw new Error("markdown.validate.enabled did not receive the one-markdown default.");
    }

    const firstDiagnostics = await waitForDiagnostics(
      linkDocument.uri,
      diagnostics => diagnostics.some(isLinkValidationDiagnostic),
      20_000
    );
    result.linkValidation.missingFileDiagnosticCodes = firstDiagnostics
      .filter(isLinkValidationDiagnostic)
      .map(diagnosticCode);
    result.linkValidation.allDiagnostics = firstDiagnostics.map(item => ({
      code: diagnosticCode(item),
      message: diagnosticMessage(item),
      source: String(item.source ?? "")
    }));
    result.linkValidation.missingFileDiagnosticObserved =
      result.linkValidation.missingFileDiagnosticCodes.length > 0;

    await setWorkspaceSetting("markdown", "validate.enabled", false);
    const explicitFalse = await waitForDiagnostics(
      linkDocument.uri,
      diagnostics => !diagnostics.some(isLinkValidationDiagnostic),
      8_000
    );
    result.linkValidation.explicitFalseCleared = !explicitFalse.some(
      isLinkValidationDiagnostic
    );
    result.linkValidation.explicitFalseEffective = markdownConfiguration.get(
      "validate.enabled",
      null
    ) === false;

    const tocPath = path.join(workspacePath, "toc-codelens-host.md");
    await write(
      tocPath,
      [
        "# Title",
        "",
        "<!-- mde:toc -->",
        "- [Old](#old)",
        "<!-- /mde:toc -->",
        "",
        "## New",
        ""
      ].join("\n")
    );
    const tocDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(tocPath)
    );
    await vscode.window.showTextDocument(tocDocument, { preview: false });
    await delay(300);
    const rawLenses = await vscode.commands.executeCommand(
      "vscode.executeCodeLensProvider",
      tocDocument.uri
    );
    const lenses = (Array.isArray(rawLenses) ? rawLenses : [])
      .flat()
      .filter(lens => lens && typeof lens === "object");
    const tocLens = lenses.find(
      lens => lens.command?.command === "mde.toc.createOrUpdate"
    );
    result.editorApi.tocCodeLensFound = Boolean(tocLens);
    if (!tocLens) {
      throw new Error("The stale TOC CodeLens was not provided.");
    }
    await vscode.commands.executeCommand("mde.toc.createOrUpdate", tocDocument.uri);
    await delay(500);
    const tocText = tocDocument.getText().replace(/\r\n/g, "\n");
    result.editorApi.tocCodeLensUpdated =
      tocText.includes("- [New](#new)") && !tocText.includes("[Old](#old)");
    if (!result.editorApi.tocCodeLensUpdated) {
      throw new Error(`The TOC command did not update the block: ${JSON.stringify(tocText)}`);
    }

    const rangePath = path.join(workspacePath, "range-host.md");
    await write(
      rangePath,
      [
        "# Range host",
        "",
        "|A|B|",
        "| --- | --- |",
        "|1|2|",
        "",
        "After"
      ].join("\n")
    );
    const rangeDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(rangePath)
    );
    await vscode.window.showTextDocument(rangeDocument, { preview: false });
    await delay(200);
    const tableRange = new vscode.Range(
      rangeDocument.positionAt(rangeDocument.getText().indexOf("|A|B|")),
      rangeDocument.positionAt(
        rangeDocument.getText().indexOf("|1|2|") + "|1|2|".length
      )
    );
    const rangeEdits = await vscode.commands.executeCommand(
      "vscode.executeFormatRangeProvider",
      rangeDocument.uri,
      tableRange,
      { tabSize: 2, insertSpaces: true }
    );
    const edits = Array.isArray(rangeEdits) ? rangeEdits : [];
    result.editorApi.rangeFormatEditCount = edits.length;
    const workspaceEdit = new vscode.WorkspaceEdit();
    for (const edit of edits) {
      workspaceEdit.replace(rangeDocument.uri, edit.range, edit.newText);
    }
    const applied = await vscode.workspace.applyEdit(workspaceEdit);
    await delay(300);
    const rangeText = rangeDocument.getText().replace(/\r\n/g, "\n");
    result.editorApi.rangeFormatApplied = applied;
    result.editorApi.rangeFormattedTable = rangeText.includes("| A   | B   |");
    result.editorApi.rangeKeptHeading = rangeText.startsWith("# Range host\n");
    result.editorApi.rangeKeptTrailingProse = rangeText.endsWith("\nAfter");
    if (
      !applied ||
      !result.editorApi.rangeFormattedTable ||
      !result.editorApi.rangeKeptHeading ||
      !result.editorApi.rangeKeptTrailingProse
    ) {
      throw new Error(
        `Range formatting host check failed: ${JSON.stringify(result.editorApi)} ${JSON.stringify(rangeText)}`
      );
    }

    const commandRangePath = path.join(workspacePath, "range-command-host.md");
    const displayMath = "$$\nx   +   y\n\n-   z\n$$";
    await write(
      commandRangePath,
      [
        "# Command range",
        "",
        displayMath,
        "",
        "|A|B|",
        "| --- | --- |",
        "|1|2|",
        "",
        "After"
      ].join("\n")
    );
    const commandRangeDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(commandRangePath)
    );
    const commandRangeEditor = await vscode.window.showTextDocument(
      commandRangeDocument,
      { preview: false }
    );
    await delay(250);
    commandRangeEditor.selection = new vscode.Selection(
      new vscode.Position(2, 0),
      new vscode.Position(10, 6)
    );
    await vscode.commands.executeCommand("editor.action.formatSelection");
    await delay(800);
    const commandRangeText = commandRangeDocument
      .getText()
      .replace(/\r\n/g, "\n");
    result.editorApi.formatSelectionCommandTable =
      commandRangeText.includes("| A   | B   |");
    result.editorApi.formatSelectionCommandText = commandRangeText;
    result.editorApi.formatSelectionKeptMath =
      commandRangeText.startsWith(`# Command range\n\n${displayMath}\n\n|`);
    if (
      !result.editorApi.formatSelectionCommandTable ||
      !result.editorApi.formatSelectionKeptMath
    ) {
      throw new Error(
        `Format Selection command did not format: ${JSON.stringify(commandRangeText)}`
      );
    }

    const palette = accent => ({
      background: "#ffffff",
      foreground: "#111111",
      heading: "#222222",
      muted: "#777777",
      border: "#dddddd",
      accent,
      surface: "#f8f8f8",
      codeBackground: "#f0f0f0",
      codeForeground: "#111111",
      inlineCode: "#cc0000",
      tableHeader: "#f0f0f0",
      blockquoteBackground: "#fafafa",
      diagramBackground: "#ffffff"
    });
    const themeFolder = path.join(workspacePath, "theme-folder");
    const themeA = path.join(themeFolder, "a.json");
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(themeFolder));
    await write(themeA, JSON.stringify({
      name: "Theme A",
      light: palette("#aa0000"),
      dark: palette("#bb0000")
    }));
    await write(path.join(themeFolder, "b.json"), JSON.stringify({
      themes: [{
        name: "Theme B",
        light: palette("#00aa00"),
        dark: palette("#00bb00")
      }]
    }));
    await setWorkspaceSetting("oneMarkdown", "customThemeFolder", themeFolder);
    await setWorkspaceSetting("oneMarkdown", "customThemeName", "Theme A");
    await vscode.commands.executeCommand("mde.theme.files", "reloadFolder");
    await delay(800);
    const themeConfiguration = vscode.workspace.getConfiguration("oneMarkdown");
    const generatedPath = themeConfiguration.get("customThemePath", "");
    result.themeFolder.generatedPath = generatedPath;
    result.themeFolder.selected = themeConfiguration.get("customThemeName", "");
    const generated = JSON.parse(
      new TextDecoder().decode(
        await vscode.workspace.fs.readFile(vscode.Uri.file(generatedPath))
      )
    );
    result.themeFolder.initialNames = generated.themes.map(theme => theme.label);
    result.themeFolder.initialAccent = generated.themes
      .find(theme => theme.label === "Theme A")?.light.accent;
    if (!result.themeFolder.initialNames.includes("Theme A") ||
        !result.themeFolder.initialNames.includes("Theme B")) {
      throw new Error(`Theme folder reload missed themes: ${JSON.stringify(result.themeFolder)}`);
    }
    await write(themeA, JSON.stringify({
      name: "Theme A",
      light: palette("#cc0000"),
      dark: palette("#dd0000")
    }));
    await delay(3500);
    const refreshed = JSON.parse(
      new TextDecoder().decode(
        await vscode.workspace.fs.readFile(vscode.Uri.file(generatedPath))
      )
    );
    result.themeFolder.watchedAccent = refreshed.themes
      .find(theme => theme.label === "Theme A")?.light.accent;
    result.themeFolder.watcherUpdated =
      result.themeFolder.watchedAccent === "#cc0000";
    if (!result.themeFolder.watcherUpdated) {
      throw new Error(`Theme folder watcher did not update: ${JSON.stringify(result.themeFolder)}`);
    }
  } catch (error) {
    result.failures.push(error instanceof Error
      ? error.stack ?? error.message
      : String(error));
  } finally {
    await markdownlintConfiguration.update(
      "diagnosticsMode",
      undefined,
      vscode.ConfigurationTarget.Workspace
    );
    await listConfiguration.update(
      "listEditing.enabled",
      undefined,
      vscode.ConfigurationTarget.Workspace
    );
    await setWorkspaceSetting("markdown", "validate.enabled", undefined);
    result.success = result.failures.length === 0;
    fs.mkdirSync(path.dirname(resultPath), { recursive: true });
    fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`);
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  }

  if (!result.success) {
    throw new Error(result.failures.join("\n"));
  }
}

// Exercise the installed host's configuration without reading the clipboard.
async function checkNativeImageSettings() {
  const defaults = {
    "editor.filePaste.enabled": "smart",
    "editor.filePaste.copyIntoWorkspace": "mediaFiles",
    "editor.drop.enabled": "smart",
    "editor.drop.copyIntoWorkspace": "mediaFiles"
  };
  const config = () => vscode.workspace.getConfiguration("markdown");
  for (const [key, expected] of Object.entries(defaults)) {
    if (config().inspect(key)?.defaultValue !== expected) {
      throw new Error(`Missing or changed native default for markdown.${key}`);
    }
  }
  const pasteKeys = ["editor.filePaste.enabled", "editor.filePaste.copyIntoWorkspace"];
  const original = pasteKeys.map(key => config().inspect(key).workspaceValue);
  const values = () => Object.fromEntries(Object.keys(defaults).map(key => [key, config().get(key)]));
  const before = values();
  try {
    for (const key of pasteKeys) {
      await setWorkspaceSetting("markdown", key, "never");
    }
    const disabled = values();
    if (pasteKeys.some(key => disabled[key] !== "never") ||
        disabled["editor.drop.enabled"] !== before["editor.drop.enabled"] ||
        disabled["editor.drop.copyIntoWorkspace"] !== before["editor.drop.copyIntoWorkspace"]) {
      throw new Error(`Paste and drop settings are not independent: ${JSON.stringify(disabled)}`);
    }
    return { before, disabled };
  } finally {
    for (const [index, key] of pasteKeys.entries()) {
      await setWorkspaceSetting("markdown", key, original[index]);
    }
  }
}

async function runEditingCommand(
  workspacePath,
  fileName,
  source,
  command,
  predicate
) {
  const editor = await openText(workspacePath, fileName, source);
  editor.selection = new vscode.Selection(
    editor.document.positionAt(0),
    editor.document.positionAt(source.length)
  );
  await vscode.commands.executeCommand(command);
  return commandResult(editor.document.getText(), predicate);
}

async function runCursorCommand(
  workspacePath,
  fileName,
  source,
  command,
  predicate
) {
  const editor = await openText(workspacePath, fileName, source);
  const end = editor.document.positionAt(source.length);
  editor.selection = new vscode.Selection(end, end);
  await delay(100);
  await vscode.commands.executeCommand(command);
  return commandResult(editor.document.getText(), predicate);
}

async function openText(workspacePath, fileName, source) {
  const filePath = path.join(workspacePath, fileName);
  await write(filePath, source);
  return openSource(filePath);
}

async function openSource(filePath) {
  const document = await vscode.workspace.openTextDocument(
    vscode.Uri.file(filePath)
  );
  const editor = await vscode.window.showTextDocument(document, {
    preview: false
  });
  await delay(200);
  return editor;
}

function commandResult(text, predicate) {
  const normalized = text.replace(/\r\n/g, "\n");
  const passed = predicate(text) || predicate(normalized);
  if (!passed) {
    throw new Error(`Unexpected command result: ${JSON.stringify(text)}`);
  }
  return { passed, text };
}

async function waitForDiagnostics(uri, predicate, timeoutMilliseconds) {
  const deadline = Date.now() + timeoutMilliseconds;
  let latest = [];
  while (Date.now() < deadline) {
    latest = vscode.languages.getDiagnostics(uri);
    if (predicate(latest)) {
      return latest;
    }
    await delay(200);
  }
  return latest;
}

function isLinkValidationDiagnostic(diagnostic) {
  const code = diagnosticCode(diagnostic);
  const message = diagnosticMessage(diagnostic);
  return code === "link.no-such-file" ||
    code === "link.no-such-header-in-own-file" ||
    /does not exist at path|could not find file|no header found/i.test(
      message
    );
}

function diagnosticCode(diagnostic) {
  const code = diagnostic.code;
  if (code && typeof code === "object" && "value" in code) {
    return String(code.value);
  }
  return String(code ?? "");
}

function diagnosticMessage(diagnostic) {
  return String(diagnostic.message ?? "");
}

async function measureTableContextCache(
  workspacePath,
  TableEditingContextCache
) {
  // Nearest-rank P95 is the maximum with fewer than 20 samples.
  const sampleCount = 60;
  const targetBytes = 162_026;
  const paragraphs = [];
  for (let index = 0; index < 6_000; index += 1) {
    paragraphs.push(`# H${index}\n\nP${index}\n`);
  }
  let prefix = paragraphs.join("\n");
  if (prefix.length < targetBytes - 160) {
    prefix += `\n${"x".repeat(targetBytes - 160 - prefix.length)}\n`;
  }
  const table = [
    "| A | B | C |",
    "| --- | :---: | ---: |",
    "| one | two | three |",
    ""
  ].join("\n");
  let source = `${prefix}\n${table}`;
  if (Buffer.byteLength(source) < targetBytes) {
    const padding = "x".repeat(targetBytes - Buffer.byteLength(source));
    source = `${source.slice(0, prefix.length)}${padding}${source.slice(prefix.length)}`;
  }
  const editor = await openText(
    workspacePath,
    "table-context-cache.md",
    source
  );
  source = editor.document.getText();
  const initialSourceBytes = Buffer.byteLength(source);
  const offset = source.indexOf("two");
  const cache = new TableEditingContextCache(2);
  let sourceReads = 0;
  const firstStarted = performance.now();
  const first = cache.getContext(
    editor.document.uri.toString(),
    editor.document.version,
    { start: offset, end: offset + 1 },
    () => {
      sourceReads += 1;
      return source;
    }
  );
  const firstParseMs = performance.now() - firstStarted;
  const samples = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const at = offset + (index % 3);
    const started = performance.now();
    const context = cache.getContext(
      editor.document.uri.toString(),
      editor.document.version,
      { start: at, end: at },
      () => {
        sourceReads += 1;
        return source;
      }
    );
    samples.push(performance.now() - started);
    if (!context) {
      throw new Error("The cached table host context disappeared.");
    }
  }
  if (!first || sourceReads !== 1) {
    throw new Error(
      `Expected one table source read, received ${sourceReads}.`
    );
  }
  const cached = summarizeSamples(samples);
  const incrementalSamples = [];
  const documentKey = editor.document.uri.toString();
  let currentEditStarted = 0;
  let observedEvents = [];
  const eventDelivery = {
    immediate: 0,
    delayed: 0,
    maxDelayMs: 0,
    emptyChangeEvents: 0,
    multiChangeEvents: 0,
    sameDocumentIdentity: 0,
    matchedByUriOnly: 0
  };
  const listener = vscode.workspace.onDidChangeTextDocument(event => {
    if (event.document.uri.toString() === documentKey) {
      if (event.contentChanges.length === 0) {
        eventDelivery.emptyChangeEvents += 1;
      } else if (event.contentChanges.length > 1) {
        eventDelivery.multiChangeEvents += 1;
      }
      observedEvents.push({
        event,
        deliveredMs: performance.now() - currentEditStarted
      });
      if (event.document === editor.document) {
        eventDelivery.sameDocumentIdentity += 1;
      } else {
        eventDelivery.matchedByUriOnly += 1;
      }
    }
  });
  try {
    for (let index = 0; index < sampleCount; index += 1) {
      const text = editor.document.getText();
      const at = text.indexOf("two") + 3;
      const position = editor.document.positionAt(at);
      const beforeVersion = editor.document.version;
      observedEvents = [];
      currentEditStarted = performance.now();
      const editApplied = await editor.edit(builder =>
        builder.insert(position, "x")
      );
      const afterEditAwait = performance.now();
      const afterText = editor.document.getText();
      const afterVersion = editor.document.version;
      if (!editApplied) {
        throw new Error(
          `VS Code rejected the incremental table edit: ${JSON.stringify({
            index,
            beforeVersion,
            afterVersion,
            textChanged: afterText !== text
          })}`
        );
      }
      if (afterText === text || afterVersion === beforeVersion) {
        throw new Error(
          `The incremental edit returned true without changing the document: ${JSON.stringify({
            index,
            beforeVersion,
            afterVersion,
            textChanged: afterText !== text
          })}`
        );
      }
      while (
        !observedEvents.some(({ event }) =>
          event.document.version === afterVersion &&
          event.contentChanges.some(change =>
            change.text === "x" &&
            change.rangeLength === 0 &&
            change.range.start.line === position.line &&
            change.range.start.character === position.character
          )
        ) &&
        performance.now() - currentEditStarted < 250
      ) {
        await delay(5);
      }
      // VS Code can emit a later empty event after the event carrying this
      // edit. Select by version and source range instead of by arrival order.
      const matching = observedEvents.find(({ event }) =>
        event.document.version === afterVersion &&
        event.contentChanges.some(change =>
          change.text === "x" &&
          change.rangeLength === 0 &&
          change.range.start.line === position.line &&
          change.range.start.character === position.character
        )
      );
      const deliveryMs = matching?.deliveredMs ??
        performance.now() - currentEditStarted;
      const event = matching?.event;
      if (!event || event.contentChanges.length !== 1) {
        throw new Error(
          `The incremental table edit event was not observed: ${JSON.stringify({
            index,
            editApplied,
            beforeVersion,
            afterVersion,
            beforeBytes: Buffer.byteLength(text),
            afterBytes: Buffer.byteLength(afterText),
            eventCount: observedEvents.length,
            deliveryMs,
            eventDelivery,
            observedEvents: observedEvents.map(({ event, deliveredMs }) => ({
              version: event.document.version,
              contentChanges: event.contentChanges.map(change => ({
                rangeLength: change.rangeLength,
                text: change.text
              })),
              deliveredMs
            }))
          })}`
        );
      }
      if (matching.deliveredMs <= afterEditAwait - currentEditStarted) {
        eventDelivery.immediate += 1;
      } else {
        eventDelivery.delayed += 1;
        eventDelivery.maxDelayMs = Math.max(
          eventDelivery.maxDelayMs,
          deliveryMs
        );
      }
      const change = event.contentChanges[0];
      if (
        event.document.version !== afterVersion ||
        change.text !== "x" ||
        change.rangeLength !== 0 ||
        change.range.start.line !== position.line ||
        change.range.start.character !== position.character
      ) {
        throw new Error(
          `The incremental table edit event did not match the applied edit: ${JSON.stringify({
            index,
            eventVersion: event.document.version,
            afterVersion,
            changeText: change.text,
            changeStart: change.range.start,
            expectedStart: position
          })}`
        );
      }
      source = editor.document.getText();
      const started = performance.now();
      const applied = cache.applyChange(
        editor.document.uri.toString(),
        editor.document.version,
        {
          startLine: change.range.start.line,
          endLine: change.range.end.line,
          rangeLength: change.rangeLength,
          text: change.text
        },
        () => {
          sourceReads += 1;
          return source;
        }
      );
      incrementalSamples.push(performance.now() - started);
      if (!applied) {
        throw new Error("The incremental table context update was rejected.");
      }
      const context = cache.getContext(
        editor.document.uri.toString(),
        editor.document.version,
        { start: at + 1, end: at + 1 },
        () => {
          throw new Error("Incremental host context must not reread source.");
        }
      );
      if (!context) {
        throw new Error("The incremental table host context disappeared.");
      }
    }
  } finally {
    listener.dispose();
  }
  if (sourceReads !== sampleCount + 1 || cache.incrementalCount !== sampleCount) {
    throw new Error(
      `Unexpected incremental reads/counts: ${sourceReads}/${cache.incrementalCount}.`
    );
  }
  const incremental = summarizeSamples(incrementalSamples);
  if (cached.p95Ms >= 10 || incremental.p95Ms >= 10) {
    throw new Error(
      `Table host performance exceeded 10 ms: ${JSON.stringify({ cached, incremental })}`
    );
  }
  return {
    sourceBytes: initialSourceBytes,
    firstParseMs,
    sourceReads,
    cacheEntries: cache.size,
    parseCount: cache.parseCount,
    incrementalCount: cache.incrementalCount,
    cached,
    incremental,
    eventDelivery,
    under10ms: cached.p95Ms < 10 && incremental.p95Ms < 10
  };
}

function summarizeSamples(samples) {
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    samplesMs: samples,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted.at(-1) ?? 0
  };
}

async function measureLargeDocumentEditing(
  workspacePath,
  listConfiguration,
  ListEditingContextResolver
) {
  const lines = [];
  for (let index = 0; index < 1_600; index += 1) {
    lines.push(
      `## Heading ${index}`,
      `- item ${index} with ordinary list body text`,
      `paragraph ${index} with ordinary Markdown body text`,
      ""
    );
  }
  const source = lines.join("\n");
  const filePath = path.join(workspacePath, "large-editing.md");
  await write(filePath, source);
  const document = await vscode.workspace.openTextDocument(
    vscode.Uri.file(filePath)
  );
  const editor = await vscode.window.showTextDocument(document, {
    preview: false
  });
  await delay(300);

  const paragraphLine = document
    .getText()
    .split(/\r?\n/)
    .findIndex(line => line.startsWith("paragraph "));
  const paragraphEnd = document.lineAt(paragraphLine).range.end;
  editor.selection = new vscode.Selection(paragraphEnd, paragraphEnd);
  await delay(250);
  const paragraphEnabled = await measureTyping(editor, 15);
  const paragraphResolver = await measureResolverCalls(
    editor,
    ListEditingContextResolver,
    15
  );

  const listLine = document
    .getText()
    .split(/\r?\n/)
    .findIndex(line => line.startsWith("- item "));
  const listEnd = document.lineAt(listLine).range.end;
  editor.selection = new vscode.Selection(listEnd, listEnd);
  await delay(350);
  const listEnabled = await measureTyping(editor, 15);
  const listResolver = await measureResolverCalls(
    editor,
    ListEditingContextResolver,
    15
  );

  await listConfiguration.update(
    "listEditing.enabled",
    false,
    vscode.ConfigurationTarget.Workspace
  );
  await delay(200);
  const disabledParagraphEnd = document.lineAt(paragraphLine).range.end;
  editor.selection = new vscode.Selection(
    disabledParagraphEnd,
    disabledParagraphEnd
  );
  await delay(200);
  const paragraphDisabled = await measureTyping(editor, 15);
  const disabledListEnd = document.lineAt(listLine).range.end;
  editor.selection = new vscode.Selection(disabledListEnd, disabledListEnd);
  await delay(200);
  const listDisabled = await measureTyping(editor, 15);

  const threshold = 10;
  const paragraphOverheadP50 =
    paragraphEnabled.p50Ms - paragraphDisabled.p50Ms;
  const paragraphOverheadP95 =
    paragraphEnabled.p95Ms - paragraphDisabled.p95Ms;
  const listOverheadP50 = listEnabled.p50Ms - listDisabled.p50Ms;
  const listOverheadP95 = listEnabled.p95Ms - listDisabled.p95Ms;
  return {
    bytes: Buffer.byteLength(source),
    paragraph: {
      enabled: paragraphEnabled,
      disabled: paragraphDisabled,
      resolver: paragraphResolver,
      overheadP50Ms: paragraphOverheadP50,
      overheadP95Ms: paragraphOverheadP95
    },
    list: {
      enabled: listEnabled,
      disabled: listDisabled,
      resolver: listResolver,
      overheadP50Ms: listOverheadP50,
      overheadP95Ms: listOverheadP95
    },
    thresholds: {
      thresholdMs: threshold,
      paragraphResolverBelow10ms: paragraphResolver.p95Ms < 10,
      listResolverBelow10ms: listResolver.p95Ms < 10,
      paragraphOverheadBounded:
        paragraphOverheadP50 < threshold &&
        paragraphOverheadP95 < threshold + 5 &&
        paragraphResolver.p95Ms < 10,
      listOverheadBounded:
        listOverheadP50 < threshold &&
        listOverheadP95 < threshold + 5 &&
        listResolver.p95Ms < 10
    }
  };
}

async function measureResolverCalls(
  editor,
  ListEditingContextResolver,
  count
) {
  const resolver = new ListEditingContextResolver();
  let lastChange;
  const listener = vscode.workspace.onDidChangeTextDocument(event => {
    if (event.document === editor.document) {
      lastChange = event;
    }
  });
  const samples = [];
  try {
    resolver.resolve(editor);
    for (let index = 0; index < count; index += 1) {
      lastChange = undefined;
      const position = editor.selection.active;
      await editor.edit(builder => builder.insert(position, "x"));
      if (!lastChange) {
        throw new Error("The resolver measurement did not receive a document change.");
      }
      const started = performance.now();
      resolver.resolve(editor, lastChange);
      samples.push(performance.now() - started);
    }
  } finally {
    listener.dispose();
  }
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    samplesMs: samples,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted.at(-1) ?? 0
  };
}

async function measureTyping(editor, count) {
  const samples = [];
  for (let index = 0; index < count; index += 1) {
    const position = editor.selection.active;
    const started = performance.now();
    await editor.edit(builder => builder.insert(position, "x"));
    samples.push(performance.now() - started);
  }
  await delay(150);
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    samplesMs: samples,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted.at(-1) ?? 0
  };
}

function percentile(sortedValues, percentileValue) {
  if (!sortedValues.length) {
    return 0;
  }
  return sortedValues[
    Math.min(
      sortedValues.length - 1,
      Math.ceil(sortedValues.length * percentileValue) - 1
    )
  ];
}

async function setWorkspaceSetting(section, key, value) {
  await vscode.workspace
    .getConfiguration(section)
    .update(key, value, vscode.ConfigurationTarget.Workspace);
  await delay(300);
}

async function write(file, text) {
  await vscode.workspace.fs.writeFile(
    vscode.Uri.file(file),
    new TextEncoder().encode(text)
  );
}

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

module.exports = { run };
