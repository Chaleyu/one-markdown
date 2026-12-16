import { realpath } from "node:fs/promises";
import { boundedFile } from "../document/local-files";
import { Worker } from "node:worker_threads";
import * as vscode from "vscode";

import { DEFAULT_EXPORT_PAPER } from "../export/paper";
import type { MathMacroConfig } from "../export/math-macros";
import {
  ExportDocumentChangedError,
  type ExportImageRequest,
  type ExportImageResource,
  type ExportPaperTheme,
  type PdfExportResult
} from "../export/types";
import { createTypstRuntime, type TypstRuntime, type TypstInitializationState } from "../typst";
import { compilerInfo, type Backend } from "../typst/compiler";
import {
  deserializeWorkerError,
  serializeWorkerError,
  type HostToWorkerMessage,
  type WorkerExportRequest,
  type WorkerExportResponse,
  type WorkerResourceRequest,
  type WorkerStateMessage,
  type WorkerToHostMessage
} from "../typst/worker-protocol";

export const PDF_EXPORT_DEFAULT_TIMEOUT_MS = 120_000;
export const PDF_WORKER_DEFAULT_IDLE_MS = 30_000;

export type PdfWorkerFactory = (workerPath: string) => Worker;

export interface ExportHostRuntimeOptions {
  readonly workerFactory?: PdfWorkerFactory;
  readonly timeoutMs?: number;
  readonly idleTimeoutMs?: number;
}

export interface PdfExportRunOptions {
  readonly chapters?: readonly vscode.TextDocument[];
  /** File-writing commands need only the PDF, not a second copy of every asset. */
  readonly sourceOnly?: boolean;
  readonly pdfOnly?: boolean;
  readonly token?: vscode.CancellationToken;
  readonly timeoutMs?: number;
  /** Definitions copied from VS Code's `markdown.math.macros` setting. */
  readonly mathMacros?: MathMacroConfig;
}

export class PdfExportCancelledError extends Error {
  readonly code = "pdf-export-cancelled";

  constructor() {
    super("The PDF export was cancelled.");
    this.name = "PdfExportCancelledError";
  }
}

export class PdfExportTimeoutError extends Error {
  readonly code = "pdf-export-timeout";
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`The PDF export exceeded its ${timeoutMs.toLocaleString()} ms time limit.`);
    this.name = "PdfExportTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

interface PendingExport {
  readonly worker: Worker;
  readonly resolve: (result: PdfExportResult) => void;
  readonly reject: (error: Error) => void;
  readonly cleanup: () => void;
}

export class ExportHost {
  readonly #context: vscode.ExtensionContext;
  readonly #onTypstState?: (state: TypstInitializationState) => void;
  readonly #workerFactory: PdfWorkerFactory;
  readonly #timeoutMs: number;
  readonly #idleTimeoutMs: number;
  readonly #pendingExports = new Map<number, PendingExport>();
  #worker: Worker | undefined;
  #completedJobs = 0;
  #compiler?: TypstRuntime;
  #nextExportId = 1;
  #idleTimer: ReturnType<typeof setTimeout> | undefined;
  #queue: Promise<void> = Promise.resolve();
  #disposed = false;

  constructor(
    context: vscode.ExtensionContext,
    onTypstState?: (state: TypstInitializationState) => void,
    options: ExportHostRuntimeOptions = {}
  ) {
    this.#context = context;
    this.#onTypstState = onTypstState;
    this.#workerFactory = options.workerFactory ??
      (workerPath => new Worker(workerPath,{resourceLimits:{maxOldGenerationSizeMb:512}}));
    this.#timeoutMs = validTimeout(
      options.timeoutMs,
      PDF_EXPORT_DEFAULT_TIMEOUT_MS,
      "export timeout"
    );
    this.#idleTimeoutMs = validTimeout(
      options.idleTimeoutMs,
      PDF_WORKER_DEFAULT_IDLE_MS,
      "worker idle timeout"
    );
  }

  async exportPdf(
    document: vscode.TextDocument,
    paperOverrides: Partial<ExportPaperTheme> = {},
    options: PdfExportRunOptions = {}
  ): Promise<PdfExportResult> {
    this.#assertActive();
    if (options.token?.isCancellationRequested) {
      throw new PdfExportCancelledError();
    }
    const chapters = options.chapters?.map(chapter => ({
      markdown: chapter.getText(),
      documentUri: chapter.uri.toString(),
      documentVersion: chapter.version
    }));
    const request: Omit<WorkerExportRequest, "type" | "id"> = {
      source: {
        markdown: document.getText(),
        documentUri: document.uri.toString(),
        documentVersion: document.version
      },
      ...(chapters?.length ? { chapters } : {}),
      ...(options.sourceOnly ? {sourceOnly:true} : options.pdfOnly ? { pdfOnly: true } : {}),
      paper: {
        ...DEFAULT_EXPORT_PAPER,
        ...paperOverrides
      },
      ...(options.mathMacros === undefined
        ? {}
        : { mathMacros: options.mathMacros })
    };
    const version = document.version;
    const documentUri = document.uri;
    const timeoutMs = validTimeout(
      options.timeoutMs,
      this.#timeoutMs,
      "export timeout"
    );
    const run = this.#queue.then(async () => {
      this.#assertActive();
      if (options.token?.isCancellationRequested) {
        throw new PdfExportCancelledError();
      }
      const worker = this.#getWorker();
      const result = await this.#requestWorkerExport(
        worker,
        request,
        timeoutMs,
        options.token
      );
      if (this.#currentVersion(documentUri) !== version ||
          chapters?.some(chapter => this.#currentVersion(vscode.Uri.parse(chapter.documentUri)) !== chapter.documentVersion)) {
        this.#armIdleRelease(worker);
        throw new ExportDocumentChangedError();
      }
      this.#armIdleRelease(worker);
      return result;
    });
    this.#queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async dispose(): Promise<void> {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    this.#clearIdleRelease();
    const error = new Error("The one-markdown export host has been disposed.");
    for (const pending of this.#pendingExports.values()) {
      pending.cleanup();
      pending.reject(error);
    }
    this.#pendingExports.clear();
    const worker = this.#worker;
    this.#worker = undefined;
    await Promise.all([worker?.terminate(), this.#compiler?.dispose()]);
    this.#onTypstState?.("disposed");
  }

  #requestWorkerExport(
    worker: Worker,
    request: Omit<WorkerExportRequest, "type" | "id">,
    timeoutMs: number,
    token: vscode.CancellationToken | undefined
  ): Promise<PdfExportResult> {
    this.#assertActive();
    if (this.#worker !== worker) {
      return Promise.reject(new Error(
        "The PDF worker changed before the export could start."
      ));
    }
    this.#clearIdleRelease();
    const id = this.#nextExportId;
    this.#nextExportId += 1;
    return new Promise<PdfExportResult>((resolve, reject) => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      let cancellation: vscode.Disposable | undefined;
      const pending: PendingExport = {
        worker,
        resolve,
        reject,
        cleanup: () => {
          if (timeout) {
            clearTimeout(timeout);
          }
          cancellation?.dispose();
        }
      };
      this.#pendingExports.set(id, pending);
      if (token) {
        cancellation = token.onCancellationRequested(() => {
          this.#failWorker(worker, new PdfExportCancelledError());
        });
        if (token.isCancellationRequested) {
          this.#failWorker(worker, new PdfExportCancelledError());
          return;
        }
      }
      timeout = setTimeout(() => {
        this.#failWorker(worker, new PdfExportTimeoutError(timeoutMs));
      }, timeoutMs);
      try {
        worker.postMessage({
          type: "export",
          id,
          ...request
        } satisfies HostToWorkerMessage);
      } catch (error) {
        this.#failWorker(
          worker,
          error instanceof Error ? error : new Error(String(error))
        );
      }
    });
  }

  #getWorker(): Worker {
    if (this.#worker) {
      return this.#worker;
    }
    this.#clearIdleRelease();
    this.#onTypstState?.("loading");
    const workerPath = vscode.Uri.joinPath(
      this.#context.extensionUri,
      "out",
      "export-worker.cjs"
    ).fsPath;
    const worker = this.#workerFactory(workerPath);
    this.#worker = worker;
    this.#completedJobs = 0;
    worker.on("message", (message: WorkerToHostMessage) => {
      void this.#handleWorkerMessage(worker, message);
    });
    worker.on("error", error => {
      this.#failWorker(worker, error);
    });
    worker.on("exit", code => {
      if (this.#worker === worker && !this.#disposed) {
        this.#failWorker(worker, new Error(
          `The one-markdown PDF worker exited with code ${code}.`
        ));
      }
    });
    return worker;
  }

  async #handleWorkerMessage(
    worker: Worker,
    message: WorkerToHostMessage
  ): Promise<void> {
    if (this.#worker !== worker) {
      return;
    }
    if (message.type === "state") {
      this.#handleWorkerState(worker, message);
      return;
    }
    if (message.type === "resource-request") {
      await this.#handleResourceRequest(worker, message);
      return;
    }
    this.#handleExportResult(worker, message);
  }

  #handleWorkerState(
    worker: Worker,
    message: WorkerStateMessage
  ): void {
    if (this.#worker === worker) {
      this.#onTypstState?.(message.state);
    }
  }

  async #handleResourceRequest(
    worker: Worker,
    message: WorkerResourceRequest
  ): Promise<void> {
    try {
      if (message.method === "compilePdf") {
        if (vscode.workspace.isTrusted === false) {
          throw new Error("PDF compilation requires a trusted workspace.");
        }
        const extension = vscode.extensions?.getExtension("myriad-dreamin.tinymist");
        const mode=vscode.workspace.getConfiguration?.("mde.export")?.get<Backend>("compiler","auto")??"auto";
        const {file:compiler}=await compilerInfo(extension?.extensionPath,mode);
        if (this.#worker !== worker) return;
        // Own the process here so retiring a worker also cancels its child and cleans up.
        const runtime = this.#compiler = createTypstRuntime({
          compiler,
          readAsset: async file => vscode.workspace.fs.readFile(
            vscode.Uri.joinPath(this.#context.extensionUri, file)
          ),
          onStateChange: state => {
            if (this.#worker === worker && state !== "disposed") this.#onTypstState?.(state);
          }
        });
        try {
          const result = await runtime.compilePdf(message.source, message.options);
          if (this.#worker !== worker) return;
          if(result.diagnostics?.length)void vscode.window?.showWarningMessage?.([...new Set(result.diagnostics)].join("\n"));
          const data = new Uint8Array(result.data);
          this.#postToWorker(worker, {
            type: "resource-response", id: message.id, ok: true, data
          }, data.buffer);
        } finally {
          if (this.#compiler === runtime) this.#compiler = undefined;
          await runtime.dispose();
        }
        return;
      }
      const image = await this.#readImage(
        vscode.Uri.parse(message.request.documentUri),
        message.request
      );
      if (this.#worker !== worker) {
        return;
      }
      const data = new Uint8Array(image.data);
      this.#postToWorker(worker, {
        type: "resource-response",
        id: message.id,
        ok: true,
        data,
        mediaType: image.mediaType,
        displayName: image.displayName
      }, data.buffer);
    } catch (error) {
      if (this.#worker === worker) {
        this.#postToWorker(worker, {
          type: "resource-response",
          id: message.id,
          ok: false,
          error: serializeWorkerError(error)
        });
      }
    }
  }

  #handleExportResult(
    worker: Worker,
    message: WorkerExportResponse
  ): void {
    if (this.#worker !== worker) {
      return;
    }
    const pending = this.#pendingExports.get(message.id);
    if (!pending || pending.worker !== worker) {
      return;
    }
    this.#pendingExports.delete(message.id);
    pending.cleanup();
    if (!message.ok) {
      const error = deserializeWorkerError(message.error);
      pending.reject(error);
      this.#retireWorker(worker, error);
      return;
    }
    pending.resolve(message.result);
  }

  #postToWorker(
    worker: Worker,
    message: HostToWorkerMessage,
    transfer?: ArrayBuffer
  ): void {
    if (this.#worker !== worker) {
      return;
    }
    try {
      worker.postMessage(
        message,
        transfer ? [transfer] : []
      );
    } catch (error) {
      this.#failWorker(
        worker,
        error instanceof Error ? error : new Error(String(error))
      );
    }
  }

  #failWorker(worker: Worker, error: Error): void {
    if (this.#retireWorker(worker, error)) {
      this.#onTypstState?.("failed");
    }
  }

  #retireWorker(worker: Worker, error?: Error): boolean {
    if (this.#worker !== worker) {
      return false;
    }
    this.#clearIdleRelease();
    this.#worker = undefined;
    void this.#compiler?.dispose();
    this.#compiler = undefined;
    for (const [id, pending] of this.#pendingExports) {
      if (pending.worker !== worker) {
        continue;
      }
      this.#pendingExports.delete(id);
      pending.cleanup();
      pending.reject(error ?? new Error("The PDF worker was retired."));
    }
    void worker.terminate();
    return true;
  }

  #armIdleRelease(worker: Worker): void {
    this.#clearIdleRelease();
    // Continuous preview/export never reaches the idle timeout. Bound the
    // lifetime of renderer state, only between serialized jobs.
    if (++this.#completedJobs >= 64 && this.#pendingExports.size === 0) {
      if (this.#retireWorker(worker)) this.#onTypstState?.("idle");
      return;
    }
    this.#idleTimer = setTimeout(() => {
      this.#idleTimer = undefined;
      if (
        this.#worker === worker &&
        this.#pendingExports.size === 0 &&
        !this.#disposed
      ) {
        this.#worker = undefined;
        void worker.terminate();
        this.#onTypstState?.("idle");
      }
    }, this.#idleTimeoutMs);
    this.#idleTimer.unref?.();
  }

  #clearIdleRelease(): void {
    if (this.#idleTimer) {
      clearTimeout(this.#idleTimer);
      this.#idleTimer = undefined;
    }
  }

  #currentVersion(uri: vscode.Uri): number | undefined {
    return vscode.workspace.textDocuments.find(candidate =>
      candidate.uri.toString() === uri.toString()
    )?.version;
  }

  async #readImage(
    documentUri: vscode.Uri,
    request: ExportImageRequest
  ): Promise<ExportImageResource> {
    const target = decodeTarget(request.target);
    if (
      !target ||
      target.startsWith("/") ||
      target.startsWith("\\") ||
      /^[a-z][a-z0-9+.-]*:/i.test(target) ||
      target.startsWith("//")
    ) {
      if (target.startsWith("data:image/")) {
        return decodeDataImage(target);
      }
      throw new Error(
        "Only relative local image paths are supported in PDF export."
      );
    }

    const documentDirectory = vscode.Uri.joinPath(documentUri, "..");
    const imageUri = vscode.Uri.joinPath(documentDirectory, target)
      .with({ query: "", fragment: "" });
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(documentUri);
    const root = workspaceFolder?.uri ?? documentDirectory;
    if (!isWithin(imageUri, root)) {
      throw new Error("The image resolves outside the allowed document root.");
    }

    const data = imageUri.scheme === "file"
      ? await boundedFile(await realpath(root.fsPath), imageUri.fsPath, 20 * 1024 * 1024)
      : await vscode.workspace.fs.readFile(imageUri);
    return {
      data,
      mediaType: mediaTypeForPath(imageUri.path),
      displayName: target
    };
  }

  #assertActive(): void {
    if (this.#disposed) {
      throw new Error("The one-markdown export host has been disposed.");
    }
  }
}

function validTimeout(
  value: number | undefined,
  fallback: number,
  label: string
): number {
  const timeout = value ?? fallback;
  if (!Number.isSafeInteger(timeout) || timeout <= 0) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return timeout;
}

function decodeDataImage(target: string): ExportImageResource {
  const match = /^data:(image\/(?:png|jpeg|svg\+xml));base64,(.+)$/i.exec(target);
  if (!match?.[1] || !match[2]) {
    throw new Error("Only base64 PNG, JPEG, or SVG data images are supported.");
  }
  return {
    data: Buffer.from(match[2], "base64"),
    mediaType: match[1].toLowerCase(),
    displayName: "embedded image"
  };
}

function decodeTarget(value: string): string {
  try {
    return decodeURIComponent(value.split(/[?#]/, 1)[0] ?? value).trim();
  } catch {
    throw new Error("The image path is not valid URI encoding.");
  }
}

function isWithin(candidate: vscode.Uri, root: vscode.Uri): boolean {
  if (
    candidate.scheme !== root.scheme ||
    candidate.authority.toLowerCase() !== root.authority.toLowerCase()
  ) {
    return false;
  }
  const caseInsensitive = candidate.scheme === "file" && process.platform === "win32";
  const candidatePath = caseInsensitive
    ? candidate.path.toLowerCase()
    : candidate.path;
  const rootPath = caseInsensitive ? root.path.toLowerCase() : root.path;
  return candidatePath === rootPath || candidatePath.startsWith(
    rootPath.endsWith("/") ? rootPath : `${rootPath}/`
  );
}

function mediaTypeForPath(path: string): string {
  const extension = path.split(".").pop()?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "jpeg" || extension === "jpg") return "image/jpeg";
  if (extension === "svg") return "image/svg+xml";
  return "application/octet-stream";
}
