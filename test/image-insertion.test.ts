import assert from "node:assert/strict";
import test from "node:test";

import {
  byteArraysEqual,
  createMarkdownImageReference,
  ImageInsertionError,
  ImageInsertionService,
  imageDestinationCandidates,
  resolveImageAssetsDirectory,
  type ImageInsertionRuntime,
  type ImageInsertionTarget
} from "../src/document/image-insertion";

test("builds Chinese-safe relative image references and incremental names", () => {
  const documentPath = "D:\\docs\\notes.md";
  const sourcePath = "D:\\downloads\\图片 名.png";
  const candidates = imageDestinationCandidates(
    sourcePath,
    documentPath,
    "media/assets"
  );

  assert.deepEqual(candidates.slice(0, 3), [
    "D:\\docs\\media\\assets\\图片 名.png",
    "D:\\docs\\media\\assets\\图片 名-1.png",
    "D:\\docs\\media\\assets\\图片 名-2.png"
  ]);
  assert.equal(
    createMarkdownImageReference(
      candidates[0] ?? "",
      documentPath,
      "图片 [说明]"
    ),
    "![图片 \\[说明\\]](<media/assets/图片 名.png>)"
  );
});

test("applies path rules from the document path style", () => {
  const candidates = imageDestinationCandidates(
    "/downloads/photo.png",
    "/workspace/docs/note.md",
    "media/assets"
  );
  assert.deepEqual(candidates.slice(0, 2), [
    "/workspace/docs/media/assets/photo.png",
    "/workspace/docs/media/assets/photo-1.png"
  ]);
  assert.equal(
    createMarkdownImageReference(
      candidates[0] ?? "",
      "/workspace/docs/note.md",
      "photo"
    ),
    "![photo](<media/assets/photo.png>)"
  );

  const uncCandidates = imageDestinationCandidates(
    "\\\\server\\share\\downloads\\photo.png",
    "\\\\server\\share\\docs\\note.md",
    "media/assets"
  );
  assert.equal(
    uncCandidates[0],
    "\\\\server\\share\\docs\\media\\assets\\photo.png"
  );
});

test("assets directory cannot escape the document directory", () => {
  assert.throws(
    () => resolveImageAssetsDirectory("D:\\docs\\note.md", "../shared"),
    error =>
      error instanceof ImageInsertionError &&
      error.code === "INVALID_ASSETS_DIRECTORY"
  );
  assert.throws(
    () => resolveImageAssetsDirectory("D:\\docs\\note.md", "D:\\assets"),
    error =>
      error instanceof ImageInsertionError &&
      error.code === "INVALID_ASSETS_DIRECTORY"
  );
});

test("cancelled picker performs no file or document writes", async () => {
  const runtime = new FakeImageRuntime();
  runtime.picked = undefined;
  const service = new ImageInsertionService(runtime);

  const result = await service.insertFromPicker(target(""));

  assert.equal(result.status, "cancelled");
  assert.equal(runtime.writes.length, 0);
  assert.equal(runtime.edits.length, 0);
});

test("a target change after the picker performs no writes", async () => {
  const sourcePath = "D:\\downloads\\photo.png";
  const runtime = new FakeImageRuntime();
  runtime.picked = [sourcePath];
  runtime.files.set(sourcePath, imageBytes(10));
  runtime.targetCurrent = false;
  const service = new ImageInsertionService(runtime);

  const result = await service.insertFromPicker(target(""));

  assert.equal(result.status, "target-changed");
  assert.equal(runtime.writes.length, 0);
  assert.equal(runtime.edits.length, 0);
});

test("cancellation after one copy does not apply Markdown", async () => {
  let cancelled = false;
  const runtime = new FakeImageRuntime();
  const firstSource = "D:\\downloads\\first.png";
  const secondSource = "D:\\downloads\\second.png";
  runtime.picked = [firstSource, secondSource];
  runtime.files.set(firstSource, imageBytes(11));
  runtime.files.set(secondSource, imageBytes(12));
  runtime.onWrite = () => {
    cancelled = true;
  };
  const service = new ImageInsertionService(runtime);

  const result = await service.insertFromPicker(
    target("# Content\n"),
    {},
    {
      get isCancellationRequested() {
        return cancelled;
      }
    }
  );

  assert.equal(result.status, "cancelled");
  assert.equal(runtime.writes.length, 1);
  assert.equal(runtime.edits.length, 0);
  assert.equal(result.assets[0]?.copied, true);
  assert.equal(result.assets[1]?.copied, false);
  assert.deepEqual(runtime.files.get(firstSource), imageBytes(11));
});

test("copies a local image into a nested assets directory and inserts a relative link", async () => {
  const sourcePath = "D:\\downloads\\图片 名.png";
  const contents = imageBytes(1);
  const runtime = new FakeImageRuntime();
  runtime.picked = [sourcePath];
  runtime.files.set(sourcePath, contents);
  const service = new ImageInsertionService(runtime);

  const result = await service.insertFromPicker(
    target("# 文档\n", 5, 5),
    { assetsDirectory: "media/assets" }
  );

  assert.equal(result.status, "inserted");
  assert.deepEqual(result.assets, [{
    sourcePath,
    destinationPath: "D:\\docs\\media\\assets\\图片 名.png",
    relativePath: "media/assets/图片 名.png",
    copied: true,
    reused: false
  }]);
  assert.deepEqual(runtime.files.get(sourcePath), contents);
  assert.deepEqual(
    runtime.files.get("D:\\docs\\media\\assets\\图片 名.png"),
    contents
  );
  assert.equal(
    runtime.edits[0]?.text,
    "![图片 名](<media/assets/图片 名.png>)"
  );
});

test("reuses an existing byte-identical image without copying", async () => {
  const sourcePath = "D:\\downloads\\photo.png";
  const destinationPath = "D:\\docs\\assets\\photo.png";
  const contents = imageBytes(2);
  const runtime = new FakeImageRuntime();
  runtime.picked = [sourcePath];
  runtime.files.set(sourcePath, contents);
  runtime.files.set(destinationPath, contents);
  const service = new ImageInsertionService(runtime);

  const result = await service.insertFromPicker(target(""));

  assert.equal(result.status, "inserted");
  assert.equal(result.assets[0]?.reused, true);
  assert.equal(result.assets[0]?.copied, false);
  assert.equal(runtime.writes.length, 0);
});

test("preserves a conflicting same-name image and uses -1", async () => {
  const sourcePath = "D:\\downloads\\photo.png";
  const original = "D:\\docs\\assets\\photo.png";
  const runtime = new FakeImageRuntime();
  runtime.picked = [sourcePath];
  runtime.files.set(sourcePath, imageBytes(3));
  runtime.files.set(original, imageBytes(99));
  const service = new ImageInsertionService(runtime);

  const result = await service.insertFromPicker(target(""));

  assert.equal(result.status, "inserted");
  assert.equal(
    result.assets[0]?.destinationPath,
    "D:\\docs\\assets\\photo-1.png"
  );
  assert.deepEqual(runtime.files.get(original), imageBytes(99));
  assert.equal(runtime.writes.length, 1);
  assert.equal(runtime.statCalls, 2);
});

test("a fresh assets directory requires one collision probe", async () => {
  const sourcePath = "D:\\downloads\\fresh.png";
  const runtime = new FakeImageRuntime();
  runtime.picked = [sourcePath];
  runtime.files.set(sourcePath, imageBytes(13));
  const service = new ImageInsertionService(runtime);

  await service.insertFromPicker(target(""));

  assert.equal(runtime.statCalls, 1);
});

test("multiple selected images reserve distinct destinations", async () => {
  const firstSource = "D:\\one\\same.png";
  const secondSource = "D:\\two\\same.png";
  const runtime = new FakeImageRuntime();
  runtime.picked = [firstSource, secondSource];
  runtime.files.set(firstSource, imageBytes(6));
  runtime.files.set(secondSource, imageBytes(7));
  const service = new ImageInsertionService(runtime);

  const result = await service.insertFromPicker(target(""));

  assert.equal(result.status, "inserted");
  assert.deepEqual(
    result.assets.map(asset => asset.destinationPath),
    ["D:\\docs\\assets\\same.png", "D:\\docs\\assets\\same-1.png"]
  );
  assert.equal(runtime.writes.length, 2);
  assert.match(result.markdown, /same\.png/);
  assert.match(result.markdown, /same-1\.png/);
});

test("a second insertion reuses the copied asset and undo never deletes it", async () => {
  const sourcePath = "D:\\downloads\\repeat.png";
  const runtime = new FakeImageRuntime();
  runtime.picked = [sourcePath];
  runtime.files.set(sourcePath, imageBytes(4));
  const service = new ImageInsertionService(runtime);

  const first = await service.insertFromPicker(target(""));
  assert.equal(first.status, "inserted");
  assert.equal(runtime.writes.length, 1);
  const originalText = "";
  const currentText = runtime.documentText;
  runtime.documentText = originalText;
  runtime.version++;
  assert.equal(runtime.files.has("D:\\docs\\assets\\repeat.png"), true);
  runtime.documentText = currentText;
  runtime.version++;

  const second = await service.insertFromPicker(
    target(
      currentText,
      currentText.length,
      currentText.length,
      runtime.version
    )
  );
  assert.equal(second.status, "inserted");
  assert.equal(second.assets[0]?.reused, true);
  assert.equal(runtime.writes.length, 1);
  assert.equal(runtime.files.has("D:\\docs\\assets\\repeat.png"), true);
});

test("invalid source files fail before any write", async () => {
  const runtime = new FakeImageRuntime();
  runtime.picked = ["D:\\downloads\\not-an-image.txt"];
  runtime.files.set("D:\\downloads\\not-an-image.txt", imageBytes(5));
  const service = new ImageInsertionService(runtime);

  await assert.rejects(
    service.insertFromPicker(target("")),
    error =>
      error instanceof ImageInsertionError &&
      error.code === "UNSUPPORTED_IMAGE"
  );
  assert.equal(runtime.writes.length, 0);
  assert.equal(runtime.edits.length, 0);
});

test("byte comparison is length- and content-sensitive", () => {
  assert.equal(byteArraysEqual(imageBytes(1), imageBytes(1)), true);
  assert.equal(byteArraysEqual(imageBytes(1), imageBytes(2)), false);
  assert.equal(byteArraysEqual(imageBytes(1), new Uint8Array()), false);
});

class FakeImageRuntime implements ImageInsertionRuntime {
  picked: readonly string[] | undefined = [];
  readonly files = new Map<string, Uint8Array>();
  readonly writes: Array<{ path: string; contents: Uint8Array }> = [];
  readonly edits: Array<{ start: number; end: number; text: string }> = [];
  documentText = "";
  version = 1;
  targetCurrent = true;
  statCalls = 0;
  onWrite: (() => void) | undefined;

  async pickImageFiles(): Promise<readonly string[] | undefined> {
    return this.picked;
  }

  async pathExists(filePath: string): Promise<boolean> {
    this.statCalls++;
    return this.files.has(filePath);
  }

  async readFile(filePath: string): Promise<Uint8Array> {
    const contents = this.files.get(filePath);
    if (!contents) {
      throw new Error(`Missing fixture file: ${filePath}`);
    }
    return contents;
  }

  async writeFileExclusive(
    filePath: string,
    contents: Uint8Array
  ): Promise<boolean> {
    if (this.files.has(filePath)) {
      return false;
    }
    this.files.set(filePath, contents);
    this.writes.push({ path: filePath, contents });
    this.onWrite?.();
    return true;
  }

  async isTargetCurrent(_target: ImageInsertionTarget): Promise<boolean> {
    return this.targetCurrent;
  }

  async applyTextEdit(
    target: ImageInsertionTarget,
    start: number,
    end: number,
    text: string
  ): Promise<boolean> {
    if (target.version !== this.version) {
      return false;
    }
    this.documentText =
      this.documentText.slice(0, start) +
      text +
      this.documentText.slice(end);
    this.version++;
    this.edits.push({ start, end, text });
    return true;
  }
}

function target(
  text: string,
  start = text.length,
  end = start,
  version = 1
): ImageInsertionTarget {
  return {
    uri: "file:///D:/docs/note.md",
    filePath: "D:\\docs\\note.md",
    version,
    text,
    start,
    end,
    selectionAnchor: start,
    selectionActive: end,
    selectionGuard: "active-editor"
  };
}

function imageBytes(seed: number): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, seed
  ]);
}

import { localLinks } from "../src/document/local-links";
test("literal percent escapes and HTML entities in image paths round-trip", () => {
  const file = "assets/a%20&amp;#?.png";
  const link = createMarkdownImageReference("/docs/" + file, "/docs/x.md", "pic");
  assert.equal(localLinks(link)[0]?.file, file);
});

test("image byte comparisons honor view offsets and lengths", () => {
  const buffer = Uint8Array.of(0, 1, 2, 3, 1, 2, 4);
  assert.equal(byteArraysEqual(buffer.subarray(1, 3), buffer.subarray(4, 6)), true);
  assert.equal(byteArraysEqual(buffer.subarray(1, 4), buffer.subarray(4)), false);
});

test("picker keeps first Windows spelling and document line endings", async () => {
  const runtime = new FakeImageRuntime();
  const first = "D:\\downloads\\A.png", second = "D:\\downloads\\B.png";
  runtime.picked = [first, first.toLowerCase(), second];
  runtime.files.set(first, imageBytes(1));
  runtime.files.set(second, imageBytes(2));
  const result = await new ImageInsertionService(runtime).insertFromPicker(target("a\r\n"));
  assert.equal(result.status, "inserted");
  if (result.status === "inserted") {
    assert.equal(result.assets.length, 2);
    assert.match(result.markdown, /A\.png>\)\r\n!\[B\]/);
  }
});

test("cancellation during source reads stops before the next read or lookup", async () => {
  const runtime = new FakeImageRuntime();
  runtime.picked = ["D:\\a.png", "D:\\b.png"];
  let reads = 0;
  runtime.readFile = async () => imageBytes(++reads);
  const result = await new ImageInsertionService(runtime).insertFromPicker(target(""), {}, {
    get isCancellationRequested() { return reads > 0; }
  });
  assert.equal(result.status, "cancelled");
  assert.equal(reads, 1);
  assert.equal(runtime.statCalls, 0);
});

test("cancelling a collision lookup prevents reads and writes", async () => {
  const runtime = new FakeImageRuntime();
  runtime.picked = ["D:\\a.png"];
  runtime.files.set("D:\\a.png", imageBytes(1));
  let cancelled = false;
  runtime.pathExists = async () => { cancelled = true; return true; };
  const result = await new ImageInsertionService(runtime).insertFromPicker(target(""), {}, {
    get isCancellationRequested() { return cancelled; }
  });
  assert.equal(result.status, "cancelled");
  assert.equal(runtime.writes.length, 0);
});
