# Installed VS Code 1.147 host review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.18` (local, not published).

## Environment

- VS Code **1.147.0**, macOS arm64.
- Isolated user-data and extensions directories under
  `.acceptance/host-147b/`; workspace settings were an empty `{}`.
- The fixed VSIX was installed into the isolated extensions directory; the
  host was launched through the installed VS Code binary with
  `--extensionDevelopmentPath` and `--extensionTestsPath`.
- No global setting, workspace trust decision or Marketplace dependency was
  changed.

## Result

`result.json` reports:

- `success: true`, no failures, no missing commands (26 command IDs checked).
- Quick editing: bold, italic, strikethrough, code span, code block, heading
  up/down, link and task all passed.
- Source list editing: bullet continuation, task reset, indent and shift-tab
  passed.
- Table formatting/editing checks: alignment, continuous second-column
  alignment, undo restoration and row insertion passed.
- Footnote navigation checks: definition found, five references and
  declaration/reference navigation passed.
- `ready.json` records `vscodeVersion: "1.147.0"` and the extension-host PID.

The run also exposed a real host-only bug in 0.0.17: after a document shrank,
the list context resolver called `TextDocument.lineAt` with a stale active line
and logged `Illegal value for line`. 0.0.18 clamps the active line before lookup
in context resolution, the primary-selection check and indent-unit resolution.
The 0.0.18 rerun has **zero** `Illegal value for line` occurrences in
`host.log` and still reports `success: true`.

## Regression

`test/list-editing-host.test.ts` adds a stale-selection-line case. The list
mock now throws for an invalid `lineAt` line, matching the host instead of
quietly returning an empty line.

## Scope and limits

This is an installed extension-host test. It does not click the native Markdown
Editor, exercise 1.147 cell-by-cell table editing or collapsible `<details>`, or
perform physical Preview/theme/Format Selection checks. Those remain UI
acceptance items. The run used a local VS Code binary with `--no-sandbox` in an
isolated profile; it is not a Marketplace install or a fresh offline machine.

## Artifact

- `.acceptance/host-147b/result.json`
- `.acceptance/host-147b/ready.json`
- `.acceptance/host-147b/host.log`
- Package: `dist/one-markdown-0.0.18.vsix` (removed by the 0.0.19 single-package policy), 21,870,228 bytes, SHA-256
  `579dd78caf6f1a85bbc9e87b1450644884fcc6b5b2636a952605bc9874f54054`.

Reproduce by installing the VSIX into isolated user-data/extensions directories
and running `test/writing/vscode-suite.cjs` with `--extensionTestsPath`. Do not
reuse the user's normal VS Code profile.
