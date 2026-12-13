import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import path from "node:path";
import { performance } from "node:perf_hooks";
import test from "node:test";
import { Worker } from "node:worker_threads";

import {
  ExportHost,
  PdfExportCancelledError,
  PdfExportTimeoutError,
  type PdfWorkerFactory
} from "../src/integration/export-host";
import { MarkdownExportError } from "../src/export";
import {
  deserializeWorkerError,
  serializeWorkerError,
  type WorkerExportResponse
} from "../src/typst/worker-protocol";
import {
  CancellationTokenSource,
  MockTextDocument,
  Uri,
  getReadRecords,
  resetExportMock,
  workspace
} from "./support/vscode-export-mock";

interface FakeWorker extends EventEmitter {
  readonly sent: unknown[];
  readonly terminateCount: number;
  postMessage(message: unknown): void;
  terminate(): Promise<number>;
}

class WorkerDouble extends EventEmitter implements FakeWorker {
  readonly sent: unknown[] = [];
  #terminateCount = 0;

  get terminateCount(): number {
    return this.#terminateCount;
  }

  postMessage(message: unknown): void {
    this.sent.push(message);
  }

  async terminate(): Promise<number> {
    this.#terminateCount += 1;
    return 0;
  }
}

function context(workspaceRoot = process.cwd()): never {
  return {
    extensionUri: Uri.file(workspaceRoot),
    subscriptions: []
  } as never;
}

test("ignores stale worker error, exit and resource responses after replacement", async () => {
  const document = resetExportMock("plain Markdown", { readDelayMs: 30 });
  const workers: WorkerDouble[] = [];
  const host = new ExportHost(context(), undefined, {
    workerFactory: (() => {
      const worker = new WorkerDouble();
      workers.push(worker);
      return worker;
    }) as unknown as PdfWorkerFactory,
    idleTimeoutMs: 60_000
  });

  const first = host.exportPdf(toVscodeDocument(document));
  const firstRejection = assert.rejects(
    first,
    /old worker failure/
  );
  await waitUntil(() => workers.length === 1 &&
    Boolean(workers[0]?.sent.some(isExportRequest)));
  const oldWorker = workers[0];
  assert.ok(oldWorker);
  oldWorker.emit("message", {
    type: "resource-request",
    id: 77,
    method: "compilePdf",
    source: "stale worker"
  });
  await waitUntil(() => getReadRecords().length > 0);
  oldWorker.emit("error", new Error("old worker failure"));
  await firstRejection;

  const second = host.exportPdf(toVscodeDocument(document));
  await waitUntil(() => workers.length === 2);
  const replacement = workers[1];
  assert.ok(replacement);

  oldWorker.emit("error", new Error("late stale worker error"));
  oldWorker.emit("message", exportSuccess(requestId(replacement)));
  oldWorker.emit("exit", 1);
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(
    replacement.sent.some(isResourceResponse),
    false,
    "an old asynchronous resource read must not answer the replacement worker"
  );
  assert.equal(replacement.terminateCount, 0);

  replacement.emit("message", exportSuccess(requestId(replacement)));
  const result = await second;
  assert.equal(new TextDecoder().decode(result.pdf), "pdf");
  await host.dispose();
});

test("forwards Markdown math macros to the worker request", async () => {
  const document = resetExportMock("Inline $\\RR$.\n");
  const workers: WorkerDouble[] = [];
  const host = new ExportHost(context(), undefined, {
    workerFactory: (() => {
      const worker = new WorkerDouble();
      workers.push(worker);
      return worker;
    }) as unknown as PdfWorkerFactory,
    idleTimeoutMs: 60_000
  });

  const pending = host.exportPdf(toVscodeDocument(document), {}, {
    mathMacros: {
      "\\RR": "\\mathbb{R}",
      "\\vect": "\\mathbf{#1}"
    }
  });
  await waitUntil(() => workers.length === 1 &&
    Boolean(workers[0]?.sent.some(isExportRequest)));
  const worker = workers[0];
  assert.ok(worker);
  const request = worker.sent.find(isExportRequest) as {
    readonly mathMacros?: unknown;
  } | undefined;
  assert.deepEqual(request?.mathMacros, {
    "\\RR": "\\mathbb{R}",
    "\\vect": "\\mathbf{#1}"
  });

  worker.emit("message", exportSuccess(requestId(worker)));
  await pending;
  await host.dispose();
});

test("real worker applies configured math macros", {
  timeout: 90_000
}, async () => {
  const workers: Worker[] = [];
  const document = resetExportMock("Inline $\\RR$.\n");
  const host = new ExportHost(context(), undefined, {
    idleTimeoutMs: 30_000,
    workerFactory: trackingFactory(workers)
  });
  const result = await host.exportPdf(toVscodeDocument(document), {}, {
    timeoutMs: 60_000,
    mathMacros: { "\\RR": "\\mathbb{R}" }
  });
  assert.equal(pdfMagic(result.pdf), "%PDF-");
  await host.dispose();
});

test("preserves structured export code and source line through a real worker", {
  timeout: 90_000
}, async () => {
  const serialized = serializeWorkerError(
    new MarkdownExportError("unsupported-markdown", "bad source", 3)
  );
  const restored = deserializeWorkerError(serialized);
  assert.equal(
    (restored as Error & { code?: string }).code,
    "unsupported-markdown"
  );
  assert.equal((restored as Error & { line?: number }).line, 3);

  const workers: Worker[] = [];
  const document = resetExportMock([
    "# Valid title",
    "",
    "<div>unsupported HTML</div>",
    ""
  ].join("\n"));
  const host = new ExportHost(context(), undefined, {
    idleTimeoutMs: 30_000,
    workerFactory: trackingFactory(workers)
  });
  await assert.rejects(
    host.exportPdf(toVscodeDocument(document), {}, { timeoutMs: 60_000 }),
    (error: unknown) => {
      assert.equal(
        (error as Error & { code?: string }).code,
        "unsupported-markdown"
      );
      assert.equal((error as Error & { line?: number }).line, 2);
      return true;
    }
  );
  await host.dispose();
  assert.equal(workers.length, 1);
});

test("real worker cancellation terminates sync work and allows retry", {
  timeout: 90_000
}, async () => {
  const workers: Worker[] = [];
  const document = resetExportMock(longMarkdown(45));
  const host = new ExportHost(context(), undefined, {
    idleTimeoutMs: 30_000,
    workerFactory: trackingFactory(workers)
  });
  const cancellation = new CancellationTokenSource();
  const pending = host.exportPdf(
    toVscodeDocument(document),
    {},
    {
      token: cancellation.token as never,
      timeoutMs: 60_000
    }
  );
  await waitUntil(() => getReadRecords().length > 0, 10_000);
  // Cancel on the first resource read. Fast compilers can finish during a fixed delay.
  const started = performance.now();
  cancellation.cancel();
  await assert.rejects(
    pending,
    (error: unknown) => error instanceof PdfExportCancelledError
  );
  assert.ok(
    performance.now() - started < 2_000,
    "cancellation should terminate the worker instead of waiting for the compiler"
  );

  const result = await host.exportPdf(
    toVscodeDocument(new MockTextDocument(document.uri, smallMarkdown())),
    {},
    { timeoutMs: 60_000 }
  );
  assert.equal(pdfMagic(result.pdf), "%PDF-");
  assert.ok(workers.length >= 2);
  await host.dispose();
});

test("real worker timeout is bounded and the next export retries with a new worker", {
  timeout: 90_000
}, async () => {
  const workers: Worker[] = [];
  const document = resetExportMock(longMarkdown(45));
  const host = new ExportHost(context(), undefined, {
    workerFactory: trackingFactory(workers),
    idleTimeoutMs: 30_000
  });
  const started = performance.now();
  await assert.rejects(
    host.exportPdf(toVscodeDocument(document), {}, { timeoutMs: 120 }),
    error => error instanceof PdfExportTimeoutError
  );
  assert.ok(performance.now() - started < 2_000);

  const retry = await host.exportPdf(
    toVscodeDocument(new MockTextDocument(document.uri, smallMarkdown())),
    {},
    { timeoutMs: 60_000 }
  );
  assert.equal(pdfMagic(retry.pdf), "%PDF-");
  assert.ok(workers.length >= 2);
  await host.dispose();
});

test("real idle worker is released and a later export starts a fresh worker", {
  timeout: 90_000
}, async () => {
  const workers: Worker[] = [];
  const exits: number[] = [];
  const host = new ExportHost(context(), undefined, {
    workerFactory: trackingFactory(workers, exits),
    idleTimeoutMs: 80
  });
  const document = toVscodeDocument(
    resetExportMock(smallMarkdown())
  );
  await host.exportPdf(document, {}, { timeoutMs: 60_000 });
  await waitUntil(() => exits.length > 0, 5_000);
  assert.equal(workers.length, 1);

  await host.exportPdf(document, {}, { timeoutMs: 60_000 });
  assert.equal(workers.length, 2);
  await host.dispose();
});

test("disposing a real host terminates an in-flight worker", {
  timeout: 90_000
}, async () => {
  const workers: Worker[] = [];
  const exits: number[] = [];
  const document = resetExportMock(longMarkdown(45));
  const host = new ExportHost(context(), undefined, {
    idleTimeoutMs: 30_000,
    workerFactory: trackingFactory(workers, exits)
  });
  const pending = host.exportPdf(
    toVscodeDocument(document),
    {},
    { timeoutMs: 60_000 }
  );
  const rejection = assert.rejects(
    pending,
    /export host has been disposed/
  );
  await waitUntil(() => getReadRecords().length > 0, 10_000);
  await host.dispose();
  await rejection;
  await waitUntil(() => exits.length > 0, 5_000);
  assert.equal(workers.length, 1);
});

function toVscodeDocument(document: MockTextDocument): never {
  return document as never;
}

function trackingFactory(
  workers: Worker[],
  exits: number[] = []
): PdfWorkerFactory {
  return workerPath => {
    const worker = new Worker(workerPath);
    workers.push(worker);
    worker.once("exit", code => exits.push(code));
    return worker;
  };
}

function isExportRequest(value: unknown): boolean {
  return Boolean(value) &&
    (value as { type?: unknown }).type === "export";
}

function isResourceResponse(value: unknown): boolean {
  return Boolean(value) &&
    (value as { type?: unknown }).type === "resource-response";
}

function requestId(worker: FakeWorker): number {
  const request = worker.sent.find(isExportRequest) as { id?: unknown } | undefined;
  if (!request || typeof request.id !== "number") {
    throw new Error("Expected a numeric worker export request id.");
  }
  return request.id;
}

function exportSuccess(id: number): WorkerExportResponse {
  return {
    type: "export-result",
    id,
    ok: true,
    result: {
      typstSource: "",
      assets: [],
      paper: {} as never,
      sourceHash: "",
      pdf: new TextEncoder().encode("pdf")
    }
  };
}

function pdfMagic(pdf: Uint8Array): string {
  return new TextDecoder("ascii").decode(pdf.subarray(0, 5));
}

function smallMarkdown(): string {
  return [
    "# Worker retry",
    "",
    "中文正文 and English.",
    "",
    "$$",
    String.raw`\frac{1}{2}`,
    "$$",
    ""
  ].join("\n");
}

function longMarkdown(sections: number): string {
  return [
    "# Long PDF",
    "",
    ...Array.from({ length: sections }, (_, index) => [
      `## Section ${index}`,
      "",
      "A long paragraph with English and 中文.",
      "",
      "| Key | Value |",
      "| --- | ---: |",
      `| row | ${index} |`,
      "",
      String.raw`$$ \frac{${index + 1}}{${index + 2}} $$`,
      ""
    ]).flat()
  ].join("\n");
}

async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 5_000
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (!predicate()) {
    if (performance.now() >= deadline) {
      throw new Error("Timed out waiting for test condition.");
    }
    await delay(10);
  }
}

async function delay(milliseconds: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, milliseconds));
}

test("combined PDF isolates chapter metadata, footnotes, equation anchors and image bases", async () => {
  const chapter = (title: string, image: string) => [
    "---", "hidden: OMIT_ME", "---", "# " + title, "", "See [(1)](#eq-1) and note[^same].",
    "", '<a id="eq-1"></a> **(1)**', "", "$$x+y$$", "", "![fixture](" + image + ")",
    "", "[^same]: " + title + "NOTE"
  ].join("\n");
  const first = resetExportMock(chapter("First", "../../assets/typst/sample.png"));
  const second = new MockTextDocument(Uri.file(path.resolve("assets/typst/two.md")), chapter("Second", "sample.svg"));
  workspace.textDocuments.push(second);
  const host = new ExportHost(context(), undefined, { idleTimeoutMs: 60_000 });
  try {
    const options = { chapters: [toVscodeDocument(second)] };
    const result = await host.exportPdf(toVscodeDocument(first), {}, options);
    assert.equal(pdfMagic(result.pdf), "%PDF-");
    assert.match(result.typstSource, /FirstNOTE[\s\S]*#pagebreak\(weak: true\)[\s\S]*SecondNOTE/);
    assert.doesNotMatch(result.typstSource, /OMIT_ME/);
    assert.ok(result.typstSource.includes("#link(<chapter-1-eq-1>)"));
    assert.ok(result.typstSource.includes("#link(<chapter-2-eq-1>)"));
    assert.ok(result.assets.some(item => item.source === "sample.svg"));
    assert.ok(result.assets.some(item => item.source.endsWith("sample.png")));
    const slim = await host.exportPdf(toVscodeDocument(first), {}, { ...options, pdfOnly: true });
    assert.equal(pdfMagic(slim.pdf), "%PDF-");
    assert.equal(slim.typstSource, "");
    assert.deepEqual(slim.assets, []);
    assert.equal(slim.sourceHash, result.sourceHash);
    const stale = host.exportPdf(toVscodeDocument(first), {}, options);
    workspace.textDocuments.pop();
    await assert.rejects(stale, /changed during export/);
  } finally {
    await host.dispose();
  }
});

test("local exports reject aliased destinations and images escaping the chapter root", async t => {
  const { mkdtemp, mkdir, writeFile, link, symlink, rm, realpath } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { checkExportTarget, boundedFile } = await import("../src/document/local-files");
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), "one-md-")));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const root = path.join(folder, "docs");
  await mkdir(root);
  const source = path.join(folder, "original.md");
  await writeFile(source, "original");
  await assert.rejects(checkExportTarget(source, "pdf"), /separate/);
  const pdf = path.join(root, "book.PDF");
  await checkExportTarget(pdf, "pdf");
  await link(source, pdf);
  await assert.rejects(checkExportTarget(pdf, "pdf"), /hard links/);
  const alias = path.join(root, "images");
  await symlink(folder, alias, "junction");
  await assert.rejects(boundedFile(root, path.join(alias, "original.md"), 512), /outside/);
  const html = path.join(root, "file.htm");
  await checkExportTarget(html, "html");
  await link(source, html);
  await assert.rejects(checkExportTarget(html, "html"), /hard links/);
});

test("missing PDF compiler reaches export and preview callers with an actionable code", async () => {
  const document = resetExportMock("Unsaved text");
  const host = new ExportHost(context());
  const original = process.env.PATH;
  try {
    process.env.PATH = "";
    const source=await host.exportPdf(toVscodeDocument(document),{},{sourceOnly:true});
    assert.ok(source.typstSource.includes("Unsaved text"));
    assert.equal(source.pdf.length,0);
    await assert.rejects(host.exportPdf(toVscodeDocument(document), {}, { pdfOnly: true }),
      { code: "pdf-compiler-missing", message: /Tinymist.*Typst CLI/ });
  } finally {
    if (original === undefined) delete process.env.PATH;
    else process.env.PATH = original;
    await host.dispose();
  }
});

test("a continuous queue rolls over workers without losing the next export", {timeout:30000},async()=>{
  const workers:Worker[]=[],exits:number[]=[];
  const host=new ExportHost(context(),undefined,{workerFactory:trackingFactory(workers,exits),idleTimeoutMs:60000});
  const document=toVscodeDocument(resetExportMock("# Rolling exports"));
  try{
    const results=await Promise.all(Array.from({length:70},()=>host.exportPdf(document,{},{sourceOnly:true})));
    assert.ok(results.every(r=>r.typstSource.includes("Rolling exports")));
    await waitUntil(()=>exits.length>0,5000);
    assert.ok(workers.length>=2&&workers.length<10);
  }finally{await host.dispose();}
});
