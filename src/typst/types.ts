export interface TypstFontAsset {
  readonly path: string;
  readonly family: string;
}

export interface TypstRuntimeAssetPaths {
  readonly compilerWasm: string;
  readonly bodyFont: string;
  readonly mathFont: string;
  readonly monoFont: string;
  readonly bodyFontFamily: string;
  readonly mathFontFamily: string;
}

export interface TypstRuntimeOptions {
  readonly readAsset: (path: string) => Promise<Uint8Array>;
  readonly assetPaths?: Partial<TypstRuntimeAssetPaths>;
  readonly additionalFonts?: readonly TypstFontAsset[];
  readonly maxSourceBytes?: number;
  readonly maxOutputBytes?: number;
  readonly onStateChange?: (state: TypstInitializationState) => void;
}

export type TypstInitializationState =
  | "idle"
  | "loading"
  | "ready"
  | "failed"
  | "disposed";

export interface TypstVirtualAsset {
  readonly path: string;
  readonly data: Uint8Array;
}

export interface TypstCompileOptions {
  readonly assets?: readonly TypstVirtualAsset[];
  readonly inputs?: Readonly<Record<string, string>>;
}

export interface TypstCompileResult<T> {
  readonly data: T;
  readonly diagnostics: readonly string[];
}

export class TypstCompileError extends Error {
  readonly diagnostics: readonly string[];

  constructor(message: string, diagnostics: readonly unknown[] = []) {
    const strings = diagnostics.map(formatDiagnostic);
    super(strings.length ? `${message}\n${strings.join("\n")}` : message);
    this.name = "TypstCompileError";
    this.diagnostics = strings;
  }
}

export function formatDiagnostic(value: unknown): string {
  if (value instanceof Error) {
    return value.message;
  }
  if (typeof value === "string") {
    return value;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const severity = typeof record.severity === "string"
      ? `${record.severity}: `
      : "";
    const message = typeof record.message === "string"
      ? record.message
      : "";
    if (severity || message) {
      return `${severity}${message}`.trim();
    }
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
