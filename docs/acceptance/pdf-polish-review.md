# PDF details, table and page-number polish

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.17` (local, not published).

## Details summary HTML

The PDF details renderer previously rejected all HTML inside `<summary>`, even
common GitHub-style markup. 0.0.17 accepts a small, non-executable subset:

| HTML | Conversion |
| --- | --- |
| `<strong>`, `<b>` | strong Markdown/Typst emphasis |
| `<em>`, `<i>` | emphasis |
| `<code>` | inline code using the active theme's `inlineCode` color |
| `<br>`, `<br/>` | line break |
| `<span>` without attributes | tag dropped, text retained |

Tags are parsed by MarkdownIt and transformed into MarkdownIt tokens; no raw
HTML reaches Typst. Unsupported tags, nested non-text content in `<code>`,
mismatched closing tags and unclosed tags fail with `unsupported-details` at the
summary's source line. Other body HTML remains unsupported.

## Table theme fills

`#set table(...)` now sets a fill function: row 0 uses `paper.tableHeader`,
odd body rows use `paper.surface`, and other rows have no fill. Borders stay
`paper.border`. This gives the existing themes a readable header and stripe
without wrapping cells in `table.cell`, which previously shifted the 18-column
regression out of its columns. The 18-column layout test passes unchanged.

## Page numbers

`mde.export.pageNumbers` is a boolean setting, default `false`. When enabled,
the exporter adds Typst `numbering: "1"` to the page setup; page-number styling
is currently Typst's default (center, inherited text color). The setting is
passed through the existing paper override/worker protocol, so no protocol
change was needed. The default keeps existing PDFs unchanged.

## Verification

- `test/export-details.test.ts`: safe summary HTML produces expected Typst
  styling; unsupported/unbalanced markup is rejected.
- `test/export-markdown.test.ts`: page numbering is absent by default and
  present only when requested.
- `test/export-pdf.test.ts`: a real PDF with page numbers compiles.
- `test/export-table-layout.test.ts`: 18-column and mixed tables still pass
  with the themed fill function.
- Full root suite: **332 tests, 329 pass, 3 Poppler raster skips**.
- `tsc --noEmit` passes.
- Packaged runtime: normal PDF (including details) **17,862 bytes**, macro PDF
  with no `merror`, zero observed network API use.
- The existing dark-theme real PDF and headless Chrome theme check remain in
  the theme evidence directory.

Reproduce:

```sh
pnpm check
pnpm test
pnpm package
```

## Package

The 0.0.17 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.17.vsix`
- Bytes: 21,869,966 (20.86 MiB)
- SHA-256: `7da0f482906d351036069f3bfe786798360c37e34e29508168e51093ac36165c`
- 30 ZIP entries; rebuilt bundles, `media/preview-theme.css`, README and
  manifest match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.16 was removed by the
  single-package policy.

## Boundaries

- Summary HTML is a formatting-only allowlist. Scripts, event attributes,
  arbitrary tags and HTML nested in `<code>` are rejected.
- `<summary>` must still precede the body; PDF has no collapsed state.
- Page-number font/position/format are not configurable yet.
- Headers, footers, PDF outline/bookmarks and document metadata remain
  unimplemented.
- Physical PDF page inspection and installed VS Code UI are separate checks.
