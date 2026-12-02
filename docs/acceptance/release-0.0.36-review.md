# Release readiness review: one-markdown 0.0.36

Updated: 2026-11-20 (Asia/Shanghai)

## Candidate

- Package: `one-markdown@0.0.36`
- File: `dist/one-markdown-0.0.36.vsix`
- Bytes: 21,879,783 (20.87 MiB)
- SHA-256: `c69da053e9c6c469076e5f63cab8dc422c66b988a4bb08835c0e8ea559897479`
- 30 ZIP entries; manifest/README/runtime payload checked.
- `dist/` contains only this VSIX and its `.sha256`.

## Automated release audit

`node scripts/verify-release.mjs` checks:

- exactly the current `${name}-${version}.vsix` and `.sha256` in `dist/`;
- checksum file matches the actual SHA-256;
- ZIP signature and a 22 MiB size ceiling;
- `docs/STATUS.md` contains the current version and SHA-256;
- `README.md` references the current VSIX path.

Run result: `success: true`, no failures.

## Functional verification

- Type checking passes.
- Root suite: **346 tests, 343 pass, 3 Poppler raster skips** on macOS arm64.
- Installed VS Code 1.147.0 extension-host suite on 0.0.36: 26 commands,
  editing, lists, tables, footnotes, TOC CodeLens, range-format provider,
  theme-folder reload + watcher.
- Three-profile activation probe on 0.0.36: all cold-eligible, 11.9-14.1 ms
  wall, no failures.
- Native Markdown Editor host: picker copy/collision, explicit range, split
  target, undo/redo, cursor limitation.
- Headless Chrome: 14 theme pages, including custom and override palettes,
  copy-code buttons.
- Renderer-level native VS Code 1.147 UI: native table-cell edit/save,
  collapsible details, live Drake -> Vue Preview theme switch, Preview Copy
  click/clipboard, TOC CodeLens click/save and Format Document.
- Real PDFs: details/table/page-number/header/footer/metadata/outline/language.
- Packaged runtime: normal/details and macro exports, zero `merror`, zero
  observed network API use.

## Install

```sh
code --install-extension dist/one-markdown-0.0.36.vsix
```

Then open a Markdown file and use the command palette or Markdown Preview.

## Explicitly not verified

- OS-level physical keyboard/mouse, Format Selection through the renderer's
  two-group focus path, and file-dialog interaction remain unverified. A real
  installed-host `editor.action.formatSelection` test with a programmatic
  TextEditor selection now passes. Native table-cell edit/save,
  collapsible `<details>`, TOC CodeLens click, live Preview theme switching,
  Copy click/clipboard and Format Document were verified with CDP renderer
  input in the isolated 1.147 window; see
  [native UI renderer review](native-ui-renderer-1.147-review.md).
- A physical PDF viewer bookmark/metadata inspection by a human.
- Linux, other VS Code versions, and a genuinely fresh/offline machine.
- A second-machine installation/rollback.
- Native visual Editor body footnote rendering (explicitly out of scope by user
  decision).

These are blocker/acceptance items, not claims of completion. The goal remains
active until they are either evidenced or explicitly waived.
