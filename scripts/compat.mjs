import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import {
  access,
  copyFile,
  cp,
  mkdir,
  readFile,
  readdir,
  writeFile
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  ACCEPTANCE_COPIES,
  classifyHostEvidence,
  createIsolatedVSCodeEnvironment,
  extensionIdsFor,
  FIXTURES,
  isInside,
  RELATED_EXTENSIONS,
  resolveManifestSnapshotPath,
  SCENARIOS,
  scenarioByName,
  selectVsixForManifest,
  summarizeResults,
  waitForAnyFile
} from "./compat-lib.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDirectory, "..");
const acceptRoot = path.join(root, ".acceptance", "compat");
const manifestPath = path.join(root, "package.json");
const fixtureSource = path.join(root, "test", "compat", "fixtures");
const acceptanceSource = path.join(root, "docs", "acceptance");
const harnessPath = path.join(root, "test", "compat", "harness");
const suitePath = path.join(root, "test", "compat", "vscode-suite.cjs");
const startupLogPattern =
  /mutex already exists|another instance.*same user data|unable to write program user data|unable to resolve code path/i;

function parseArguments(argv) {
  const options = {
    devMode: undefined,
    only: undefined,
    candidate: undefined,
    manifest: undefined,
    modes: ["folder", "empty"],
    coldActivation: "explicit",
    coldDefaultFormatter: "product",
    coldProviderTrace: false,
    coldSaveApi: "document",
    coldSettings: "before-save",
    coldSettleMilliseconds: 0,
    postExitGraceMilliseconds: 15_000,
    reuseAddons: undefined,
    reuseExtensions: undefined,
    timeoutMilliseconds: 90_000,
    repetitions: 3
  };
  for (const argument of argv) {
    if (argument.startsWith("--devmode=")) {
      options.devMode = argument.slice("--devmode=".length);
    } else if (argument.startsWith("--cold-activation=")) {
      options.coldActivation = argument.slice("--cold-activation=".length);
    } else if (argument.startsWith("--cold-default-formatter=")) {
      options.coldDefaultFormatter = argument.slice(
        "--cold-default-formatter=".length
      );
    } else if (argument.startsWith("--cold-settings=")) {
      options.coldSettings = argument.slice("--cold-settings=".length);
    } else if (argument === "--cold-provider-trace") {
      options.coldProviderTrace = true;
    } else if (argument.startsWith("--cold-save-api=")) {
      options.coldSaveApi = argument.slice("--cold-save-api=".length);
    } else if (argument.startsWith("--repetitions=")) {
      options.repetitions = Number(argument.slice("--repetitions=".length));
    } else if (argument.startsWith("--only=")) {
      options.only = argument.slice("--only=".length).split(",").filter(Boolean);
    } else if (argument.startsWith("--candidate=")) {
      options.candidate = argument.slice("--candidate=".length);
    } else if (argument.startsWith("--manifest=")) {
      options.manifest = argument.slice("--manifest=".length);
    } else if (argument.startsWith("--modes=")) {
      options.modes = argument
        .slice("--modes=".length)
        .split(",")
        .filter(Boolean);
    } else if (argument.startsWith("--timeout-ms=")) {
      options.timeoutMilliseconds = Number(argument.slice("--timeout-ms=".length));
    } else if (argument.startsWith("--cold-settle-ms=")) {
      options.coldSettleMilliseconds = Number(
        argument.slice("--cold-settle-ms=".length)
      );
    } else if (argument.startsWith("--post-exit-grace-ms=")) {
      options.postExitGraceMilliseconds = Number(
        argument.slice("--post-exit-grace-ms=".length)
      );
    } else if (argument.startsWith("--reuse-extensions=")) {
      options.reuseExtensions = argument.slice("--reuse-extensions=".length);
    } else if (argument.startsWith("--reuse-addons=")) {
      options.reuseAddons = argument.slice("--reuse-addons=".length);
    } else if (argument === "--help") {
      process.stdout.write(
        "Usage: node scripts/compat.mjs [--devmode=cold-format-save] [--cold-activation=explicit|natural-on-language] [--cold-default-formatter=product|prettier] [--cold-provider-trace] [--cold-save-api=document|command] [--cold-settings=before-save|prewritten] [--repetitions=3] [--cold-settle-ms=0] [--only=name[,name]] [--manifest=path] [--candidate=path] [--modes=folder,empty] [--reuse-extensions=path] [--reuse-addons=path] [--timeout-ms=90000] [--post-exit-grace-ms=15000]\n"
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }
  if (
    !Number.isSafeInteger(options.timeoutMilliseconds) ||
    options.timeoutMilliseconds < 10_000
  ) {
    throw new Error("--timeout-ms must be an integer of at least 10000.");
  }
  if (
    !Number.isSafeInteger(options.postExitGraceMilliseconds) ||
    options.postExitGraceMilliseconds < 0
  ) {
    throw new Error("--post-exit-grace-ms must be a non-negative integer.");
  }
  if (
    !Number.isSafeInteger(options.coldSettleMilliseconds) ||
    options.coldSettleMilliseconds < 0 ||
    options.coldSettleMilliseconds > 5_000
  ) {
    throw new Error("--cold-settle-ms must be an integer from 0 through 5000.");
  }
  if (
    !Number.isSafeInteger(options.repetitions) ||
    options.repetitions < 1 ||
    options.repetitions > 5
  ) {
    throw new Error("--repetitions must be an integer from 1 through 5.");
  }
  if (
    options.devMode !== undefined &&
    options.devMode !== "cold-format-save"
  ) {
    throw new Error(`Unsupported --devmode value: ${options.devMode}`);
  }
  if (!["explicit", "natural-on-language"].includes(options.coldActivation)) {
    throw new Error(
      "--cold-activation must be explicit or natural-on-language."
    );
  }
  if (!["product", "prettier"].includes(options.coldDefaultFormatter)) {
    throw new Error("--cold-default-formatter must be product or prettier.");
  }
  if (!["before-save", "prewritten"].includes(options.coldSettings)) {
    throw new Error("--cold-settings must be before-save or prewritten.");
  }
  if (!["document", "command"].includes(options.coldSaveApi)) {
    throw new Error("--cold-save-api must be document or command.");
  }
  if (
    options.modes.length === 0 ||
    options.modes.some(mode => !["folder", "empty"].includes(mode))
  ) {
    throw new Error("--modes must contain folder and/or empty.");
  }
  return options;
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function sha256(data) {
  return createHash("sha256").update(data).digest("hex").toUpperCase();
}

async function hashFile(filePath) {
  return sha256(await readFile(filePath));
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function resolveCodeExecutables() {
  const configured = process.env.VSCODE_EXECUTABLE;
  if (configured) {
    const executablePath = path.resolve(configured);
    const commandPath =
      process.platform === "win32"
        ? path.resolve(path.dirname(executablePath), "bin", "code.cmd")
        : executablePath;
    return { executablePath, commandPath };
  }
  if (process.platform !== "win32") {
    throw new Error("Set VSCODE_EXECUTABLE to the VS Code executable.");
  }
  const located = spawnSync("where.exe", ["code"], {
    encoding: "utf8",
    windowsHide: true
  });
  const locatedCommand = located.stdout
    ?.split(/\r?\n/)
    .map(item => item.trim())
    .find(Boolean);
  if (!locatedCommand) {
    throw new Error("Could not resolve code.cmd; set VSCODE_EXECUTABLE.");
  }
  const command =
    path.extname(locatedCommand) === ""
      ? `${locatedCommand}.cmd`
      : locatedCommand;
  if (!existsSync(command)) {
    throw new Error(`Resolved VS Code command is missing: ${command}`);
  }
  const executable = path.resolve(path.dirname(command), "..", "Code.exe");
  return { executablePath: executable, commandPath: command };
}

function spawnCodeCommand(command, args, options) {
  if (process.platform === "win32" && command.endsWith(".cmd")) {
    return spawnSync(
      process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
      ["/d", "/s", "/c", "call", command, ...args],
      options
    );
  }
  return spawnSync(command, args, options);
}

function runCode(codeExecutable, args, logPath, timeoutMilliseconds = 120_000) {
  const isolatedEnvironment = createIsolatedVSCodeEnvironment(process.env);
  const result = spawnCodeCommand(codeExecutable, args, {
    encoding: "utf8",
    env: isolatedEnvironment.environment,
    timeout: timeoutMilliseconds,
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024
  });
  const output = [
    `$ Code.exe ${args.map(item => JSON.stringify(item)).join(" ")}`,
    `exit=${result.status ?? "null"} signal=${result.signal ?? "none"} error=${result.error?.message ?? "none"}`,
    result.stdout ?? "",
    result.stderr ?? ""
  ].join("\n");
  return writeFile(logPath, `${output}\n`, "utf8").then(() => ({
    status: result.status,
    signal: result.signal,
    error: result.error,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    output
  }));
}

async function copyCaseInputs(workspacePath) {
  await mkdir(workspacePath, { recursive: true });
  const originals = {};
  for (const file of FIXTURES) {
    const source = path.join(fixtureSource, file);
    const destination = path.join(workspacePath, file);
    await copyFile(source, destination);
    originals[file] = {
      source,
      sourceSha256: await hashFile(source),
      copiedSha256: await hashFile(destination)
    };
  }
  for (const file of ACCEPTANCE_COPIES) {
    const source = path.join(acceptanceSource, file);
    const destination = path.join(workspacePath, file);
    await copyFile(source, destination);
    originals[`acceptance/${file}`] = {
      source,
      sourceSha256: await hashFile(source),
      copiedSha256: await hashFile(destination)
    };
  }
  return originals;
}

async function writeColdWorkspaceSettings(workspacePath, identity, options) {
  const vscodeDirectory = path.join(workspacePath, ".vscode");
  await mkdir(vscodeDirectory, { recursive: true });
  await writeFile(
    path.join(vscodeDirectory, "settings.json"),
    `${JSON.stringify({
      "editor.formatOnSave": false,
      "editor.defaultFormatter": "example.invalid-formatter",
      "[markdown]": {
        "editor.formatOnSave": true,
        "editor.defaultFormatter":
          options.coldDefaultFormatter === "prettier"
            ? RELATED_EXTENSIONS.prettier.id
            : identity.extensionId,
        "oneMarkdown.formatting.printWidth": 24,
        "oneMarkdown.formatting.proseWrap": "never",
        "prettier.printWidth": 24,
        "prettier.proseWrap": "never"
      }
    }, null, 2)}\n`,
    "utf8"
  );
}

async function instrumentInstalledProductProvider(
  extensionsPath,
  identity,
  scenarioRoot
) {
  const metadata = JSON.parse(
    await readFile(path.join(extensionsPath, "extensions.json"), "utf8")
  );
  const product = metadata.find(
    entry =>
      String(entry.identifier?.id ?? "").toLowerCase() ===
      identity.extensionId.toLowerCase()
  );
  if (!product?.relativeLocation) {
    throw new Error("Could not locate the installed product for provider tracing.");
  }
  const extensionPath = path.join(extensionsPath, product.relativeLocation);
  const targetPath = path.join(extensionPath, "out", "formatting-service.cjs");
  const originalPath = path.join(
    extensionPath,
    "out",
    "formatting-service.original.cjs"
  );
  const tracePath = path.join(scenarioRoot, "provider-trace.jsonl");
  const original = await readFile(targetPath, "utf8");
  if (original.includes("one-markdown cold provider probe")) {
    throw new Error("Provider trace instrumentation was already applied.");
  }
  const marker = "function createMarkdownFormattingService() {";
  if (!original.includes(marker)) {
    throw new Error("Could not find the provider factory in the installed bundle.");
  }
  await copyFile(targetPath, originalPath);
  const instrumentation = [
    "/* one-markdown cold provider probe: experimental installed extension copy */",
    "const __mdeProbeOriginalProvide = MarkdownFormattingService.prototype.provideDocumentFormattingEdits;",
    "MarkdownFormattingService.prototype.provideDocumentFormattingEdits = async function(document, options, token) {",
    "  const __mdeProbeFs = require(\"node:fs\");",
    "  const __mdeProbePath = process.env.ONE_MARKDOWN_PROVIDER_TRACE;",
    "  const __mdeProbeStart = Date.now();",
    "  let __mdeProbeCancelled = token?.isCancellationRequested === true;",
    "  const __mdeProbeWrite = (value) => {",
    "    if (!__mdeProbePath) return;",
    "    try {",
    "      __mdeProbeFs.appendFileSync(__mdeProbePath, JSON.stringify(value) + \"\\n\");",
    "    } catch {}",
    "  };",
    "  const __mdeProbeBase = {",
    "    pid: process.pid,",
    "    uri: document.uri.toString(),",
    "    documentVersion: document.version,",
    "    textLength: document.getText().length,",
    "    textEndsWithNewlineSpace: document.getText().endsWith(\"\\n \"),",
    "    dirty: document.isDirty,",
    "    tokenIsCancellationRequestedAtStart: token?.isCancellationRequested === true",
    "  };",
    "  __mdeProbeWrite({ event: \"start\", at: new Date().toISOString(), ...__mdeProbeBase });",
    "  const __mdeProbeCancelListener = token?.onCancellationRequested?.(() => {",
    "    __mdeProbeCancelled = true;",
    "  });",
    "  try {",
    "    const __mdeProbeEdits = await __mdeProbeOriginalProvide.call(this, document, options, token);",
    "    __mdeProbeWrite({",
    "      event: \"end\",",
    "      elapsedMs: Date.now() - __mdeProbeStart,",
    "      ...__mdeProbeBase,",
    "      editCount: Array.isArray(__mdeProbeEdits) ? __mdeProbeEdits.length : null,",
    "      replacementTextLengths: Array.isArray(__mdeProbeEdits)",
    "        ? __mdeProbeEdits.map(edit => String(edit.newText ?? \"\").length)",
    "        : [],",
    "      tokenIsCancellationRequestedAtEnd: token?.isCancellationRequested === true,",
    "      cancellationObserved: __mdeProbeCancelled,",
    "      documentVersionAtEnd: document.version",
    "    });",
    "    return __mdeProbeEdits;",
    "  } catch (error) {",
    "    __mdeProbeWrite({",
    "      event: \"error\",",
    "      elapsedMs: Date.now() - __mdeProbeStart,",
    "      ...__mdeProbeBase,",
    "      tokenIsCancellationRequestedAtEnd: token?.isCancellationRequested === true,",
    "      cancellationObserved: __mdeProbeCancelled,",
    "      documentVersionAtEnd: document.version,",
    "      error: error instanceof Error ? error.message : String(error)",
    "    });",
    "    throw error;",
    "  } finally {",
    "    __mdeProbeCancelListener?.dispose();",
    "  }",
    "};",
    marker
  ].join("\n");
  await writeFile(targetPath, original.replace(marker, instrumentation), "utf8");
  await writeFile(tracePath, "", "utf8");
  const traceMetadata = {
    experimentalPackageCopy: true,
    modifiedExtensionPath: extensionPath,
    originalProviderPath: originalPath,
    tracedProviderPath: targetPath,
    tracePath,
    originalSha256: await hashFile(originalPath),
    modifiedSha256: await hashFile(targetPath),
    eligibleAsFixed055: false
  };
  await writeFile(
    path.join(scenarioRoot, "provider-trace-metadata.json"),
    `${JSON.stringify(traceMetadata, null, 2)}\n`,
    "utf8"
  );
  return traceMetadata;
}

async function verifyCopies(workspacePath, originalHashes) {
  const records = {};
  for (const [name, original] of Object.entries(originalHashes)) {
    const relative = name.startsWith("acceptance/")
      ? name.slice("acceptance/".length)
      : name;
    const copiedPath = path.join(workspacePath, relative);
    records[name] = {
      originalSha256: await hashFile(original.source),
      originalUnchanged: (await hashFile(original.source)) === original.sourceSha256,
      copiedExists: await fileExists(copiedPath),
      copiedSha256: (await fileExists(copiedPath))
        ? await hashFile(copiedPath)
        : null
    };
  }
  return records;
}

async function installScenarioExtensions(
  codeExecutable,
  scenario,
  identity,
  candidateVsix,
  extensionsPath,
  userDataPath,
  logsPath
) {
  const installations = [];
  for (const role of scenario.extensions) {
    const extension = RELATED_EXTENSIONS[role];
    const target =
      role === "product" ? candidateVsix : extension.id;
    const extensionId =
      role === "product" ? identity.extensionId : extension.id;
    const logPath = path.join(logsPath, `install-${role}.log`);
    const result = await runCode(
      codeExecutable,
      [
        `--user-data-dir=${userDataPath}`,
        `--extensions-dir=${extensionsPath}`,
        "--disable-updates",
        "--disable-telemetry",
        "--install-extension",
        target,
        "--force"
      ],
      logPath
    );
    installations.push({
      role,
      id: extensionId,
      target,
      source: extension.source,
      exitCode: result.status,
      output: result.output
    });
    if (result.status !== 0) {
      throw new Error(
        `Failed to install ${extensionId} for ${scenario.name}. See ${logPath}.`
      );
    }
  }

  const listLog = path.join(logsPath, "list-extensions.log");
  const listed = await runCode(
    codeExecutable,
    [
      `--user-data-dir=${userDataPath}`,
      `--extensions-dir=${extensionsPath}`,
      "--list-extensions",
      "--show-versions"
    ],
    listLog
  );
  return {
    mode: "installed-from-sources",
    installations,
    installed: listed.stdout
      .split(/\r?\n/)
      .map(item => item.trim())
      .filter(Boolean),
    listExitCode: listed.status
  };
}

async function reuseScenarioExtensions(
  codeCommand,
  scenario,
  identity,
  sourcePath,
  extensionsPath,
  userDataPath,
  logsPath
) {
  await cp(sourcePath, extensionsPath, {
    recursive: true,
    preserveTimestamps: true
  });
  const listLog = path.join(logsPath, "list-reused-extensions.log");
  const listed = await runCode(
    codeCommand,
    [
      `--user-data-dir=${userDataPath}`,
      `--extensions-dir=${extensionsPath}`,
      "--list-extensions",
      "--show-versions"
    ],
    listLog
  );
  if (listed.status !== 0) {
    throw new Error(`Could not list reused extensions. See ${listLog}.`);
  }
  const installed = listed.stdout
    .split(/\r?\n/)
    .map(item => item.trim())
    .filter(Boolean);
  const expectedIds = extensionIdsFor(scenario, identity);
  const missingIds = expectedIds.filter(
    id =>
      !installed.some(
        entry => entry.slice(0, entry.lastIndexOf("@")).toLowerCase() === id.toLowerCase()
      )
  );
  if (missingIds.length > 0) {
    throw new Error(
      `Reused profile does not contain the manifest-derived extensions: ${missingIds.join(", ")}`
    );
  }
  return {
    mode: "copied-existing-profile",
    sourceProfile: sourcePath,
    installations: [],
    installed,
    listExitCode: listed.status
  };
}

function relocateExtensionEntry(entry, sourceRoot, destinationRoot) {
  const relativeLocation = entry.relativeLocation;
  if (typeof relativeLocation !== "string" || relativeLocation.trim() === "") {
    throw new Error(
      `Extension ${entry.identifier?.id ?? "unknown"} has no relativeLocation.`
    );
  }
  const sourceExtensionPath = path.join(sourceRoot, relativeLocation);
  const extensionPath = path.join(destinationRoot, relativeLocation);
  if (!isInside(sourceRoot, sourceExtensionPath)) {
    throw new Error(
      `Extension source path escapes the reusable profile: ${sourceExtensionPath}`
    );
  }
  if (!isInside(destinationRoot, extensionPath)) {
    throw new Error(`Extension path escapes the staged profile: ${extensionPath}`);
  }
  const normalizedPath = extensionPath.replaceAll("\\", "/");
  return {
    sourceExtensionPath,
    extensionPath,
    metadata: {
      ...entry,
      location: {
        ...(entry.location ?? {}),
        $mid: entry.location?.$mid ?? 1,
        fsPath: extensionPath,
        _sep: 1,
        external: pathToFileURL(extensionPath).href,
        path: normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`,
        scheme: "file"
      }
    }
  };
}

async function reuseAddonsAndInstallProduct(
  codeCommand,
  scenario,
  identity,
  candidateVsix,
  sourcePath,
  extensionsPath,
  userDataPath,
  logsPath
) {
  const metadataPath = path.join(sourcePath, "extensions.json");
  const sourceMetadata = JSON.parse(await readFile(metadataPath, "utf8"));
  const expectedIds = extensionIdsFor(scenario, identity);
  const addonIds = expectedIds.filter(
    id => id.toLowerCase() !== identity.extensionId.toLowerCase()
  );
  const reusedAddons = [];
  const stagedMetadata = [];

  for (const addonId of addonIds) {
    const entry = sourceMetadata.find(
      candidate =>
        String(candidate.identifier?.id ?? "").toLowerCase() ===
        addonId.toLowerCase()
    );
    if (!entry) {
      throw new Error(`Reusable addon profile is missing ${addonId}.`);
    }
    const relocated = relocateExtensionEntry(entry, sourcePath, extensionsPath);
    await cp(relocated.sourceExtensionPath, relocated.extensionPath, {
      recursive: true,
      preserveTimestamps: true
    });
    stagedMetadata.push(relocated.metadata);
    reusedAddons.push({
      id: entry.identifier.id,
      version: entry.version,
      relativeLocation: entry.relativeLocation
    });
  }

  await writeFile(
    path.join(extensionsPath, "extensions.json"),
    `${JSON.stringify(stagedMetadata, null, 2)}\n`,
    "utf8"
  );
  const productInstallation = await installScenarioExtensions(
    codeCommand,
    Object.freeze({
      ...scenario,
      extensions: Object.freeze(["product"])
    }),
    identity,
    candidateVsix,
    extensionsPath,
    userDataPath,
    logsPath
  );
  const installedIds = productInstallation.installed.map(entry =>
    entry.slice(0, entry.lastIndexOf("@")).toLowerCase()
  );
  const missingIds = expectedIds.filter(
    id => !installedIds.includes(id.toLowerCase())
  );
  if (missingIds.length > 0) {
    throw new Error(
      `Staged addon profile is missing expected extensions: ${missingIds.join(", ")}`
    );
  }
  return {
    ...productInstallation,
    mode: "reused-addons-plus-local-product",
    sourceProfile: sourcePath,
    reusedAddons
  };
}

async function runExtensionHost(
  codeExecutable,
  scenario,
  identity,
  hostMode,
  workspacePath,
  extensionsPath,
  userDataPath,
  resultPath,
  logPath,
  timeoutMilliseconds,
  environmentAdditions = {}
) {
  const readyPath = path.join(path.dirname(resultPath), "harness-ready.json");
  const startedPath = path.join(path.dirname(resultPath), "suite-started.json");
  const args = [
    `--extensionDevelopmentPath=${harnessPath}`,
    `--extensionTestsPath=${suitePath}`,
    `--user-data-dir=${userDataPath}`,
    `--extensions-dir=${extensionsPath}`,
    "--disable-updates",
    "--disable-telemetry",
    "--skip-welcome",
    "--skip-release-notes",
    "--no-cached-data",
    "--disable-gpu"
  ];
  if (hostMode === "folder") {
    args.push(workspacePath);
  }
  await writeFile(
    logPath,
    `$ Code.exe ${args.map(item => JSON.stringify(item)).join(" ")}\n`,
    "utf8"
  );
  const isolatedEnvironment = createIsolatedVSCodeEnvironment(process.env, {
    ONE_MARKDOWN_COMPAT_SCENARIO: scenario.name,
    ONE_MARKDOWN_COMPAT_HOST_MODE: hostMode,
    ONE_MARKDOWN_COMPAT_EXPECTED_ROLES: scenario.extensions.join(","),
    ONE_MARKDOWN_COMPAT_WORKSPACE: workspacePath,
    ONE_MARKDOWN_COMPAT_RESULT: resultPath,
    ONE_MARKDOWN_COMPAT_READY_PATH: readyPath,
    ONE_MARKDOWN_COMPAT_STARTED_PATH: startedPath,
    ONE_MARKDOWN_COMPAT_EXTENSION_ID: identity.extensionId,
    ONE_MARKDOWN_COMPAT_LINT_SOURCE: identity.lintSource,
    ...environmentAdditions
  });
  return new Promise((resolve, reject) => {
    const child = spawn(codeExecutable, args, {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: isolatedEnvironment.environment
    });
    let timedOut = false;
    let timeoutKill = null;
    let terminationFallback = null;
    let settled = false;
    let capturedOutput = "";
    const append = chunk => {
      const text = chunk.toString();
      capturedOutput += text;
      appendFileSync(logPath, text, "utf8");
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timer = setTimeout(() => {
      timedOut = true;
      timeoutKill = {
        scope: "direct-launched-pid-only",
        pid: child.pid,
        requested: child.kill()
      };
      terminationFallback = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        child.stdout.destroy();
        child.stderr.destroy();
        child.unref();
        resolve({
          code: null,
          signal: null,
          timedOut,
          processExitedNaturally: false,
          processStillRunningAfterTimeout: child.exitCode === null,
          output: capturedOutput,
          timeoutKill,
          readyPath,
          startedPath,
          removedEnvironmentKeys: isolatedEnvironment.removedKeys,
          launchPid: child.pid,
          args
        });
      }, 5_000);
    }, timeoutMilliseconds);
    child.on("error", error => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (terminationFallback) {
        clearTimeout(terminationFallback);
      }
      reject(error);
    });
    child.on("close", (code, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (terminationFallback) {
        clearTimeout(terminationFallback);
      }
      resolve({
        code,
        signal,
        timedOut,
        processExitedNaturally: !timedOut,
        output: capturedOutput,
        timeoutKill,
        processStillRunningAfterTimeout: false,
        readyPath,
        startedPath,
        removedEnvironmentKeys: isolatedEnvironment.removedKeys,
        launchPid: child.pid,
        args
      });
    });
  });
}

async function collectFiles(directoryPath) {
  const files = [];
  const entries = await readdir(directoryPath, { withFileTypes: true });
  for (const entry of entries) {
    const candidate = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(candidate)));
    } else if (entry.isFile()) {
      files.push(candidate);
    }
  }
  return files;
}

async function findStartupLogSignals(pathsToScan) {
  const matches = [];
  for (const candidate of pathsToScan) {
    if (!(await fileExists(candidate))) {
      continue;
    }
    const content = await readFile(candidate, "utf8");
    for (const line of content.split(/\r?\n/)) {
      if (startupLogPattern.test(line)) {
        matches.push({ file: candidate, line });
      }
    }
  }
  return matches;
}

function failureResult(scenario, reason, metadata = {}) {
  return {
    schemaVersion: 1,
    scenario: scenario.name,
    success: false,
    failures: [reason],
    status: "failed",
    checks: [],
    ...metadata
  };
}

async function runScenario(
  codeCommand,
  codeExecutable,
  runRoot,
  scenario,
  identity,
  candidateVsix,
  options,
  codeVersion
) {
  const scenarioRoot = path.join(runRoot, scenario.name);
  const workspacePath = path.join(scenarioRoot, "workspace");
  const extensionsPath = path.join(scenarioRoot, "extensions");
  const installUserDataPath = path.join(scenarioRoot, "user-data", "install");
  const logsPath = path.join(scenarioRoot, "logs");
  await mkdir(logsPath, { recursive: true });
  await mkdir(extensionsPath, { recursive: true });
  await mkdir(installUserDataPath, { recursive: true });
  const copiedHashes = await copyCaseInputs(workspacePath);
  if (
    options.devMode === "cold-format-save" &&
    options.coldSettings === "prewritten"
  ) {
    await writeColdWorkspaceSettings(workspacePath, identity, options);
  }

  let installation;
  const modeResults = [];
  try {
    if (options.reuseExtensions) {
      installation = await reuseScenarioExtensions(
          codeCommand,
          scenario,
          identity,
          options.reuseExtensions,
          extensionsPath,
          installUserDataPath,
          logsPath
        );
    } else if (options.reuseAddons) {
      installation = await reuseAddonsAndInstallProduct(
        codeCommand,
        scenario,
        identity,
        candidateVsix,
        options.reuseAddons,
        extensionsPath,
        installUserDataPath,
        logsPath
      );
    } else {
      installation = await installScenarioExtensions(
          codeCommand,
          scenario,
          identity,
          candidateVsix,
          extensionsPath,
          installUserDataPath,
          logsPath
        );
    }
    if (options.coldProviderTrace) {
      installation.providerTrace = await instrumentInstalledProductProvider(
        extensionsPath,
        identity,
        scenarioRoot
      );
    }
  } catch (error) {
    const failed = failureResult(
      scenario,
      error instanceof Error ? error.stack ?? error.message : String(error)
    );
    await writeFile(
      path.join(scenarioRoot, "result.json"),
      `${JSON.stringify(failed, null, 2)}\n`,
      "utf8"
    );
    return failed;
  }

  for (const hostMode of options.modes) {
    const modeRoot = path.join(scenarioRoot, "modes", hostMode);
    const userDataPath = path.join(modeRoot, "user-data");
    const resultPath = path.join(modeRoot, "result.json");
    const hostLogPath = path.join(modeRoot, "extension-host.log");
    await mkdir(userDataPath, { recursive: true });
    await mkdir(modeRoot, { recursive: true });

    let result;
    try {
      const host = await runExtensionHost(
        codeExecutable,
        scenario,
        identity,
        hostMode,
        workspacePath,
        extensionsPath,
        userDataPath,
        resultPath,
        hostLogPath,
        options.timeoutMilliseconds,
        options.devMode === "cold-format-save"
          ? {
              ONE_MARKDOWN_COMPAT_COLD_SAVE: "1",
              ONE_MARKDOWN_COMPAT_COLD_ACTIVATION:
                options.coldActivation,
              ONE_MARKDOWN_COMPAT_COLD_FORMATTER:
                options.coldDefaultFormatter,
              ONE_MARKDOWN_COMPAT_COLD_SAVE_API:
                options.coldSaveApi,
              ONE_MARKDOWN_COMPAT_COLD_SETTINGS:
                options.coldSettings,
              ONE_MARKDOWN_COMPAT_COLD_SETTLE_MS:
                String(options.coldSettleMilliseconds),
              ...(installation.providerTrace
                ? {
                    ONE_MARKDOWN_PROVIDER_TRACE:
                      installation.providerTrace.tracePath
                  }
                : {})
            }
          : {}
      );
      const postExitWait = host.timedOut
        ? { written: false, path: null, skippedAfterTimeout: true }
        : await waitForAnyFile(
            [host.readyPath, host.startedPath, resultPath],
            options.postExitGraceMilliseconds
          );
      const userDataLogFiles = await collectFiles(userDataPath);
      const startupLogSignals = await findStartupLogSignals([
        hostLogPath,
        ...userDataLogFiles.filter(file =>
          /(?:main|exthost|renderer|sharedprocess)\.log$/i.test(file)
        )
      ]);
      const readyWritten = await fileExists(host.readyPath);
      const startedWritten = await fileExists(host.startedPath);
      const resultWritten = await fileExists(resultPath);
      const classification = classifyHostEvidence({
        processExitedNaturally: host.processExitedNaturally,
        resultWritten,
        readyWritten,
        startedWritten,
        timedOut: host.timedOut
      });
      if (await fileExists(resultPath)) {
        result = JSON.parse(await readFile(resultPath, "utf8"));
        result.hostExit = host;
        result.startupLogSignals = startupLogSignals;
        result.postExitWait = postExitWait;
        if (installation.providerTrace) {
          result.providerTraceEvents = await readProviderTrace(
            installation.providerTrace.tracePath
          );
        }
      } else if (classification === "startup-blocked") {
        result = failureResult(
          scenario,
          "VS Code exited naturally before both the harness-ready marker and the suite result. Startup log lines are supporting evidence only; the classification is based on the actual exit and missing markers.",
          {
            hostMode,
            status: "startup-blocked",
            hostExit: host,
            postExitWait,
            hostClassification: classification,
            readyWritten,
            startedWritten,
            resultWritten,
            startupLogSignals
          }
        );
      } else if (classification === "timed-out") {
        result = failureResult(
          scenario,
          "Extension host timed out before writing a suite result. The harness stopped only its own process tree.",
          {
            hostMode,
            status: "timed-out",
            hostExit: host,
            postExitWait,
            hostClassification: classification,
            readyWritten,
            startedWritten,
            resultWritten,
            startupLogSignals
          }
        );
      } else if (classification === "exited-after-ready") {
        result = failureResult(
          scenario,
          "Extension host exited after the harness or suite became ready but before writing a suite result.",
          {
            hostMode,
            status: "exited-after-ready",
            hostExit: host,
            postExitWait,
            hostClassification: classification,
            readyWritten,
            startedWritten,
            resultWritten,
            startupLogSignals
          }
        );
      } else {
        result = failureResult(
          scenario,
          `Extension host ended without a suite result (classification=${classification}).`,
          {
            hostMode,
            status: classification,
            hostExit: host,
            postExitWait,
            hostClassification: classification,
            readyWritten,
            startedWritten,
            resultWritten,
            startupLogSignals
          }
        );
      }
    } catch (error) {
      result = failureResult(
        scenario,
        error instanceof Error ? error.stack ?? error.message : String(error),
        { hostMode }
      );
    }

    result.hostMode = hostMode;
    result.installation = installation;
    result.finishedAt = result.finishedAt ?? new Date().toISOString();
    await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
    modeResults.push(result);
    if (result.hostExit?.processStillRunningAfterTimeout === true) {
      break;
    }
  }

  const copies = await verifyCopies(workspacePath, copiedHashes);
  const copyIntegrity = Object.entries(copies).every(
    ([name, record]) =>
      name.startsWith("acceptance/") ? record.originalUnchanged === true : true
  );
  const failures = modeResults.flatMap(result =>
    (result.failures ?? []).map(
      failure => `[${result.hostMode ?? "install"}] ${failure}`
    )
  );
  if (!copyIntegrity) {
    failures.push("Acceptance originals changed during compatibility run.");
  }
  const result = {
    schemaVersion: 1,
    scenario: scenario.name,
    packageIdentity: identity,
    success: modeResults.every(modeResult => modeResult.success === true) &&
      copyIntegrity,
    status: modeResults.every(modeResult => modeResult.success === true)
      ? "passed"
      : modeResults.some(modeResult => modeResult.status === "startup-blocked")
        ? "startup-blocked"
        : "failed",
    failures,
    modes: Object.fromEntries(
      modeResults.map(modeResult => [modeResult.hostMode, modeResult])
    ),
    installation,
    providerTrace: installation.providerTrace ?? null,
    copies,
    copyIntegrity,
    vscodeVersionObservedByLauncher: codeVersion,
    finishedAt: new Date().toISOString()
  };
  await writeFile(
    path.join(scenarioRoot, "result.json"),
    `${JSON.stringify(result, null, 2)}\n`,
    "utf8"
  );
  return result;
}

async function readProviderTrace(tracePath) {
  if (!(await fileExists(tracePath))) {
    return [];
  }
  return (await readFile(tracePath, "utf8"))
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        return {
          event: "parse-error",
          line: index + 1,
          error: error instanceof Error ? error.message : String(error)
        };
      }
    });
}

async function runColdFormatSaveMatrix({
  codeCommand,
  codeExecutable,
  runRoot,
  selected,
  candidate,
  candidateVsix,
  options,
  codeVersion,
  candidateHash,
  launcherEnvironment
}) {
  const runs = [];
  for (let repetition = 1; repetition <= options.repetitions; repetition++) {
    const repetitionRoot = path.join(runRoot, `repeat-${repetition}`);
    await mkdir(repetitionRoot, { recursive: true });
    for (const scenario of selected) {
      process.stdout.write(
        `[cold-format-save] repeat ${repetition}/${options.repetitions} ${scenario.name}\n`
      );
      const result = await runScenario(
        codeCommand,
        codeExecutable,
        repetitionRoot,
        scenario,
        candidate,
        candidateVsix,
        options,
        codeVersion
      );
      const mode = result.modes.folder;
      runs.push({
        repetition,
        scenario: scenario.name,
        success: result.success,
        status: result.status,
        trust: mode?.workspaceTrusted,
        hostClassification: mode?.hostClassification,
        resultPath: path.join(
          repetitionRoot,
          scenario.name,
          "modes",
          "folder",
          "result.json"
        ),
        coldFirstSave: mode?.coldFirstSave ?? null,
        providerTraceMetadata: result.providerTrace ?? null,
        providerTrace: mode?.providerTraceEvents ?? [],
        checks: mode?.checks ?? []
      });
      process.stdout.write(
        `[cold-format-save] repeat ${repetition} ${scenario.name}: ` +
        `${result.success ? "PASS" : "FAIL"}\n`
      );
    }
  }
  const passedRuns = runs.filter(run => run.success).length;
  return {
    schemaVersion: 1,
    kind: "cold-format-first-save",
    generatedAt: new Date().toISOString(),
    runRoot,
    codeExecutable,
    codeVersion,
    repetitions: options.repetitions,
    coldActivation: options.coldActivation,
    coldDefaultFormatter: options.coldDefaultFormatter,
    coldProviderTrace: options.coldProviderTrace,
    coldSaveApi: options.coldSaveApi,
    coldSettings: options.coldSettings,
    coldSettleMilliseconds: options.coldSettleMilliseconds,
    scenarios: selected.map(scenario => scenario.name),
    candidateVsix,
    candidate,
    candidateSha256: candidateHash,
    manifestPath: options.manifest
      ? path.resolve(root, options.manifest)
      : manifestPath,
    noRootBuild: true,
    workspaceTrustDisabled: false,
    globalConfigurationChanged: false,
    removedInheritedEnvironmentKeys: launcherEnvironment.removedKeys,
    totalRuns: runs.length,
    passedRuns,
    success: passedRuns === runs.length,
    runs
  };
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const coldSaveScenarioNames = [
    "one-markdown-only",
    "prettier",
    "all-four"
  ];
  const selectedNames = options.devMode === "cold-format-save" &&
      !options.only
    ? coldSaveScenarioNames
    : options.only;
  const selected = selectedNames
    ? selectedNames
        .map(name => scenarioByName(name))
        .filter(Boolean)
    : [...SCENARIOS];
  if (selected.length === 0) {
    throw new Error("--only selected no compatibility scenarios.");
  }
  if (options.devMode === "cold-format-save") {
    const unexpected = selected
      .map(scenario => scenario.name)
      .filter(name => !coldSaveScenarioNames.includes(name));
    if (unexpected.length > 0) {
      throw new Error(
        `cold-format-save does not support: ${unexpected.join(", ")}`
      );
    }
    if (!options.reuseAddons) {
      throw new Error(
        "cold-format-save requires --reuse-addons to avoid Marketplace downloads."
      );
    }
    options.modes = ["folder"];
  }
  if (options.reuseExtensions && options.reuseAddons) {
    throw new Error("Use only one of --reuse-extensions or --reuse-addons.");
  }
  for (const optionName of ["reuseExtensions", "reuseAddons"]) {
    if (!options[optionName]) {
      continue;
    }
    options[optionName] = path.resolve(root, options[optionName]);
    if (!isInside(acceptRoot, options[optionName])) {
      throw new Error(
        `--${optionName.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)} must stay under ${acceptRoot}: ${options[optionName]}`
      );
    }
    if (!(await fileExists(options[optionName]))) {
      throw new Error(
        `Reusable extension directory not found: ${options[optionName]}`
      );
    }
    if (optionName === "reuseExtensions" && selected.length !== 1) {
      throw new Error("--reuse-extensions requires exactly one --only scenario.");
    }
  }
  if (!isInside(root, acceptRoot)) {
    throw new Error(`Compatibility output escapes the workspace: ${acceptRoot}`);
  }
  let selectedManifestPath = manifestPath;
  if (options.manifest) {
    selectedManifestPath = resolveManifestSnapshotPath({
      projectRoot: root,
      snapshotRoot: acceptRoot,
      optionPath: options.manifest
    });
    if (!(await fileExists(selectedManifestPath))) {
      throw new Error(`Manifest snapshot not found: ${selectedManifestPath}`);
    }
  }
  const manifest = JSON.parse(
    await readFile(selectedManifestPath, "utf8")
  );
  const distPath = path.join(root, "dist");
  const explicitCandidate = options.candidate
    ? path.resolve(root, options.candidate)
    : undefined;
  if (explicitCandidate && !isInside(distPath, explicitCandidate)) {
    throw new Error(`--candidate must stay under ${distPath}: ${explicitCandidate}`);
  }
  const candidate = selectVsixForManifest({
    manifest,
    fileNames: (await readdir(distPath)).filter(fileName =>
      fileName.toLowerCase().endsWith(".vsix")
    ),
    explicitPath: explicitCandidate
  });
  const candidateVsix = path.join(distPath, candidate.fileName);
  if (!(await fileExists(candidateVsix))) {
    throw new Error(`Candidate VSIX not found: ${candidateVsix}`);
  }

  const { executablePath: codeExecutable, commandPath: codeCommand } =
    resolveCodeExecutables();
  if (!(await fileExists(codeExecutable))) {
    throw new Error(`VS Code executable not found: ${codeExecutable}`);
  }
  const launcherEnvironment = createIsolatedVSCodeEnvironment(process.env);
  const versionProbe = spawnCodeCommand(codeCommand, ["--version"], {
    encoding: "utf8",
    env: launcherEnvironment.environment,
    windowsHide: true
  });
  if (versionProbe.status !== 0) {
    throw new Error(
      `Could not read VS Code version from ${codeCommand}: ` +
        `status=${versionProbe.status} signal=${versionProbe.signal} ` +
        `error=${versionProbe.error?.message} stderr=${versionProbe.stderr}`
    );
  }
  const codeVersion = versionProbe.stdout
    .split(/\r?\n/)
    .map(item => item.trim())
    .filter(Boolean);
  if (codeVersion[0] !== "1.144.0") {
    throw new Error(`Expected VS Code 1.144.0, found ${codeVersion[0] ?? "unknown"}.`);
  }

  const runRoot = path.join(acceptRoot, "runs", timestamp());
  await mkdir(runRoot, { recursive: true });
  const candidateHash = await hashFile(candidateVsix);
  process.stdout.write(
    `Compatibility run ${path.basename(runRoot)}\n` +
      `VS Code ${codeVersion[0]} (${codeVersion[1]})\n` +
      `Manifest ${candidate.extensionId}@${candidate.version} (${candidate.brandStatus})\n` +
      `Candidate ${candidate.fileName} SHA-256 ${candidateHash}\n` +
      `Scenarios: ${selected.map(item => item.name).join(", ")}\n`
  );

  if (options.devMode === "cold-format-save") {
    const coldReport = await runColdFormatSaveMatrix({
      codeCommand,
      codeExecutable,
      runRoot,
      selected,
      candidate,
      candidateVsix,
      options,
      codeVersion,
      candidateHash,
      launcherEnvironment
    });
    const reportPath = path.join(runRoot, "cold-first-save-summary.json");
    await writeFile(reportPath, `${JSON.stringify(coldReport, null, 2)}\n`);
    await writeFile(
      path.join(acceptRoot, "cold-first-save-latest.json"),
      `${JSON.stringify(coldReport, null, 2)}\n`
    );
    process.stdout.write(
      `[cold-format-save] ${coldReport.passedRuns}/${coldReport.totalRuns} runs passed\n` +
      `Evidence: ${reportPath}\n`
    );
    process.exitCode = coldReport.success ? 0 : 1;
    return;
  }

  const results = [];
  for (const scenario of selected) {
    process.stdout.write(`[compat] starting ${scenario.name}\n`);
    const result = await runScenario(
      codeCommand,
      codeExecutable,
      runRoot,
      scenario,
      candidate,
      candidateVsix,
      options,
      codeVersion
    );
    results.push(result);
    process.stdout.write(
      `[compat] ${scenario.name}: ${result.success ? "PASS" : "FAIL"}` +
        `${result.failures?.length ? ` (${result.failures.join("; ")})` : ""}\n`
    );
  }

  const summary = summarizeResults(results);
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    runRoot,
    codeExecutable,
    codeVersion,
    manifestPath: selectedManifestPath,
    candidateVsix,
    candidate,
    packageManifest: {
      name: candidate.name,
      displayName: candidate.displayName,
      publisher: candidate.publisher,
      version: candidate.version,
      extensionId: candidate.extensionId,
      brandStatus: candidate.brandStatus
    },
    candidateSizeBytes: (await readFile(candidateVsix)).byteLength,
    candidateSha256: candidateHash,
    removedInheritedEnvironmentKeys: launcherEnvironment.removedKeys,
    noRootBuild: true,
    workspaceTrustDisabled: false,
    globalConfigurationChanged: false,
    summary,
    finalAcceptanceEligible:
      candidate.finalAcceptanceEligible &&
      candidate.candidateStatus === "final-brand" &&
      summary.success,
    historicalEvidenceRelation:
      candidate.finalAcceptanceEligible
        ? "Current manifest and candidate use the final one-markdown brand."
        : "Legacy-brand run only; this is not final one-markdown package acceptance.",
    results
  };
  await writeFile(
    path.join(runRoot, "summary.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8"
  );
  await writeFile(
    path.join(acceptRoot, "latest.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8"
  );
  process.stdout.write(
    `[compat] ${summary.passed}/${results.length} scenarios passed\n` +
      `Evidence: ${path.join(runRoot, "summary.json")}\n`
  );
  process.exitCode =
    summary.success &&
    candidate.finalAcceptanceEligible &&
    candidate.candidateStatus === "final-brand"
      ? 0
      : 1;
}

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
