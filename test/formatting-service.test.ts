import assert from "node:assert/strict";
import test from "node:test";

import {
  CancellationError,
  MockTextDocument,
  Position,
  Range,
  TextEdit,
  trackDocument
} from "./support/vscode-formatting-mock";
import {
  createMarkdownFormattingService
} from "../src/extension/formatting-service";

function selection(
  startLine: number,
  startCharacter: number,
  endLine: number,
  endCharacter: number
): never {
  return new Range(
    new Position(startLine, startCharacter),
    new Position(endLine, endCharacter)
  ) as never;
}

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

test("formats only complete top-level blocks inside the range", async () => {
  const document = new MockTextDocument(
    "first\n\n\nsecond   text\n\nthird\n"
  );
  const service = createMarkdownFormattingService();
  const edits = await service.provideDocumentRangeFormattingEdits(
    document as never,
    selection(3, 0, 3, 13),
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );

  assert.equal(edits.length, 1);
  assert.equal(edits[0]?.newText, "second text\n");
  assert.equal(edits[0]?.range.start.line, 3);
  assert.equal(edits[0]?.range.end.line, 4);
});

test("does not format a block cut by the selection", async () => {
  const document = new MockTextDocument(
    "first\n\n\nsecond   text\n\nthird\n"
  );
  const service = createMarkdownFormattingService();
  const partial = await service.provideDocumentRangeFormattingEdits(
    document as never,
    selection(3, 0, 3, 5),
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );
  assert.deepEqual(partial, []);

  const nextLine = await service.provideDocumentRangeFormattingEdits(
    document as never,
    selection(2, 0, 3, 0),
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );
  assert.deepEqual(nextLine, []);
});

test("formats multiple complete blocks and preserves CRLF", async () => {
  const document = new MockTextDocument(
    "first   text\r\n\r\nsecond   text\r\n"
  );
  const service = createMarkdownFormattingService();
  const edits = await service.provideDocumentRangeFormattingEdits(
    document as never,
    selection(0, 0, 2, 13),
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );
  assert.equal(edits.length, 2);
  assert.deepEqual(
    edits.map(edit => edit.newText),
    ["first text\r\n", "second text\r\n"]
  );
  assert.deepEqual(
    edits.map(edit => [edit.range.start.line, edit.range.end.line]),
    [[0, 1], [2, 3]]
  );
});

test("range formatting honors cancellation and document changes", async () => {
  const document = new MockTextDocument("first   text\n");
  const service = createMarkdownFormattingService();
  await assert.rejects(
    service.provideDocumentRangeFormattingEdits(
      document as never,
      selection(0, 0, 0, 12),
      { tabSize: 2, insertSpaces: true },
      { isCancellationRequested: true } as never
    ),
    error => error instanceof CancellationError
  );

  const changed = new MockTextDocument("first   text\n");
  queueMicrotask(() => changed.changeForTest("user edit\n"));
  const edits = await service.provideDocumentRangeFormattingEdits(
    changed as never,
    selection(0, 0, 0, 12),
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );
  assert.deepEqual(edits, []);
});

test("range formatting skips raw HTML and details blocks", async () => {
  const document = new MockTextDocument(
    "<details>\n<summary>Keep</summary>\n\nBody\n\n</details>\n\n>   <div>literal</div>\n"
  );
  const service = createMarkdownFormattingService();
  const edits = await service.provideDocumentRangeFormattingEdits(
    document as never,
    selection(0, 0, 8, 0),
    { tabSize: 2, insertSpaces: true },
    { isCancellationRequested: false } as never
  );
  assert.deepEqual(edits, []);
});

test("range formatting protects display math while formatting adjacent prose", async () => {
  const document = new MockTextDocument(
    "before   text\n$$\nx   +   y\n\n-   z\n$$\nafter   text\n"
  );
  const edits = await createMarkdownFormattingService()
    .provideDocumentRangeFormattingEdits(
      document as never,
      selection(0, 0, 7, 0),
      { tabSize: 2, insertSpaces: true },
      { isCancellationRequested: false } as never
    );
  assert.deepEqual(
    edits.map(edit => [edit.range.start.line, edit.range.end.line, edit.newText]),
    [[0, 1, "before text\n"], [6, 7, "after text\n"]]
  );
});

test("range formatting skips single-line math and containers with display math", async () => {
  const document = new MockTextDocument(
    "$$x   +   y$$\n\n>   $$\n> x   +   y\n> $$\n\n-   $$a   +   b$$\n"
  );
  const edits = await createMarkdownFormattingService()
    .provideDocumentRangeFormattingEdits(
      document as never,
      selection(0, 0, 7, 0),
      { tabSize: 2, insertSpaces: true },
      { isCancellationRequested: false } as never
    );
  assert.deepEqual(edits, []);
});
