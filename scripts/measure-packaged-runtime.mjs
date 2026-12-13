import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import Module from "node:module";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import {
  MockTextDocument,
  MockUri,
  createVscodeMock,
  environmentEvidence,
  fileEvidence,
  loadCjs,
  measureAsync,
  memorySnapshot,
  writeJson
} from "./measure-utils.mjs";

const require = Module.createRequire(import.meta.url);
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const tinymistPath = process.argv[3] && path.resolve(process.argv[3]);
const sourcePackage = path.resolve(
  process.argv[2] ??
    path.join(
      projectDirectory,
      ".acceptance",
      "oen-md-extensions",
      "local-development.oen-md-0.4.2"
    )
);
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "performance",
  `packaged-${Date.now()}`
);
const packagedDirectory = path.join(runDirectory, "extension");
await mkdir(runDirectory, { recursive: true });
await cp(sourcePackage, packagedDirectory, { recursive: true });
process.chdir(runDirectory);

const manifest = JSON.parse(
  await readFile(path.join(packagedDirectory, "package.json"), "utf8")
);
const markdown = [
  "# Packaged offline PDF",
  "",
  "中文正文与 English text.",
  "",
  "<details>",
  "<summary>Packaged details</summary>",
  "",
  "DETAILS_PACKAGED_CONTENT",
  "",
  "</details>",
  "",
  "$$",
  String.raw`\frac{1}{2} + \sqrt{x^2 + 1}`,
  "$$",
  "",
  "| Name | Value |",
  "| --- | ---: |",
  "| offline | 42 |",
  "",
  "![fixture](sample.png)",
  "",
  "- LIST_FIRST",
  "  - LIST_NESTED",
  "- LIST_LAST",
  ""
].join("\n");
const documentPath = path.join(runDirectory, "packaged-input.md");
await writeFile(documentPath, markdown);
const imagePath = path.join(runDirectory, "sample.png");
await cp(
  path.join(projectDirectory, "assets", "typst", "sample.png"),
  imagePath
);
const documentUri = MockUri.file(documentPath);
const document = new MockTextDocument(documentUri, markdown);
const harness = createVscodeMock({
  workspaceRoot: runDirectory,
  documents: [document]
});

// Optional fixture for exercising the installed extension alongside a PATH CLI.
if (tinymistPath) {
  harness.vscode.extensions.getExtension = id =>
    id === "myriad-dreamin.tinymist" ? { extensionPath: tinymistPath } : undefined;
}

let fetchCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async () => {
  fetchCalls += 1;
  throw new Error("Network disabled by packaged runtime measurement");
};
const originalLoad = Module._load;
const networkModuleLoads = [];
Module._load = function packagedLoad(request, parent, isMain) {
  if (/^node:https?$|^https?$/.test(request)) {
    networkModuleLoads.push(request);
  }
  return originalLoad.call(this, request, parent, isMain);
};

try {
  const hostPath = path.join(packagedDirectory, "out", "export-host.cjs");
  const moduleLoadStarted = performance.now();
  const hostModule = loadCjs(hostPath);
  const moduleLoadMs = performance.now() - moduleLoadStarted;
  const states = [];
  const context = {
    extensionUri: MockUri.file(packagedDirectory),
    subscriptions: [],
    globalStorageUri: MockUri.file(path.join(runDirectory, "storage"))
  };
  const host = new hostModule.ExportHost(
    context,
    state => states.push({
      state,
      atMs: performance.now()
    })
  );
  const firstExport = await measureAsync(() =>
    host.exportPdf(document)
  );
  const hotExport = await measureAsync(() =>
    host.exportPdf(document)
  );
  const pdfPath = path.join(runDirectory, "packaged-export.pdf");
  await writeFile(pdfPath, firstExport.value.pdf);
  const macroMarkdown = [
    "# Packaged math macros",
    "",
    "Inline $\\RR$ and $\\vect{x}$.",
    ""
  ].join("\n");
  const macroDocument = new MockTextDocument(
    MockUri.file(path.join(runDirectory, "packaged-macros.md")),
    macroMarkdown
  );
  harness.state.documents = [...harness.state.documents, macroDocument];
  const macroExport = await host.exportPdf(
    macroDocument,
    {},
    {
      mathMacros: {
        "\\RR": "\\mathbb{R}",
        "\\vect": "\\mathbf{#1}"
      }
    }
  );
  const macroPdfMagic = new TextDecoder("ascii").decode(
    macroExport.pdf.subarray(0, 5)
  );
  const macroAssets = macroExport.assets.map(asset => ({
    path: asset.path,
    merror: /data-mml-node="merror"/.test(
      new TextDecoder().decode(asset.data)
    )
  }));
  if (
    macroPdfMagic !== "%PDF-" ||
    macroAssets.length !== 2 ||
    macroAssets.some(asset => asset.merror)
  ) {
    throw new Error(
      `Packaged runtime did not apply math macros: ${JSON.stringify({
        macroPdfMagic,
        macroAssets
      })}`
    );
  }
  const macroPdfPath = path.join(runDirectory, "packaged-macros.pdf");
  await writeFile(macroPdfPath, macroExport.pdf);
  if(process.env.ONE_MARKDOWN_VERIFY_SOURCE==="1"){
    const project=path.join(runDirectory,"source");
    await mkdir(path.join(project,"assets"),{recursive:true});
    const source=await host.exportPdf(document,{},{sourceOnly:true});
    if(source.pdf.length||!source.assets.length||!source.typstSource)throw Error("Incomplete Typst source export");
    for(const asset of source.assets){
      if(!/^\/assets\/[\w.-]+$/.test(asset.path)||asset.path.includes(".."))throw Error("Bad asset path");
      await writeFile(path.join(project,asset.path),asset.data,{flag:"wx"});
    }
    await writeFile(path.join(project,"document.typ"),source.typstSource,{flag:"wx"});
    const {execFileSync}=await import("node:child_process");
    execFileSync("typst",["compile","--root",".","document.typ"],{cwd:project,stdio:"pipe"});
    if((await readFile(path.join(project,"document.pdf"))).subarray(0,5).toString()!=="%PDF-")throw Error("Invalid project PDF");
  }
  await host.dispose();
  const memoryAfterDispose = memorySnapshot();
  const diagnosticHost = new hostModule.ExportHost(context);
  const diagnosticDocument = new MockTextDocument(
    MockUri.file(path.join(runDirectory, "unsupported.html.md")),
    "# Valid title\n\n<div>unsupported HTML</div>\n"
  );
  let diagnostic;
  try {
    await diagnosticHost.exportPdf(diagnosticDocument);
    throw new Error("Expected the packaged worker to reject raw HTML.");
  } catch (error) {
    diagnostic = {
      code: typeof error?.code === "string" ? error.code : undefined,
      line: typeof error?.line === "number" ? error.line : undefined,
      message: error instanceof Error ? error.message : String(error)
    };
  } finally {
    await diagnosticHost.dispose();
  }
  if (
    diagnostic.code !== "unsupported-markdown" ||
    diagnostic.line !== 2
  ) {
    throw new Error(
      `Packaged worker lost diagnostic location: ${JSON.stringify(diagnostic)}`
    );
  }

  const assetReads = harness.state.reads.filter(read =>
    /assets[\\/](?:typst|fonts)[\\/]/.test(read.path)
  );
  const imageReads = harness.state.reads.filter(read =>
    path.resolve(read.path) === path.resolve(imagePath)
  );
  const unexpectedAssetReads = assetReads.filter(read =>
    !path.resolve(read.path).startsWith(
      `${path.resolve(packagedDirectory)}${path.sep}`
    )
  );
  const sourceAssetReads = assetReads.filter(read =>
    path.resolve(read.path).startsWith(
      `${path.resolve(projectDirectory, "assets")}${path.sep}`
    )
  );
  const files = await listFiles(packagedDirectory);
  const assetEvidence = {};
  for (const relative of [
    "assets/fonts/NotoSansMath-Regular.ttf",
    "assets/fonts/JetBrainsMono-Regular.ttf"
  ]) {
    assetEvidence[relative] = await fileEvidence(
      path.join(packagedDirectory, relative)
    );
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: firstExport.value.pdf,
    disableFontFace: true,
    useSystemFonts: false
  });
  const pdf = await loadingTask.promise;
  const pages = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(
      content.items.map(item => item.str ?? "").join(" ")
    );
  }
  const pdfText = pages.join("\n");
  await loadingTask.destroy();
  const missingGlyphCharacters =
    (pdfText.match(/[\u0000\uFFFD]/g) ?? []).length;
  const bulletMarkers = (pdfText.match(/•/g) ?? []).length;
  if (
    missingGlyphCharacters !== 0 ||
    bulletMarkers < 2 ||
    !pdfText.replace(/\s/g, "").includes("中文正文与") ||
    !pdfText.includes("LIST_NESTED") ||
    !pdfText.includes("DETAILS_PACKAGED_CONTENT")
  ) {
    throw new Error(
      "Packaged PDF list text has missing glyphs or an incomplete nested item."
    );
  }
  const result = {
    generatedAt: new Date().toISOString(),
    runDirectory,
    package: {
      version: manifest.version,
      name: manifest.name,
      sourcePackage,
      copiedPackage: packagedDirectory,
      fileCount: files.length,
      hasNodeModules: files.some(file => file.includes("/node_modules/")),
      host: await fileEvidence(hostPath)
    },
    runtime: {
      moduleLoadMs,
      firstExport: summarizeExport(firstExport),
      hotExport: summarizeExport(hotExport),
      states,
      assetReads,
      imageReads,
      diagnostic,
      macroExport: {
        pdfMagic: macroPdfMagic,
        assetCount: macroAssets.length,
        merrorCount: macroAssets.filter(asset => asset.merror).length
      },
      unexpectedAssetReads,
      sourceAssetReads,
      networkEvidence: {
        fetchCalls,
        networkModuleLoads,
        observedNetworkApiUses: fetchCalls + networkModuleLoads.length,
        scope: "Runtime JavaScript fetch/http/https API hooks; not an OS-level firewall."
      },
      memoryAfterDispose,
      pdfTextEvidence: {
        pageCount: pdf.numPages,
        missingGlyphCharacters,
        bulletMarkers,
        includesNestedListText: pdfText.includes("LIST_NESTED"),
        includesDetailsText: pdfText.includes("DETAILS_PACKAGED_CONTENT"),
        extractedText: pdfText
      },
      environment: environmentEvidence()
    },
    output: await fileEvidence(pdfPath),
    macroOutput: await fileEvidence(macroPdfPath),
    assets: assetEvidence
  };
  await writeJson(path.join(runDirectory, "metrics.json"), result);
  console.log(JSON.stringify({
    runDirectory,
    package: result.package,
    runtime: {
      moduleLoadMs,
      firstExportMs: firstExport.elapsedMs,
      firstExportEventLoop: firstExport.eventLoop,
      hotExportMs: hotExport.elapsedMs,
      hotExportEventLoop: hotExport.eventLoop,
      assetReadCount: assetReads.length,
      imageReadCount: imageReads.length,
      diagnostic,
      macroExport: {
        pdfMagic: macroPdfMagic,
        assetCount: macroAssets.length,
        merrorCount: macroAssets.filter(asset => asset.merror).length
      },
      unexpectedAssetReadCount: unexpectedAssetReads.length,
      sourceAssetReadCount: sourceAssetReads.length,
      networkEvidence: result.runtime.networkEvidence,
      memoryAfterDispose: result.runtime.memoryAfterDispose,
      pdfTextEvidence: result.runtime.pdfTextEvidence
    },
    output: result.output
  }, null, 2));
} finally {
  globalThis.fetch = realFetch;
  Module._load = originalLoad;
  harness.restore();
}

function summarizeExport(measured) {
  return {
    elapsedMs: measured.elapsedMs,
    cpuMs: measured.cpuMs,
    eventLoop: measured.eventLoop,
    pdfBytes: measured.value.pdf.byteLength,
    typstBytes: Buffer.byteLength(measured.value.typstSource),
    sourceHash: measured.value.sourceHash
  };
}

async function listFiles(directory) {
  const output = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      output.push(...await listFiles(target));
    } else {
      output.push(target.replace(/\\/g, "/"));
    }
  }
  return output;
}
