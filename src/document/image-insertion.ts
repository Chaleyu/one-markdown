import { preferredLineEnding } from "./text-lines";
import path from "node:path";

const supportedImageExtensions = new Set([
  ".avif",
  ".bmp",
  ".gif",
  ".ico",
  ".jpeg",
  ".jpg",
  ".png",
  ".svg",
  ".tif",
  ".tiff",
  ".webp"
]);

type PathApi = typeof path.win32;

const markdownExtensions = new Set([
  ".markdown",
  ".md",
  ".mdtext",
  ".mdtxt",
  ".mdwn",
  ".mkd",
  ".mdown"
]);

export interface ImageInsertionTarget {
  readonly uri: string;
  readonly filePath: string;
  readonly version: number;
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly selectionAnchor: number;
  readonly selectionActive: number;
  readonly selectionGuard: "active-editor" | "explicit-range";
}

export interface ImageInsertionOptions {
  readonly assetsDirectory?: string;
  readonly altText?: string;
}

export interface ImageInsertionRuntime {
  pickImageFiles(): Promise<readonly string[] | undefined>;
  pathExists(filePath: string): Promise<boolean>;
  readFile(filePath: string): Promise<Uint8Array>;
  writeFileExclusive(filePath: string, contents: Uint8Array): Promise<boolean>;
  isTargetCurrent(target: ImageInsertionTarget): Promise<boolean>;
  applyTextEdit(
    target: ImageInsertionTarget,
    start: number,
    end: number,
    text: string
  ): Promise<boolean>;
}

export interface InsertedImageAsset {
  readonly sourcePath: string;
  readonly destinationPath: string;
  readonly relativePath: string;
  readonly copied: boolean;
  readonly reused: boolean;
}

export type ImageInsertionResult =
  | {
      readonly status: "inserted";
      readonly documentUri: string;
      readonly markdown: string;
      readonly assets: readonly InsertedImageAsset[];
    }
  | {
      readonly status:
        | "cancelled"
        | "document-changed"
        | "target-changed";
      readonly documentUri: string;
      readonly assets: readonly InsertedImageAsset[];
    };

export type ImageInsertionErrorCode =
  | "INVALID_DOCUMENT"
  | "INVALID_ASSETS_DIRECTORY"
  | "UNSUPPORTED_IMAGE"
  | "INVALID_SOURCE_IMAGE"
  | "CURSOR_UNAVAILABLE"
  | "NO_AVAILABLE_DESTINATION"
  | "FILE_WRITE_FAILED";

export class ImageInsertionError extends Error {
  readonly code: ImageInsertionErrorCode;

  constructor(code: ImageInsertionErrorCode, message: string) {
    super(message);
    this.name = "ImageInsertionError";
    this.code = code;
  }
}

export class ImageInsertionService {
  constructor(private readonly runtime: ImageInsertionRuntime) {}

  async insertFromPicker(
    target: ImageInsertionTarget,
    options: ImageInsertionOptions = {},
    cancellationToken?: { readonly isCancellationRequested: boolean }
  ): Promise<ImageInsertionResult> {
    validateTarget(target);
    if (cancellationToken?.isCancellationRequested) {
      return { status: "cancelled", documentUri: target.uri, assets: [] };
    }

    const imagePaths = await this.runtime.pickImageFiles();
    if (
      !imagePaths?.length ||
      cancellationToken?.isCancellationRequested
    ) {
      return { status: "cancelled", documentUri: target.uri, assets: [] };
    }
    if (!(await this.runtime.isTargetCurrent(target))) {
      return {
        status: "target-changed",
        documentUri: target.uri,
        assets: []
      };
    }

    const uniquePaths = new Map<string, string>();
    for (const imagePath of imagePaths) {
      const resolved = pathApiFor(imagePath).resolve(imagePath);
      const key = pathKey(resolved);
      if (!uniquePaths.has(key)) uniquePaths.set(key, resolved);
    }
    const sources = [];
    for (const sourcePath of uniquePaths.values()) {
      if (cancellationToken?.isCancellationRequested) {
        return { status: "cancelled", documentUri: target.uri, assets: [] };
      }
      if (!isSupportedImagePath(sourcePath)) {
        throw new ImageInsertionError(
          "UNSUPPORTED_IMAGE",
          `Unsupported image type: ${pathApiFor(sourcePath).basename(sourcePath)}`
        );
      }
      const contents = await this.runtime.readFile(sourcePath);
      if (!(contents instanceof Uint8Array) || contents.byteLength === 0) {
        throw new ImageInsertionError(
          "INVALID_SOURCE_IMAGE",
          `Image is empty or unreadable: ${sourcePath}`
        );
      }
      sources.push({ sourcePath, contents });
    }

    const assetsDirectory = options.assetsDirectory ?? "assets";
    const planned: Array<{
      readonly sourcePath: string;
      readonly contents: Uint8Array;
      readonly destinationPath: string;
      readonly reused: boolean;
      copied: boolean;
    }> = [];

    const reserved = new Set<string>();
    for (const source of sources) {
      const destination = await this.findDestination(
        source.sourcePath,
        source.contents,
        target.filePath,
        assetsDirectory,
        planned,
        reserved,
        cancellationToken
      );
      if (!destination) return { status: "cancelled", documentUri: target.uri, assets: [] };
      reserved.add(pathKey(destination.path));
      planned.push({
        ...source,
        destinationPath: destination.path,
        reused: destination.reused,
        copied: false
      });
    }

    const assetRecords = () => planned.map(image => ({
      sourcePath: image.sourcePath,
      destinationPath: image.destinationPath,
      relativePath: relativeMarkdownPath(
        image.destinationPath,
        target.filePath
      ),
      copied: image.copied,
      reused: image.reused
    }));

    if (!(await this.runtime.isTargetCurrent(target))) {
      return {
        status: "target-changed",
        documentUri: target.uri,
        assets: assetRecords()
      };
    }

    for (const image of planned) {
      if (image.reused) {
        continue;
      }
      if (cancellationToken?.isCancellationRequested) {
        return {
          status: "cancelled",
          documentUri: target.uri,
          assets: assetRecords()
        };
      }
      const written = await this.runtime.writeFileExclusive(
        image.destinationPath,
        image.contents
      );
      if (!written) {
        throw new ImageInsertionError(
          "FILE_WRITE_FAILED",
          `Could not create image without overwriting: ${image.destinationPath}`
        );
      }
      image.copied = true;
    }

    if (cancellationToken?.isCancellationRequested) {
      return {
        status: "cancelled",
        documentUri: target.uri,
        assets: assetRecords()
      };
    }

    const markdown = planned.map((image, index) => {
      const sourceApi = pathApiFor(image.sourcePath);
      const fallbackAlt = sourceApi.basename(
        image.sourcePath,
        sourceApi.extname(image.sourcePath)
      );
      const altText =
        options.altText === undefined
          ? fallbackAlt
          : planned.length === 1
            ? options.altText
            : `${options.altText} ${index + 1}`;
      return createMarkdownImageReference(
        image.destinationPath,
        target.filePath,
        altText
      );
    }).join(planned.length > 1 ? preferredLineEnding(target.text) : "");

    if (!(await this.runtime.isTargetCurrent(target))) {
      return {
        status: "target-changed",
        documentUri: target.uri,
        assets: assetRecords()
      };
    }

    if (cancellationToken?.isCancellationRequested) {
      return { status: "cancelled", documentUri: target.uri, assets: assetRecords() };
    }
    const applied = await this.runtime.applyTextEdit(
      target,
      target.start,
      target.end,
      markdown
    );
    const assets = assetRecords();
    if (applied) {
      return {
        status: "inserted",
        documentUri: target.uri,
        markdown,
        assets
      };
    }
    return {
      status: (await this.runtime.isTargetCurrent(target))
        ? "document-changed"
        : "target-changed",
      documentUri: target.uri,
      assets
    };
  }

  private async findDestination(
    sourcePath: string,
    contents: Uint8Array,
    documentPath: string,
    assetsDirectory: string,
    planned: readonly {
      readonly sourcePath: string;
      readonly contents: Uint8Array;
      readonly destinationPath: string;
    }[],
    reserved: ReadonlySet<string>,
    cancellationToken?: { readonly isCancellationRequested: boolean }
  ): Promise<{ readonly path: string; readonly reused: boolean } | undefined> {
    const previous = planned.find(image =>
      byteArraysEqual(image.contents, contents)
    );
    if (previous) {
      return { path: previous.destinationPath, reused: true };
    }

    const candidates = destinationNames(
      sourcePath,
      documentPath,
      assetsDirectory
    );
    for (const candidate of candidates) {
      if (cancellationToken?.isCancellationRequested) return;
      if (reserved.has(pathKey(candidate))) {
        continue;
      }
      if (pathsEqual(candidate, sourcePath)) {
        return { path: candidate, reused: true };
      }
      if (!(await this.runtime.pathExists(candidate))) {
        return { path: candidate, reused: false };
      }
      if (cancellationToken?.isCancellationRequested) return;
      const existing = await this.runtime.readFile(candidate);
      if (byteArraysEqual(existing, contents)) {
        return { path: candidate, reused: true };
      }
    }
    throw new ImageInsertionError(
      "NO_AVAILABLE_DESTINATION",
      `No available destination name for ${pathApiFor(sourcePath).basename(sourcePath)}.`
    );
  }
}

export function isSupportedImagePath(imagePath: string): boolean {
  return supportedImageExtensions.has(
    pathApiFor(imagePath).extname(imagePath).toLowerCase()
  );
}

export function resolveImageAssetsDirectory(
  documentPath: string,
  assetsDirectory = "assets"
): string {
  const requested = assetsDirectory.trim() || "assets";
  if (isAbsoluteInAnyStyle(requested)) {
    throw new ImageInsertionError(
      "INVALID_ASSETS_DIRECTORY",
      "Image assets directory must be relative to the document."
    );
  }
  const api = pathApiFor(documentPath);
  const documentDirectory = api.dirname(api.resolve(documentPath));
  const destination = api.resolve(documentDirectory, requested);
  const relative = api.relative(documentDirectory, destination);
  if (
    relative === ".." ||
    relative.startsWith(`..${api.sep}`) ||
    isAbsoluteInAnyStyle(relative)
  ) {
    throw new ImageInsertionError(
      "INVALID_ASSETS_DIRECTORY",
      "Image assets directory must stay inside the document directory."
    );
  }
  return destination;
}

export function imageDestinationCandidates(
  sourcePath: string,
  documentPath: string,
  assetsDirectory = "assets",
  maximumCandidates = 10_000
): string[] {
  return Array.from(destinationNames(sourcePath, documentPath, assetsDirectory, maximumCandidates));
}

function* destinationNames(
  sourcePath: string, documentPath: string, assetsDirectory: string, maximumCandidates = 10_000
) {
  if (!Number.isSafeInteger(maximumCandidates) || maximumCandidates < 0) {
    throw new RangeError("Invalid image candidate limit.");
  }
  if (!isSupportedImagePath(sourcePath)) {
    throw new ImageInsertionError(
      "UNSUPPORTED_IMAGE",
      `Unsupported image type: ${pathApiFor(sourcePath).basename(sourcePath)}`
    );
  }
  const api = pathApiFor(documentPath);
  const sourceApi = pathApiFor(sourcePath);
  const directory = resolveImageAssetsDirectory(
    documentPath,
    assetsDirectory
  );
  const extension = sourceApi.extname(sourcePath);
  const stem = sourceApi.basename(sourcePath, extension);
  for (let index = 0; index < maximumCandidates; index++) {
    yield api.join(directory, `${stem}${index === 0 ? "" : `-${index}`}${extension}`);
  }
}

export function createMarkdownImageReference(
  destinationPath: string,
  documentPath: string,
  altText: string
): string {
  const relative = escapeMarkdownDestination(
    relativeMarkdownPath(destinationPath, documentPath)
  );
  return `![${escapeMarkdownAltText(altText)}](<${relative}>)`;
}

export function relativeMarkdownPath(
  destinationPath: string,
  documentPath: string
): string {
  const api = pathApiFor(documentPath);
  return api.relative(
    api.dirname(api.resolve(documentPath)),
    api.resolve(destinationPath)
  ).replaceAll("\\", "/");
}

export function byteArraysEqual(
  left: Uint8Array,
  right: Uint8Array
): boolean {
  return left === right || (left.byteLength === right.byteLength && Buffer.compare(left, right) === 0);
}

function validateTarget(target: ImageInsertionTarget): void {
  if (
    typeof target.uri !== "string" ||
    typeof target.filePath !== "string" ||
    !markdownExtensions.has(
      pathApiFor(target.filePath).extname(target.filePath).toLowerCase()
    ) ||
    !Number.isSafeInteger(target.version) ||
    typeof target.text !== "string" ||
    !Number.isSafeInteger(target.start) ||
    !Number.isSafeInteger(target.end) ||
    target.start < 0 ||
    target.end < target.start ||
    target.end > target.text.length ||
    !Number.isSafeInteger(target.selectionAnchor) ||
    !Number.isSafeInteger(target.selectionActive) ||
    target.selectionAnchor < 0 ||
    target.selectionActive < 0 ||
    target.selectionAnchor > target.text.length ||
    target.selectionActive > target.text.length ||
    target.start !== Math.min(target.selectionAnchor, target.selectionActive) ||
    target.end !== Math.max(target.selectionAnchor, target.selectionActive)
  ) {
    throw new ImageInsertionError(
      "INVALID_DOCUMENT",
      "Image insertion requires a saved Markdown document and valid selection offsets."
    );
  }
}

function pathKey(file: string): string {
  const api = pathApiFor(file);
  const normalized = api.resolve(file);
  return api === path.win32 ? normalized.toLowerCase() : normalized;
}

function pathsEqual(left: string, right: string): boolean {
  return pathKey(left) === pathKey(right);
}

function pathApiFor(filePath: string): PathApi {
  if (isWindowsStylePath(filePath)) return path.win32;
  return path.posix.isAbsolute(filePath) ? path.posix : path;
}

function isWindowsStylePath(filePath: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(filePath) || /^\\\\/.test(filePath);
}

function isAbsoluteInAnyStyle(filePath: string): boolean {
  return path.win32.isAbsolute(filePath) || path.posix.isAbsolute(filePath);
}

function escapeMarkdownAltText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("[", "\\[")
    .replaceAll("]", "\\]")
    .replace(/[\r\n]+/g, " ");
}

function escapeMarkdownDestination(value: string): string {
  return value
    .replaceAll("%", "%25")
    .replaceAll("&", "%26")
    .replaceAll("\n", "%0A")
    .replaceAll("\r", "%0D")
    .replaceAll("<", "%3C")
    .replaceAll(">", "%3E")
    .replaceAll("#", "%23")
    .replaceAll("?", "%3F");
}
