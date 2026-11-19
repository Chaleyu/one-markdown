# Format-on-save probe review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.18` (local, not published).

## Why this probe exists

The historical status noted intermittent first-save formatter misses. Earlier
instrumentation showed no provider invocation during some save attempts while a
post-save format command succeeded. This review adds a reproducible isolated-host
probe and distinguishes a real miss from a clean-document no-op.

## Probe design

`test/writing/cold-save-suite.cjs` runs inside an isolated VS Code extension
host. It:

1. activates one-markdown;
2. sets workspace `editor.formatOnSave: true`, `editor.formatOnSaveMode: file`
   and `[markdown].editor.defaultFormatter: local-development.one-markdown`;
3. opens a Markdown file with an unformatted GFM table;
4. inserts a newline so the document is dirty;
5. saves once through `TextDocument.save()`;
6. verifies the table and trailing whitespace were formatted;
7. separately verifies explicit Format Document and the save command on a
   second dirty file.

The suite records `onWillSaveTextDocument` firing, the scoped settings, document
language, source/saved text, explicit-format result and command-save result.

## Result on VS Code 1.147.0

The current 0.0.18 VSIX passed in a fresh isolated profile:

- `languageId: markdown`
- scoped `formatOnSave: true`, `formatOnSaveMode: file`
- default formatter `local-development.one-markdown`
- `onWillSaveTextDocument` fired once
- first dirty save changed `|A|B|` to aligned `| A   | B   |` and trimmed the
  trailing whitespace
- explicit Format Document reported no further change
- the separate command save also formatted its table

A first probe that saved a **clean** document did not format; a save on a clean
document does not give the formatter a dirty buffer to rewrite. That was a probe
mistake, not evidence of a product miss. A speculative save-participant fallback
was implemented while diagnosing it, then removed after the dirty-save baseline
also passed without it.

## What remains open

- The historical cold-first-save misses may have involved different activation,
  extension coexistence or host versions; this controlled dirty-save run does
  not reproduce them.
- All in One/Prettier coexistence and real formatter-picker interaction remain
  separate UI acceptance items.
- The probe uses a local VS Code binary and an isolated profile; it is not a
  Marketplace install or a fresh offline machine.
- No product save hook was added. Existing format-on-save behavior is unchanged.

## Evidence

- `.acceptance/cold-save-current/result.json`
- `.acceptance/cold-save-current/host.log`
- `.acceptance/cold-save-101-baseline/result.json` (0.0.18 baseline, dirty save)
- `test/writing/cold-save-suite.cjs`

The result file reports `success: true` with no failures.
