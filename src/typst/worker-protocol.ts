import type {
  ExportImageRequest,
  ExportPaperTheme,
  ExportVirtualAsset
} from "../export/types";
import type { MathMacroConfig } from "../export/math-macros";
import type { TypstInitializationState } from "./types";

export interface WorkerExportSource {
  readonly markdown: string;
  readonly documentUri: string;
  readonly documentVersion: number;
}

export interface WorkerExportRequest {
  readonly type: "export";
  readonly id: number;
  readonly source: WorkerExportSource;
  readonly chapters?: readonly WorkerExportSource[];
  readonly sourceOnly?: boolean;
  readonly pdfOnly?: boolean;
  readonly paper: ExportPaperTheme;
  readonly mathMacros?: MathMacroConfig;
}

export type WorkerResourceRequest =
  | {
      readonly type: "resource-request";
      readonly id: number;
      readonly method: "compilePdf";
      readonly source: string;
      readonly options?: import("./types").TypstCompileOptions;
    }
  | {
      readonly type: "resource-request";
      readonly id: number;
      readonly method: "readImage";
      readonly request: ExportImageRequest;
    };

export type HostResourceResponse =
  | {
      readonly type: "resource-response";
      readonly id: number;
      readonly ok: true;
      readonly data: Uint8Array;
      readonly mediaType?: string;
      readonly displayName?: string;
    }
  | {
      readonly type: "resource-response";
      readonly id: number;
      readonly ok: false;
      readonly error: WorkerSerializedError;
    };

export interface WorkerExportResult {
  readonly typstSource: string;
  readonly assets: readonly ExportVirtualAsset[];
  readonly paper: ExportPaperTheme;
  readonly documentVersion?: number;
  readonly sourceHash: string;
  readonly pdf: Uint8Array;
}

export type WorkerExportResponse =
  | {
      readonly type: "export-result";
      readonly id: number;
      readonly ok: true;
      readonly result: WorkerExportResult;
    }
  | {
      readonly type: "export-result";
      readonly id: number;
      readonly ok: false;
      readonly error: WorkerSerializedError;
    };

export interface WorkerStateMessage {
  readonly type: "state";
  readonly state: TypstInitializationState;
}

export interface WorkerSerializedError {
  readonly name: string;
  readonly message: string;
  readonly stack?: string;
  readonly code?: string;
  readonly line?: number;
  readonly column?: number;
}

export type HostToWorkerMessage =
  | WorkerExportRequest
  | HostResourceResponse;

export type WorkerToHostMessage =
  | WorkerResourceRequest
  | WorkerExportResponse
  | WorkerStateMessage;

export function serializeWorkerError(error: unknown): WorkerSerializedError {
  const record = error && typeof error === "object"
    ? error as Record<string, unknown>
    : undefined;
  const serialized: {
    name: string;
    message: string;
    stack?: string;
    code?: string;
    line?: number;
    column?: number;
  } = error instanceof Error
    ? {
      name: error.name,
      message: error.message,
      stack: error.stack
    }
    : {
      name: "Error",
      message: String(error)
    };
  if (typeof record?.code === "string" && record.code.trim()) {
    serialized.code = record.code;
  }
  if (
    typeof record?.line === "number" &&
    Number.isSafeInteger(record.line) &&
    record.line >= 0
  ) {
    serialized.line = record.line;
  }
  if(typeof record?.column==="number" && Number.isSafeInteger(record.column) && record.column>=0)
    serialized.column=record.column;
  return serialized;
}

export function deserializeWorkerError(
  value: WorkerSerializedError
): Error {
  const error = new Error(value.message) as Error & {
    code?: string;
    line?: number;
    column?: number;
  };
  error.name = value.name;
  if (value.code) {
    error.code = value.code;
  }
  if (
    typeof value.line === "number" &&
    Number.isSafeInteger(value.line) &&
    value.line >= 0
  ) {
    error.line = value.line;
  }
  if(typeof value.column==="number" && Number.isSafeInteger(value.column) && value.column>=0)
    error.column=value.column;
  if (value.stack) {
    error.stack = value.stack;
  }
  return error;
}
