import assert from "node:assert/strict";
import test from "node:test";
import type * as vscode from "vscode";

import {
  PdfExportService,
  type PdfExportProgress
} from "../src/extension/pdf-export-service";

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

class CancellationSource {
  #cancelled = false;
  readonly listeners = new Set<() => void>();
  readonly token: vscode.CancellationToken;

  constructor() {
    const source = this;
    this.token = {
      get isCancellationRequested(): boolean {
        return source.#cancelled;
      },
      onCancellationRequested: (listener: (value: unknown) => void) => {
        const notify = () => listener(undefined);
        source.listeners.add(notify);
        return {
          dispose: () => {
            source.listeners.delete(notify);
          }
        };
      }
    };
  }

  cancel(): void {
    if (this.#cancelled) {
      return;
    }
    this.#cancelled = true;
    for (const listener of [...this.listeners]) {
      listener();
    }
    this.listeners.clear();
  }
}

interface TestUri {
  readonly value: string;
  toString(): string;
}

interface TestResult {
  readonly pdf: Uint8Array;
}

class PdfCommandHarness {
  readonly dialogs: Deferred<TestUri | undefined>[] = [];
  readonly hosts: Deferred<TestResult>[] = [];
  readonly writes: {
    readonly uri: TestUri;
    readonly data: Uint8Array;
  }[] = [];
  readonly tokens: CancellationSource[] = [];
  readonly messages: string[] = [];
  readonly failures: unknown[] = [];
  resolveDocumentCalls = 0;
  documentGate: Deferred<vscode.TextDocument | undefined> | undefined;
  readonly #document = {
    uri: uri("document"),
    languageId: "markdown",
    version: 1
  } as never;
  readonly service: PdfExportService;
  writeGate: Deferred<void> | undefined;
  notificationGate: Deferred<void> | undefined;

  constructor() {
    this.service = new PdfExportService({
      resolveDocument: () => {
        this.resolveDocumentCalls += 1;
        return this.documentGate?.promise ??
          Promise.resolve(this.document);
      },
      chooseDestination: () => {
        const dialog = deferred<TestUri | undefined>();
        this.dialogs.push(dialog);
        return dialog.promise as Promise<never>;
      },
      runWithProgress: task => {
        const source = new CancellationSource();
        this.tokens.push(source);
        return task({ report() {} }, source.token);
      },
      exportPdf: () => {
        const host = deferred<TestResult>();
        this.hosts.push(host);
        return host.promise as never;
      },
      writeFile: async (destination, data) => {
        this.writes.push({
          uri: destination as unknown as TestUri,
          data: Uint8Array.from(data)
        });
        await this.writeGate?.promise;
      },
      showInformationMessage: message => {
        this.messages.push(message);
        return (this.notificationGate?.promise ?? Promise.resolve()) as never;
      },
      showFailure: async (_document, error) => {
        this.failures.push(error);
      }
    });
  }

  get document(): never {
    return this.#document;
  }

  async start(argument?: unknown): Promise<void> {
    await this.service.run(argument);
  }

}

function uri(value: string): TestUri {
  return {
    value,
    toString: () => `file:///${value}`
  };
}

function result(bytes: readonly number[]): TestResult {
  return { pdf: Uint8Array.from(bytes) };
}

async function waitForLength<T>(
  items: readonly T[],
  length: number
): Promise<void> {
  await waitUntil(() => items.length === length);
}

async function waitUntil(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 1));
  }
  throw new Error("Expected condition was not reached");
}

async function completesPromptly(promise: Promise<void>): Promise<boolean> {
  return Promise.race([
    promise.then(() => true),
    new Promise<false>(resolve => setTimeout(() => resolve(false), 50))
  ]);
}

test("holds one lock across the save dialog and allows only one export", async () => {
  const harness = new PdfCommandHarness();
  const first = harness.start();
  await waitForLength(harness.dialogs, 1);

  await harness.start();
  assert.equal(harness.dialogs.length, 1);
  assert.deepEqual(harness.messages, [
    "one-markdown: a PDF export is already running."
  ]);

  const target = uri("target.pdf");
  harness.dialogs[0]?.resolve(target);
  await waitForLength(harness.hosts, 1);
  harness.hosts[0]?.resolve(result([1, 2, 3]));
  await first;

  assert.equal(harness.hosts.length, 1);
  assert.equal(harness.writes.length, 1);
  assert.equal(harness.writes[0]?.uri, target);
});

test("acquires the gate before document and target resolution", async () => {
  const harness = new PdfCommandHarness();
  harness.documentGate = deferred<vscode.TextDocument | undefined>();
  const first = harness.start("explicit argument");
  await waitUntil(() => harness.resolveDocumentCalls === 1);

  await harness.start("second argument");
  assert.equal(harness.resolveDocumentCalls, 1);
  assert.equal(harness.dialogs.length, 0);
  assert.deepEqual(harness.messages, [
    "one-markdown: a PDF export is already running."
  ]);

  harness.documentGate.resolve(harness.document);
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.resolve(undefined);
  await first;
});

test("cancellation after host completion skips the write and permits retry", async () => {
  const harness = new PdfCommandHarness();
  const first = harness.start();
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.resolve(uri("first.pdf"));
  await waitForLength(harness.hosts, 1);

  harness.hosts[0]?.resolve(result([9, 9, 9]));
  harness.tokens[0]?.cancel();
  await first;

  assert.equal(harness.writes.length, 0);
  assert.deepEqual(harness.messages, [
    "one-markdown: PDF export cancelled."
  ]);

  const retry = harness.start();
  await waitForLength(harness.dialogs, 2);
  harness.dialogs[1]?.resolve(uri("retry.pdf"));
  await waitForLength(harness.hosts, 2);
  harness.hosts[1]?.resolve(result([4, 5]));
  await retry;

  assert.equal(harness.writes.length, 1);
  assert.equal(harness.writes[0]?.uri.value, "retry.pdf");
  assert.equal(
    harness.messages.at(-1),
    "one-markdown: exported 1 KiB PDF."
  );
});

test("timeout is reported without a success notification or write", async () => {
  const harness = new PdfCommandHarness();
  const pending = harness.start();
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.resolve(uri("timeout.pdf"));
  await waitForLength(harness.hosts, 1);

  const timeout = Object.assign(new Error("PDF export timed out."), {
    code: "pdf-export-timeout"
  });
  harness.hosts[0]?.reject(timeout);
  await pending;

  assert.equal(harness.writes.length, 0);
  assert.deepEqual(harness.failures, [timeout]);
  assert.equal(
    harness.messages.some(message => message.includes("exported")),
    false
  );
});

test("keeps the lock through the disk write and releases it afterward", async () => {
  const harness = new PdfCommandHarness();
  harness.writeGate = deferred<void>();
  const first = harness.start();
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.resolve(uri("write.pdf"));
  await waitForLength(harness.hosts, 1);
  harness.hosts[0]?.resolve(result([7]));
  await waitForLength(harness.writes, 1);

  await harness.start();
  assert.equal(harness.dialogs.length, 1);

  harness.writeGate.resolve();
  await first;
  const retry = harness.start();
  await waitForLength(harness.dialogs, 2);
  harness.dialogs[1]?.resolve(undefined);
  await retry;
});

test("dialog errors release the lock for a later retry", async () => {
  const harness = new PdfCommandHarness();
  const first = harness.start();
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.reject(new Error("dialog failed"));
  await assert.rejects(first, /dialog failed/);

  const retry = harness.start();
  await waitForLength(harness.dialogs, 2);
  harness.dialogs[1]?.resolve(uri("after-error.pdf"));
  await waitForLength(harness.hosts, 1);
  harness.hosts[0]?.resolve(result([8]));
  await retry;

  assert.equal(harness.writes.length, 1);
  assert.equal(harness.writes[0]?.uri.value, "after-error.pdf");
});

test("busy notification does not keep the second command pending", async () => {
  const harness = new PdfCommandHarness();
  harness.notificationGate = deferred<void>();
  const first = harness.start();
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.resolve(uri("busy.pdf"));
  await waitForLength(harness.hosts, 1);

  const second = harness.start();
  assert.equal(await completesPromptly(second), true);
  assert.equal(
    harness.messages.at(-1),
    "one-markdown: a PDF export is already running."
  );

  harness.hosts[0]?.resolve(result([3]));
  assert.equal(await completesPromptly(first), true);
});

test("success notification does not delay lock release or retry", async () => {
  const harness = new PdfCommandHarness();
  harness.notificationGate = deferred<void>();
  const first = harness.start();
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.resolve(uri("success.pdf"));
  await waitForLength(harness.hosts, 1);
  harness.hosts[0]?.resolve(result([6]));

  assert.equal(await completesPromptly(first), true);
  assert.equal(
    harness.messages.at(-1),
    "one-markdown: exported 1 KiB PDF."
  );

  const retry = harness.start();
  assert.equal(
    await completesPromptly(waitForLength(harness.dialogs, 2)),
    true
  );
  assert.equal(harness.dialogs.length, 2);
  harness.dialogs[1]?.resolve(undefined);
  await retry;
});

test("cancel notification does not delay lock release or retry", async () => {
  const harness = new PdfCommandHarness();
  harness.notificationGate = deferred<void>();
  const first = harness.start();
  await waitForLength(harness.dialogs, 1);
  harness.dialogs[0]?.resolve(uri("cancel.pdf"));
  await waitForLength(harness.hosts, 1);
  harness.hosts[0]?.resolve(result([5]));
  harness.tokens[0]?.cancel();

  assert.equal(await completesPromptly(first), true);
  assert.equal(
    harness.messages.at(-1),
    "one-markdown: PDF export cancelled."
  );
  assert.equal(harness.writes.length, 0);

  const retry = harness.start();
  assert.equal(
    await completesPromptly(waitForLength(harness.dialogs, 2)),
    true
  );
  assert.equal(harness.dialogs.length, 2);
  harness.dialogs[1]?.resolve(undefined);
  await retry;
});
