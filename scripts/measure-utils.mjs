import Module from "node:module";
import { createHash } from "node:crypto";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const require = Module.createRequire(import.meta.url);

export class MockUri {
  constructor(scheme, fsPath) {
    this.scheme = scheme;
    this.fsPath = fsPath;
    this.authority = "";
    this.path = pathToFileURL(fsPath).pathname;
    this.query = "";
    this.fragment = "";
  }

  static file(value) {
    return new MockUri("file", path.resolve(value));
  }

  static parse(value) {
    if (value.startsWith("file:")) {
      const url = new URL(value);
      return new MockUri("file", decodeURIComponent(url.pathname)
        .replace(/^\/([a-z]:)/i, "$1"));
    }
    return new MockUri("file", path.resolve(value));
  }

  static joinPath(base, ...segments) {
    return MockUri.file(path.join(base.fsPath, ...segments));
  }

  with(_changes) {
    return this;
  }

  toString() {
    return pathToFileURL(this.fsPath).toString();
  }
}

export class MockRange {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}

export class MockSelection extends MockRange {
  constructor(anchor, active) {
    const start = anchor.offset <= active.offset ? anchor : active;
    const end = anchor.offset <= active.offset ? active : anchor;
    super(start, end);
    this.anchor = anchor;
    this.active = active;
  }

  get isEmpty() {
    return this.start.offset === this.end.offset;
  }
}

export class MockPosition {
  constructor(offset) {
    this.offset = offset;
  }
}

export class MockTextDocument {
  constructor(uri, text, version = 1) {
    this.uri = uri;
    this.languageId = "markdown";
    this.version = version;
    this.#text = text;
    this.isClosed = false;
  }

  #text;

  getText(range) {
    if (!range) return this.#text;
    return this.#text.slice(range.start.offset, range.end.offset);
  }

  offsetAt(position) {
    return Math.max(0, Math.min(position.offset, this.#text.length));
  }

  positionAt(offset) {
    return new MockPosition(
      Math.max(0, Math.min(offset, this.#text.length))
    );
  }

  lineAt(line) {
    const lineText = this.#text.split(/\r?\n/)[line] ?? "";
    return { text: lineText };
  }
}

function eventEmitter() {
  const listeners = new Set();
  return {
    event(listener) {
      listeners.add(listener);
      return {
        dispose() {
          listeners.delete(listener);
        }
      };
    },
    fire(value) {
      const timings = [];
      for (const listener of [...listeners]) {
        const started = performance.now();
        listener(value);
        timings.push(performance.now() - started);
      }
      return timings;
    }
  };
}

export function createVscodeMock(options = {}) {
  const messages = [];
  const commands = new Map();
  const reads = [];
  const writes = [];
  const counters = {
    exportHostLoads: 0,
    workerThreadLoads: 0,
    httpLoads: 0,
    httpsLoads: 0,
    fetchCalls: 0
  };
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  let documents = options.documents ? [...options.documents] : [];
  const onDidOpenTextDocument = eventEmitter();
  const onDidChangeTextDocument = eventEmitter();
  const onDidSaveTextDocument = eventEmitter();
  const onDidCloseTextDocument = eventEmitter();
  const onDidChangeConfiguration = eventEmitter();
  const activeTabGroup = {
    activeTab: {
      input: undefined
    }
  };
  const window = {
    tabGroups: {
      activeTabGroup,
      all: [activeTabGroup]
    },
    activeTextEditor: undefined,
    visibleTextEditors: [],
    showWarningMessage(message) {
      messages.push({ kind: "warning", message });
      return Promise.resolve(undefined);
    },
    showErrorMessage(message) {
      messages.push({ kind: "error", message });
      return Promise.resolve(undefined);
    },
    showInformationMessage(message) {
      messages.push({ kind: "information", message });
      return Promise.resolve(undefined);
    },
    setStatusBarMessage() {
      return { dispose() {} };
    },
    createOutputChannel() {
      return {
        append() {},
        appendLine() {},
        clear() {},
        show() {},
        hide() {},
        dispose() {}
      };
    }
  };
  const workspace = {
    get textDocuments() {
      return documents;
    },
    getWorkspaceFolder(uri) {
      return {
        uri: MockUri.file(workspaceRoot),
        name: path.basename(workspaceRoot),
        index: 0
      };
    },
    getConfiguration(section) {
      return {
        get(key, fallback) {
          if (section === "mde.markdownlint" && key === "diagnosticsMode") {
            return "never";
          }
          if (
            (section === undefined || section === "oneMarkdown") &&
            key === "typstInput.mode"
          ) {
            return "off";
          }
          return fallback;
        }
      };
    },
    onDidOpenTextDocument: onDidOpenTextDocument.event,
    onDidChangeTextDocument: onDidChangeTextDocument.event,
    onDidSaveTextDocument: onDidSaveTextDocument.event,
    onDidCloseTextDocument: onDidCloseTextDocument.event,
    onDidChangeConfiguration: onDidChangeConfiguration.event,
    async openTextDocument(uri) {
      const key = typeof uri === "string" ? uri : uri.toString();
      const document = documents.find(item =>
        item.uri.toString() === key
      );
      if (!document) {
        throw new Error(`Mock workspace has no document for ${key}`);
      }
      return document;
    },
    async applyEdit(edit) {
      for (const replacement of [...edit.replacements].sort(
        (left, right) => right.start - left.start
      )) {
        const text = documents[0]?.getText() ?? "";
        const document = documents[0];
        if (!document) return false;
        const next =
          text.slice(0, replacement.start) +
          replacement.text +
          text.slice(replacement.end);
        documents[0] = new MockTextDocument(
          document.uri,
          next,
          document.version + 1
        );
      }
      return true;
    },
    fs: {
      async readFile(uri) {
        const started = performance.now();
        const data = await readFile(uri.fsPath);
        reads.push({
          path: path.resolve(uri.fsPath),
          bytes: data.byteLength,
          elapsedMs: performance.now() - started
        });
        return data;
      },
      async writeFile(uri, data) {
        await writeFile(uri.fsPath, data);
        writes.push({
          path: path.resolve(uri.fsPath),
          bytes: data.byteLength
        });
      },
      async stat(uri) {
        return stat(uri.fsPath);
      }
    }
  };
  class Disposable {
    constructor(action) {
      this.action = action;
    }

    dispose() {
      this.action?.();
    }
  }
  class WorkspaceEdit {
    constructor() {
      this.replacements = [];
    }

    replace(_uri, range, text) {
      this.replacements.push({
        start: range.start.offset,
        end: range.end.offset,
        text
      });
    }
  }
  class TabInputText {
    constructor(uri) {
      this.uri = uri;
    }
  }
  class TabInputCustom {
    constructor(uri) {
      this.uri = uri;
    }
  }
  class TabInputTextDiff {
    constructor(modified) {
      this.modified = modified;
    }
  }
  class Diagnostic {
    constructor(range, message, severity) {
      this.range = range;
      this.message = message;
      this.severity = severity;
    }
  }
  class CancellationTokenSource {
    constructor() {
      this.token = {
        isCancellationRequested: false
      };
    }

    cancel() {
      this.token.isCancellationRequested = true;
    }

    dispose() {}
  }
  const vscode = {
    Uri: MockUri,
    Range: MockRange,
    Selection: MockSelection,
    TabInputText,
    TabInputCustom,
    TabInputTextDiff,
    WorkspaceEdit,
    Disposable,
    CodeActionKind: {
      QuickFix: { value: "quickfix" }
    },
    ProgressLocation: {
      Notification: 15
    },
    DiagnosticSeverity: {
      Warning: 1
    },
    Diagnostic,
    CancellationTokenSource,
    commands: {
      registerCommand(command, handler) {
        commands.set(command, handler);
        return new Disposable(() => commands.delete(command));
      }
    },
    window,
    workspace,
    languages: {
      createDiagnosticCollection(name) {
        return {
          name,
          set() {},
          delete() {},
          clear() {},
          dispose() {}
        };
      },
      registerCodeActionsProvider() {
        return new Disposable();
      }
    },
    extensions: {
      getExtension() {
        return undefined;
      }
    },
    env: {
      clipboard: {
        async readText() {
          return "";
        }
      }
    }
  };

  const originalLoad = Module._load;
  Module._load = function measuredLoad(request, parent, isMain) {
    if (request === "vscode") {
      return vscode;
    }
    if (request.endsWith("export-host.cjs")) {
      counters.exportHostLoads += 1;
    }
    if (/^node:worker_threads$|^worker_threads$/.test(request)) {
      counters.workerThreadLoads += 1;
    }
    if (/^node:http$|^http$/.test(request)) {
      counters.httpLoads += 1;
    }
    if (/^node:https$|^https$/.test(request)) {
      counters.httpsLoads += 1;
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  return {
    vscode,
    state: {
      get documents() {
        return documents;
      },
      set documents(value) {
        documents = value;
      },
      reads,
      writes,
      counters,
      messages,
      activeTabGroup,
      window,
      workspace,
      disposable: new Disposable()
    },
    events: {
      open: onDidOpenTextDocument,
      change: onDidChangeTextDocument,
      save: onDidSaveTextDocument,
      close: onDidCloseTextDocument,
      configuration: onDidChangeConfiguration
    },
    commands,
    restore() {
      Module._load = originalLoad;
    }
  };
}

export function loadCjs(file) {
  return require(file);
}

export function percentile(values, ratio) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * ratio) - 1)
  );
  return sorted[index];
}

export function summarizeNumbers(values) {
  if (!values.length) {
    return { count: 0, p50: 0, p95: 0, p99: 0, max: 0, mean: 0 };
  }
  return {
    count: values.length,
    p50: round(percentile(values, 0.5)),
    p95: round(percentile(values, 0.95)),
    p99: round(percentile(values, 0.99)),
    max: round(Math.max(...values)),
    mean: round(
      values.reduce((total, value) => total + value, 0) / values.length
    )
  };
}

export function startLagSampler(intervalMs = 5) {
  const samples = [];
  let expected = performance.now() + intervalMs;
  let stopped = false;
  let timer;

  const tick = () => {
    if (stopped) return;
    const now = performance.now();
    samples.push(Math.max(0, now - expected));
    expected = now + intervalMs;
    timer = setTimeout(tick, intervalMs);
  };
  timer = setTimeout(tick, intervalMs);

  return {
    reset() {
      samples.length = 0;
      expected = performance.now() + intervalMs;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      return {
        ...summarizeNumbers(samples),
        over50ms: samples.filter(value => value >= 50).length,
        over100ms: samples.filter(value => value >= 100).length,
        gaps: samples.filter(value => value >= 10).map(round)
      };
    }
  };
}

export function memorySnapshot() {
  const usage = process.memoryUsage();
  return {
    rssMiB: round(usage.rss / 1024 / 1024),
    heapUsedMiB: round(usage.heapUsed / 1024 / 1024),
    heapTotalMiB: round(usage.heapTotal / 1024 / 1024),
    externalMiB: round(usage.external / 1024 / 1024),
    arrayBuffersMiB: round(usage.arrayBuffers / 1024 / 1024),
    activeResources: process.getActiveResourcesInfo()
  };
}

export async function measureAsync(operation) {
  const sampler = startLagSampler(5);
  await delay(30);
  sampler.reset();
  const cpu = process.cpuUsage();
  const started = performance.now();
  const value = await operation();
  const elapsedMs = performance.now() - started;
  const cpuUsed = process.cpuUsage(cpu);
  await delay(20);
  return {
    value,
    elapsedMs: round(elapsedMs),
    cpuMs: round((cpuUsed.user + cpuUsed.system) / 1_000),
    eventLoop: sampler.stop()
  };
}

export async function delay(milliseconds) {
  await new Promise(resolve => setTimeout(resolve, milliseconds));
}

export function round(value) {
  return Math.round(value * 1000) / 1000;
}

export async function fileEvidence(file) {
  const data = await readFile(file);
  return {
    path: path.resolve(file),
    bytes: data.byteLength,
    sha256: createHash("sha256").update(data).digest("hex").toUpperCase()
  };
}

export async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function environmentEvidence() {
  return {
    platform: os.platform(),
    release: os.release(),
    architecture: os.arch(),
    cpuModel: os.cpus()[0]?.model ?? "unknown",
    cpuCount: os.cpus().length,
    totalMemoryMiB: round(os.totalmem() / 1024 / 1024),
    node: process.version,
    v8: process.versions.v8,
    pid: process.pid,
    gcExposed: typeof globalThis.gc === "function"
  };
}

export function createPerformanceDocument(sections = 120) {
  const lines = [
    "# Offline PDF performance fixture",
    "",
    "Chinese 中文正文、English prose、emoji ✅，以及稳定重复内容。",
    ""
  ];
  for (let index = 1; index <= sections; index += 1) {
    lines.push(
      `## Section ${index}`,
      "",
      "This report exercises ordinary paragraph layout, inline math " +
        "$E = mc^2$, emphasis, and **strong text**.",
      "",
      `- item ${index}.1`,
      `- item ${index}.2 with [safe link](https://example.com/${index})`,
      "",
      "| Field | Value | Notes |",
      "| --- | ---: | --- |",
      `| section | ${index} | deterministic table row |`,
      "| text | 中文 | selectable PDF content |",
      "",
      "$$",
      String.raw`\frac{1}{2} + \sqrt{x^2 + 1}`,
      "$$",
      "",
      "```javascript",
      `const section = ${index};`,
      "```",
      ""
    );
  }
  return lines.join("\n");
}
