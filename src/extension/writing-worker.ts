import { Worker } from "node:worker_threads";
import path from "node:path";
import * as vscode from "vscode";
import type { TocOptions } from "../document/toc";
import type { reviewBeforeExport, writingSnapshot } from "../document/writing-tools";

type Result = {
  review: ReturnType<typeof reviewBeforeExport>;
  summary: ReturnType<typeof writingSnapshot>;
};

export async function analyze<T extends keyof Result>(action: T, source: string,
  token: vscode.CancellationToken, options?: TocOptions): Promise<Result[T]> {
  if (token.isCancellationRequested) throw new vscode.CancellationError();
  const worker = new Worker(path.join(__dirname, "writing-worker.cjs"), {
    workerData: { action, source, options }, resourceLimits: { maxOldGenerationSizeMb: 256 }
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancellation: vscode.Disposable | undefined;
  try {
    return await new Promise<Result[T]>((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error("Writing worker exited: " + code)));
      cancellation = token.onCancellationRequested(() => reject(new vscode.CancellationError()));
      timer = setTimeout(() => reject(new Error(vscode.l10n.t("Writing analysis timed out."))), 30000);
    });
  } finally {
    clearTimeout(timer);
    cancellation?.dispose();
    await worker.terminate();
  }
}
