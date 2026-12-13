import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import Module from "node:module";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";

import {
  MockTextDocument, MockUri, createVscodeMock, delay, environmentEvidence,
  fileEvidence, loadCjs, measureAsync, memorySnapshot, round, writeJson
} from "./measure-utils.mjs";
import { createLargeDocument } from "../test/large-document/fixture.mjs";
import { separateTaggedText } from "../test/large-document/text-evidence.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { values: args } = parseArgs({ options: {
  vsix: { type: "string" }, sha256: { type: "string" }, output: { type: "string" },
  "expected-version": { type: "string", default: "0.0.4" },
  "prepare-only": { type: "boolean", default: false }
} });
const runDirectory = path.resolve(args.output ?? path.join(repo, ".acceptance/large-document", new Date().toISOString().replace(/[:.]/g, "-")));
assert.ok(runDirectory.startsWith(path.join(repo, ".acceptance") + path.sep), "Output must be inside this repository's .acceptance directory");
const fixtureDirectory = path.join(runDirectory, "fixture");
await mkdir(fixtureDirectory, { recursive: true });
const fixture = createLargeDocument(Boolean(process.env.ONE_MARKDOWN_EXTENDED),process.env.ONE_MARKDOWN_EXTENDED==="2000"?2000:process.env.ONE_MARKDOWN_EXTENDED==="1000"?1000:process.env.ONE_MARKDOWN_EXTENDED==="500");
assert.ok(fixture.sourceBytes < (process.env.ONE_MARKDOWN_EXTENDED==="2000"?10:2) * 1024 * 1024 && fixture.expectedAssetCount < 256);
const sourcePath = path.join(fixtureDirectory, "large.md");
await writeFile(sourcePath, fixture.markdown);
const diskMarkdown = await readFile(sourcePath, "utf8");
assert.equal(hash(diskMarkdown), hash(fixture.markdown), "The actual disk source must match the generated fixture");
assert.equal(Buffer.byteLength(diskMarkdown), fixture.sourceBytes);
await copyFile(path.join(repo, "assets/typst/sample.png"), path.join(fixtureDirectory, "sample.png"));
await copyFile(path.join(repo, "assets/typst/sample.svg"), path.join(fixtureDirectory, "sample.svg"));
await writeJson(path.join(runDirectory, "fixture-expectations.json"), { ...fixture, markdown: undefined });
if (args["prepare-only"]) {
  console.log(JSON.stringify({ prepared: true, runDirectory, sourceBytes: fixture.sourceBytes, expectedAssets: fixture.expectedAssetCount }));
  process.exit(0);
}
assert.ok(args.vsix && /^[0-9a-f]{64}$/i.test(args.sha256 ?? ""), "Specify --vsix and its fixed --sha256");
const packagePath = path.resolve(args.vsix);
const packageBefore = await fileEvidence(packagePath);
assert.equal(packageBefore.sha256, args.sha256.toUpperCase(), "The fixed VSIX hash must match before extraction");
const extracted = path.join(runDirectory, "extracted");
await mkdir(extracted, { recursive: true });
await command("tar", ["-xf", packagePath, "-C", extracted]);
const extension = path.join(extracted, "extension");
const manifest = JSON.parse(await readFile(path.join(extension, "package.json"), "utf8"));
assert.equal(manifest.version, args["expected-version"]);
assert.equal(`${manifest.publisher}.${manifest.name}`, "chale.one-markdown");
const report = {
  status: "running", generatedAt: new Date().toISOString(), runDirectory,
  scope: "Node packaged ExportHost and actual worker; VS Code API mock, not native button UI",
  environment: environmentEvidence(), package: packageBefore,
  fixture: { sourceBytes: fixture.sourceBytes, sourceHash: hash(diskMarkdown), generatedSourceHash: hash(fixture.markdown), expectedAssets: fixture.expectedAssetCount, paragraphs: fixture.paragraphs.length, footnotes: fixture.footnotes.length, sections: fixture.sections },
  checks: [], phases: {}, workers: [], states: [], memory: {}, assetReads: []
};
const networkLog = path.join(runDirectory, "blocked-operations.jsonl");
await writeFile(networkLog, "");
const require = Module.createRequire(import.meta.url);
const guardPath = path.join(repo, "test/large-document/offline-guard.cjs");
const restoreOffline = require(guardPath).install(networkLog);
const document = new MockTextDocument(MockUri.file(sourcePath), diskMarkdown);
const harness = createVscodeMock({ workspaceRoot: fixtureDirectory, documents: [document] });
const initialCwd = process.cwd();
process.chdir(runDirectory);
const hostModule = loadCjs(path.join(extension, "out/export-host.cjs"));
assert.equal(hostModule.PDF_EXPORT_DEFAULT_TIMEOUT_MS, 120_000);
assert.equal(hostModule.PDF_WORKER_DEFAULT_IDLE_MS, 30_000);
const hosts = [];
const started = performance.now();
let peak = memorySnapshot();
const memoryTimer = setInterval(() => {
  const sample = memorySnapshot();
  if (sample.rssMiB > peak.rssMiB) peak = sample;
}, 50);
const now = () => round(performance.now() - started);
const makeHost = label => {
  const host = new hostModule.ExportHost({ extensionUri: MockUri.file(extension) }, state => report.states.push({ label, state, atMs: now() }), {
    workerFactory(workerPath) {
      assert.ok(path.resolve(workerPath).startsWith(extension + path.sep));
      const worker = new Worker(workerPath, { execArgv: ["--require", guardPath], workerData: { largeDocumentAudit: true, networkLog, packageRoot: extension } });
      const record = { label, id: report.workers.length + 1, createdAtMs: now(), jobs: [], memory: [] };
      report.workers.push(record);
      const post = worker.postMessage.bind(worker);
      worker.postMessage = (message, transfer) => {
        if (message.type === "export") record.jobs.push({ id: message.id, atMs: now(), sourceBytes: Buffer.byteLength(message.source.markdown) });
        return post(message, transfer);
      };
      worker.on("message", message => {
        if (message.type === "large-document-audit") record.memory.push({ atMs: now(), heapUsedMiB: round(message.heapUsed / 2 ** 20), externalMiB: round(message.external / 2 ** 20) });
      });
      worker.on("exit", code => { record.exitCode = code; record.exitedAtMs = now(); });
      return worker;
    }
  });
  hosts.push(host);
  return host;
};
let firstPdf;
try {
  report.memory.beforeExport = memorySnapshot();
  const host = makeHost("normal");
  for (const label of ["cold", "hot"]) {
    const measured = await measureAsync(() => host.exportPdf(document));
    report.phases[label] = exportSummary(measured);
    check(`${label} assets stay within the existing budget`, measured.value.assets.length === fixture.expectedAssetCount && measured.value.assets.length < 256);
    check(`${label} source hash matches original Markdown`, measured.value.sourceHash === report.fixture.sourceHash);
    await writeFile(path.join(runDirectory, `${label}.pdf`), measured.value.pdf);
    if (label === "cold") {
      firstPdf = measured.value.pdf;
      await writeFile(path.join(runDirectory, "document.typ"), measured.value.typstSource);
      const assets = path.join(runDirectory, "assets");
      await mkdir(assets, { recursive: true });
      report.assets = [];
      for (const [index, asset] of measured.value.assets.entries()) {
        const svg = new TextDecoder().decode(asset.data);
        const filename = `asset-${index + 1}.${asset.mediaType === "image/svg+xml" ? "svg" : "png"}`;
        await writeFile(path.join(assets, filename), asset.data);
        report.assets.push({ filename, mediaType: asset.mediaType, source: asset.source, bytes: asset.data.byteLength, errorNode: asset.mediaType === "image/svg+xml" && /data-mml-node="merror"/.test(svg) });
      }
    }
    measured.value = undefined;
    report.memory[`after${label}`] = memorySnapshot();
    await checkpoint(label);
  }
  const lean = await measureAsync(() => host.exportPdf(document, {}, { pdfOnly: true }));
  report.phases.pdfOnly = exportSummary(lean);
  check("file export avoids returning intermediate data",
    lean.value.assets.length === 0 && lean.value.typstSource === "" &&
    lean.value.sourceHash === report.fixture.sourceHash &&
    Buffer.from(lean.value.pdf.subarray(0, 5)).toString() === "%PDF-");
  lean.value = undefined;
  check("cold and hot reuse one worker", report.workers.length === 1);
  const idleStart = performance.now();
  console.log(JSON.stringify({ stage: "waiting-default-idle", idleTimeoutMs: hostModule.PDF_WORKER_DEFAULT_IDLE_MS }));
  await waitUntil(() => report.workers[0].exitedAtMs !== undefined, 35_000);
  report.phases.idle = { waitedMs: round(performance.now() - idleStart), defaultIdleMs: hostModule.PDF_WORKER_DEFAULT_IDLE_MS, workerExited: true, states: report.states.filter(s => s.label === "normal") };
  report.memory.afterDefaultIdle = memorySnapshot();
  check("default idle release emits idle", report.states.some(s => s.label === "normal" && s.state === "idle"));
  const restarted = await measureAsync(() => host.exportPdf(document));
  report.phases.afterIdle = exportSummary(restarted);
  restarted.value = undefined;
  check("export after default idle creates a fresh real worker", report.workers.filter(w => w.label === "normal").length === 2);
  await host.dispose();
  await checkpoint("idle-and-restart");

  for (const label of ["cancel", "timeout"]) {
    const lifecycleHost = makeHost(label);
    const small = new MockTextDocument(document.uri, "# Recovery\n\nRECOVERYMARKER 中文正文。\n");
    harness.state.documents = [small];
    await lifecycleHost.exportPdf(small); // A real warm worker, not a sleeping fake.
    harness.state.documents = [document];
    const controller = cancellation();
    let success = false;
    let signalAt;
    const timer = label === "cancel" ? setTimeout(() => { signalAt = performance.now(); controller.cancel(); }, 50) : undefined;
    const actionStarted = performance.now();
    try {
      await lifecycleHost.exportPdf(document, {}, label === "cancel" ? { token: controller.token } : { timeoutMs: 50 });
      success = true;
    } catch (error) {
      report.phases[label] = { code: error.code, message: error.message, elapsedMs: round(performance.now() - actionStarted), afterSignalMs: signalAt === undefined ? undefined : round(performance.now() - signalAt), timeoutOverrideMs: label === "timeout" ? 50 : undefined, scope: "Public Node ExportHost token/timeout API against an actual warm packaged worker" };
    } finally { clearTimeout(timer); controller.dispose(); }
    check(`${label} does not return a successful PDF`, !success);
    check(`${label} returns its typed error`, report.phases[label]?.code === (label === "cancel" ? "pdf-export-cancelled" : "pdf-export-timeout"));
    check(`${label} responds within two seconds`, (report.phases[label]?.afterSignalMs ?? report.phases[label]?.elapsedMs ?? Infinity) < 2000);
    const oldWorker = report.workers.filter(w => w.label === label).at(-1);
    await waitUntil(() => oldWorker.exitedAtMs !== undefined, 5000);
    harness.state.documents = [small];
    const recovery = await lifecycleHost.exportPdf(small);
    await writeFile(path.join(runDirectory, `${label}-recovery.pdf`), recovery.pdf);
    report.phases[label].recovery = { pdfMagic: Buffer.from(recovery.pdf.subarray(0, 5)).toString(), workersCreated: report.workers.filter(w => w.label === label).length, oldWorkerExited: true };
    check(`${label} recovery uses a fresh worker`, report.phases[label].recovery.workersCreated === 2);
    await lifecycleHost.dispose();
    await checkpoint(label);
  }
  harness.state.documents = [document];
  report.memory.afterDispose = memorySnapshot();
  if (globalThis.gc) { globalThis.gc(); await delay(30); globalThis.gc(); }
  report.memory.afterParentGc = memorySnapshot();
  report.memory.peakProcess = peak;
  report.memory.scope = "RSS is the whole Node process including workers; parent heap and sampled worker heaps are separate. Parent GC does not force worker GC or promise RSS returns to its baseline.";
  report.memory.exportLifecyclePeak = peak;
  report.assetReads = harness.state.reads;
  check("runtime assets are read only from the extracted fixed package", harness.state.reads.filter(r => /assets[\\/](fonts|typst)[\\/]/.test(r.path)).every(r => r.path.startsWith(extension + path.sep)));
  check("no math error node was accepted", report.assets.every(a => !a.errorNode));
  await inspectPdf(firstPdf);
  const blocked = (await readFile(networkLog, "utf8")).trim();
  report.offline = { blockedOperations: blocked ? blocked.split("\n").map(line => JSON.parse(line)) : [], scope: "fetch/http/https/net/tls hooks in parent and real workers, plus worker external-module restriction; not an OS firewall or native UI test" };
  check("offline run makes no attempted network/external-module call", !blocked);
} catch (error) {
  report.fatal = { name: error.name, code: error.code, message: error.message, stack: error.stack?.slice(0, 1800) };
  process.exitCode = 1;
} finally {
  for (const host of hosts) await host.dispose().catch(() => undefined);
  clearInterval(memoryTimer);
  report.memory.peakProcess = peak;
  harness.restore();
  restoreOffline();
  process.chdir(initialCwd);
  report.packageAfter = await fileEvidence(packagePath);
  check("fixed VSIX is unchanged", report.packageAfter.sha256 === report.package.sha256);
  report.fixture.diskSourceHashAfter = hash(await readFile(sourcePath));
  check("actual disk source is unchanged after the run", report.fixture.diskSourceHashAfter === report.fixture.sourceHash);
  report.status = !report.fatal && report.checks.every(c => c.passed) ? "passed" : "failed";
  await writeJson(path.join(runDirectory, "metrics.json"), report);
  console.log(JSON.stringify({ status: report.status, runDirectory,
    phases: Object.fromEntries(Object.entries(report.phases).map(([key, value]) => [key, { elapsedMs: value.elapsedMs, waitedMs: value.waitedMs, pdfBytes: value.pdfBytes, assets: value.assets, code: value.code, eventLoopP99Ms: value.eventLoop?.p99, eventLoopMaxMs: value.eventLoop?.max, afterSignalMs: value.afterSignalMs }])),
    pdf: report.pdf && { pages: report.pdf.pages, missingMarkers: report.pdf.missingMarkers.length, missingParagraphs: report.pdf.missingParagraphs.length, missingFootnotes: report.pdf.missingFootnotes.length, missingGlyphCount: report.pdf.missingGlyphCount, renderedPages: report.pdf.renderedPages },
    failedChecks: report.checks.filter(c => !c.passed), fatal: report.fatal }, null, 2));
  if (report.status !== "passed") process.exitCode = 1;
}

function check(name, passed, details) { report.checks.push({ name, passed: Boolean(passed), details }); }
function hash(value) { return createHash("sha256").update(value).digest("hex"); }
function exportSummary(measured) {
  return { elapsedMs: measured.elapsedMs, cpuMs: measured.cpuMs, eventLoop: measured.eventLoop, pdfBytes: measured.value.pdf.byteLength, pdfSha256: hash(measured.value.pdf), assets: measured.value.assets.length, typstBytes: Buffer.byteLength(measured.value.typstSource) };
}
async function checkpoint(stage) { await writeJson(path.join(runDirectory, "metrics.json"), report); console.log(JSON.stringify({ stage, phases: Object.keys(report.phases), peakRssMiB: peak.rssMiB })); }
async function waitUntil(predicate, timeout) {
  const deadline = performance.now() + timeout;
  while (!predicate()) { if (performance.now() >= deadline) throw new Error("Timed out observing real worker lifecycle"); await delay(50); }
}
function cancellation() {
  let cancelled = false;
  const listeners = new Set();
  return { token: { get isCancellationRequested() { return cancelled; }, onCancellationRequested(callback) { listeners.add(callback); return { dispose: () => listeners.delete(callback) }; } }, cancel() { cancelled = true; for (const listener of [...listeners]) listener(); }, dispose() { listeners.clear(); } };
}
async function command(executable, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", reject);
    child.on("exit", code => code === 0 ? resolve() : reject(new Error(`${executable} exited ${code}: ${stderr.slice(0, 1000)}`)));
  });
}
async function inspectPdf(data) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = pdfjs.getDocument({ data: data.slice(), disableFontFace: true, useSystemFonts: false });
  const pdf = await loading.promise;
  const pages = [];
  try {
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent({ includeMarkedContent: true });
      const semantic = separateTaggedText(content.items, await page.getStructTree());
      const items = content.items.filter(item => "str" in item && item.str.trim());
      const text = semantic.text;
      const outsidePaper = items.filter(item => item.transform[4] < -0.5 || item.transform[4] + item.width > viewport.width + 0.5 || item.transform[5] < -0.5 || item.transform[5] > viewport.height + 0.5).map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width }));
      pages.push({ number, ...semantic, outsidePaper });
    }
  } finally { await loading.destroy(); }
  const text = pages.map(page => page.text).join("\n");
  const compact = value => value.replace(/[\s\u00AD]/gu, "").normalize("NFC");
  const all = compact(text);
  const body = compact(pages.map(page => page.bodyText).join("\n"));
  const missingMarkers = [...fixture.markers, ...fixture.tableCells].filter(marker => !all.includes(marker));
  const repeatedCells = fixture.tableCells.filter(marker => all.split(marker).length !== 2);
  const missingParagraphs = fixture.paragraphs.filter(paragraph => !body.includes(compact(paragraph)));
  const missingFootnotes = fixture.footnotes.filter(note => !all.includes(compact(note.text)));
  report.pdf = { pages: pages.length, minimumExpectedPages: fixture.pageTarget.minimum, missingMarkers, repeatedCells, missingParagraphs, missingFootnotes, taggedNoteCount: pages.reduce((sum, page) => sum + page.noteCount, 0), paragraphEvidenceMethod: "Complete paragraphs in body reading order with tagged Note MCIDs excluded; full text still checked separately for all footnotes", missingGlyphCount: (text.match(/[\u0000\uFFFD]/gu) ?? []).length, outsidePaperCount: pages.reduce((sum, page) => sum + page.outsidePaper.length, 0), finalMarkerOnLastPage: pages.at(-1).text.includes("LARGEDOCUMENTFINAL"), tablePages: pages.filter(page => page.text.includes("LongHeaderA")).map(page => page.number), selectedPixels: [] };
  check(`actual output reaches ${fixture.pageTarget.minimum} pages`, pages.length >= fixture.pageTarget.minimum);
  check("all paragraph, section, list, footnote and table sentinels survive", missingMarkers.length === 0);
  check(`all ${fixture.paragraphs.length} complete paragraphs survive`, missingParagraphs.length === 0);
  check("all 96 complete footnotes survive", missingFootnotes.length === 0);
  check("footnote semantic regions are available for paragraph reconstruction", report.pdf.taggedNoteCount >= fixture.footnotes.length);
  check("every long-table cell occurs exactly once", repeatedCells.length === 0);
  check("no NUL or replacement glyph appears in extracted text", report.pdf.missingGlyphCount === 0);
  check("no text is outside the paper bounds", report.pdf.outsidePaperCount === 0);
  check("final paragraph is on the final page", report.pdf.finalMarkerOnLastPage);
  check("frontmatter is excluded", fixture.excludedMetadata.every(marker => !all.includes(marker)));
  check("table header repeats across multiple pages", report.pdf.tablePages.length >= 5);
  check("all three headers repeat on each table page", pages.filter(page => report.pdf.tablePages.includes(page.number)).every(page => ["LongHeaderA", "LongHeaderB", "LongHeaderC"].every(header => page.text.includes(header))));
  check("long table rows retain their original order", JSON.stringify([...text.matchAll(/CELL(\d{3})A/g)].map(match => Number(match[1]))) === JSON.stringify(Array.from({ length: 180 }, (_, i) => i + 1)));
  await writeJson(path.join(runDirectory, "pages.json"), pages);
  await writeFile(path.join(runDirectory, "text.txt"), text);
  const selected = new Set([1, Math.ceil(pages.length / 2), pages.length, ...report.pdf.tablePages,
    ...pages.filter(page => /MATH(?:024|048|072|096)BEFORE/.test(page.text)).map(page => page.number)]);
  const pixelDirectory = path.join(runDirectory, "pages");
  await mkdir(pixelDirectory, { recursive: true });
  await command("pdftoppm", ["-scale-to", "650", "-png", path.join(runDirectory, "cold.pdf"), path.join(pixelDirectory, "page")]);
  for (const number of [...selected].sort((a, b) => a - b)) {
    const prefix = path.join(pixelDirectory, `detail-${number}`);
    await command("pdftoppm", ["-f", String(number), "-l", String(number), "-r", "110", "-singlefile", "-png", path.join(runDirectory, "cold.pdf"), prefix]);
    report.pdf.selectedPixels.push(number);
  }
  // Use the existing PDF.js optional canvas dependency only for contact sheets.
  const canvasRequire = Module.createRequire(import.meta.resolve("pdfjs-dist/legacy/build/pdf.mjs"));
  const { createCanvas, loadImage } = canvasRequire("@napi-rs/canvas");
  const filenames = (await readdir(pixelDirectory)).filter(name => /^page-\d+\.png$/.test(name)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  for (let offset = 0; offset < filenames.length; offset += 20) {
    const canvas = createCanvas(1600, 2500);
    const context = canvas.getContext("2d");
    context.fillStyle = "white"; context.fillRect(0, 0, 1600, 2500);
    for (const [index, name] of filenames.slice(offset, offset + 20).entries()) {
      const image = await loadImage(path.join(pixelDirectory, name));
      const x = index % 4 * 400, y = Math.floor(index / 4) * 500;
      const scale = Math.min(380 / image.width, 455 / image.height);
      const width = image.width * scale, height = image.height * scale;
      context.drawImage(image, x + (400 - width) / 2, y + 25, width, height);
      context.fillStyle = "black"; context.font = "16px sans-serif"; context.fillText(name, x + 15, y + 19);
    }
    await writeFile(path.join(pixelDirectory, `contact-${Math.floor(offset / 20) + 1}.png`), canvas.toBuffer("image/png"));
  }
  report.pdf.renderedPages = filenames.length;
  check("all pages have raster evidence", filenames.length === pages.length);
}
