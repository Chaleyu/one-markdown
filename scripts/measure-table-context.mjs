import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const outputDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "performance"
);
const runId = new Date().toISOString().replace(/[:.]/g, "-");
// Nearest-rank P95 is the maximum with fewer than 20 samples.
const sampleCount = 60;
const targetBytes = 162_026;

const built = await build({
  absWorkingDir: projectDirectory,
  bundle: true,
  entryPoints: ["src/document/table-editing.ts"],
  format: "cjs",
  platform: "node",
  target: "es2022",
  write: false
});
const localRequire = createRequire(import.meta.url);
const module = { exports: {} };
new Function(
  "require",
  "module",
  "exports",
  built.outputFiles[0].text
)(localRequire, module, module.exports);
const {
  getTableEditingContext,
  TableEditingContextCache
} = module.exports;

const paragraphs = [];
for (let index = 0; index < 6_000; index += 1) {
  paragraphs.push(`# H${index}\n\nP${index}\n`);
}
let prefix = paragraphs.join("\n");
if (prefix.length < targetBytes - 160) {
  prefix += `\n${"x".repeat(targetBytes - 160 - prefix.length)}\n`;
}
const table = [
  "| A | B | C |",
  "| --- | :---: | ---: |",
  "| one | two | three |",
  ""
].join("\n");
let source = prefix + "\n" + table;
if (Buffer.byteLength(source) < targetBytes) {
  const padding = "x".repeat(targetBytes - Buffer.byteLength(source));
  source = `${source.slice(0, prefix.length)}${padding}${source.slice(prefix.length)}`;
}
const sourceBytes = Buffer.byteLength(source);
const selectionOffset = source.indexOf("two");
const selection = {
  start: selectionOffset,
  end: selectionOffset + 1
};

const cache = new TableEditingContextCache(2);
let sourceReads = 0;
const firstStarted = performance.now();
const first = cache.getContext("file:///large.md", 1, selection, () => {
  sourceReads += 1;
  return source;
});
const firstMs = performance.now() - firstStarted;
if (!first) {
  throw new Error("The large table fixture did not produce a table context.");
}

const cachedSamples = [];
for (let index = 0; index < sampleCount; index += 1) {
  const offset = selection.start + (index % 3);
  const started = performance.now();
  const context = cache.getContext(
    "file:///large.md",
    1,
    { start: offset, end: offset },
    () => {
      sourceReads += 1;
      return source;
    }
  );
  cachedSamples.push(performance.now() - started);
  if (!context) {
    throw new Error("The cached table context disappeared.");
  }
}
if (sourceReads !== 1) {
  throw new Error(`Expected one source read, received ${sourceReads}.`);
}

const tableLine = source.slice(0, selection.start).split("\n").length - 1;
const incrementalSamples = [];
let changedSource = source;
for (let index = 0; index < sampleCount; index += 1) {
  const at = changedSource.indexOf("two") + 3;
  const next = `${changedSource.slice(0, at)}x${changedSource.slice(at)}`;
  const started = performance.now();
  const applied = cache.applyChange(
    "file:///large.md",
    2 + index,
    {
      startLine: tableLine,
      endLine: tableLine,
      rangeLength: 0,
      text: "x"
    },
    () => {
      sourceReads += 1;
      return next;
    }
  );
  incrementalSamples.push(performance.now() - started);
  if (!applied) {
    throw new Error(`Incremental table update ${index} was rejected.`);
  }
  changedSource = next;
  const context = cache.getContext(
    "file:///large.md",
    2 + index,
    { start: at + 1, end: at + 1 },
    () => {
      throw new Error("Incremental context must not reread source.");
    }
  );
  if (!context) {
    throw new Error("The incrementally updated table context disappeared.");
  }
}
if (sourceReads !== sampleCount + 1) {
  throw new Error(
    `Expected one source read per changed version, received ${sourceReads}.`
  );
}

const uncachedSamples = [];
for (let index = 0; index < sampleCount; index += 1) {
  const offset = selection.start + (index % 3);
  const started = performance.now();
  const context = getTableEditingContext(source, {
    start: offset,
    end: offset
  });
  uncachedSamples.push(performance.now() - started);
  if (!context) {
    throw new Error("The uncached table context disappeared.");
  }
}

const cached = summarize(cachedSamples);
const incremental = summarize(incrementalSamples);
const uncached = summarize(uncachedSamples);
if (cached.p95Ms >= 10) {
  throw new Error(
    `Cached table context p95 ${cached.p95Ms.toFixed(3)} ms exceeds 10 ms.`
  );
}
if (incremental.p95Ms >= 10) {
  throw new Error(
    `Incremental table update p95 ${incremental.p95Ms.toFixed(3)} ms exceeds 10 ms.`
  );
}

const result = {
  measuredAt: new Date().toISOString(),
  vscodeIndependentCoreScale: true,
  sourceBytes,
  targetBytes,
  tableLine: source.slice(0, selection.start).split("\n").length - 1,
  firstParseMs: firstMs,
  sourceReads,
  cacheEntries: cache.size,
  parseCount: cache.parseCount,
  incrementalCount: cache.incrementalCount,
  cached,
  incremental,
  uncached,
  cachedUnder10ms: cached.p95Ms < 10,
  incrementalUnder10ms: incremental.p95Ms < 10
};
const runPath = path.join(outputDirectory, `table-context-${runId}.json`);
await mkdir(outputDirectory, { recursive: true });
await writeFile(runPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
await writeFile(
  path.join(outputDirectory, "table-context-latest.json"),
  `${JSON.stringify({ runPath, ...result }, null, 2)}\n`,
  "utf8"
);
process.stdout.write(`${JSON.stringify({ runPath, ...result }, null, 2)}\n`);

function summarize(values) {
  const sorted = [...values].sort((left, right) => left - right);
  return {
    samplesMs: values,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted.at(-1) ?? 0
  };
}

function percentile(sorted, fraction) {
  return sorted[
    Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)
  ] ?? 0;
}
