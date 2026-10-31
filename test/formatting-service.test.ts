import assert from "node:assert/strict";
import test from "node:test";

import {
  CancellationError,
  MockTextDocument,
  TextEdit,
  trackDocument
} from "./support/vscode-formatting-mock";
import {
  createMarkdownFormattingService
} from "../src/extension/formatting-service";

test("provides a full-document formatter edit", async () => {
  const document = new MockTextDocument(
    "# Title\n\n\n-   one\n-   two\n"
  );
  const service = createMarkdownFormattingService();
  const edits = await service.provideDocumentFormattingEdits(
    document as never,
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );

  assert.equal(edits.length, 1);
  assert.ok(edits[0] instanceof TextEdit);
  assert.equal(edits[0]?.newText, "# Title\n\n- one\n- two\n");
});

test("honors cancellation before and during formatting", async () => {
  const document = new MockTextDocument("# Title\n");
  const service = createMarkdownFormattingService();
  await assert.rejects(
    service.provideDocumentFormattingEdits(
      document as never,
      { tabSize: 2, insertSpaces: true },
      { isCancellationRequested: true } as never
    ),
    error => error instanceof CancellationError
  );

  const token = { isCancellationRequested: false };
  queueMicrotask(() => {
    token.isCancellationRequested = true;
  });
  await assert.rejects(
    service.provideDocumentFormattingEdits(
      document as never,
      { tabSize: 2, insertSpaces: true },
      token as never
    ),
    error => error instanceof CancellationError
  );
});

test("drops provider edits when the document version changes", async () => {
  const document = new MockTextDocument("# Title\n\n\n");
  const service = createMarkdownFormattingService();
  queueMicrotask(() => {
    document.changeForTest("# User edit\n");
  });

  const edits = await service.provideDocumentFormattingEdits(
    document as never,
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );

  assert.deepEqual(edits, []);
  assert.equal(document.getText(), "# User edit\n");
});

test("explicit Format Document applies a version-guarded workspace edit", async () => {
  const document = new MockTextDocument("# Title\n\n\n-   one\n");
  trackDocument(document);
  const service = createMarkdownFormattingService();

  const applied = await service.formatDocument(document as never);

  assert.equal(applied, true);
  assert.equal(document.getText(), "# Title\n\n- one\n");
});
