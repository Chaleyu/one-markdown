# Native Markdown Editor host review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.23` (local, not published).

## Environment

- VS Code **1.147.0**, macOS arm64.
- Isolated user-data/extensions directories; the image host suite was launched
  with `--extensionDevelopmentPath` and `--extensionTestsPath`.
- The native Markdown Editor was opened through
  `vscode.openWith(..., "vscode.markdown.editor")`.

## Observed

- Native Markdown Editor tab is active as `TabInputCustom` with view type
  `vscode.markdown.editor`.
- Native visual cursor is not available to the public API for image insertion:
  `CURSOR_UNAVAILABLE`, as expected.
- An explicit source range remains usable while the native editor is active.
- A same-URI split view reports two visible text editors and resolves the active
  source target (offset 14 in this fixture).
- File-picker insertion copied the image, inserted a relative Markdown
  reference, preserved the original bytes, incremented a colliding name, and
  retained the copied asset after undo/redo operations.
- Selection change during the picker produced no file or document write.
- Native Markdown extension active; native insert-image command available.
- System clipboard image data was not read; the public API does not expose it.

## Caveat

The suite recorded `undoRemovedReference: false` for this run; it does not
assert that flag. Redo restoration was true. This review therefore does **not**
claim native-editor image-reference undo as verified on 1.147; the historical
0.0.9 physical claim is not relabelled. Follow-up should make the undo assertion
deterministic and either fix or document the host/focus behavior.

## Evidence

- `.acceptance/image/latest-host-run.json`
- `.acceptance/image/host-runs/2026-11-19T15-56-40-068Z/result.json`
- `test/image-host-runner.mjs` now supports macOS and Windows CLI/executable
  discovery and short temporary profile paths.

## Boundaries

This is an extension-host test, not a physical cell/typing interaction. It does
not exercise native table cell editing, collapsible `<details>` or Preview
pixels. The undo caveat above remains open.
