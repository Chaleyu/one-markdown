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
  passed undo/redo assertions after explicitly focusing the source editor.
- Selection change during the picker produced no file or document write.
- Native Markdown extension active; native insert-image command available.
- System clipboard image data was not read; the public API does not expose it.

## Undo focus

An earlier run executed `undo` while the picker path had not re-focused the
source editor and recorded `undoRemovedReference: false`; the suite did not
assert it. Re-running after an explicit `showTextDocument` before `undo` made
the flag true, and it is now asserted together with redo. The observed
requirement is that undo targets the active source editor, not that the edit is
missing from the undo stack. This review claims native-editor image undo/redo as
verified on 1.147 with the source editor focused.

## Evidence

- `.acceptance/image/latest-host-run.json`
- `.acceptance/image/host-runs/2026-11-19T15-58-57-590Z/result.json`
- `test/image-host-runner.mjs` now supports macOS and Windows CLI/executable
  discovery and short temporary profile paths.

## Boundaries

This is an extension-host test, not a physical cell/typing interaction. It does
not exercise native table cell editing, collapsible `<details>` or Preview
pixels. The undo caveat above remains open.
