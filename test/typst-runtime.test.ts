import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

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
    "#set text(font: \"Noto Sans SC\")",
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
