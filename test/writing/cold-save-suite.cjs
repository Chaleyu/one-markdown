"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

async function run() {
  const resultPath = process.env.ONE_MARKDOWN_COLD_SAVE_RESULT;
  if (!resultPath) {
    throw new Error("Cold-save result path is missing.");
  }
  const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspacePath) {
    throw new Error("Cold-save workspace folder is missing.");
  }
  const result = {
    vscodeVersion: vscode.version,
    extensionHostPid: process.pid,
    settings: {},
    firstSave: {},
    secondSave: {},
    failures: []
  };
  try {
    const extension = vscode.extensions.getExtension(
      "local-development.one-markdown"
    );
    if (!extension) {
      throw new Error("one-markdown extension is not installed.");
    }
    await extension.activate();
    result.extensionActive = extension.isActive;

    const configuration = vscode.workspace.getConfiguration();
    await configuration.update(
      "editor.formatOnSave",
      true,
      vscode.ConfigurationTarget.Workspace
    );
    await configuration.update(
      "[markdown]",
      {
        "editor.formatOnSave": true,
        "editor.defaultFormatter": "local-development.one-markdown"
      },
      vscode.ConfigurationTarget.Workspace
    );
    const freshConfiguration = vscode.workspace.getConfiguration();
    result.settings = {
      formatOnSave: freshConfiguration.get("editor.formatOnSave"),
      markdown: freshConfiguration.get("[markdown]")
    };
    await new Promise(resolve => setTimeout(resolve, 800));

    const source = [
      "# Cold save",
      "",
      "|A|B|",
      "| --- | --- |",
      "|1|2|",
      "",
      "trailing spaces   ",
      ""
    ].join("\n");
    const filePath = path.join(workspacePath, "cold-save.md");
    await vscode.workspace.fs.writeFile(
      vscode.Uri.file(filePath),
      new TextEncoder().encode(source)
    );
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.file(filePath)
    );
    const editor = await vscode.window.showTextDocument(document, {
      preview: false
    });
    await new Promise(resolve => setTimeout(resolve, 250));
    const scoped = vscode.workspace.getConfiguration("editor", {
      uri: document.uri,
      languageId: "markdown"
    });
    result.scopedSettings = {
      languageId: document.languageId,
      isDirty: document.isDirty,
      formatOnSave: scoped.get("formatOnSave"),
      formatOnSaveMode: scoped.get("formatOnSaveMode"),
      defaultFormatter: scoped.get("defaultFormatter")
    };
    let willSaveFired = 0;
    const willSaveListener = vscode.workspace.onWillSaveTextDocument(event => {
      if (event.document.uri.toString() === document.uri.toString()) {
        willSaveFired += 1;
      }
    });
    await editor.edit(builder =>
      builder.insert(
        document.positionAt(document.getText().length),
        "\n"
      )
    );
    const firstSaved = await document.save();
    await new Promise(resolve => setTimeout(resolve, 800));
    const firstText = await readDocument(document.uri);
    willSaveListener.dispose();
    result.firstSave = {
      saved: firstSaved,
      willSaveFired,
      languageId: document.languageId,
      isDirty: document.isDirty,
      source,
      text: firstText,
      formatted: firstText !== source,
      tableFormatted: /\|\s+A\s+\|\s+B\s+\|/.test(firstText),
      trailingTrimmed: !firstText.includes("trailing spaces   ")
    };

    await vscode.commands.executeCommand("editor.action.formatDocument");
    await new Promise(resolve => setTimeout(resolve, 800));
    const explicitText = await readDocument(document.uri);
    result.explicitFormat = {
      text: explicitText,
      changed: explicitText !== firstText,
      tableFormatted: /\|\s+A\s+\|\s+B\s+\|/.test(explicitText)
    };

    const commandSource = [
      "# Command save",
      "",
      "|C|D|",
      "| --- | --- |",
      "|3|4|",
      ""
    ].join("\n");
    const commandPath = path.join(workspacePath, "cold-save-command.md");
    await vscode.workspace.fs.writeFile(
      vscode.Uri.file(commandPath),
      new TextEncoder().encode(commandSource)
    );
    const commandDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(commandPath)
    );
    const commandEditor = await vscode.window.showTextDocument(
      commandDocument,
      { preview: false }
    );
    await new Promise(resolve => setTimeout(resolve, 250));
    let commandWillSave = 0;
    const commandListener = vscode.workspace.onWillSaveTextDocument(event => {
      if (event.document.uri.toString() === commandDocument.uri.toString()) {
        commandWillSave += 1;
      }
    });
    await commandEditor.edit(builder =>
      builder.insert(
        commandDocument.positionAt(commandDocument.getText().length),
        "\n"
      )
    );
    await vscode.commands.executeCommand("workbench.action.files.save");
    await new Promise(resolve => setTimeout(resolve, 800));
    commandListener.dispose();
    const commandText = await readDocument(commandDocument.uri);
    result.commandSave = {
      text: commandText,
      willSaveFired: commandWillSave,
      tableFormatted: /\|\s+C\s+\|\s+D\s+\|/.test(commandText)
    };

    if (result.firstSave.tableFormatted || result.commandSave.tableFormatted) {
      result.success = true;
    } else {
      result.success = false;
      result.failures.push(
        "Neither the first document save nor the save command applied the configured Markdown formatter."
      );
    }
    if (!result.explicitFormat.tableFormatted) {
      result.failures.push("The explicit Format Document command did not format the table.");
    }
  } catch (error) {
    result.success = false;
    result.failures.push(
      error instanceof Error ? error.stack ?? error.message : String(error)
    );
  }
  fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  if (!result.success) {
    throw new Error(result.failures.join("\n"));
  }
}

async function readDocument(uri) {
  const document = await vscode.workspace.openTextDocument(uri);
  return document.getText();
}

module.exports = { run };
