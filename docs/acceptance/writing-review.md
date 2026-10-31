# Independent source-writing acceptance

Date: 2026-10-31. Host: Windows, VS Code 1.144.0. Candidate:
`one-markdown-0.0.0.vsix`, SHA-256
`a4b1e3e5090f209ec3701a9779d6189f8b9ce72549cbefe9061c082cf38fde16`.

The candidate was installed in a separate user-data and extensions directory.
A separate acceptance extension exercised public VS Code commands against
temporary Markdown documents. The extension host exited successfully and
reported 10 passed checks, zero failures:

- Bold command, atomic undo and redo.
- Multi-selection bold as a single undo operation.
- Ordered-list Enter preserving a starting number of five.
- Bullet-list Enter preserving an unrelated ordered list.
- Fenced-code content bypassing list continuation.
- Non-empty selection retaining normal Enter replacement behavior.
- Format Document providing edits and producing no further edits on repetition.
- Formatting preserving literal code inside a blockquote fence.
- Table of contents excluding front matter and including the body heading.
- Native Markdown link validation enabled by the extension's default setting.

The final check verifies configuration, not successful broken-link diagnostics.
These checks exercise the source editor through public APIs, not physical
keyboard input, IME, the native visual editor or clipboard/drop interactions.
They do not validate subsequent table-editing or footnote-navigation changes.

Local evidence is retained under
`.acceptance/parent-real-host-1793454120273/` (ignored by Git).
The first run exposed an acceptance-harness assertion error: VS Code can
return `undefined` when formatting needs no edits. The assertion was corrected
to accept either no result or an empty edit array; product code was unchanged.
