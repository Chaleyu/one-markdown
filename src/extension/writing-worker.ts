import path from "node:path";

// The extension and resource command bundles share one Node module instance.
type Runtime = typeof import("./analysis-runtime");
function runtimePath() {
  return path.join(__dirname, "analysis-runtime.cjs");
}

export function analysis(): Runtime {
  return require(runtimePath()) as Runtime;
}

export const analyze: Runtime["analyze"] = (...args) => analysis().analyze(...args);

export function disposeAnalysis() {
  const loaded = require.cache[runtimePath()]?.exports as Runtime | undefined;
  loaded?.disposeAnalysis();
}
