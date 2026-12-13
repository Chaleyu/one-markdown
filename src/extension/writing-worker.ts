import { Worker } from "node:worker_threads";
import path from "node:path";
import * as vscode from "vscode";
import type { TocOptions } from "../document/toc";
import type { reviewBeforeExport, writingSnapshot } from "../document/writing-tools";

import type { lookupSection, renameHeading } from "../document/sections";

let idle: Worker | undefined;
let expiry: NodeJS.Timeout | undefined;
export function disposeAnalysis() {
  clearTimeout(expiry);
  if (idle) void idle.terminate();
  idle = undefined;
}

type Result = {
  publication:ReturnType<typeof import("../document/technical").publicationIssues>;
  batch:ReturnType<typeof import("../document/catalog").catalogEntry>[];
  catalog: ReturnType<typeof import("../document/catalog").catalogEntry>;
  lookup: ReturnType<typeof lookupSection>;
  rename: ReturnType<typeof renameHeading>;
  review: ReturnType<typeof reviewBeforeExport>;
  summary: ReturnType<typeof writingSnapshot>;
};

export async function analyze<T extends keyof Result>(action: T, source: string,
  token: vscode.CancellationToken, options?: {texts:string[]}|{zh:boolean;prior?:string[]}|TocOptions | {line: number; name?: string; file?: string}): Promise<Result[T]> {
  if (token.isCancellationRequested) throw new vscode.CancellationError();
  clearTimeout(expiry);
  const worker = idle ?? new Worker(path.join(__dirname, "writing-worker.cjs"), {
    resourceLimits: { maxOldGenerationSizeMb: 256 }
  });
  idle = undefined;
  let reusable = false;
  const discard = () => { if (idle === worker) idle = undefined; };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancellation: vscode.Disposable | undefined;
  try {
    return await new Promise<Result[T]>((resolve, reject) => {
      worker.once("message", result => {
        reusable = true;
        resolve(result);
      });
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error("Writing worker exited: " + code)));
      cancellation = token.onCancellationRequested(() => reject(new vscode.CancellationError()));
      worker.postMessage({action, source, options});
      timer = setTimeout(() => reject(new Error(vscode.l10n.t("Writing analysis timed out."))), 30000);
    });
  } finally {
    clearTimeout(timer);
    cancellation?.dispose();
    worker.removeAllListeners("message");
    worker.removeAllListeners("exit");
    worker.removeAllListeners("error");
    worker.once("error", discard);
    worker.once("exit", discard);
    if (!reusable || idle) await worker.terminate();
    else {
      idle = worker;
      expiry = setTimeout(() => {
        discard();
        void worker.terminate();
      }, 15000);
      expiry.unref();
    }
  }
}
