# PDF metadata and heading outline review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.23` (local, not published).

## Settings

- `mde.export.title`: optional PDF document title metadata, default empty.
- `mde.export.author`: optional PDF document author metadata, default empty.
- `mde.export.keywords`: optional comma-separated keywords, default empty.

Both are single-line strings (same 200-character/control-character validation as
header/footer), escaped with Typst string quoting. They are emitted as:

```typst
#set document(title: "…", author: "…", keywords: ("one", "two"))
```

only when non-empty, so existing PDFs are unchanged.

## Heading outline

Typst already derives PDF outline/bookmark entries from Markdown headings. The
exporter emits headings as Typst headings, so `# First` and `## Second` become a
nested outline without additional code. This behavior is now covered by a
regression rather than assumed.

## Verification

`test/export-pdf.test.ts` adds a real PDF with title/author metadata and two
headings. Using pdfjs it asserts:

- typst source contains the document metadata declaration;
- PDF `Title`, `Author` and `Keywords` metadata match;
- the PDF outline's first entry is `First` with nested `Second`;
- the PDF is valid.

Full root suite: **342 tests, 339 pass, 3 Poppler raster skips** on macOS arm64.
`tsc --noEmit` passes.

## Package

- File: `dist/one-markdown-0.0.24.vsix`
- Bytes: 21,874,906 (20.86 MiB)
- SHA-256: `b5ea2e7b3c9d33f1073d46805dd0a8c1590628e6df7593254ff69dfdc65d6e15`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.23 was removed by the
  single-package policy.

## Boundaries

- Outline levels/style are Typst defaults; no custom outline labels or depth.
- Keywords are comma-separated plain text; subject, language and custom PDF XMP
  metadata are not configurable.
- Metadata values are plain single-line text; no Markdown or template expansion.
- Physical PDF viewer bookmark inspection and installed-host UI remain separate
  checks.
