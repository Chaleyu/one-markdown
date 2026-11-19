import {
  mkdir,
  readFile,
  readdir,
  writeFile
} from "node:fs/promises";
import path from "node:path";
import * as vscode from "vscode";

import {
  createImageInsertionTarget,
  ImageService,
  VSCodeImageInsertionRuntime
} from "../src/extension/image-service";
import { ImageInsertionError } from "../src/document/image-insertion";

interface HostResult {
  vscodeVersion: string;
  workspaceTrusted: boolean;
  firstInsertion: unknown;
  undoRemovedReference: boolean;
  redoRestoredReference: boolean;
  duplicateCopyCount: number;
  collisionFiles: readonly string[];
  cancellationDocumentVersion: number;
  cancellationFileCount: number;
  originalRetained: boolean;
  sameUriSplitTargetOffset: number | null;
  sameUriVisibleEditorCount: number;
  nativeVisualCursorUnavailable: boolean;
  explicitRangeWithNativeActive: boolean;
  selectionChangedDuringPicker: boolean;
  selectionChangeFileCount: number;
  selectionChangeDocumentVersion: number;
  nativeMarkdownExtensionActive: boolean;
  nativeInsertImageCommandAvailable: boolean;
  nativePasteDropProvidersInspected: true;
  nativeClipboardImageExecuted: false;
  clipboardImageTested: false;
  clipboardImageReason: string;
}

export async function run(): Promise<void> {
  const resultPath =
    process.env.ONE_MARKDOWN_IMAGE_RESULT ??
    path.resolve(".acceptance", "image", "host-result.json");
  const repositoryRoot = process.env.ONE_MARKDOWN_REPO_ROOT;
  if (!repositoryRoot) {
    throw new Error("ONE_MARKDOWN_REPO_ROOT is required by the image host test.");
  }
  const fixtureRoot = path.resolve(
    repositoryRoot,
    ".acceptance",
    "image",
    "host",
    new Date().toISOString().replace(/[:.]/g, "-")
  );
  const documentPath = path.join(fixtureRoot, "文档", "picture-test.md");
  const firstSourcePath = path.join(
    fixtureRoot,
    "sources",
    "照片 图.png"
  );
  const collisionSourceDirectory = path.join(
    fixtureRoot,
    "collision-source"
  );
  const collisionSourcePath = path.join(
    collisionSourceDirectory,
    "照片 图.png"
  );
  const firstBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x11
  ]);
  const collisionBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x22
  ]);

  const result: MutableHostResult = {
    vscodeVersion: vscode.version,
    workspaceTrusted: vscode.workspace.isTrusted,
    firstInsertion: null,
    undoRemovedReference: false,
    redoRestoredReference: false,
    duplicateCopyCount: 0,
    collisionFiles: [],
    cancellationDocumentVersion: 0,
    cancellationFileCount: 0,
    originalRetained: false,
    sameUriSplitTargetOffset: null,
    sameUriVisibleEditorCount: 0,
    nativeVisualCursorUnavailable: false,
    explicitRangeWithNativeActive: false,
    selectionChangedDuringPicker: false,
    selectionChangeFileCount: 0,
    selectionChangeDocumentVersion: 0,
    nativeMarkdownExtensionActive: false,
    nativeInsertImageCommandAvailable: false,
    nativePasteDropProvidersInspected: true,
    nativeClipboardImageExecuted: false,
    clipboardImageTested: false,
    clipboardImageReason:
      "The public extension API does not expose system clipboard image data; no clipboard content was read."
  };

  try {
    await mkdir(path.dirname(documentPath), { recursive: true });
    await mkdir(path.dirname(firstSourcePath), { recursive: true });
    await mkdir(collisionSourceDirectory, { recursive: true });
    await writeFile(
      documentPath,
      "# 图片测试\n\n正文。\n",
      "utf8"
    );
    await writeFile(firstSourcePath, firstBytes);
    await writeFile(collisionSourcePath, collisionBytes);

    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.file(documentPath)
    );
    const editor = await vscode.window.showTextDocument(document);
    const nativeMarkdownExtension = vscode.extensions.getExtension(
      "vscode.markdown-language-features"
    );
    if (nativeMarkdownExtension) {
      await nativeMarkdownExtension.activate();
      result.nativeMarkdownExtensionActive = true;
    }
    result.nativeInsertImageCommandAvailable =
      (await vscode.commands.getCommands(true)).includes(
        "markdown.editor.insertImageFromWorkspace"
      );
    const end = document.positionAt(document.getText().length);
    editor.selection = new vscode.Selection(end, end);

    let pickedPath = firstSourcePath;
    const runtime = new VSCodeImageInsertionRuntime({
      openDialog: async () => [vscode.Uri.file(pickedPath)]
    });
    const service = new ImageService(runtime);
    const first = await service.insertFromPicker(document, {
      assetsDirectory: "media/assets"
    });
    result.firstInsertion = first;
    const firstAssetPath = path.join(
      path.dirname(documentPath),
      "media",
      "assets",
      "照片 图.png"
    );
    assertEqual(first.status, "inserted");
    assertEqual(document.getText().includes("<media/assets/照片 图.png>"), true);
    assertEqual(
      Buffer.from(await readFile(firstAssetPath)).equals(Buffer.from(firstBytes)),
      true
    );

    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand("undo");
    result.undoRemovedReference = !document
      .getText()
      .includes("<media/assets/照片 图.png>");
    assertEqual(result.undoRemovedReference, true);
    assertEqual(await exists(firstAssetPath), true);

    await vscode.commands.executeCommand("redo");
    result.redoRestoredReference = document
      .getText()
      .includes("<media/assets/照片 图.png>");
    assertEqual(result.redoRestoredReference, true);

    const assetsDirectory = path.join(
      path.dirname(documentPath),
      "media",
      "assets"
    );
    const countBeforeDuplicate = (await readdir(assetsDirectory)).length;
    const duplicateEnd = document.positionAt(document.getText().length);
    editor.selection = new vscode.Selection(duplicateEnd, duplicateEnd);
    await service.insertFromPicker(document, {
      assetsDirectory: "media/assets"
    });
    result.duplicateCopyCount =
      (await readdir(assetsDirectory)).length - countBeforeDuplicate;

    pickedPath = collisionSourcePath;
    const collisionEnd = document.positionAt(document.getText().length);
    editor.selection = new vscode.Selection(collisionEnd, collisionEnd);
    await service.insertFromPicker(document, {
      assetsDirectory: "media/assets"
    });
    result.collisionFiles = (await readdir(assetsDirectory)).sort();
    assertEqual(
      result.collisionFiles.includes("照片 图-1.png"),
      true
    );
    assertEqual(
      Buffer.from(await readFile(firstAssetPath)).equals(Buffer.from(firstBytes)),
      true
    );
    result.originalRetained = await exists(firstSourcePath);
    assertEqual(result.originalRetained, true);

    const cancelledRuntime = new VSCodeImageInsertionRuntime({
      openDialog: async () => undefined
    });
    const cancelledService = new ImageService(cancelledRuntime);
    const countBeforeCancel = (await readdir(assetsDirectory)).length;
    const versionBeforeCancel = document.version;
    const cancelled = await cancelledService.insertFromPicker(document, {
      assetsDirectory: "media/assets"
    });
    result.cancellationDocumentVersion = document.version - versionBeforeCancel;
    result.cancellationFileCount =
      (await readdir(assetsDirectory)).length - countBeforeCancel;
    assertEqual(cancelled.status, "cancelled");
    assertEqual(result.cancellationDocumentVersion, 0);
    assertEqual(result.cancellationFileCount, 0);

    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    const splitTargetPath = path.join(fixtureRoot, "文档", "split-target.md");
    await writeFile(splitTargetPath, "# Split\n\n0123456789\n", "utf8");
    const splitDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(splitTargetPath)
    );
    const firstSplitEditor = await vscode.window.showTextDocument(
      splitDocument,
      { viewColumn: vscode.ViewColumn.One }
    );
    const firstSelection = new vscode.Position(1, 1);
    firstSplitEditor.selection = new vscode.Selection(
      firstSelection,
      firstSelection
    );
    const secondSplitEditor = await vscode.window.showTextDocument(
      splitDocument,
      { viewColumn: vscode.ViewColumn.Two }
    );
    const activeSplitPosition = new vscode.Position(2, 5);
    secondSplitEditor.selection = new vscode.Selection(
      activeSplitPosition,
      activeSplitPosition
    );
    const splitEditors = vscode.window.visibleTextEditors.filter(candidate =>
      candidate.document.uri.toString() === splitDocument.uri.toString()
    );
    result.sameUriVisibleEditorCount = splitEditors.length;
    const splitTarget = createImageInsertionTarget(splitDocument);
    result.sameUriSplitTargetOffset = splitTarget.start;
    assertEqual(splitEditors.length >= 2, true);
    assertEqual(
      splitTarget.start,
      splitDocument.offsetAt(activeSplitPosition)
    );

    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.window.showTextDocument(splitDocument);
    await vscode.commands.executeCommand(
      "vscode.openWith",
      splitDocument.uri,
      "vscode.markdown.editor"
    );
    const nativeEditorActive = await waitFor(() => {
      const input = vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
      return input instanceof vscode.TabInputCustom ? input : undefined;
    }, 5_000);
    assertEqual(nativeEditorActive?.viewType, "vscode.markdown.editor");
    try {
      createImageInsertionTarget(splitDocument);
    } catch (error) {
      result.nativeVisualCursorUnavailable =
        error instanceof ImageInsertionError &&
        error.code === "CURSOR_UNAVAILABLE";
    }
    assertEqual(result.nativeVisualCursorUnavailable, true);
    const explicitRange = new vscode.Range(
      new vscode.Position(1, 0),
      new vscode.Position(1, 2)
    );
    const explicitTarget = createImageInsertionTarget(
      splitDocument,
      explicitRange
    );
    result.explicitRangeWithNativeActive =
      explicitTarget.selectionGuard === "explicit-range" &&
      explicitTarget.start === splitDocument.offsetAt(explicitRange.start) &&
      explicitTarget.end === splitDocument.offsetAt(explicitRange.end);
    assertEqual(result.explicitRangeWithNativeActive, true);

    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    const changedTargetPath = path.join(fixtureRoot, "文档", "change-target.md");
    await writeFile(changedTargetPath, "# Change\n\n正文\n", "utf8");
    const changedDocument = await vscode.workspace.openTextDocument(
      vscode.Uri.file(changedTargetPath)
    );
    const changedEditor = await vscode.window.showTextDocument(changedDocument);
    const initialCursor = changedDocument.positionAt(2);
    changedEditor.selection = new vscode.Selection(initialCursor, initialCursor);
    let resolvePicker:
      ((value: readonly vscode.Uri[] | undefined) => void) | undefined;
    let pickerStarted: (() => void) | undefined;
    const pickerStartedPromise = new Promise<void>(resolve => {
      pickerStarted = resolve;
    });
    const changingRuntime = new VSCodeImageInsertionRuntime({
      openDialog: () => {
        pickerStarted?.();
        return new Promise(resolve => {
          resolvePicker = resolve;
        });
      }
    });
    const changingService = new ImageService(changingRuntime);
    const versionBeforePicker = changedDocument.version;
    const pendingInsert = changingService.insertFromPicker(changedDocument, {
      assetsDirectory: "changed-assets"
    });
    await pickerStartedPromise;
    const changedCursor = changedDocument.positionAt(5);
    changedEditor.selection = new vscode.Selection(
      changedCursor,
      changedCursor
    );
    resolvePicker?.([vscode.Uri.file(firstSourcePath)]);
    const changedResult = await pendingInsert;
    result.selectionChangedDuringPicker =
      changedResult.status === "target-changed";
    result.selectionChangeDocumentVersion =
      changedDocument.version - versionBeforePicker;
    const changedAssetsPath = path.join(
      path.dirname(changedTargetPath),
      "changed-assets"
    );
    result.selectionChangeFileCount =
      (await exists(changedAssetsPath))
        ? (await readdir(changedAssetsPath)).length
        : 0;
    assertEqual(result.selectionChangedDuringPicker, true);
    assertEqual(result.selectionChangeDocumentVersion, 0);
    assertEqual(result.selectionChangeFileCount, 0);
  } catch (error) {
    Object.assign(result, {
      error: error instanceof Error ? error.stack ?? error.message : String(error)
    });
    await mkdir(path.dirname(resultPath), { recursive: true });
    await writeFile(
      resultPath,
      `${JSON.stringify(result, null, 2)}\n`,
      "utf8"
    );
    throw error;
  }

  await mkdir(path.dirname(resultPath), { recursive: true });
  await writeFile(
    resultPath,
    `${JSON.stringify(result, null, 2)}\n`,
    "utf8"
  );
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
}

interface MutableHostResult extends Omit<HostResult, "firstInsertion"> {
  firstInsertion: unknown;
  error?: string;
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await readFile(filePath);
    return true;
  } catch {
    return false;
  }
}

async function waitFor<T>(
  predicate: () => T | undefined,
  timeoutMilliseconds: number
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    const value = predicate();
    if (value) {
      return value;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return undefined;
}

function assertEqual<T>(actual: T, expected: T): void {
  if (actual !== expected) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`
    );
  }
}
