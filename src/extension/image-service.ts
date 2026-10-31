import { writeFile } from "node:fs/promises";
import path from "node:path";
import * as vscode from "vscode";

import {
  ImageInsertionError,
  ImageInsertionService,
  type ImageInsertionOptions,
  type ImageInsertionResult,
  type ImageInsertionRuntime,
  type ImageInsertionTarget
} from "../document/image-insertion";

export interface VSCodeImageInsertionRuntimeOptions {
  readonly openDialog?: (
    options: vscode.OpenDialogOptions
  ) => Thenable<readonly vscode.Uri[] | undefined>;
}

export class VSCodeImageInsertionRuntime
implements ImageInsertionRuntime {
  readonly #openDialog: NonNullable<
    VSCodeImageInsertionRuntimeOptions["openDialog"]
  >;

  constructor(options: VSCodeImageInsertionRuntimeOptions = {}) {
    this.#openDialog =
      options.openDialog ??
      (dialogOptions => vscode.window.showOpenDialog(dialogOptions));
  }

  async pickImageFiles(): Promise<readonly string[] | undefined> {
    const selected = await this.#openDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: true,
      openLabel: "Insert image",
      filters: {
        Images: [
          "png",
          "jpg",
          "jpeg",
          "gif",
          "webp",
          "svg",
          "avif",
          "bmp",
          "ico",
          "tif",
          "tiff"
        ]
      }
    });
    return selected?.map(uri => uri.fsPath);
  }

  async pathExists(filePath: string): Promise<boolean> {
    try {
      await vscode.workspace.fs.stat(vscode.Uri.file(filePath));
      return true;
    } catch (error) {
      if (isFileNotFound(error)) {
        return false;
      }
      throw error;
    }
  }

  readFile(filePath: string): Promise<Uint8Array> {
    return Promise.resolve(
      vscode.workspace.fs.readFile(vscode.Uri.file(filePath))
    );
  }

  async writeFileExclusive(
    filePath: string,
    contents: Uint8Array
  ): Promise<boolean> {
    const target = vscode.Uri.file(filePath);
    await vscode.workspace.fs.createDirectory(
      vscode.Uri.file(path.dirname(filePath))
    );
    try {
      await writeFile(filePath, contents, { flag: "wx" });
      return true;
    } catch (error) {
      if (isFileAlreadyExists(error)) {
        return false;
      }
      throw error;
    }
  }

  async isTargetCurrent(target: ImageInsertionTarget): Promise<boolean> {
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.parse(target.uri)
    );
    if (document.version !== target.version) {
      return false;
    }
    if (target.selectionGuard === "explicit-range") {
      return true;
    }
    const activeTabInput =
      vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
    if (
      !(activeTabInput instanceof vscode.TabInputText) ||
      activeTabInput.uri.toString() !== target.uri
    ) {
      return false;
    }
    const activeEditor = vscode.window.activeTextEditor;
    if (
      !activeEditor ||
      activeEditor.document.uri.toString() !== target.uri
    ) {
      return false;
    }
    return (
      activeEditor.document.offsetAt(activeEditor.selection.anchor) ===
        target.selectionAnchor &&
      activeEditor.document.offsetAt(activeEditor.selection.active) ===
        target.selectionActive
    );
  }

  async applyTextEdit(
    target: ImageInsertionTarget,
    start: number,
    end: number,
    text: string
  ): Promise<boolean> {
    if (!(await this.isTargetCurrent(target))) {
      return false;
    }
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.parse(target.uri)
    );
    if (document.version !== target.version) {
      return false;
    }
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      document.uri,
      new vscode.Range(
        document.positionAt(start),
        document.positionAt(end)
      ),
      text
    );
    return vscode.workspace.applyEdit(edit);
  }
}

export class ImageService {
  readonly #service: ImageInsertionService;

  constructor(runtime: ImageInsertionRuntime = new VSCodeImageInsertionRuntime()) {
    this.#service = new ImageInsertionService(runtime);
  }

  insertFromPicker(
    document: vscode.TextDocument,
    options: ImageInsertionOptions = {},
    cancellationToken?: vscode.CancellationToken,
    selection?: vscode.Range
  ): Promise<ImageInsertionResult> {
    const target = createImageInsertionTarget(document, selection);
    return this.#service.insertFromPicker(
      target,
      options,
      cancellationToken
    );
  }
}

export function createImageInsertionTarget(
  document: vscode.TextDocument,
  selectedRange?: vscode.Range
): ImageInsertionTarget {
  if (document.uri.scheme !== "file") {
    throw new Error("Explicit image insertion requires a saved local Markdown document.");
  }
  let range: vscode.Range;
  let selectionGuard: ImageInsertionTarget["selectionGuard"];
  if (selectedRange) {
    range = selectedRange;
    selectionGuard = "explicit-range";
  } else {
    const activeTabInput =
      vscode.window.tabGroups.activeTabGroup?.activeTab?.input;
    const activeEditor = vscode.window.activeTextEditor;
    if (
      !(activeTabInput instanceof vscode.TabInputText) ||
      activeTabInput.uri.toString() !== document.uri.toString() ||
      !activeEditor ||
      activeEditor.document.uri.toString() !== document.uri.toString()
    ) {
      throw new ImageInsertionError(
        "CURSOR_UNAVAILABLE",
        "Explicit image insertion requires an active source Markdown editor. Use the native Markdown image command when the visual editor is active."
      );
    }
    range = activeEditor.selection;
    selectionGuard = "active-editor";
  }
  const start = document.offsetAt(range.start);
  const end = document.offsetAt(range.end);
  const selectionAnchor =
    "anchor" in range
      ? document.offsetAt((range as vscode.Selection).anchor)
      : start;
  const selectionActive =
    "active" in range
      ? document.offsetAt((range as vscode.Selection).active)
      : end;
  return {
    uri: document.uri.toString(),
    filePath: document.uri.fsPath,
    version: document.version,
    text: document.getText(),
    start,
    end,
    selectionAnchor,
    selectionActive,
    selectionGuard
  };
}

function isFileNotFound(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    (
      ("code" in error &&
        (error.code === "FileNotFound" ||
          error.code === "ENOENT")) ||
      ("name" in error && error.name === "EntryNotFound")
    )
  );
}

function isFileAlreadyExists(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "EEXIST"
  );
}
