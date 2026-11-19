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
- Installed VS Code 1.147.0 extension-host suite: 26 commands, editing, lists,
  tables, footnotes, TOC CodeLens, range-format provider.
- Native Markdown Editor host: picker copy/collision, explicit range, split
  target, undo/redo, cursor limitation.
- Three-profile activation probe: all cold-eligible, 10.3-15.3 ms wall.
- Headless Chrome: 14 theme pages, including custom and override palettes,
  copy-code buttons.
- Real PDFs: details/table/page-number/header/footer/metadata/outline/language.
- Packaged runtime: normal/details and macro exports, zero `merror`, zero
  observed network API use.

## Install

```sh
code --install-extension dist/one-markdown-0.0.36.vsix
```

Then open a Markdown file and use the command palette or Markdown Preview.

## Explicitly not verified

- Native table cell editing, collapsible `<details>` interaction, physical
  Format Selection keys, CodeLens clicks, live Preview theme switching, Copy
  clipboard/focus, and QuickPick/file-dialog interaction.
- A physical PDF viewer bookmark/metadata inspection by a human.
- Linux, other VS Code versions, and a genuinely fresh/offline machine.
- A second-machine installation/rollback.
- Native visual Editor body footnote rendering (explicitly out of scope by user
  decision).

These are blocker/acceptance items, not claims of completion. The goal remains
active until they are either evidenced or explicitly waived.
