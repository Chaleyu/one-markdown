# PDF header and footer review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.21` (local, not published).

## Settings

- `mde.export.header`: single-line string, default empty.
- `mde.export.footer`: single-line string, default empty.
- Existing `mde.export.pageNumbers` remains independent.

Both header and footer are rendered at 8pt in the active paper's `muted` color,
centered. Text is escaped with the existing Typst text escaper, so Markdown-like
characters such as `#`, `$`, `*`, `[` and `]` are literal rather than Typst
markup.

## Page number composition

- Page numbers enabled, no footer: Typst `numbering: "1"` is used.
- Page numbers enabled with a footer: the footer is wrapped in a `context`
  expression and appends `#counter(page).display()` after the footer text.
- No page numbers: a footer is plain text; no page counter is emitted.
- Both defaults are empty, so existing PDFs are unchanged.

## Verification

`test/export-pdf.test.ts` adds a real PDF with `header: "DRAFT #1"`,
`footer: "Confidential"` and `pageNumbers: true`:

- Typst source contains the header/footer declarations and escaped `DRAFT \#1`;
- the footer context contains the page counter;
- the PDF starts with `%PDF-`;
- extracted text contains `DRAFT #1` and `Confidential`.

Full root suite: **338 tests, 335 pass, 3 Poppler raster skips** on macOS arm64.
`tsc --noEmit` passes.

## Package

The 0.0.21 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.21.vsix`
- Bytes: 21,872,296 (20.86 MiB)
- SHA-256: `3834bb7274aff6cb689eaf2b8974b0c982c54c9bce92bf12800c9fb068bc181b`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.20 was removed by the
  single-package policy.

## Boundaries

- Headers/footers are single-line and have fixed 8pt font/center alignment.
- Page-number style and placement remain fixed; PDF outline/bookmarks and
  document metadata are not implemented.
- Header/footer text is plain text, not Markdown or dynamic templates.
- Physical PDF page review and installed-host UI remain separate checks.
