"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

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

function tabInputs() {
  return vscode.window.tabGroups.all
    .flatMap(group => group.tabs)
    .map(tab => ({
      label: tab.label,
      inputType: tab.input?.constructor?.name ?? null,
      viewType:
        tab.input && "viewType" in tab.input
          ? String(tab.input.viewType)
          : null
    }));
}

async function run() {
  const resultPath = process.env.ONE_MARKDOWN_SOURCE_SYNC_RESULT;
  const workspacePath = process.env.ONE_MARKDOWN_SOURCE_SYNC_WORKSPACE;
  if (!resultPath || !workspacePath) {
    throw new Error("Source-sync result and workspace paths are required.");
  }

  const fixturePath = path.join(workspacePath, "source-sync.md");
  const initialContent = [
    "# Source sync",
    "",
    "Initial human content.",
    ""
  ].join("\n");
  const refreshedContent = [
    "# Source sync",
    "",
    "AI disk content after external write.",
    ""
  ].join("\n");
  const humanUnsavedContent = [
    "# Source sync",
    "",
    "Human unsaved content.",
    ""
  ].join("\n");
  const aiConflictContent = [
    "# Source sync",
    "",
    "AI content written outside TextDocument.",
    ""
  ].join("\n");

  const result = {
    schemaVersion: 1,
    vscodeVersion: vscode.version,
    oneMarkdownExtension: null,
    workspaceTrusted: vscode.workspace.isTrusted,
    nativePreview: {},
    nativeVisual: {},
    cleanRefresh: {},
    unsavedConflict: {},
    conflictPromptHandled: false,
    privateDomAccessed: false,
    pixelRenderingClaimed: false,
    saveCount: 0,
    success: false
  };

  try {
    const extension = vscode.extensions.getExtension(
      "local-development.one-markdown"
    );
    if (!extension) {
      throw new Error("one-markdown is not installed in the isolated profile.");
    }
    await extension.activate();
    result.oneMarkdownExtension = {
      id: extension.id,
      version: extension.packageJSON.version,
      active: extension.isActive
    };
    await fs.promises.mkdir(workspacePath, { recursive: true });
    await fs.promises.writeFile(fixturePath, initialContent, "utf8");

    let document = await vscode.workspace.openTextDocument(
      vscode.Uri.file(fixturePath)
    );
    let editor = await vscode.window.showTextDocument(document, {
      preview: false
    });
    const saveListener = vscode.workspace.onDidSaveTextDocument(saved => {
      if (saved.uri.toString() === document.uri.toString()) {
        result.saveCount++;
      }
    });
    const changeEvents = [];
    const changeListener = vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.toString() === document.uri.toString()) {
        changeEvents.push({
          reason: event.reason,
          version: event.document.version,
          text: event.document.getText()
        });
      }
    });

    try {
      const previewBefore = tabInputs();
      await vscode.commands.executeCommand(
        "markdown.showPreviewToSide",
        document.uri
      );
      await delay(1_000);
      const previewTabs = vscode.window.tabGroups.all
        .flatMap(group => group.tabs)
        .filter(tab => tab.input instanceof vscode.TabInputWebview);
      result.nativePreview = {
        commandResolved: true,
        before: previewBefore,
        webviewTabs: previewTabs.map(tab => ({
          label: tab.label,
          viewType: tab.input.viewType
        })),
        domInspected: false,
        pixelsInspected: false
      };

      await vscode.commands.executeCommand(
        "vscode.openWith",
        document.uri,
        "vscode.markdown.editor"
      );
      const visualInput = await waitUntil(() => {
        const input = vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
        return input instanceof vscode.TabInputCustom ? input : undefined;
      });
      result.nativeVisual = {
        commandResolved: true,
        viewType: visualInput?.viewType ?? null,
        inputType: visualInput?.constructor?.name ?? null,
        domInspected: false,
        pixelsInspected: false
      };

      document = await vscode.workspace.openTextDocument(
        vscode.Uri.file(fixturePath)
      );
      editor = await vscode.window.showTextDocument(document, {
        preview: false
      });
      assertEqual(document.getText(), initialContent);

      const versionBeforeRefresh = document.version;
      await fs.promises.writeFile(fixturePath, refreshedContent, "utf8");
      const refreshed = await waitUntil(() =>
        document.getText() === refreshedContent &&
        document.isDirty === false
      );
      result.cleanRefresh = {
        versionBefore: versionBeforeRefresh,
        versionAfter: document.version,
        isDirty: document.isDirty,
        text: document.getText(),
        refreshed: Boolean(refreshed),
        changeEvents: [...changeEvents]
      };
      assertEqual(result.cleanRefresh.refreshed, true);
      assertEqual(
        (await fs.promises.readFile(fixturePath, "utf8")),
        refreshedContent
      );

      editor = await vscode.window.showTextDocument(document, {
        preview: false
      });
      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length)
      );
      await editor.edit(builder => {
        builder.replace(fullRange, humanUnsavedContent);
      });
      assertEqual(document.isDirty, true);
      const versionBeforeConflict = document.version;
      const savesBeforeConflict = result.saveCount;

      await fs.promises.writeFile(fixturePath, aiConflictContent, "utf8");
      await delay(2_000);

      const diskAfterConflict = await fs.promises.readFile(
        fixturePath,
        "utf8"
      );
      result.unsavedConflict = {
        versionBefore: versionBeforeConflict,
        versionAfter: document.version,
        memoryText: document.getText(),
        diskText: diskAfterConflict,
        isDirty: document.isDirty,
        savesBefore: savesBeforeConflict,
        savesAfter: result.saveCount,
        changeEvents: [...changeEvents]
      };
      assertEqual(document.getText(), humanUnsavedContent);
      assertEqual(diskAfterConflict, aiConflictContent);
      assertEqual(document.isDirty, true);
      assertEqual(result.saveCount, savesBeforeConflict);

      const humanSnapshot = await vscode.workspace.openTextDocument({
        language: "markdown",
        content: document.getText()
      });
      const aiSnapshot = await vscode.workspace.openTextDocument({
        language: "markdown",
        content: diskAfterConflict
      });
      await vscode.commands.executeCommand(
        "vscode.diff",
        humanSnapshot.uri,
        aiSnapshot.uri,
        "Human unsaved memory vs AI disk snapshot"
      );
      const diffInput = await waitUntil(() => {
        const input = vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
        return input instanceof vscode.TabInputTextDiff
          ? input
          : undefined;
      });
      const humanSnapshotText = humanSnapshot.getText();
      const aiSnapshotText = aiSnapshot.getText();
      result.unsavedConflict.diffOpened = diffInput instanceof
        vscode.TabInputTextDiff;
      result.unsavedConflict.diffTitle =
        vscode.window.tabGroups.activeTabGroup?.activeTab?.label ?? null;
      result.unsavedConflict.humanSnapshotText = humanSnapshotText;
      result.unsavedConflict.aiSnapshotText = aiSnapshotText;
      result.unsavedConflict.humanSnapshotUri = humanSnapshot.uri.toString();
      result.unsavedConflict.aiSnapshotUri = aiSnapshot.uri.toString();
      result.unsavedConflict.snapshotsDiffer =
        humanSnapshotText !== aiSnapshotText;
      result.unsavedConflict.diffOriginalMatchesHuman =
        diffInput?.original.toString() === humanSnapshot.uri.toString();
      result.unsavedConflict.diffModifiedMatchesAi =
        diffInput?.modified.toString() === aiSnapshot.uri.toString();
      assertEqual(result.unsavedConflict.diffOpened, true);
      assertEqual(humanSnapshotText, humanUnsavedContent);
      assertEqual(aiSnapshotText, aiConflictContent);
      assertEqual(result.unsavedConflict.snapshotsDiffer, true);
      assertEqual(result.unsavedConflict.diffOriginalMatchesHuman, true);
      assertEqual(result.unsavedConflict.diffModifiedMatchesAi, true);
      result.success = true;
    } finally {
      saveListener.dispose();
      changeListener.dispose();
    }
  } catch (error) {
    result.error = error instanceof Error
      ? error.stack ?? error.message
      : String(error);
  }

  await fs.promises.mkdir(path.dirname(resultPath), { recursive: true });
  await fs.promises.writeFile(
    resultPath,
    `${JSON.stringify(result, null, 2)}\n`,
    "utf8"
  );
  if (!result.success) {
    throw new Error(result.error ?? "Source-sync acceptance failed.");
  }
}

function assertEqual(actual, expected) {
  if (actual !== expected) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`
    );
  }
}

module.exports = { run };
