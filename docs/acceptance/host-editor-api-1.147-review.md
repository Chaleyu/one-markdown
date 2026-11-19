# Host editor API review (1.147)

Updated: 2026-11-20 (Asia/Shanghai)

Candidate: `one-markdown 0.0.24` (local, not published).

## Environment

- VS Code **1.147.0**, macOS arm64.
- 0.0.24 VSIX installed into an isolated `--user-data-dir` /
  `--extensions-dir`.
- The installed writing host suite ran through
  `--extensionTestsPath=test/writing/vscode-suite.cjs` with the list/table
  measurement bundles.
- `node scripts/verify-writing-host.mjs` now runs the same launcher on macOS;
  the 1.147 run passed with the checks below.

## TOC CodeLens

Source: a document with `<!-- mde:toc -->...<!-- /mde:toc -->` and a stale
entry plus a new `## New` heading.

- `vscode.executeCodeLensProvider` returned our lens command
  `mde.toc.createOrUpdate`;
- executing the command replaced the block with `- [New](#new)`;
- the stale `Old` entry disappeared.

This is provider/command API evidence, not a physical CodeLens click.

## Format Range

Source: a heading, an unformatted GFM table, and trailing prose.

- `vscode.executeFormatRangeProvider` returned 8 text edits for the table range;
- applying them produced `| A   | B   |`;
- the heading and trailing prose were unchanged.

This is range provider evidence, not a physical Format Selection keybinding.

## Result

`success: true`, no failures. Recorded key values:

```json
{
  "tocCodeLensFound": true,
  "tocCodeLensUpdated": true,
  "rangeFormatEditCount": 8,
  "rangeFormatApplied": true,
  "rangeFormattedTable": true,
  "rangeKeptHeading": true,
  "rangeKeptTrailingProse": true
}
```

Evidence:

- `.acceptance/editor-api-0160/result.json`
- `.acceptance/editor-api-0160/host.log`

## Boundaries

- The suite invokes VS Code's editor API commands; it does not press keys,
  click CodeLens, or inspect native DOM/table cell behavior.
- Native table cell editing, collapsible `<details>` and Preview pixel/theme
  behavior remain separate physical-UI items.
- `scripts/verify-writing-host.mjs` now discovers the VS Code CLI/executable
  per platform, uses the platform esbuild binary, adds `--no-sandbox` on macOS,
  and keeps short temporary profile paths. A macOS 1.147 run of the launcher
  passed with the same suite and the editor-API checks above.
