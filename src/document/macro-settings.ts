import type { MathMacroConfig } from "../export/math-macros";

// VS Code may return a read-only Proxy even for the default empty object.
// Transport JSON settings as plain values and keep validation in the exporter.
export function snapshotMacros(value:MathMacroConfig | undefined):MathMacroConfig {
  return JSON.parse(JSON.stringify(value ?? {}));
}
