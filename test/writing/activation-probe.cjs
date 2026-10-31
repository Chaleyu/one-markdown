"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const vscode = require("vscode");

const EXTENSION_ID = "local-development.one-markdown";
const EDIT_COUNT = 60;
const HEAVY_MODULE_PATTERN =
  /(?:export-host|export-worker|formatting-service|typst-compiler\.wasm)/i;

async function run() {
  const resultPath = process.env.ONE_MARKDOWN_ACTIVATION_RESULT;
  const workspacePath = process.env.ONE_MARKDOWN_ACTIVATION_WORKSPACE;
  if (!resultPath || !workspacePath) {
    throw new Error("Activation-probe paths are missing.");
  }

  const result = {
    vscodeVersion: vscode.version,
    extensionHostPid: process.pid,
    scope: {
      host: "real VS Code extension host launched by test/writing/harness",
      nativeUi: false,
      notes:
        "Node extension-host wall/event-loop and module-cache evidence only; " +
        "not native UI frame, native visual-editor, or total VS Code memory."
    },
    failures: []
  };

  try {
    await delay(100);
    const extension = vscode.extensions.getExtension(EXTENSION_ID);
    if (!extension) {
      throw new Error(`${EXTENSION_ID} is not installed.`);
    }
    result.extension = {
      id: extension.id,
      version: extension.packageJSON.version,
      extensionPath: extension.extensionPath,
      isActiveBefore: extension.isActive
    };
    result.commandsBeforeActivation = await mdeCommandCount();
    result.moduleCache = {
      beforeActivation: heavyModules()
    };
    result.activeResources = {
      beforeActivation: process.getActiveResourcesInfo()
    };
    result.eventLoop = {
      idleBaseline: await measureIdleEventLoop(300)
    };

    const activationSampler = startEventLoopSampler(10);
    const activationStarted = performance.now();
    await extension.activate();
    const activationWallMs = performance.now() - activationStarted;
    await delay(50);
    const activationLoop = await activationSampler.stop();
    result.activation = {
      coldEligible: extension.isActive && result.extension.isActiveBefore === false,
      wallMs: activationWallMs,
      eventLoop: activationLoop
    };
    result.extension.isActiveAfter = extension.isActive;
    result.commandsAfterActivation = await mdeCommandCount();
    result.moduleCache.afterActivation = heavyModules();

    const editorResult = await measureEditorEdits(workspacePath);
    result.editor = editorResult;
    result.moduleCache.afterEdits = heavyModules();
    result.activeResources.afterEdits = process.getActiveResourcesInfo();

    if (result.extension.isActiveBefore !== false) {
      result.failures.push(
        "The product extension was active before the cold activation call."
      );
    }
    if (!result.activation.coldEligible) {
      result.failures.push("No valid cold activation sample was captured.");
    }
    if (result.moduleCache.afterActivation.length !== 0) {
      result.failures.push(
        "A PDF-heavy module was loaded during activation."
      );
    }
    if (result.moduleCache.afterEdits.length !== 0) {
      result.failures.push(
        "A PDF-heavy module was loaded during ordinary Markdown editing."
      );
    }
    if (!editorResult.success) {
      result.failures.push("The bounded editor probe did not complete.");
    }
  } catch (error) {
    result.failures.push(error instanceof Error ? error.stack ?? error.message : String(error));
  }

  result.success = result.failures.length === 0;
  await fs.mkdir(path.dirname(resultPath), { recursive: true });
  await fs.writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
}

async function measureEditorEdits(workspacePath) {
  const filePath = path.join(workspacePath, "activation-editor.md");
  const initialText = "# Activation editor\n\nbaseline";
  await vscode.workspace.fs.writeFile(
    vscode.Uri.file(filePath),
    new TextEncoder().encode(initialText)
  );
  const document = await vscode.workspace.openTextDocument(
    vscode.Uri.file(filePath)
  );
  const editor = await vscode.window.showTextDocument(document, {
    preview: false
  });
  await delay(100);

  const samples = [];
  let failedEdits = 0;
  const initialVersion = document.version;
  const sampler = startEventLoopSampler(10);
  try {
    for (let index = 0; index < EDIT_COUNT; index += 1) {
      const text = document.getText();
      const position = document.positionAt(text.length);
      editor.selection = new vscode.Selection(position, position);
      const beforeVersion = document.version;
      const started = performance.now();
      const applied = await editor.edit(builder =>
        builder.insert(position, "x")
      );
      samples.push(performance.now() - started);
      if (
        !applied ||
        document.version <= beforeVersion ||
        document.getText().length !== text.length + 1
      ) {
        failedEdits += 1;
      }
    }
  } finally {
    await delay(200);
  }
  const eventLoop = await sampler.stop();
  const finalText = document.getText();
  return {
    file: filePath,
    initialVersion,
    finalVersion: document.version,
    versionDelta: document.version - initialVersion,
    expectedVersionDelta: EDIT_COUNT,
    initialBytes: Buffer.byteLength(initialText),
    finalBytes: Buffer.byteLength(finalText),
    requestedEdits: EDIT_COUNT,
    failedEdits,
    editAwait: summarizeSamples(samples),
    eventLoop,
    finalMarker: finalText.endsWith("x".repeat(EDIT_COUNT)),
    success:
      failedEdits === 0 &&
      document.version - initialVersion === EDIT_COUNT &&
      finalText.endsWith("x".repeat(EDIT_COUNT))
  };
}

async function mdeCommandCount() {
  const commands = await vscode.commands.getCommands(true);
  return commands.filter(command => command.startsWith("mde.")).length;
}

function startEventLoopSampler(intervalMs) {
  const gaps = [];
  let stopped = false;
  let previous = performance.now();
  const loop = (async () => {
    while (!stopped) {
      await delay(intervalMs);
      if (stopped) {
        break;
      }
      const now = performance.now();
      gaps.push(now - previous);
      previous = now;
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
      return summarizeSamples(gaps);
    }
  };
}

async function measureIdleEventLoop(durationMs) {
  const sampler = startEventLoopSampler(10);
  await delay(durationMs);
  return sampler.stop();
}

function summarizeSamples(samples) {
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    sampleCount: samples.length,
    samplesMs: samples,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted.at(-1) ?? 0,
    over50Ms: samples.filter(value => value > 50).length,
    over100Ms: samples.filter(value => value > 100).length
  };
}

function percentile(sortedValues, value) {
  if (sortedValues.length === 0) {
    return 0;
  }
  return sortedValues[
    Math.min(
      sortedValues.length - 1,
      Math.ceil(sortedValues.length * value) - 1
    )
  ];
}

function heavyModules() {
  return Object.keys(require.cache)
    .filter(value => HEAVY_MODULE_PATTERN.test(path.normalize(value)))
    .sort();
}

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

module.exports = { run };
