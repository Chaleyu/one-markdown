import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

import {
  MockPosition,
  MockSelection,
  MockTextDocument,
  MockUri,
  createPerformanceDocument,
  createVscodeMock,
  delay,
  environmentEvidence,
  fileEvidence,
  loadCjs,
  measureAsync,
  memorySnapshot,
  round,
  startLagSampler,
  summarizeNumbers,
  writeJson
} from "./measure-utils.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "performance",
  `export-${Date.now()}`
);
const packageDirectory = path.join(runDirectory, "package");
const buildDirectory = path.join(packageDirectory, "out");
await mkdir(buildDirectory, { recursive: true });
await cp(
  path.join(projectDirectory, "assets"),
  path.join(packageDirectory, "assets"),
  { recursive: true }
);

const shared = {
  absWorkingDir: projectDirectory,
  bundle: true,
  format: "cjs",
  logLevel: "info",
  platform: "node",
  sourcemap: true,
  target: "es2022"
};

await Promise.all([
  build({
    ...shared,
    entryPoints: ["src/extension.ts"],
    external: ["vscode"],
    outfile: path.join(buildDirectory, "extension.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["src/integration/export-host.ts"],
    external: ["vscode"],
    outfile: path.join(buildDirectory, "export-host.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["src/typst/pdf-worker.ts"],
    outfile: path.join(buildDirectory, "export-worker.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["src/extension/typst-input-session.ts"],
    outfile: path.join(buildDirectory, "typst-input-session.cjs")
  })
]);

const documentPath = path.join(runDirectory, "long-document.md");
const markdown = createPerformanceDocument(120);
await writeFile(documentPath, markdown);

const documentUri = MockUri.file(documentPath);
const document = new MockTextDocument(documentUri, markdown);
const harness = createVscodeMock({
  workspaceRoot: runDirectory,
  documents: []
});
harness.state.activeTabGroup.activeTab.input =
  new harness.vscode.TabInputText(documentUri);

const extensionPath = path.join(buildDirectory, "extension.cjs");
const extensionLoadStarted = performance.now();
const extensionModule = loadCjs(extensionPath);
const extensionLoadMs = performance.now() - extensionLoadStarted;
const context = {
  extensionUri: MockUri.file(packageDirectory),
  subscriptions: [],
  globalStorageUri: MockUri.file(path.join(runDirectory, "storage"))
};
const activationSampler = startLagSampler(5);
await delay(30);
activationSampler.reset();
const activationCpuStart = process.cpuUsage();
const activationStarted = performance.now();
const extensionApi = extensionModule.activate(context);
const activationMs = performance.now() - activationStarted;
const activationCpu = process.cpuUsage(activationCpuStart);
await delay(30);
const activationEventLoop = activationSampler.stop();
const memoryAfterActivation = memorySnapshot();

harness.state.documents = [document];
harness.state.activeTabGroup.activeTab.input =
  new harness.vscode.TabInputText(documentUri);
const ordinaryChangeTimings = [];
const ordinarySaveTimings = [];
const ordinarySampler = startLagSampler(5);
await delay(30);
ordinarySampler.reset();
const ordinaryStarted = performance.now();
for (let index = 0; index < 200; index += 1) {
  ordinaryChangeTimings.push(...harness.events.change.fire({
    document,
    contentChanges: [{
      rangeOffset: 0,
      rangeLength: 0,
      text: " "
    }],
    reason: undefined
  }));
  ordinarySaveTimings.push(...harness.events.save.fire(document));
}
const ordinaryDispatchMs = performance.now() - ordinaryStarted;
await delay(20);
const ordinaryEventLoop = ordinarySampler.stop();
const assetReadsAfterMarkdown = harness.state.reads.filter(read =>
  /assets[\\/](?:typst|fonts)[\\/]/.test(read.path)
);
const memoryAfterMarkdown = memorySnapshot();

const exportHostPath = path.join(buildDirectory, "export-host.cjs");
const hostModule = loadCjs(exportHostPath);
const typstStates = [];
const host = new hostModule.ExportHost(
  context,
  state => typstStates.push({
    state,
    atMs: round(performance.now() - firstExportStarted)
  })
);

const memoryBeforeFirstExport = memorySnapshot();
let firstExportStarted = performance.now();
const firstExport = await measureAsync(() =>
  host.exportPdf(document, {
    background: "#ffffff",
    foreground: "#111111"
  })
);
const firstPdf = firstExport.value.pdf;
const firstPdfBytes = firstPdf.byteLength;
await writeFile(path.join(runDirectory, "first-export.pdf"), firstPdf);
const memoryAfterFirstExport = memorySnapshot();

const hotRuns = [];
for (let index = 0; index < 5; index += 1) {
  const measured = await measureAsync(() =>
    host.exportPdf(document, {
      background: "#ffffff",
      foreground: "#111111"
    })
  );
  hotRuns.push({
    index,
    elapsedMs: measured.elapsedMs,
    cpuMs: measured.cpuMs,
    eventLoop: measured.eventLoop,
    pdfBytes: measured.value.pdf.byteLength,
    sourceHash: measured.value.sourceHash
  });
}
const memoryAfterHotExports = memorySnapshot();

await host.dispose();
const statesAtDispose = [...typstStates];
const memoryAfterDispose = memorySnapshot();
if (typeof globalThis.gc === "function") {
  globalThis.gc();
  await delay(20);
  globalThis.gc();
}
const memoryAfterGc = memorySnapshot();
let exportAfterDisposeRejected = false;
let exportAfterDisposeError = "";
try {
  await host.exportPdf(document);
} catch (error) {
  exportAfterDisposeRejected = true;
  exportAfterDisposeError =
    error instanceof Error ? error.message : String(error);
}

const Session = loadCjs(
  path.join(buildDirectory, "typst-input-session.cjs")
).TypstInputSession;
const contextParseTimings = [];
for (let index = 0; index < 30; index += 1) {
  const session = new Session();
  let source = markdown;
  let cursor = source.length;
  const started = performance.now();
  for (const part of ["$", "frac(1, 2)", "$"]) {
    source = source.slice(0, cursor) + part + source.slice(cursor);
    session.observe(source, [{
      rangeOffset: cursor,
      rangeLength: 0,
      text: part
    }]);
    cursor += part.length;
  }
  contextParseTimings.push(performance.now() - started);
}

let pdfPages;
try {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: firstPdf,
    disableFontFace: true,
    useSystemFonts: false
  });
  const loaded = await loadingTask.promise;
  pdfPages = loaded.numPages;
  await loadingTask.destroy();
} catch (error) {
  pdfPages = {
    error: error instanceof Error ? error.message : String(error)
  };
}

const hotElapsed = hotRuns.map(run => run.elapsedMs);
const summaries = {
  activation: {
    moduleLoadMs: round(extensionLoadMs),
    activateMs: round(activationMs),
    cpuMs: round((activationCpu.user + activationCpu.system) / 1_000),
    eventLoop: activationEventLoop
  },
  ordinaryMarkdown: {
    changeEvents: 200,
    saveEvents: 200,
    synchronousDispatchMs: round(ordinaryDispatchMs),
    listenerTimingsMs: summarizeNumbers([
      ...ordinaryChangeTimings,
      ...ordinarySaveTimings
    ]),
    eventLoop: ordinaryEventLoop,
    pdfAssetReads: assetReadsAfterMarkdown.length,
    exportHostLoads: harness.state.counters.exportHostLoads
  },
  pdf: {
    fixtureBytes: Buffer.byteLength(markdown),
    fixtureLines: markdown.split(/\r?\n/).length,
    fixturePages: pdfPages,
    first: {
      elapsedMs: firstExport.elapsedMs,
      cpuMs: firstExport.cpuMs,
      eventLoop: firstExport.eventLoop,
      pdfBytes: firstPdfBytes,
      typstBytes: Buffer.byteLength(firstExport.value.typstSource),
      sourceHash: firstExport.value.sourceHash
    },
    hotRuns,
    hotElapsedMs: summarizeNumbers(hotElapsed),
    typstStates: statesAtDispose,
    assetReads: harness.state.reads.filter(read =>
      /assets[\\/](?:typst|fonts)[\\/]/.test(read.path)
    )
  },
  markdownLiteralContextParse: summarizeNumbers(contextParseTimings),
  release: {
    exportAfterDisposeRejected,
    exportAfterDisposeError
  },
  memory: {
    beforeFirstExport: memoryBeforeFirstExport,
    afterFirstExport: memoryAfterFirstExport,
    afterHotExports: memoryAfterHotExports,
    afterDispose: memoryAfterDispose,
    afterGc: memoryAfterGc,
    afterActivation: memoryAfterActivation,
    afterOrdinaryMarkdown: memoryAfterMarkdown
  },
  environment: environmentEvidence()
};

const evidence = {
  generatedAt: new Date().toISOString(),
  runDirectory,
  build: {
    extension: await fileEvidence(extensionPath),
    exportHost: await fileEvidence(exportHostPath),
    worker: await fileEvidence(path.join(buildDirectory, "export-worker.cjs")),
    session: await fileEvidence(
      path.join(buildDirectory, "typst-input-session.cjs")
    )
  },
  source: {
    document: await fileEvidence(documentPath),
    firstPdf: await fileEvidence(path.join(runDirectory, "first-export.pdf"))
  },
  summaries
};
await writeJson(path.join(runDirectory, "metrics.json"), evidence);
extensionModule.deactivate();
harness.restore();

console.log(JSON.stringify({
  runDirectory,
  activation: summaries.activation,
  ordinaryMarkdown: summaries.ordinaryMarkdown,
  pdfFirst: {
    elapsedMs: firstExport.elapsedMs,
    cpuMs: firstExport.cpuMs,
    eventLoop: firstExport.eventLoop,
    pdfBytes: firstPdfBytes,
    fixturePages: pdfPages
  },
  pdfHot: summaries.pdf.hotElapsedMs,
  contextParse: summaries.markdownLiteralContextParse,
  memory: summaries.memory,
  release: summaries.release
}, null, 2));
