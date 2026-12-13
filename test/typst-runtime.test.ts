import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { checkBodyFont, readSystemFont } from "../src/typst/system-font";
import { createTypstRuntime } from "../src/typst";

test("lazily initializes only the bundle compiler for internal PDF typesetting", {
  timeout: 120_000
}, async () => {
  const states: string[] = [];
  const loadedAssets: string[] = [];
  const runtime = createTypstRuntime({
    readAsset: path => {
      loadedAssets.push(path);
      return readFile(path);
    },
    onStateChange: state => states.push(state)
  });

  assert.equal(runtime.state, "idle");
  const pdf = await runtime.compilePdf([
    "#set page(paper: \"a4\")",
    "#set text(font: \"JetBrains Mono\")",
    "#show math.equation: set text(font: \"Noto Sans Math\")",
    "Internal typesetting only.",
    "$ x + y $"
  ].join("\n"));

  assert.equal(
    new TextDecoder("ascii").decode(pdf.data.subarray(0, 5)),
    "%PDF-"
  );
  assert.equal(runtime.state, "ready");
  assert.ok(states.includes("loading"));
  assert.ok(
    loadedAssets.every(path => !path.includes("typst-renderer")),
    "PDF compilation must not load the SVG renderer wasm"
  );
  await runtime.dispose();
  assert.equal(runtime.state, "disposed");
});

test("a missing system font blocks Chinese output but allows Latin text", async () => {
  const font = await readSystemFont(["assets/fonts/nonexistent.ttf"]);
  assert.equal(font, undefined);
  assert.throws(() => checkBodyFont("中文正文", Boolean(font)), /system font/);
  assert.doesNotThrow(() => checkBodyFont("Markdown", Boolean(font)));
  assert.doesNotThrow(() => checkBodyFont("中文正文", true));
});
