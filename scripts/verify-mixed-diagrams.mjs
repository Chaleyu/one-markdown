import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import {
  mkdir,
  readFile,
  stat,
  writeFile
} from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

import {
  DIAGRAMS,
  ERROR_SOURCE,
  ERROR_TARGET_ID,
  HOT_UPDATE_SOURCES,
  LOCAL_UPDATE_TARGET_ID,
  THEMES,
  localUpdateSource,
  validateFixture
} from "../test/mixed-diagrams/fixtures.mjs";

const FIXED_VERSION = "0.0.2";
const FIXED_SHA256 =
  "943E5F68DA6ACF0F4B3B8E06421330104772B38F7CA3A1168B7B701427EF6B7D";
const FIXED_IDENTITY = Object.freeze({
  name: "one-markdown",
  displayName: "one-markdown",
  publisher: "local-development",
  version: FIXED_VERSION
});
const RESOURCE_BASELINE_SCENARIOS = Object.freeze([
  "blank",
  "runtime-empty",
  "diagrams"
]);
const RESOURCE_BASELINE_SETTLE_MS = 2_000;
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const chrome = process.env.CHROME_PATH ??
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const execFileAsync = promisify(execFile);
const fixtureSummary = validateFixture();
const startedAt = new Date();
const runId = startedAt.toISOString().replaceAll(":", "-").replace(/\.\d{3}Z$/, "Z");
const outputDirectory = path.resolve(
  process.env.MIXED_DIAGRAMS_OUTPUT_DIR ??
    path.join(projectDirectory, ".acceptance", "mixed-diagrams", runId)
);
const argumentsMap = parseArguments(process.argv.slice(2));
const devMode = argumentsMap.devmode ?? null;
const resourceScenario = argumentsMap.scenario ?? null;
if (devMode !== null && devMode !== "resource-baseline") {
  throw new Error(`Unsupported devmode: ${devMode}`);
}
if (
  resourceScenario !== null &&
  !RESOURCE_BASELINE_SCENARIOS.includes(resourceScenario)
) {
  throw new Error(`Unsupported resource-baseline scenario: ${resourceScenario}`);
}
const candidate = path.resolve(
  projectDirectory,
  argumentsMap.candidate ?? path.join("dist", `one-markdown-${FIXED_VERSION}.vsix`)
);
const expectedSha256 = (
  argumentsMap["expected-sha256"] ?? FIXED_SHA256
).toUpperCase();
const extractionDirectory = path.join(outputDirectory, "vsix");
const extensionDirectory = path.join(extractionDirectory, "extension");
const reportPath = path.join(outputDirectory, "report.json");
const screenshotPath = path.join(outputDirectory, "mixed-diagrams.png");
const baselineSummaryPath = path.join(outputDirectory, "resource-baseline.json");
const chromeProfile = path.join(outputDirectory, "chrome-profile");
const chromeArguments = [
  "--headless=new",
  "--no-first-run",
  "--no-default-browser-check",
  "--no-sandbox",
  "--disable-gpu",
  "--disable-crash-reporter",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--disable-extensions",
  "--remote-debugging-port=0",
  `--user-data-dir=${chromeProfile}`
];

if (devMode === "resource-baseline" && resourceScenario === null) {
  const result = await runResourceBaselineParent();
  process.exit(result.status === "passed" ? 0 : 1);
}

const report = {
  kind: "headless-browser-synthetic-webview",
  nativeVSCodeThrough: false,
  nativeUILimitations: [
    "This run does not operate or inspect a native VS Code window.",
    "A passing result covers the packaged webview assets and public WebEditorHost postMessage protocol.",
    "It does not claim native visual-editor pixels, trust prompts, or VS Code UI behavior passed."
  ],
  startedAt: startedAt.toISOString(),
  runId,
  outputDirectory,
  resourceBaseline: resourceScenario === null
    ? null
    : {
        scenario: resourceScenario,
        settleMs: RESOURCE_BASELINE_SETTLE_MS,
        freshChromeProcess: true
      },
  candidate: {
    path: candidate,
    fixedVersion: FIXED_VERSION,
    fixedSha256: FIXED_SHA256,
    expectedVersion: FIXED_VERSION,
    expectedIdentity: FIXED_IDENTITY,
    expectedSha256,
    argumentOverrides: {
      candidate: Object.hasOwn(argumentsMap, "candidate"),
      expectedSha256: Object.hasOwn(argumentsMap, "expected-sha256")
    },
    size: null,
    sha256: null,
    manifest: null,
    sha256MatchesExpected: null,
    identityMatchesFixedVersion: null
  },
  fixture: {
    total: DIAGRAMS.length,
    ...fixtureSummary,
    localUpdateTarget: LOCAL_UPDATE_TARGET_ID,
    errorTarget: ERROR_TARGET_ID
  },
  timings: {
    wallMs: null,
    phases: {}
  },
  resources: {
    boundary:
      "Aggregate working-set/private bytes for Chrome processes descending from the " +
      "spawned browser PID, plus Node.js RSS. Other Chrome processes are excluded.",
    chromePid: null,
    chromeProcessTreeSamples: [],
    chromeProcessTreePeak: null,
    nodePeakRssBytes: 0,
    nodeStartMemory: process.memoryUsage(),
    packagedAssetBytes: null
  },
  harness: {
    nodeVersion: process.version,
    platform: `${process.platform}-${process.arch}`,
    webEditorPackage: null,
    hubRpcPackage: null,
    chromeVersion: null,
    chromeArguments: chromeArguments.map(argument =>
      argument.startsWith("--user-data-dir=")
        ? "--user-data-dir=<fresh-profile>"
        : argument
    ),
    publicProtocol: "WebEditorHost + WindowMessageTransport",
    childAssetsFromCandidate: true,
    shellSafety: {
      childProcessesUseShell: false,
      powershellInterpolatesOnlyNumericPid: true,
      candidateAndOutputPathsPassedAsArgumentValues: true
    }
  },
  checks: {},
  browserState: null,
  screenshot: null,
  status: "running",
  error: null
};

let resourceServer;
let chromeProcess;
let socket;
let request;
let reportWritten = false;

try {
  await mkdir(outputDirectory, { recursive: true });
  await verifyCandidate();
  await extractCandidate();
  const packagedAssets = await inspectPackagedAssets();
  report.resources.packagedAssetBytes = packagedAssets;

  const harnessDependencies = await resolveHarnessDependencies();
  report.harness.webEditorPackage = harnessDependencies.webEditorPackage;
  report.harness.hubRpcPackage = harnessDependencies.hubRpcPackage;

  resourceServer = createServer(async (incoming, response) => {
    try {
      await serve(incoming, response, {
        extensionDirectory,
        hostPage: renderHostPage(),
        harnessScript: renderHarnessScript(),
        ...harnessDependencies
      });
    } catch (error) {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end(error instanceof Error ? error.stack ?? error.message : String(error));
    }
  });
  await listen(resourceServer);
  const url = `${origin(resourceServer)}/`;
  await mkdir(chromeProfile, { recursive: true });
  const chromeStart = performance.now();
  chromeProcess = spawn(
    chrome,
    chromeArguments,
    { stdio: "ignore" }
  );
  report.resources.chromePid = chromeProcess.pid ?? null;
  if (!report.resources.chromePid) {
    throw new Error("Chrome did not expose a process ID.");
  }

  const devToolsPort = await waitForDevToolsPort(chromeProfile);
  report.timings.phases.chromeDevToolsMs = elapsed(chromeStart);
  const version = await fetch(
    `http://127.0.0.1:${devToolsPort}/json/version`
  ).then(response => response.json());
  report.harness.chromeVersion = version.Browser;
  report.harness.chromeProtocolVersion = version["Protocol-Version"];

  const target = await fetch(
    `http://127.0.0.1:${devToolsPort}/json/new?${encodeURIComponent(url)}`,
    { method: "PUT" }
  ).then(response => response.json());
  socket = await connectWebSocket(target.webSocketDebuggerUrl);
  request = createCdpRequest(socket);
  await request("Runtime.enable");
  await request("Page.enable");
  await request("Emulation.setDeviceMetricsOverride", {
    width: 1500,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false
  });

  const browserState = await waitForBrowserCompletion(120_000);
  report.browserState = browserState;
  report.checks = validateBrowserChecks(browserState.checks, resourceScenario);
  report.timings.phases.browserHarnessMs = browserState.totalMs;
  report.timings.browserCompletionMs = elapsed(startedAt.getTime());
  await captureChromeProcessTree("after-browser-harness");

  if (!Object.values(report.checks).every(value => value === true)) {
    const failed = Object.entries(report.checks)
      .filter(([, value]) => value !== true)
      .map(([name]) => name);
    throw new Error(`Mixed-diagram browser checks failed: ${failed.join(", ")}`);
  }

  const layout = await request("Page.getLayoutMetrics");
  const contentSize = layout.cssContentSize;
  const screenshot = await request("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
    clip: {
      x: 0,
      y: 0,
      width: Math.ceil(contentSize.width),
      height: Math.ceil(contentSize.height),
      scale: 1
    }
  });
  const screenshotBytes = Buffer.from(screenshot.data, "base64");
  await writeFile(screenshotPath, screenshotBytes);
  report.screenshot = {
    path: screenshotPath,
    bytes: screenshotBytes.length,
    sha256: sha256(screenshotBytes),
    width: Math.ceil(contentSize.width),
    height: Math.ceil(contentSize.height)
  };
  await captureChromeProcessTree("after-screenshot");

  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.error = {
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack ?? null : null
  };
  process.exitCode = 1;
} finally {
  sampleNodeMemory(report.resources);
  report.resources.chromeProcessTreePeak = summarizeChromeSamples(
    report.resources.chromeProcessTreeSamples
  );
  report.finishedAt = new Date().toISOString();
  report.timings.wallMs = elapsed(startedAt.getTime());

  if (request && socket?.readyState === WebSocket.OPEN) {
    await request("Browser.close").catch(() => undefined);
  }
  socket?.close();
  chromeProcess?.kill();
  await new Promise(resolve => setTimeout(resolve, 500));
  resourceServer?.close();

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  reportWritten = true;
  console.log(JSON.stringify({
    status: report.status,
    kind: report.kind,
    nativeVSCodeThrough: report.nativeVSCodeThrough,
    candidate: {
      version: report.candidate.manifest?.version,
      sha256: report.candidate.sha256,
      size: report.candidate.size,
      identityMatchesFixedVersion:
        report.candidate.identityMatchesFixedVersion
    },
    checks: report.checks,
    report: reportPath,
    screenshot: report.screenshot?.path ?? null,
    wallMs: report.timings.wallMs,
    chromeProcessTreePeak: report.resources.chromeProcessTreePeak,
    nodePeakRssBytes: report.resources.nodePeakRssBytes,
    error: report.error?.message ?? null
  }, null, 2));
}

if (!reportWritten) {
  throw new Error("Mixed-diagram verification did not write its evidence report.");
}

async function runResourceBaselineParent() {
  const started = Date.now();
  await mkdir(outputDirectory, { recursive: true });
  const scenarios = [];
  const errors = [];
  for (const scenario of RESOURCE_BASELINE_SCENARIOS) {
    const childOutputDirectory = path.join(outputDirectory, scenario);
    const childResult = await runResourceBaselineChild(
      scenario,
      childOutputDirectory
    );
    await writeFile(
      path.join(outputDirectory, `${scenario}.log`),
      childResult.output
    );
    if (childResult.exitCode !== 0) {
      errors.push(
        `${scenario}: child exited ${childResult.exitCode}: ${childResult.error}`
      );
      scenarios.push({
        scenario,
        status: "failed",
        outputDirectory: childOutputDirectory,
        error: childResult.error
      });
      continue;
    }
    try {
      const childReport = JSON.parse(
        await readFile(path.join(childOutputDirectory, "report.json"), "utf8")
      );
      const sample = childReport.resources.chromeProcessTreeSamples.find(
        entry => entry.stage === "after-browser-harness" && !entry.error
      );
      if (!sample) {
        throw new Error("missing after-browser-harness process-tree sample");
      }
      scenarios.push({
        scenario,
        status: childReport.status,
        outputDirectory: childOutputDirectory,
        reportPath: path.join(childOutputDirectory, "report.json"),
        screenshotPath: path.join(childOutputDirectory, "mixed-diagrams.png"),
        chromePid: childReport.resources.chromePid,
        chromeArguments: childReport.harness.chromeArguments,
        processCount: sample.processCount,
        workingSetBytes: sample.workingSetBytes,
        privateBytes: sample.privateBytes,
        workingSetPerFrame: Math.round(sample.workingSetBytes / 20),
        privateBytesPerFrame: Math.round(sample.privateBytes / 20),
        browserHarnessMs: childReport.timings.phases.browserHarnessMs
      });
    } catch (error) {
      errors.push(
        `${scenario}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  const byScenario = new Map(
    scenarios.map(scenario => [scenario.scenario, scenario])
  );
  const blank = byScenario.get("blank");
  const runtimeEmpty = byScenario.get("runtime-empty");
  const diagrams = byScenario.get("diagrams");
  const launchSignatures = scenarios
    .map(scenario => JSON.stringify(scenario.chromeArguments ?? null));
  const freshChromeRoots =
    scenarios.length === RESOURCE_BASELINE_SCENARIOS.length &&
    new Set(scenarios.map(scenario => scenario.chromePid)).size === scenarios.length;
  const sameChromeLaunchArguments =
    launchSignatures.length === RESOURCE_BASELINE_SCENARIOS.length &&
    new Set(launchSignatures).size === 1;
  const status = errors.length === 0 &&
    scenarios.every(scenario => scenario.status === "passed") &&
    freshChromeRoots &&
    sameChromeLaunchArguments
    ? "passed"
    : "failed";
  const summary = {
    kind: "headless-browser-synthetic-resource-baseline",
    nativeVSCodeThrough: false,
    startedAt: new Date(started).toISOString(),
    finishedAt: new Date().toISOString(),
    wallMs: Date.now() - started,
    settleMs: RESOURCE_BASELINE_SETTLE_MS,
    sampleStage: "after-browser-harness",
    freshChromeRoots,
    sameChromeLaunchArguments,
    scenarios,
    comparisons: {
      runtimeLoadedOverBlank: compareResourceScenario(runtimeEmpty, blank),
      diagramsOverBlank: compareResourceScenario(diagrams, blank),
      diagramsOverRuntimeLoaded:
        compareResourceScenario(diagrams, runtimeEmpty)
    },
    limitations: [
      "All values are synthetic browser totals, not VS Code extension idle memory.",
      "Per-process working sets are summed and may count shared pages repeatedly.",
      "VS Code can pool iframes by visible Markdown editor view, changing native ownership.",
      "No garbage collection was forced."
    ],
    reportPath: baselineSummaryPath,
    status,
    errors
  };
  await writeFile(
    baselineSummaryPath,
    `${JSON.stringify(summary, null, 2)}\n`
  );
  console.log(JSON.stringify({
    status: summary.status,
    settleMs: summary.settleMs,
    freshChromeRoots: summary.freshChromeRoots,
    sameChromeLaunchArguments: summary.sameChromeLaunchArguments,
    scenarios,
    comparisons: summary.comparisons,
    report: baselineSummaryPath,
    errors
  }, null, 2));
  return summary;
}

function compareResourceScenario(candidate, baseline) {
  if (!candidate || !baseline) {
    return null;
  }
  return {
    workingSetDeltaBytes:
      candidate.workingSetBytes - baseline.workingSetBytes,
    privateBytesDelta:
      candidate.privateBytes - baseline.privateBytes,
    workingSetPerFrameDeltaBytes:
      candidate.workingSetPerFrame - baseline.workingSetPerFrame,
    privateBytesPerFrameDelta:
      candidate.privateBytesPerFrame - baseline.privateBytesPerFrame
  };
}

function runResourceBaselineChild(scenario, childOutputDirectory) {
  return new Promise(resolve => {
    const child = spawn(
      process.execPath,
      [
        fileURLToPath(import.meta.url),
        "--devmode=resource-baseline",
        `--scenario=${scenario}`,
        `--candidate=${candidate}`,
        `--expected-sha256=${expectedSha256}`
      ],
      {
        cwd: projectDirectory,
        env: {
          ...process.env,
          MIXED_DIAGRAMS_OUTPUT_DIR: childOutputDirectory
        },
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true
      }
    );
    let output = "";
    let stderr = "";
    child.stdout.on("data", chunk => {
      output += String(chunk);
    });
    child.stderr.on("data", chunk => {
      stderr += String(chunk);
    });
    child.on("error", error => {
      resolve({
        exitCode: 1,
        output: `${output}\n${stderr}\n${error.stack ?? error.message}\n`,
        error: error.message
      });
    });
    child.on("exit", (code, signal) => {
      resolve({
        exitCode: code ?? 1,
        output: `${output}\n${stderr}`,
        error: signal ? `terminated by ${signal}` : stderr.trim()
      });
    });
  });
}

function parseArguments(args) {
  const values = {};
  for (const argument of args) {
    if (!argument.startsWith("--")) {
      throw new Error(`Unexpected argument: ${argument}`);
    }
    const separator = argument.indexOf("=");
    if (separator === -1) {
      throw new Error(`Expected --name=value, received: ${argument}`);
    }
    values[argument.slice(2, separator)] = argument.slice(separator + 1);
  }
  return values;
}

async function verifyCandidate() {
  if (!/^[0-9A-F]{64}$/.test(expectedSha256)) {
    throw new Error(
      `Expected SHA-256 must be 64 hexadecimal characters: ${expectedSha256}`
    );
  }
  let file;
  try {
    file = await stat(candidate);
  } catch {
    throw new Error(`Candidate VSIX does not exist: ${candidate}`);
  }
  if (!file.isFile()) {
    throw new Error(`Candidate is not a file: ${candidate}`);
  }
  const bytes = await readFile(candidate);
  const actualSha256 = sha256(bytes);
  report.candidate.size = file.size;
  report.candidate.sha256 = actualSha256;
  report.candidate.sha256MatchesExpected = actualSha256 === expectedSha256;
  if (!report.candidate.sha256MatchesExpected) {
    throw new Error(
      `Candidate SHA-256 mismatch. Expected ${expectedSha256}, received ${actualSha256}.`
    );
  }
}

async function extractCandidate() {
  await mkdir(extractionDirectory, { recursive: true });
  await runProcess("tar", ["-xf", candidate, "-C", extractionDirectory]);
  const manifestPath = path.join(extensionDirectory, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  report.candidate.manifest = {
    name: manifest.name,
    displayName: manifest.displayName,
    publisher: manifest.publisher,
    version: manifest.version,
    extensionId: `${manifest.publisher}.${manifest.name}`,
    main: manifest.main,
    dependencies: {
      pele: manifest.dependencies?.pele ?? null,
      wavedrom: manifest.dependencies?.wavedrom ?? null,
      webEditors: manifest.dependencies?.["@vscode/web-editors"] ?? null
    }
  };
  report.candidate.identityMatchesFixedVersion =
    manifest.name === FIXED_IDENTITY.name &&
    manifest.displayName === FIXED_IDENTITY.displayName &&
    manifest.publisher === FIXED_IDENTITY.publisher &&
    manifest.version === FIXED_IDENTITY.version;
  if (
    !report.candidate.identityMatchesFixedVersion
  ) {
    throw new Error(
      `Candidate identity does not match fixed ${FIXED_VERSION}: ` +
      `${manifest.publisher}.${manifest.name}@${manifest.version}.`
    );
  }
}

async function inspectPackagedAssets() {
  const requiredPaths = [
    "out/block-editor.js",
    "media/block-editor/mermaid.html",
    "media/block-editor/wavedrom.html",
    "media/block-editor/block-editor.css",
    "media/wavedrom-theme.css"
  ];
  const assets = [];
  for (const relativePath of requiredPaths) {
    const absolutePath = path.join(extensionDirectory, relativePath);
    const file = await stat(absolutePath);
    assets.push({ path: relativePath, bytes: file.size });
  }
  return {
    totalBytes: assets.reduce((total, asset) => total + asset.bytes, 0),
    assets
  };
}

async function resolveHarnessDependencies() {
  const webEditorIndex = fileURLToPath(import.meta.resolve("@vscode/web-editors"));
  const webEditorRequire = createRequire(pathToFileURL(webEditorIndex));
  const webEditorPackage = JSON.parse(
    await readFile(
      path.resolve(path.dirname(webEditorIndex), "..", "package.json"),
      "utf8"
    )
  );
  const hubRpcIndex = webEditorRequire.resolve("@vscode/hubrpc");
  const hubRpcWeb = webEditorRequire.resolve("@vscode/hubrpc/web");
  const hubRpcCommon = webEditorRequire.resolve("@vscode/hubrpc/hub/common");
  const hubRpcRequire = createRequire(pathToFileURL(hubRpcIndex));
  const hubRpcPackage = JSON.parse(
    await readFile(
      hubRpcRequire.resolve("@vscode/hubrpc/package.json"),
      "utf8"
    )
  );
  const zodMini = hubRpcRequire.resolve("zod/mini");
  const zodCore = hubRpcRequire.resolve("zod/v4/core");

  return {
    webEditorPackage: {
      version: webEditorPackage.version,
      license: webEditorPackage.license,
      index: webEditorIndex
    },
    hubRpcPackage: {
      version: hubRpcPackage.version,
      license: hubRpcPackage.license,
      index: hubRpcIndex
    },
    vendorFiles: {
      webEditor: webEditorIndex,
      hubRpc: hubRpcIndex,
      hubRpcWeb,
      hubRpcCommon,
      hubRpcDist: path.dirname(hubRpcIndex),
      zodMini,
      zodCore,
      zodRoot: path.dirname(path.dirname(zodMini))
    }
  };
}

async function serve(incoming, response, context) {
  const requestUrl = new URL(incoming.url ?? "/", "http://127.0.0.1");
  const pathname = decodeURIComponent(requestUrl.pathname);

  if (pathname === "/") {
    return send(response, 200, "text/html; charset=utf-8", context.hostPage);
  }
  if (pathname === "/harness.js") {
    return send(
      response,
      200,
      "text/javascript; charset=utf-8",
      context.harnessScript
    );
  }
  if (pathname === "/blank.html") {
    return send(
      response,
      200,
      "text/html; charset=utf-8",
      "<!doctype html><html><head><meta charset=\"utf-8\"><title>blank</title></head><body></body></html>"
    );
  }
  if (pathname === "/vendor/web-editors/index.js") {
    return sendFile(response, context.vendorFiles.webEditor);
  }
  if (pathname === "/vendor/hubrpc/index.js") {
    return sendFile(response, context.vendorFiles.hubRpc);
  }
  if (pathname === "/vendor/hubrpc/web.js") {
    return sendFile(response, context.vendorFiles.hubRpcWeb);
  }
  if (pathname === "/vendor/hubrpc/hub/common/index.js") {
    return sendFile(response, context.vendorFiles.hubRpcCommon);
  }
  if (pathname.startsWith("/vendor/hubrpc/")) {
    const relativePath = pathname.slice("/vendor/hubrpc/".length);
    return sendFile(
      response,
      safeChild(
        context.vendorFiles.hubRpcDist,
        relativePath,
        "hubrpc vendor path"
      )
    );
  }
  if (pathname.startsWith("/vendor/zod/")) {
    const relativePath = pathname.slice("/vendor/zod/".length);
    return sendFile(
      response,
      safeChild(context.vendorFiles.zodRoot, relativePath, "zod vendor path")
    );
  }

  const relativePath = pathname.replace(/^\/+/, "");
  const absolutePath = safeChild(
    context.extensionDirectory,
    relativePath,
    "packaged asset path"
  );
  return sendFile(response, absolutePath);
}

function safeChild(root, relativePath, label) {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, relativePath);
  if (
    resolved !== resolvedRoot &&
    !resolved.startsWith(`${resolvedRoot}${path.sep}`)
  ) {
    throw new Error(`${label} escapes its root: ${relativePath}`);
  }
  return resolved;
}

async function sendFile(response, filePath) {
  let content;
  try {
    content = await readFile(filePath);
  } catch {
    return send(response, 404, "text/plain; charset=utf-8", "Not found");
  }
  return send(response, 200, contentType(filePath), content);
}

function send(response, status, type, body) {
  response.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store"
  });
  response.end(body);
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml"
  }[extension] ?? "application/octet-stream";
}

function renderHostPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>one-markdown mixed diagram browser harness</title>
  <style>
    html, body { margin: 0; min-height: 100%; background: #e8edf2; color: #19232d; font: 13px system-ui, sans-serif; }
    #summary { position: sticky; top: 0; z-index: 2; padding: 10px 14px; background: #fff; border-bottom: 1px solid #b8c2cc; }
    #grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 12px; }
    .frame { min-width: 0; overflow: hidden; border: 1px solid #aeb8c2; border-radius: 6px; background: white; }
    .frame-label { padding: 5px 8px; font: 11px ui-monospace, monospace; background: #f2f4f6; color: #35424f; }
    iframe { display: block; width: 100%; height: 260px; border: 0; }
  </style>
  <script type="importmap">
  {
    "imports": {
      "@vscode/hubrpc": "/vendor/hubrpc/index.js",
      "@vscode/hubrpc/web": "/vendor/hubrpc/web.js",
      "@vscode/hubrpc/hub/common": "/vendor/hubrpc/hub/common/index.js",
      "zod/mini": "/vendor/zod/mini/index.js",
      "zod/v4/core": "/vendor/zod/v4/core/index.js"
    }
  }
  </script>
  <script id="fixtures" type="application/json">${safeJsonForHtml({
    diagrams: DIAGRAMS,
    hotUpdates: HOT_UPDATE_SOURCES,
    themes: THEMES,
    localUpdateTarget: LOCAL_UPDATE_TARGET_ID,
    localUpdateSource: localUpdateSource(
      DIAGRAMS.find(diagram => diagram.id === LOCAL_UPDATE_TARGET_ID)
    ),
    errorTarget: ERROR_TARGET_ID,
    errorSource: ERROR_SOURCE,
    resourceScenario,
    resourceSettleMs: RESOURCE_BASELINE_SETTLE_MS
  })}</script>
</head>
<body>
  <div id="summary">Preparing mixed-diagram browser harness...</div>
  <div id="grid"></div>
  <script type="module" src="/harness.js"></script>
</body>
</html>`;
}

function safeJsonForHtml(value) {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
}

function renderHarnessScript() {
  return `
import { WebEditorHost } from "/vendor/web-editors/index.js";
import { HubRpcConnection } from "/vendor/hubrpc/index.js";
import { WindowMessageTransport } from "/vendor/hubrpc/web.js";

const fixture = JSON.parse(document.getElementById("fixtures").textContent);
const summary = document.getElementById("summary");
const grid = document.getElementById("grid");
const state = {
  status: "running",
  phase: "create-frames",
  totalMs: null,
  phaseTimings: {},
  checks: {},
  counts: {},
  frames: [],
  error: null,
  startedAt: performance.now()
};
window.__mixedDiagramsState = state;

const frames = new Map();
const phaseStart = new Map();

try {
  await run();
  state.status = "complete";
  state.phase = "complete";
  state.totalMs = roundMilliseconds(performance.now() - state.startedAt);
  summary.textContent =
    "Browser harness complete: " + fixture.diagrams.length + " packaged webviews checked";
} catch (error) {
  state.status = "failed";
  state.phase = "failed";
  state.error = {
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack ?? null : null
  };
  state.totalMs = roundMilliseconds(performance.now() - state.startedAt);
  summary.textContent = "Browser harness failed: " + state.error.message;
}

async function run() {
  beginPhase("create-frames");
  for (const diagram of fixture.diagrams) {
    createFrame(diagram);
  }
  endPhase("create-frames");

  if (fixture.resourceScenario) {
    beginPhase("resource-baseline-ready");
    await waitFor(
      () => fixture.diagrams.every(diagram => {
        const frame = frames.get(diagram.id);
        if (fixture.resourceScenario === "blank") {
          const document = frame.iframe.contentDocument;
          return document?.readyState === "complete" && document.body;
        }
        const snapshot = readSnapshot(frame);
        if (fixture.resourceScenario === "runtime-empty") {
          return snapshot.connected &&
            snapshot.source === "" &&
            snapshot.statusText === "The diagram source is empty.";
        }
        return snapshot.connected && snapshot.svg && !snapshot.diagramHidden;
      }),
      25_000,
      "20 " + fixture.resourceScenario + " frames did not become ready"
    );
    await sleep(fixture.resourceSettleMs);
    const scenarioSnapshots = await snapshotAll();
    state.checks.resourceBaselineReady = scenarioSnapshots.length === 20;
    state.counts.resourceBaseline = {
      scenario: fixture.resourceScenario,
      settleMs: fixture.resourceSettleMs,
      frameCount: scenarioSnapshots.length,
      connectedCount: scenarioSnapshots.filter(snapshot => snapshot.connected).length,
      svgCount: scenarioSnapshots.filter(snapshot => snapshot.svg.length > 0).length
    };
    assertChecks("resource-baseline");
    endPhase("resource-baseline-ready");
    return;
  }

  beginPhase("initial-load");
  await waitFor(
    () => fixture.diagrams.every(diagram => {
      const frame = frames.get(diagram.id);
      const snapshot = readSnapshot(frame);
      return snapshot.connected && snapshot.svg && !snapshot.diagramHidden;
    }),
    25_000,
    "20 packaged diagram editors did not become ready"
  );
  await sleep(350);
  const baseline = await snapshotAll();
  state.frames = baseline.map(({ id, language, sourceHash, svgHash, marker, connected, statusClass }) => ({
    id,
    language,
    sourceHash,
    svgHash,
    marker,
    connected,
    statusClass
  }));
  const uniqueSourceHashes = new Set(baseline.map(snapshot => snapshot.sourceHash)).size;
  const uniqueSvgHashes = new Set(baseline.map(snapshot => snapshot.svgHash)).size;
  const markerCount = baseline.filter(snapshot => snapshot.marker).length;
  state.counts = { ...state.counts, uniqueSourceHashes, uniqueSvgHashes, markerCount };
  state.checks.loadedTwenty = baseline.length === 20;
  state.checks.allConnected = baseline.every(snapshot => snapshot.connected);
  state.checks.allSvgVisible = baseline.every(
    snapshot => snapshot.svg && !snapshot.diagramHidden && !snapshot.statusClass.includes("status--error")
  );
  state.checks.uniqueSources = uniqueSourceHashes === 20;
  state.checks.uniqueSvgs = uniqueSvgHashes === 20;
  state.checks.markersStayWithOwnFrame = markerCount === 20;
  assertChecks("initial-load");
  endPhase("initial-load");

  beginPhase("hot-update-matrix");
  const hotSamples = [];
  for (const update of fixture.hotUpdates) {
    const frame = frames.get(update.id);
    hotSamples.push(await measureDiagramUpdate(frame, update.source, update.marker));
  }
  const afterHot = await snapshotAll();
  const hotLatencies = hotSamples
    .map(sample => sample.correctSvgMs)
    .sort((left, right) => left - right);
  const hotP50Ms = percentile(hotLatencies, 0.5);
  const hotP95Ms = percentile(hotLatencies, 0.95);
  state.checks.hotUpdateTwentyCorrect = hotSamples.length === 20 &&
    hotSamples.every((sample, index) =>
      sample.correct &&
      sample.sourceUpdated &&
      afterHot[index].svg.includes(fixture.hotUpdates[index].marker)
    );
  state.checks.hotUpdateIframesPersisted = hotSamples.every(
    sample => sample.sameWindowProxy &&
      sample.sameDocument &&
      sample.sameTimeOrigin
  );
  state.checks.hotUpdateP95Within200Ms = hotP95Ms <= 200;
  state.counts.hotUpdate = {
    count: hotSamples.length,
    budgetMs: 200,
    percentileMethod: "nearest-rank",
    p50Ms: hotP50Ms,
    p95Ms: hotP95Ms,
    minMs: hotLatencies[0],
    maxMs: hotLatencies.at(-1),
    samples: hotSamples
  };
  assertChecks("hot-update-matrix");
  endPhase("hot-update-matrix");

  beginPhase("local-update");
  const updateIndex = fixture.diagrams.findIndex(
    diagram => diagram.id === fixture.localUpdateTarget
  );
  const updateDiagram = fixture.diagrams[updateIndex];
  const updateFrame = frames.get(updateDiagram.id);
  const beforeUpdate = afterHot;
  const nextSource = fixture.localUpdateSource;
  state.counts.localUpdateEventTimeline = await measureDiagramUpdate(
    updateFrame,
    nextSource,
    "M07_NEW"
  );
  const afterUpdate = await snapshotAll();
  const changedDuringUpdate = changedIds(beforeUpdate, afterUpdate);
  state.checks.localUpdateChangedTarget = changedDuringUpdate.length === 1 &&
    changedDuringUpdate[0] === updateDiagram.id;
  state.checks.localUpdateKeptNineteenSiblings =
    changedDuringUpdate.filter(id => id !== updateDiagram.id).length === 0 &&
    afterUpdate.filter((_, index) => index !== updateIndex)
      .every((snapshot, index) => snapshot.svgHash === beforeUpdate[index < updateIndex ? index : index + 1].svgHash);
  state.checks.localUpdateSourceReachedOnlyTarget =
    afterUpdate[updateIndex].source.includes("M07_NEW") &&
    afterUpdate.filter((_, index) => index !== updateIndex)
      .every((snapshot, index) => snapshot.source === beforeUpdate[index < updateIndex ? index : index + 1].source);
  state.counts.localUpdateChangedIds = changedDuringUpdate;
  assertChecks("local-update");
  endPhase("local-update");

  beginPhase("error-isolation");
  const errorIndex = fixture.diagrams.findIndex(
    diagram => diagram.id === fixture.errorTarget
  );
  const errorDiagram = fixture.diagrams[errorIndex];
  const errorFrame = frames.get(errorDiagram.id);
  const beforeError = afterUpdate;
  errorFrame.host.setText(fixture.errorSource);
  await waitFor(() => {
    const snapshot = readSnapshot(errorFrame);
    return snapshot.statusClass.includes("status--error") &&
      snapshot.diagramHidden &&
      snapshot.statusText.length > 0;
  }, 10_000, "Invalid WaveDrom source did not become a local error");
  await sleep(200);
  const duringError = await snapshotAll();
  const changedDuringError = changedIds(beforeError, duringError);
  state.checks.errorReachedOnlyTarget = changedDuringError.length === 1 &&
    changedDuringError[0] === errorDiagram.id;
  state.checks.errorKeptNineteenSiblings = duringError
    .filter((_, index) => index !== errorIndex)
    .every((snapshot, index) => snapshot.svgHash === beforeError[index < errorIndex ? index : index + 1].svgHash);
  state.checks.errorStatusIsLocal = duringError[errorIndex].statusClass.includes("status--error") &&
    duringError[errorIndex].diagramHidden &&
    duringError[errorIndex].statusText.length > 0 &&
    duringError.filter((_, index) => index !== errorIndex)
      .every(snapshot => snapshot.svg && !snapshot.diagramHidden && !snapshot.statusClass.includes("status--error"));

  const restoredSource = beforeError[errorIndex].source;
  errorFrame.host.setText(restoredSource);
  await waitFor(async () => {
    const current = await snapshotOne(errorFrame);
    return current.svg && !current.diagramHidden &&
      !current.statusClass.includes("status--error") &&
      current.svgHash === beforeError[errorIndex].svgHash;
  }, 10_000, "Corrected diagram did not recover after a local render error");
  await sleep(200);
  const afterRecovery = await snapshotAll();
  const changedDuringRecovery = changedIds(duringError, afterRecovery);
  state.checks.errorRecoveryReachedOnlyTarget = changedDuringRecovery.length === 1 &&
    changedDuringRecovery[0] === errorDiagram.id;
  state.counts.errorChangedIds = changedDuringError;
  state.counts.errorRecoveryChangedIds = changedDuringRecovery;
  assertChecks("error-isolation");
  endPhase("error-isolation");

  beginPhase("theme-switch");
  await applyTheme(fixture.themes.first);
  await nextPaint();
  const firstTheme = await styleSnapshotAll();
  await applyTheme(fixture.themes.second);
  await nextPaint();
  const secondTheme = await styleSnapshotAll();
  const signalFrames = styleSubset(firstTheme, secondTheme, "signal");
  const registerFrames = styleSubset(firstTheme, secondTheme, "reg");
  const allFramesBackgroundChanged = firstTheme.every((snapshot, index) =>
    snapshot.bodyBackground !== secondTheme[index].bodyBackground
  );
  const allWaveBackgroundsChanged = firstTheme
    .filter((snapshot, index) => fixture.diagrams[index].language === "wavedrom")
    .every((snapshot, index) => {
      const secondWave = secondTheme.filter(
        (_value, frameIndex) => fixture.diagrams[frameIndex].language === "wavedrom"
      )[index];
      return snapshot.diagramBackground !== secondWave.diagramBackground;
    });
  state.checks.themeReachedEveryFrame = allFramesBackgroundChanged;
  state.checks.signalThemeBatchChanged = signalFrames.total === 4 &&
    signalFrames.changedBackgrounds === 4;
  state.checks.registerThemeBatchChanged = registerFrames.total === 4 &&
    registerFrames.changedBackgrounds === 4;
  state.checks.waveThemeBatchChanged = allWaveBackgroundsChanged;
  state.counts.theme = {
    signal: signalFrames,
    register: registerFrames,
    first: firstTheme,
    second: secondTheme
  };
  assertChecks("theme-switch");
  endPhase("theme-switch");
}

function createFrame(diagram) {
  const shell = document.createElement("section");
  shell.className = "frame";
  shell.dataset.diagramId = diagram.id;
  const label = document.createElement("div");
  label.className = "frame-label";
  label.textContent = diagram.id + " · " + diagram.language;
  const iframe = document.createElement("iframe");
  iframe.title = diagram.id;
  iframe.dataset.diagramId = diagram.id;
  shell.append(label, iframe);
  grid.append(shell);

  if (fixture.resourceScenario === "blank") {
    frames.set(diagram.id, { diagram, iframe, host: null });
    iframe.src = "/blank.html";
    return;
  }

  const contentWindow = iframe.contentWindow;
  if (!contentWindow) {
    throw new Error("No contentWindow for " + diagram.id);
  }
  const transport = new WindowMessageTransport(window, contentWindow);
  const connection = HubRpcConnection.fromTransport(transport);
  let resolveInitialized;
  let rejectInitialized;
  const initialized = new Promise((resolve, reject) => {
    resolveInitialized = resolve;
    rejectInitialized = reject;
  });
  const host = new WebEditorHost({
    connection,
    contentType: "text",
    initialText: fixture.resourceScenario === "runtime-empty"
      ? ""
      : diagram.source,
    onError(message, detail) {
      console.error("WebEditorHost error for " + diagram.id + ": " + message, detail);
    }
  });
  host.onDidInitialize(() => resolveInitialized());
  frames.set(diagram.id, {
    diagram,
    iframe,
    host,
    initialized
  });
  iframe.src = "/media/block-editor/" +
    (diagram.language === "mermaid" ? "mermaid" : "wavedrom") + ".html";
}

function readSnapshot(frame) {
  let document;
  try {
    document = frame.iframe.contentDocument;
  } catch (error) {
    throw new Error("Cannot inspect synthetic iframe " + frame.diagram.id + ": " + error);
  }
  if (!document) {
    return {
      id: frame.diagram.id,
      language: frame.diagram.language,
      connected: false,
      source: "",
      statusText: "",
      statusClass: "",
      diagramHidden: true,
      svg: "",
      marker: false
    };
  }
  const diagramElement = document.getElementById("diagram");
  const sourceElement = document.getElementById("source");
  const statusElement = document.getElementById("status");
  const svg = diagramElement?.querySelector("svg");
  const source = sourceElement?.textContent ?? "";
  const svgMarkup = svg?.outerHTML ?? "";
  return {
    id: frame.diagram.id,
    language: frame.diagram.language,
    connected: document.documentElement.dataset.bridge === "connected",
    source,
    statusText: statusElement?.textContent ?? "",
    statusClass: statusElement?.className ?? "",
    diagramHidden: diagramElement?.hidden ?? true,
    svg: svgMarkup,
    marker: svgMarkup.includes(frame.diagram.marker)
  };
}

async function snapshotOne(frame) {
  const snapshot = readSnapshot(frame);
  return {
    ...snapshot,
    sourceHash: await hashText(snapshot.source),
    svgHash: await hashText(snapshot.svg)
  };
}

async function snapshotAll() {
  const values = [];
  for (const diagram of fixture.diagrams) {
    values.push(await snapshotOne(frames.get(diagram.id)));
  }
  return values;
}

async function hashText(value) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function measureDiagramUpdate(frame, expectedSource, expectedMarker) {
  return new Promise((resolve, reject) => {
    const contentWindow = frame.iframe.contentWindow;
    const document = frame.iframe.contentDocument;
    if (!contentWindow || !document?.body) {
      reject(new Error("Synthetic iframe is unavailable for " + frame.diagram.id));
      return;
    }
    const initialTimeOrigin = contentWindow.performance.timeOrigin;
    let callStart;
    let firstDomMutationMs = null;
    let sourceUpdatedMs = null;
    let mutationRecords = 0;
    let hostCallMs = null;
    let settled = false;
    const finish = (sample, error) => {
      if (settled) {
        return;
      }
      settled = true;
      observer.disconnect();
      clearTimeout(timeout);
      if (error) {
        reject(error);
      } else {
        resolve(sample);
      }
    };
    const observer = new MutationObserver(records => {
      const now = performance.now();
      mutationRecords += records.length;
      firstDomMutationMs ??= roundMilliseconds(now - callStart);
      const snapshot = readSnapshot(frame);
      if (snapshot.source === expectedSource) {
        sourceUpdatedMs ??= roundMilliseconds(now - callStart);
      }
      if (
        snapshot.source === expectedSource &&
        snapshot.svg &&
        snapshot.svg.includes(expectedMarker)
      ) {
        const currentWindow = frame.iframe.contentWindow;
        const currentDocument = frame.iframe.contentDocument;
        finish({
          id: frame.diagram.id,
          correct: true,
          sourceUpdated: true,
          marker: expectedMarker,
          hostCallMs,
          firstDomMutationMs,
          sourceUpdatedMs,
          correctSvgMs: roundMilliseconds(now - callStart),
          mutationRecords,
          sameWindowProxy: currentWindow === contentWindow,
          sameDocument: currentDocument === document,
          sameTimeOrigin:
            currentWindow?.performance.timeOrigin === initialTimeOrigin
        });
      }
    });
    const timeout = setTimeout(
      () => finish(
        null,
        new Error(
          "Timed out waiting for " + frame.diagram.id +
          " to render " + expectedMarker + "."
        )
      ),
      10_000
    );
    observer.observe(document.body, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true
    });
    try {
      callStart = performance.now();
      frame.host.setText(expectedSource);
      hostCallMs = roundMilliseconds(performance.now() - callStart);
    } catch (error) {
      finish(null, error);
    }
  });
}

function changedIds(before, after) {
  return before
    .filter((snapshot, index) =>
      snapshot.sourceHash !== after[index].sourceHash ||
      snapshot.svgHash !== after[index].svgHash
    )
    .map(snapshot => snapshot.id);
}

async function applyTheme(theme) {
  for (const frame of frames.values()) {
    const root = frame.iframe.contentDocument?.documentElement;
    if (!root) {
      throw new Error("No document root for " + frame.diagram.id);
    }
    root.style.setProperty("--vscode-editor-background", theme.background);
    root.style.setProperty("--vscode-editor-foreground", theme.foreground);
    root.style.setProperty("--vscode-descriptionForeground", theme.muted);
    root.style.setProperty("--vscode-textLink-foreground", theme.link);
    root.dataset.mdeSyntheticTheme = theme === fixture.themes.first
      ? "first"
      : "second";
  }
  await nextPaint();
}

async function styleSnapshotAll() {
  return fixture.diagrams.map(diagram => {
    const frame = frames.get(diagram.id);
    const document = frame.iframe.contentDocument;
    const svg = document.querySelector("#diagram svg");
    const background = svg?.querySelector("[data-mde-background]");
    const line = svg?.querySelector(".s1") ??
      svg?.querySelector("[stroke]") ??
      svg?.querySelector("path,line");
    const text = svg?.querySelector("text");
    return {
      id: diagram.id,
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      diagramBackground: background
        ? getComputedStyle(background).fill
        : null,
      lineStroke: line ? getComputedStyle(line).stroke : null,
      textFill: text ? getComputedStyle(text).fill : null
    };
  });
}

function styleSubset(first, second, fixtureKind) {
  const indexes = fixture.diagrams
    .map((diagram, index) => ({ diagram, index }))
    .filter(({ diagram }) => fixtureKind === "signal"
      ? /\\bsignal\\s*:/.test(diagram.source)
      : /\\breg\\s*:/.test(diagram.source)
    )
    .map(({ index }) => index);
  return {
    total: indexes.length,
    changedBackgrounds: indexes.filter(index =>
      first[index].diagramBackground !== second[index].diagramBackground
    ).length,
    first: indexes.map(index => first[index]),
    second: indexes.map(index => second[index])
  };
}

function assertChecks(phase) {
  const entries = Object.entries(state.checks);
  const relevantPrefix = phase === "initial-load"
    ? ["loaded", "all", "unique", "markers"]
    : phase === "resource-baseline"
      ? ["resourceBaselineReady"]
    : phase === "hot-update-matrix"
      ? ["hotUpdateTwentyCorrect", "hotUpdateIframesPersisted"]
    : phase === "local-update"
      ? ["localUpdate"]
      : phase === "error-isolation"
        ? ["error"]
        : ["theme", "signal", "register", "wave"];
  const failed = entries
    .filter(([name]) => relevantPrefix.some(prefix => name.startsWith(prefix)))
    .filter(([, value]) => value !== true)
    .map(([name]) => name);
  if (failed.length > 0) {
    throw new Error(phase + " checks failed: " + failed.join(", "));
  }
}

function beginPhase(name) {
  state.phase = name;
  phaseStart.set(name, performance.now());
  const descriptions = {
    "create-frames": "Creating 20 packaged webviews...",
    "resource-baseline-ready": "Waiting for the resource baseline to settle...",
    "initial-load": "Waiting for 20 SVG renders...",
    "hot-update-matrix": "Measuring 20 event-driven hot updates...",
    "local-update": "Updating one diagram through the public host protocol...",
    "error-isolation": "Checking one local render error and recovery...",
    "theme-switch": "Applying host/light synthetic theme variables in a batch..."
  };
  summary.textContent = descriptions[name] ?? name;
}

function endPhase(name) {
  const started = phaseStart.get(name);
  if (started !== undefined) {
    state.phaseTimings[name] = roundMilliseconds(performance.now() - started);
  }
}

async function waitFor(predicate, timeoutMs, message) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    try {
      if (await predicate()) {
        return;
      }
    } catch {
      // Frames and documents become available asynchronously.
    }
    await sleep(75);
  }
  throw new Error(message);
}

function nextPaint() {
  return new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );
}

function sleep(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function roundMilliseconds(value) {
  return Math.round(value * 10) / 10;
}

function percentile(sortedValues, fraction) {
  if (sortedValues.length === 0) {
    return null;
  }
  const index = Math.max(0, Math.ceil(sortedValues.length * fraction) - 1);
  return roundMilliseconds(sortedValues[index]);
}
`;
}

async function waitForBrowserCompletion(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastState;
  while (Date.now() < deadline) {
    if (chromeProcess?.exitCode !== null) {
      throw new Error(
        `Chrome exited before the harness completed (code ${chromeProcess.exitCode}).`
      );
    }
    const evaluation = await request("Runtime.evaluate", {
      expression: "window.__mixedDiagramsState ?? null",
      returnByValue: true,
      awaitPromise: false
    });
    if (evaluation.exceptionDetails) {
      throw new Error(
        evaluation.exceptionDetails.exception?.description ??
          evaluation.exceptionDetails.text ??
          "Browser harness evaluation failed."
      );
    }
    lastState = evaluation.result.value;
    if (lastState?.status === "complete") {
      return lastState;
    }
    if (lastState?.status === "failed") {
      throw new Error(
        `${lastState.error?.message ?? "Browser harness failed."}\n` +
        `${lastState.error?.stack ?? ""}`
      );
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(
    `Browser harness timed out. Last phase: ${lastState?.phase ?? "not started"}.`
  );
}

function validateBrowserChecks(values, scenario = null) {
  if (scenario !== null) {
    return {
      resourceBaselineReady: values?.resourceBaselineReady === true
    };
  }
  const required = [
    "loadedTwenty",
    "allConnected",
    "allSvgVisible",
    "uniqueSources",
    "uniqueSvgs",
    "markersStayWithOwnFrame",
    "hotUpdateTwentyCorrect",
    "hotUpdateIframesPersisted",
    "hotUpdateP95Within200Ms",
    "localUpdateChangedTarget",
    "localUpdateKeptNineteenSiblings",
    "localUpdateSourceReachedOnlyTarget",
    "errorReachedOnlyTarget",
    "errorKeptNineteenSiblings",
    "errorStatusIsLocal",
    "errorRecoveryReachedOnlyTarget",
    "themeReachedEveryFrame",
    "signalThemeBatchChanged",
    "registerThemeBatchChanged",
    "waveThemeBatchChanged"
  ];
  const checks = {};
  for (const name of required) {
    checks[name] = values?.[name] === true;
  }
  return checks;
}

async function captureChromeProcessTree(stage) {
  sampleNodeMemory(report.resources);
  try {
    const memory = await sampleProcessTree(report.resources.chromePid);
    report.resources.chromeProcessTreeSamples.push({
      stage,
      atMs: elapsed(startedAt.getTime()),
      ...memory
    });
  } catch (error) {
    report.resources.chromeProcessTreeSamples.push({
      stage,
      atMs: elapsed(startedAt.getTime()),
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

async function sampleProcessTree(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    throw new Error(`Chrome PID is not a positive safe integer: ${pid}`);
  }
  if (process.platform === "win32") {
    const script = `
$rootPid = ${pid}
$all = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId)
$ids = [System.Collections.Generic.HashSet[int]]::new()
[void]$ids.Add($rootPid)
do {
  $added = $false
  foreach ($process in $all) {
    $parent = [int]$process.ParentProcessId
    $child = [int]$process.ProcessId
    if ($ids.Contains($parent) -and $ids.Add($child)) {
      $added = $true
    }
  }
} while ($added)
$rows = @()
foreach ($processId in $ids) {
  $item = Get-Process -Id $processId -ErrorAction SilentlyContinue
  if ($null -ne $item) {
    $rows += [pscustomobject]@{
      id = $item.Id
      workingSetBytes = [int64]$item.WorkingSet64
      privateBytes = [int64]$item.PrivateMemorySize64
      cpuSeconds = [double]$item.CPU
    }
  }
}
$working = ($rows | Measure-Object -Property workingSetBytes -Sum).Sum
$private = ($rows | Measure-Object -Property privateBytes -Sum).Sum
$cpu = ($rows | Measure-Object -Property cpuSeconds -Sum).Sum
if ($null -eq $working) { $working = 0 }
if ($null -eq $private) { $private = 0 }
if ($null -eq $cpu) { $cpu = 0 }
[pscustomobject]@{
  processCount = @($rows).Count
  workingSetBytes = [int64]$working
  privateBytes = [int64]$private
  cpuSeconds = [double]$cpu
  processes = @($rows)
} | ConvertTo-Json -Depth 4 -Compress
`;
    const { stdout } = await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        script
      ],
      { windowsHide: true }
    );
    return normalizeProcessAggregate(JSON.parse(stdout.trim()));
  }
  const { stdout } = await execFileAsync(
    "ps",
    ["-eo", "pid=,ppid=,rss=,vsz=,time="]
  );
  const processes = stdout.trim().split(/\r?\n/).map(line => {
    const [processId, parentId, rssKb, virtualKb, cpuTime] =
      line.trim().split(/\s+/);
    return {
      id: Number(processId),
      parentId: Number(parentId),
      workingSetBytes: Number(rssKb) * 1024,
      privateBytes: Number(virtualKb) * 1024,
      cpuTime
    };
  });
  const ids = new Set([pid]);
  let added = true;
  while (added) {
    added = false;
    for (const process of processes) {
      if (ids.has(process.parentId) && !ids.has(process.id)) {
        ids.add(process.id);
        added = true;
      }
    }
  }
  const selected = processes.filter(process => ids.has(process.id));
  return {
    processCount: selected.length,
    workingSetBytes: selected.reduce(
      (sum, process) => sum + process.workingSetBytes,
      0
    ),
    privateBytes: selected.reduce(
      (sum, process) => sum + process.privateBytes,
      0
    ),
    processes: selected.map(({ parentId: _parentId, ...process }) => process)
  };
}

function normalizeProcessAggregate(value) {
  return {
    processCount: Number(value.processCount),
    workingSetBytes: Number(value.workingSetBytes),
    privateBytes: Number(value.privateBytes),
    cpuSeconds: Number(value.cpuSeconds),
    processes: Array.isArray(value.processes)
      ? value.processes
      : [value.processes].filter(Boolean)
  };
}

function summarizeChromeSamples(samples) {
  const successful = samples.filter(sample => !sample.error);
  if (successful.length === 0) {
    return null;
  }
  return {
    samples: successful.length,
    maxProcessCount: Math.max(
      ...successful.map(sample => sample.processCount || 0)
    ),
    peakWorkingSetBytes: Math.max(
      ...successful.map(sample => sample.workingSetBytes || 0)
    ),
    peakPrivateBytes: Math.max(
      ...successful.map(sample => sample.privateBytes || 0)
    ),
    lastCpuSeconds: successful.at(-1)?.cpuSeconds ?? null
  };
}

function sampleNodeMemory(resources) {
  resources.nodePeakRssBytes = Math.max(
    resources.nodePeakRssBytes,
    process.memoryUsage().rss
  );
}

async function waitForDevToolsPort(profile) {
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let attempt = 0; attempt < 120; attempt++) {
    if (chromeProcess?.exitCode !== null) {
      throw new Error(`Chrome exited before exposing DevTools (code ${chromeProcess.exitCode}).`);
    }
    try {
      const [port] = (await readFile(portFile, "utf8")).trim().split("\n");
      if (port) {
        return Number(port);
      }
    } catch {
      // Chrome creates DevToolsActivePort asynchronously.
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Chrome did not expose a DevTools port.");
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
}

function origin(server) {
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Verification server has no TCP address.");
  }
  return `http://127.0.0.1:${address.port}`;
}

function connectWebSocket(url) {
  return new Promise((resolve, reject) => {
    const nextSocket = new WebSocket(url);
    nextSocket.addEventListener("open", () => resolve(nextSocket), { once: true });
    nextSocket.addEventListener("error", reject, { once: true });
  });
}

function createCdpRequest(webSocket) {
  let nextId = 0;
  const pending = new Map();
  webSocket.addEventListener("message", event => {
    const message = JSON.parse(String(event.data));
    if (typeof message.id !== "number") {
      return;
    }
    const handler = pending.get(message.id);
    if (handler) {
      pending.delete(message.id);
      clearTimeout(handler.timeout);
      handler.resolve(message);
    }
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Chrome DevTools request timed out: ${method}`));
    }, 30_000);
    pending.set(id, {
      timeout,
      resolve(message) {
        if (message.error) {
          reject(new Error(`${method}: ${message.error.message}`));
        } else {
          resolve(message.result);
        }
      }
    });
    webSocket.send(JSON.stringify({ id, method, params }));
  });
}

async function runProcess(command, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", chunk => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("exit", code => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `${command} exited with ${code}${stderr ? `: ${stderr.trim()}` : ""}`
          )
        );
      }
    });
  });
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex").toUpperCase();
}

function elapsed(from) {
  const now = from > 1_000_000_000_000 ? Date.now() : performance.now();
  return Math.round(now - from);
}
