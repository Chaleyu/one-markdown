import { Worker } from "node:worker_threads";
import path from "node:path";
import * as vscode from "vscode";
import type { TocOptions } from "../document/toc";
import type { reviewBeforeExport, writingSummary } from "../document/writing-tools";
import type { lookupSection, renameHeading } from "../document/sections";
import { CatalogCache } from "../document/catalog-cache";

type Result = {
  publication: ReturnType<typeof import("../document/technical").publicationIssues>;
  batch: ReturnType<typeof import("../document/catalog").catalogEntry>[];
  lookup: ReturnType<typeof lookupSection>;
  rename: ReturnType<typeof renameHeading>;
  review: ReturnType<typeof reviewBeforeExport>;
  summary: ReturnType<typeof writingSummary>;
};

class WorkerPool {
  private readonly idle = new Set<Worker>();
  private readonly active = new Set<() => void>();
  private expiry?: NodeJS.Timeout;

  constructor(private readonly file: string, private readonly memory: number, private readonly capacity: number) {}

  async run<T>(message: unknown, token: vscode.CancellationToken, timeout: () => string): Promise<T> {
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    const worker = this.idle.values().next().value ?? new Worker(path.join(__dirname, this.file), {
      resourceLimits: { maxOldGenerationSizeMb: this.memory }
    });
    this.idle.delete(worker);
    worker.ref();
    let timer: NodeJS.Timeout | undefined;
    let cancellation: vscode.Disposable | undefined;
    let cancel!: () => void;
    let reuse = false;
    try {
      const result = await new Promise<T>((resolve, reject) => {
        worker.once("message", resolve);
        worker.once("error", reject);
        worker.once("exit", code => reject(new Error(this.file + " exited: " + code)));
        cancel = () => reject(new vscode.CancellationError());
        this.active.add(cancel);
        cancellation = token.onCancellationRequested(cancel);
        timer = setTimeout(() => reject(new Error(timeout())), 30000);
        worker.postMessage(message);
      });
      // Disposal can race with an already delivered message before this continuation.
      if (!this.active.has(cancel) || token.isCancellationRequested) throw new vscode.CancellationError();
      reuse = true;
      return result;
    } finally {
      clearTimeout(timer);
      cancellation?.dispose();
      for (const event of ["message", "error", "exit"]) worker.removeAllListeners(event);
      this.active.delete(cancel);
      if (reuse && this.idle.size < this.capacity) {
        const forget = () => this.idle.delete(worker);
        worker.once("error", forget);
        worker.once("exit", forget);
        this.idle.add(worker);
        worker.unref();
        clearTimeout(this.expiry);
        this.expiry = setTimeout(() => this.releaseIdle(), 15000);
        this.expiry.unref();
      } else {
        await worker.terminate();
      }
    }
  }

  private releaseIdle() {
    for (const worker of this.idle) void worker.terminate();
    this.idle.clear();
  }

  dispose() {
    clearTimeout(this.expiry);
    this.releaseIdle();
    for (const cancel of this.active) cancel();
    this.active.clear();
  }
}

const writing = new WorkerPool("writing-worker.cjs", 256, 1);
const metadata = new WorkerPool("stat-worker.cjs", 32, 4);
let busy = false;

export function analyze<T extends keyof Result>(
  action: T, source: string, token: vscode.CancellationToken,
  options?: { texts: string[] } | { zh: boolean; prior?: string[] } | TocOptions | { line: number; name?: string; file?: string }
): Promise<Result[T]> {
  return writing.run<Result[T]>({ action, source, options }, token, () => vscode.l10n.t("Writing analysis timed out."));
}

export async function readStamps(root: string, files: string[], token: vscode.CancellationToken) {
  if (files.length < 2048 || busy) return;
  if (token.isCancellationRequested) throw new vscode.CancellationError();
  busy = true;
  try {
    const width = Math.ceil(files.length / 4);
    const chunks = await Promise.allSettled([0, 1, 2, 3].map(i => metadata.run<string[]>(
      { root, files: files.slice(i * width, (i + 1) * width) }, token, () => "Index metadata timed out"
    )));
    return chunks.flatMap(chunk => {
      if (chunk.status === "rejected") throw chunk.reason;
      return chunk.value;
    });
  } finally {
    busy = false;
  }
}

let catalog: CatalogCache | undefined;
let expiry: NodeJS.Timeout | undefined;
export function workspaceCatalog() {
  clearTimeout(expiry);
  expiry = setTimeout(() => { catalog = undefined; }, 60000);
  expiry.unref();
  return catalog ??= new CatalogCache();
}

export function disposeAnalysis() {
  clearTimeout(expiry);
  catalog = undefined;
  writing.dispose();
  metadata.dispose();
}
