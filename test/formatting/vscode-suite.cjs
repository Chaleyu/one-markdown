"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

async function run() {
  const resultPath = process.env.ONE_MARKDOWN_FORMATTING_RESULT;
  const workspacePath = process.env.ONE_MARKDOWN_FORMATTING_WORKSPACE;
  if (!resultPath || !workspacePath) {
    throw new Error("Formatting test paths are missing.");
  }

  const result = {
    vscodeVersion: vscode.version,
    extensionHostPid: process.pid,
    lazyInitialization: {},
    provider: {},
    largeFile: {},
    explicitCommand: {},
    formatOnSave: {},
    failures: []
  };
  const editorConfiguration = vscode.workspace.getConfiguration("editor");

  try {
    const extension = vscode.extensions.getExtension(
      "local-development.one-markdown"
    );
    if (!extension) {
      throw new Error("one-markdown extension is not installed.");
    }
    await extension.activate();

    const normalPath = path.join(workspacePath, "normal.md");
    const providerPath = path.join(workspacePath, "provider.md");
    const explicitPath = path.join(workspacePath, "explicit.md");
    const savePath = path.join(workspacePath, "format-on-save.md");
    await write(normalPath, "# Normal\n");
    await write(providerPath, "# Provider\n\n\n-   one\n-   two\n");
    await write(explicitPath, "# Explicit\n\n\n-   one\n");
    await write(savePath, "# Save\n\n\n-   one\n");

    await open(normalPath);
    await delay(500);
    result.lazyInitialization.loadedAfterNormalMarkdown =
      formattingServiceLoaded();

    await editorConfiguration.update(
      "defaultFormatter",
      "local-development.one-markdown",
      vscode.ConfigurationTarget.Global
    );

    const providerDocument = await open(providerPath);
    const providerStarted = Date.now();
    const edits = await vscode.commands.executeCommand(
      "vscode.executeFormatDocumentProvider",
      providerDocument.uri,
      { tabSize: 2, insertSpaces: true }
    );
    if (Array.isArray(edits) && edits.length) {
      const workspaceEdit = new vscode.WorkspaceEdit();
      for (const edit of edits) {
        workspaceEdit.replace(
          providerDocument.uri,
          edit.range,
          edit.newText
        );
      }
      await vscode.workspace.applyEdit(workspaceEdit);
    }
    result.provider = {
      editCount: Array.isArray(edits) ? edits.length : 0,
      elapsedMs: Date.now() - providerStarted,
      formatted: providerDocument.getText() ===
        "# Provider\n\n- one\n- two\n"
    };
    result.lazyInitialization.loadedAfterFormatting =
      formattingServiceLoaded();

    const largePath = path.join(workspacePath, "large.md");
    const largeSource = [
      "# Large document",
      "",
      ...Array.from({ length: 500 }, (_, index) => [
        `## Section ${index}`,
        "",
        "Paragraph with **bold**, *italic*, 中文内容, and `inline code`.",
        "",
        "-   first item",
        "-   second item",
        ""
      ]).flat()
    ].join("\n");
    await write(largePath, largeSource);
    const largeDocument = await open(largePath);
    const largeStarted = Date.now();
    const largeEdits = await vscode.commands.executeCommand(
      "vscode.executeFormatDocumentProvider",
      largeDocument.uri,
      { tabSize: 2, insertSpaces: true }
    );
    result.largeFile = {
      bytes: Buffer.byteLength(largeSource),
      editCount: Array.isArray(largeEdits) ? largeEdits.length : 0,
      elapsedMs: Date.now() - largeStarted,
      producedEdits: Array.isArray(largeEdits) && largeEdits.length > 0
    };

    const explicitDocument = await open(explicitPath);
    await vscode.commands.executeCommand("mde.formatDocument");
    result.explicitCommand = {
      text: explicitDocument.getText(),
      formatted: explicitDocument.getText() ===
        "# Explicit\n\n- one\n"
    };

    await editorConfiguration.update(
      "formatOnSave",
      true,
      vscode.ConfigurationTarget.Global
    );
    const saveDocument = await open(savePath);
    const saveEditor = await vscode.window.showTextDocument(saveDocument);
    const end = saveEditor.document.positionAt(
      saveEditor.document.getText().length
    );
    await saveEditor.edit(builder => builder.insert(end, " "));
    await saveEditor.document.save();
    const savedText = new TextDecoder().decode(
      await vscode.workspace.fs.readFile(saveDocument.uri)
    );
    result.formatOnSave = {
      formatted: savedText === "# Save\n\n- one\n",
      text: savedText
    };

    if (!result.provider.formatted) {
      throw new Error("DocumentFormattingEditProvider returned no expected edit.");
    }
    if (!result.explicitCommand.formatted) {
      throw new Error("Explicit Format Document command did not format.");
    }
    if (!result.formatOnSave.formatted) {
      throw new Error("Selected formatter did not run on save.");
    }
    if (!result.largeFile.producedEdits) {
      throw new Error("Large-document formatter returned no edits.");
    }
    if (result.lazyInitialization.loadedAfterNormalMarkdown) {
      throw new Error("Formatting service loaded during ordinary Markdown.");
    }
    if (!result.lazyInitialization.loadedAfterFormatting) {
      throw new Error("Formatting service did not load when requested.");
    }
  } catch (error) {
    result.failures.push(error instanceof Error
      ? error.stack ?? error.message
      : String(error));
  } finally {
    await editorConfiguration.update(
      "formatOnSave",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await editorConfiguration.update(
      "defaultFormatter",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    result.success = result.failures.length === 0;
    fs.mkdirSync(path.dirname(resultPath), { recursive: true });
    fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`);
  }

  if (!result.success) {
    throw new Error(result.failures.join("\n"));
  }
}

function formattingServiceLoaded() {
  return Object.keys(require.cache).some(file =>
    file.replace(/\\/g, "/").endsWith("/out/formatting-service.cjs")
  );
}

async function write(file, text) {
  await vscode.workspace.fs.writeFile(
    vscode.Uri.file(file),
    new TextEncoder().encode(text)
  );
}

async function open(file) {
  const document = await vscode.workspace.openTextDocument(
    vscode.Uri.file(file)
  );
  await vscode.window.showTextDocument(document, { preview: false });
  return document;
}

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

module.exports = { run };
