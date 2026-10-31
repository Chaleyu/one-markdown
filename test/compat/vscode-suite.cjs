"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

const productExtensionId = process.env.ONE_MARKDOWN_COMPAT_EXTENSION_ID;
const productLintSource =
  process.env.ONE_MARKDOWN_COMPAT_LINT_SOURCE ?? "one-markdown markdownlint";

const EXTENSIONS = {
  product: productExtensionId,
  allInOne: "yzhang.markdown-all-in-one",
  markdownlint: "DavidAnson.vscode-markdownlint",
  prettier: "esbenp.prettier-vscode",
  mpe: "shd101wyy.markdown-preview-enhanced"
};

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function waitUntil(predicate, timeoutMilliseconds = 5_000) {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) {
      return value;
    }
    await delay(100);
  }
  return undefined;
}

function codeValue(code) {
  return typeof code === "object" && code !== null && "value" in code
    ? String(code.value)
    : code === undefined
      ? ""
      : String(code);
}

function diagnosticRecord(diagnostic) {
  return {
    source: diagnostic.source ?? "",
    code: codeValue(diagnostic.code),
    severity: diagnostic.severity,
    line: diagnostic.range.start.line + 1,
    character: diagnostic.range.start.character + 1,
    message: diagnostic.message
  };
}

function diagnosticsFor(document) {
  return vscode.languages.getDiagnostics(document.uri).map(diagnosticRecord);
}

function countsBySource(diagnostics) {
  return diagnostics.reduce((counts, diagnostic) => {
    const source = diagnostic.source || "(none)";
    counts[source] = (counts[source] ?? 0) + 1;
    return counts;
  }, {});
}

function overlappingRules(left, right) {
  const found = [];
  for (const first of left) {
    for (const second of right) {
      if (
        first.code &&
        first.code === second.code &&
        first.line === second.line
      ) {
        found.push({
          code: first.code,
          line: first.line,
          sources: [first.source, second.source]
        });
      }
    }
  }
  return found;
}

function extensionRecord(extension) {
  return extension
    ? {
        id: extension.id,
        version: extension.packageJSON.version,
        isActive: extension.isActive,
        extensionKind: extension.extensionKind ?? null
      }
    : null;
}

function webviewTabs() {
  return vscode.window.tabGroups.all
    .flatMap(group => group.tabs)
    .filter(tab => tab.input instanceof vscode.TabInputWebview)
    .map(tab => ({
      label: tab.label,
      viewType: tab.input.viewType
    }));
}

function tabRecords() {
  return vscode.window.tabGroups.all
    .flatMap(group => group.tabs)
    .map(tab => ({
      label: tab.label,
      inputConstructor: tab.input?.constructor?.name ?? null,
      viewType:
        tab.input && "viewType" in tab.input
          ? String(tab.input.viewType)
          : null
    }));
}

function addCheck(result, name, pass, observed, required = true) {
  result.checks.push({ name, pass, required, observed });
  if (required && pass !== true) {
    result.failures.push(`${name}: ${JSON.stringify(observed)}`);
  }
}

async function withWorkspaceDefaultFormatter(document, formatterId, action) {
  const configuration = vscode.workspace.getConfiguration("editor", document.uri);
  const inspected = configuration.inspect("defaultFormatter");
  const configurationTarget =
    vscode.workspace.workspaceFolders?.length
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;
  const before =
    configurationTarget === vscode.ConfigurationTarget.Workspace
      ? inspected?.workspaceValue
      : inspected?.globalValue;
  await configuration.update(
    "defaultFormatter",
    formatterId,
    configurationTarget
  );
  try {
    return {
      configTarget:
        configurationTarget === vscode.ConfigurationTarget.Workspace
          ? "workspace"
          : "isolated-global-restored",
      ...(await action())
    };
  } finally {
    await configuration.update(
      "defaultFormatter",
      before,
      configurationTarget
    );
  }
}

async function providerRun(document, formatterId) {
  return withWorkspaceDefaultFormatter(document, formatterId, async () => {
    try {
      const edits = await vscode.commands.executeCommand(
        "vscode.executeFormatDocumentProvider",
        document.uri,
        { tabSize: 2, insertSpaces: true }
      );
      return {
        formatterId,
        ok: true,
        editCount: Array.isArray(edits) ? edits.length : null,
        edits: Array.isArray(edits)
          ? edits.slice(0, 5).map(edit => ({
              startLine: edit.range.start.line + 1,
              endLine: edit.range.end.line + 1,
              text: edit.newText
            }))
          : []
      };
    } catch (error) {
      return {
        formatterId,
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  });
}

async function run() {
  const scenario = process.env.ONE_MARKDOWN_COMPAT_SCENARIO ?? "unknown";
  const workspaceRoot = process.env.ONE_MARKDOWN_COMPAT_WORKSPACE;
  const resultPath = process.env.ONE_MARKDOWN_COMPAT_RESULT;
  const startedPath = process.env.ONE_MARKDOWN_COMPAT_STARTED_PATH;
  if (!workspaceRoot || !resultPath || !productExtensionId) {
    throw new Error(
      "ONE_MARKDOWN_COMPAT_WORKSPACE, ONE_MARKDOWN_COMPAT_RESULT, and ONE_MARKDOWN_COMPAT_EXTENSION_ID are required."
    );
  }
  if (startedPath) {
    fs.writeFileSync(
      startedPath,
      `${JSON.stringify({
        extensionHostPid: process.pid,
        startedAt: new Date().toISOString(),
        scenario
      })}\n`
    );
  }

  const result = {
    schemaVersion: 1,
    scenario,
    hostMode: process.env.ONE_MARKDOWN_COMPAT_HOST_MODE ?? "unknown",
    startedAt: new Date().toISOString(),
    vscodeVersion: vscode.version,
    platform: `${process.platform}-${process.arch}`,
    workspace: workspaceRoot,
    workspaceTrusted: vscode.workspace.isTrusted,
    workspaceTrustRequested: vscode.workspace.workspaceTrustRequested ?? null,
    extensions: {},
    extensionActivationErrors: {},
    blocked: [],
    checks: [],
    failures: [],
    diagnostics: {},
    formatter: {},
    list: {},
    preview: {},
    commands: []
  };

  try {
    for (const [name, id] of Object.entries(EXTENSIONS)) {
      const extension = vscode.extensions.getExtension(id);
      result.extensions[name] = extensionRecord(extension);
      if (extension) {
        try {
          await extension.activate();
          result.extensions[name] = extensionRecord(extension);
        } catch (error) {
          result.extensionActivationErrors[name] =
            error instanceof Error ? error.stack ?? error.message : String(error);
        }
      }
    }
    const expectedRoles = (process.env.ONE_MARKDOWN_COMPAT_EXPECTED_ROLES ?? "")
      .split(",")
      .filter(Boolean);
    for (const role of expectedRoles) {
      if (!result.extensions[role]) {
        if (!result.workspaceTrusted) {
          result.blocked.push({
            role,
            reason:
              "Installed extension is not loaded because this extension has no untrusted-workspace declaration and the isolated folder remains untrusted."
          });
        } else {
          addCheck(
            result,
            `${role} extension is loaded in a trusted host`,
            false,
            { role, id: EXTENSIONS[role] }
          );
        }
      }
    }

    const allCommands = (await vscode.commands.getCommands(true)).toSorted();
    result.commandCount = allCommands.length;
    result.commands = allCommands.filter(command =>
      command.startsWith("mde.") ||
      command.startsWith("markdown.") ||
      command.startsWith("markdownlint.") ||
      command.startsWith("prettier.") ||
      command.startsWith("markdown-preview-enhanced.")
    );
    addCheck(
      result,
      "one-markdown extension activates",
      Boolean(result.extensions.product?.isActive),
      result.extensions.product
    );
    addCheck(
      result,
      "one-markdown commands register",
      result.commands.includes("mde.lintMarkdown") &&
        result.commands.includes("mde.formatTable"),
      {
        lint: result.commands.includes("mde.lintMarkdown"),
        format: result.commands.includes("mde.formatTable")
      }
    );
    addCheck(
      result,
      "all extension activations succeed",
      Object.keys(result.extensionActivationErrors).length === 0,
      result.extensionActivationErrors
    );

    const lintDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(path.join(workspaceRoot, "lint.md"))
    );
    await vscode.window.showTextDocument(lintDocument, { preview: true });
    const officialMarkdownlint =
      Boolean(result.extensions.markdownlint?.isActive);
    await waitUntil(() => {
      const diagnostics = diagnosticsFor(lintDocument);
      return diagnostics.some(item =>
        officialMarkdownlint
          ? item.source === "markdownlint"
          : item.source === productLintSource
      )
        ? diagnostics
        : undefined;
    }, 8_000);
    const automatic = diagnosticsFor(lintDocument);
    const automaticBySource = countsBySource(automatic);
    result.diagnostics.automatic = {
      bySource: automaticBySource,
      records: automatic
    };
    addCheck(
      result,
      "automatic markdownlint diagnostics are not duplicated",
      officialMarkdownlint
        ? !automatic.some(item => item.source === productLintSource)
        : automatic.some(item => item.source === productLintSource),
      {
        officialMarkdownlint,
        bySource: automaticBySource
      }
    );

    await vscode.commands.executeCommand("mde.lintMarkdown", lintDocument.uri);
    await waitUntil(() =>
      diagnosticsFor(lintDocument).some(
        item => item.source === productLintSource
      )
    );
    const explicit = diagnosticsFor(lintDocument);
    const own = explicit.filter(item => item.source === productLintSource);
    const official = explicit.filter(item => item.source === "markdownlint");
    const overlaps = overlappingRules(own, official);
    result.diagnostics.explicit = {
      bySource: countsBySource(explicit),
      overlapCount: overlaps.length,
      overlaps,
      records: explicit
    };
    addCheck(
      result,
      "explicit one-markdown lint runs in a supported workspace",
      own.length > 0,
      countsBySource(own)
    );
    addCheck(
      result,
      "explicit mode exposes rather than hides overlaps",
      !officialMarkdownlint || overlaps.length > 0,
      {
        officialMarkdownlint,
        overlapCount: overlaps.length
      },
      false
    );

    const tableDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(path.join(workspaceRoot, "table.md"))
    );
    await vscode.window.showTextDocument(tableDocument, { preview: true });
    const tableBefore = tableDocument.getText();
    await vscode.commands.executeCommand("mde.formatTable", tableDocument.uri);
    const tableChanged = await waitUntil(
      () => tableDocument.getText() !== tableBefore,
      3_000
    );
    result.table = {
      before: tableBefore,
      after: tableDocument.getText(),
      changed: Boolean(tableChanged)
    };
    addCheck(
      result,
      "one-markdown table command edits the copied fixture",
      Boolean(tableChanged) && tableDocument.getText().includes("中文"),
      result.table
    );

    const formatDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(path.join(workspaceRoot, "format.md"))
    );
    await vscode.window.showTextDocument(formatDocument, { preview: true });
    const defaultFormatter = vscode.workspace
      .getConfiguration("editor", formatDocument.uri)
      .get("defaultFormatter", null);
    result.formatter.defaultFormatter = defaultFormatter;
    if (defaultFormatter) {
      result.formatter.defaultProvider = await providerRun(
        formatDocument,
        defaultFormatter
      );
    }

    if (result.extensions.prettier?.isActive) {
      result.formatter.prettierProvider = await providerRun(
        formatDocument,
        EXTENSIONS.prettier
      );
      addCheck(
        result,
        "Prettier document formatting provider returns edits",
        result.formatter.prettierProvider.ok &&
          (result.formatter.prettierProvider.editCount ?? 0) > 0,
        result.formatter.prettierProvider
      );
    }

    if (scenario === "one-markdown-only" || scenario === "all-four") {
      result.formatter.productProviderProbe = await providerRun(
        formatDocument,
        EXTENSIONS.product
      );
      result.formatter.productProbeMatchesPrettier =
        Boolean(result.formatter.prettierProvider) &&
        JSON.stringify(result.formatter.productProviderProbe.edits ?? []) ===
          JSON.stringify(result.formatter.prettierProvider.edits ?? []);
    }

    if (
      result.extensions.prettier?.isActive &&
      vscode.workspace.workspaceFolders?.length
    ) {
      result.formatter.userChoice =
        await runFormatterUserChoiceAcceptance(workspaceRoot);
      addCheck(
        result,
        "one-markdown selected formatter formats on save once without looping",
        result.formatter.userChoice.oneMarkdown.savedOnce &&
          result.formatter.userChoice.oneMarkdown.changesAfterSave === 0 &&
          result.formatter.userChoice.oneMarkdown.formatted,
        result.formatter.userChoice.oneMarkdown
      );
      addCheck(
        result,
        "Prettier selected formatter formats on save once without looping",
        result.formatter.userChoice.prettier.savedOnce &&
          result.formatter.userChoice.prettier.changesAfterSave === 0 &&
          result.formatter.userChoice.prettier.formatted,
        result.formatter.userChoice.prettier
      );
      addCheck(
        result,
        "isolated provider choices produce distinct configured output",
        result.formatter.userChoice.distinctOutput,
        {
          oneMarkdown: result.formatter.userChoice.oneMarkdown.text,
          prettier: result.formatter.userChoice.prettier.text
        }
      );
    }

    if (result.extensions.allInOne?.isActive) {
      result.formatter.allInOneProvider = await providerRun(
        formatDocument,
        EXTENSIONS.allInOne
      );
      const documentSymbols = await vscode.commands.executeCommand(
        "vscode.executeDocumentSymbolProvider",
        lintDocument.uri
      );
      result.sourceProviders = {
        documentSymbolCount: Array.isArray(documentSymbols)
          ? documentSymbols.length
          : null,
        documentSymbolNames: Array.isArray(documentSymbols)
          ? documentSymbols.map(symbol => symbol.name)
          : []
      };
      const toggleDocument = await vscode.workspace.openTextDocument(
        vscode.Uri.file(path.join(workspaceRoot, "list-toggle.md"))
      );
      const toggleEditor = await vscode.window.showTextDocument(toggleDocument, {
        preview: true
      });
      const toggleBefore = toggleDocument.getText();
      const toggleRange = toggleDocument.lineAt(
        toggleDocument.lineCount - 1
      ).range;
      toggleEditor.selection = new vscode.Selection(
        toggleRange.start,
        toggleRange.end
      );
      await vscode.commands.executeCommand(
        "markdown.extension.editing.toggleList"
      );
      await waitUntil(() => toggleDocument.getText() !== toggleBefore, 3_000);
      result.list.toggle = {
        before: toggleBefore,
        after: toggleDocument.getText()
      };
      addCheck(
        result,
        "All in One list provider toggles a source line",
        toggleDocument.getText() !== toggleBefore,
        result.list.toggle
      );
    }

    const listDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(path.join(workspaceRoot, "list.md"))
    );
    const editor = await vscode.window.showTextDocument(listDocument, {
      preview: true
    });
    const listBefore = listDocument.getText();
    const lastLine = listDocument.lineAt(listDocument.lineCount - 1);
    editor.selection = new vscode.Selection(lastLine.range.end, lastLine.range.end);
    const aoiEnterCommand = "markdown.extension.onEnterKey";
    result.list.commandAvailable = result.commands.includes(aoiEnterCommand);
    if (result.list.commandAvailable) {
      await vscode.commands.executeCommand(aoiEnterCommand);
      await waitUntil(() => listDocument.getText() !== listBefore, 3_000);
      const listAfter = listDocument.getText();
      result.list.before = listBefore;
      result.list.after = listAfter;
      const addedLines = listAfter.split(/\r?\n/).length -
        listBefore.split(/\r?\n/).length;
      addCheck(
        result,
        "All in One list Enter API inserts exactly one line",
        addedLines === 1,
        { addedLines, before: listBefore, after: listAfter }
      );
    } else {
      addCheck(
        result,
        "All in One list Enter command is available",
        false,
        { command: aoiEnterCommand },
        false
      );
      result.list.observation =
        "All in One did not expose markdown.extension.onEnterKey to the API.";
    }

    const nativeBefore = webviewTabs().length;
    try {
      await vscode.commands.executeCommand(
        "markdown.showPreviewToSide",
        vscode.Uri.file(path.join(workspaceRoot, "mixed-diagrams.md"))
      );
      await delay(1_500);
      result.preview.native = {
        ok: true,
        webviewTabs: webviewTabs(),
        addedWebviewTabs: webviewTabs().length - nativeBefore
      };
    } catch (error) {
      result.preview.native = {
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");

    if (result.extensions.mpe?.isActive) {
      const mpeDocument = await vscode.workspace.openTextDocument(
        vscode.Uri.file(path.join(workspaceRoot, "mixed-diagrams.md"))
      );
      await vscode.window.showTextDocument(mpeDocument, { preview: true });
      const mpeBefore = tabRecords();
      try {
        await vscode.commands.executeCommand(
          "markdown-preview-enhanced.openPreview",
          vscode.Uri.file(path.join(workspaceRoot, "mixed-diagrams.md"))
        );
        await delay(1_500);
        const mpeAfter = tabRecords();
        result.preview.mpe = {
          ok: true,
          commandResolved: true,
          tabsBefore: mpeBefore,
          tabsAfter: mpeAfter,
          addedTabs: mpeAfter.length - mpeBefore.length,
          webviewTabs: webviewTabs(),
          addedWebviewTabs:
            webviewTabs().length -
            mpeBefore.filter(tab => tab.inputConstructor === "TabInputWebview")
              .length
        };
        try {
          await vscode.commands.executeCommand(
            "markdown-preview-enhanced.syncPreview"
          );
          result.preview.mpe.syncPreview = { ok: true };
        } catch (error) {
          result.preview.mpe.syncPreview = {
            ok: false,
            error: error instanceof Error ? error.message : String(error)
          };
        }
      } catch (error) {
        result.preview.mpe = {
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        };
      }
      addCheck(
        result,
        "Markdown Preview Enhanced opens its preview webview",
        result.preview.mpe.ok === true &&
          result.preview.mpe.addedWebviewTabs === 1 &&
          result.preview.mpe.webviewTabs.some(
            tab => tab.viewType === "mainThreadWebview-markdown-preview-enhanced"
          ),
        result.preview.mpe,
        true
      );
      await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    } else {
      result.preview.mpe = { ok: null, reason: "extension not installed" };
    }

    addCheck(
      result,
      "native Markdown preview command does not throw",
      result.preview.native.ok === true,
      result.preview.native,
      false
    );
  } catch (error) {
    result.failures.push(
      error instanceof Error ? error.stack ?? error.message : String(error)
    );
  } finally {
    result.finishedAt = new Date().toISOString();
    result.success = result.failures.length === 0;
    fs.mkdirSync(path.dirname(resultPath), { recursive: true });
    fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`);
  }

  if (!result.success) {
    throw new Error(result.failures.join("\n"));
  }
}

async function runFormatterUserChoiceAcceptance(workspaceRoot) {
  const source = [
    "# Formatter choice",
    "",
    "CHOICE_MARKER alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu.",
    ""
  ].join("\n");

  const oneMarkdown = await formatOnSaveWithChoice({
    name: "one-markdown",
    filePath: path.join(workspaceRoot, "formatter-choice-one-markdown.md"),
    formatterId: EXTENSIONS.product,
    source,
    providerSettings: [
      ["oneMarkdown", "formatting.printWidth", 24],
      ["oneMarkdown", "formatting.proseWrap", "never"]
    ]
  });
  const prettier = await formatOnSaveWithChoice({
    name: "prettier",
    filePath: path.join(workspaceRoot, "formatter-choice-prettier.md"),
    formatterId: EXTENSIONS.prettier,
    source,
    providerSettings: [
      ["prettier", "printWidth", 24],
      ["prettier", "proseWrap", "always"]
    ]
  });

  return {
    selectionMethod: "isolated-workspace-settings-and-real-save",
    selectionPickerUiTested: false,
    oneMarkdown,
    prettier,
    distinctOutput: oneMarkdown.text !== prettier.text
  };
}

async function formatOnSaveWithChoice({
  name,
  filePath,
  formatterId,
  source,
  providerSettings
}) {
  await fs.promises.writeFile(filePath, source, "utf8");
  const document = await vscode.workspace.openTextDocument(
    vscode.Uri.file(filePath)
  );
  const editor = await vscode.window.showTextDocument(document, {
    preview: false
  });
  const restores = [];
  let saved = false;
  let saveCount = 0;
  let changesAfterSave = 0;
  const saveListener = vscode.workspace.onDidSaveTextDocument(savedDocument => {
    if (savedDocument.uri.toString() === document.uri.toString()) {
      saved = true;
      saveCount++;
    }
  });
  const changeListener = vscode.workspace.onDidChangeTextDocument(event => {
    if (
      saved &&
      event.document.uri.toString() === document.uri.toString()
    ) {
      changesAfterSave++;
    }
  });

  try {
    restores.push(await setWorkspaceSetting(
      "editor",
      "formatOnSave",
      true,
      document.uri
    ));
    restores.push(await setWorkspaceSetting(
      "editor",
      "defaultFormatter",
      formatterId,
      document.uri
    ));
    for (const [section, key, value] of providerSettings) {
      restores.push(await setWorkspaceSetting(
        section,
        key,
        value,
        document.uri
      ));
    }

    const end = document.positionAt(document.getText().length);
    editor.selection = new vscode.Selection(end, end);
    await editor.edit(builder => builder.insert(end, " "));
    await document.save();
    await waitUntil(() => saveCount > 0, 5_000);
    await delay(1_000);

    const text = document.getText();
    const diskText = new TextDecoder().decode(
      await vscode.workspace.fs.readFile(document.uri)
    );
    return {
      name,
      formatterId,
      providerSettings,
      text,
      diskText,
      saveCount,
      savedOnce: saveCount === 1,
      changesAfterSave,
      formatted:
        text.includes("CHOICE_MARKER") &&
        text === diskText &&
        text.endsWith("\n")
    };
  } finally {
    saveListener.dispose();
    changeListener.dispose();
    for (const restore of restores.reverse()) {
      await restore();
    }
  }
}

async function setWorkspaceSetting(section, key, value, resource) {
  const configuration = vscode.workspace.getConfiguration(section, resource);
  const before = configuration.inspect(key)?.workspaceValue;
  await configuration.update(
    key,
    value,
    vscode.ConfigurationTarget.Workspace
  );
  return () =>
    configuration.update(
      key,
      before,
      vscode.ConfigurationTarget.Workspace
    );
}

module.exports = { run };
