import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { checkBodyFont, hasSystemFont } from "../src/typst/system-font";
import { createTypstRuntime } from "../src/typst";

test("runs the native compiler with offline math and code fonts", {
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
    loadedAssets.every(path => path.startsWith("assets/fonts/")),
    "Only fonts should be loaded from the packaged assets"
  );
  await runtime.dispose();
  assert.equal(runtime.state, "disposed");
});

test("a missing system font blocks Chinese output but allows Latin text", async () => {
  const font = await hasSystemFont(["assets/fonts/nonexistent.ttf"]);
  assert.equal(font, false);
  assert.throws(() => checkBodyFont("中文正文", Boolean(font)), /system font/);
  assert.doesNotThrow(() => checkBodyFont("Markdown", Boolean(font)));
  assert.doesNotThrow(() => checkBodyFont("中文正文", true));
});

test("compiler discovery prefers Tinymist, then PATH, and ignores relative entries", async t => {
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { findCompiler } = await import("../src/typst/compiler");
  const root = await mkdtemp(path.join(tmpdir(), "compiler selection "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const suffix = process.platform === "win32" ? ".exe" : "";
  const tiny = path.join(root, "out", "tinymist" + suffix);
  const cli = path.join(root, "typst" + suffix);
  await mkdir(path.dirname(tiny));
  await writeFile(cli, "", { mode: 0o700 });
  assert.equal(await findCompiler(root, root), cli);
  await writeFile(tiny, "", { mode: 0o700 });
  assert.equal(await findCompiler(root, root), tiny);
  assert.equal(await findCompiler(undefined, root), cli);
  await assert.rejects(findCompiler(undefined, "."), { code: "pdf-compiler-missing" });
});

test("native export rejects assets outside the temporary asset directory", async () => {
  const runtime = createTypstRuntime({ readAsset: file => readFile(file) });
  await assert.rejects(runtime.compilePdf("hello", {
    assets: [{ path: "/assets/../escape.svg", data: new Uint8Array([1]) }]
  }), /Invalid PDF asset/);
  await runtime.dispose();
});

test("native compilation cleans up snapshots after success and failure", async t => {
  const { mkdtemp, readdir, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "pdf cleanup "));
  const key = process.platform === "win32" ? "TEMP" : "TMPDIR";
  const original = process.env[key];
  const runtime = createTypstRuntime({ readAsset: file => readFile(file) });
  t.after(async () => {
    if (original === undefined) delete process.env[key];
    else process.env[key] = original;
    await runtime.dispose();
    await rm(root, { recursive: true, force: true });
  });
  process.env[key] = root;
  await runtime.compilePdf("Snapshot");
  assert.deepEqual(await readdir(root), []);
  await assert.rejects(runtime.compilePdf('#panic("invalid document")'));
  assert.deepEqual(await readdir(root), []);
});

test("compiler version probe falls back from an unusable extension",async t=>{
 const {mkdtemp,mkdir,copyFile,rm}=await import("node:fs/promises");
 const path=await import("node:path");
 const {compilerInfo}=await import("../src/typst/compiler");
 const temp=await mkdtemp(path.join((await import("node:os")).tmpdir(),"unusable-"));
 t.after(()=>rm(temp,{recursive:true,force:true}));
 await mkdir(path.join(temp,"out"));
 await copyFile(process.execPath,path.join(temp,"out",process.platform==="win32"?"tinymist.exe":"tinymist"));
 assert.equal((await compilerInfo(temp)).kind,"typst");
 await assert.rejects(compilerInfo(temp,"tinymist"));
});
