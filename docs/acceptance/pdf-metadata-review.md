# PDF metadata and heading outline review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.23` (local, not published).

## Settings

- `mde.export.title`: optional PDF document title metadata, default empty.
- `mde.export.author`: optional PDF document author metadata, default empty.
- `mde.export.keywords`: optional comma-separated keywords, default empty.
- `mde.export.outlineDepth`: 1-6, default 6; limits heading levels included in
  PDF bookmarks (headings still render).

Both are single-line strings (same 200-character/control-character validation as
header/footer), escaped with Typst string quoting. They are emitted as:

```typst
#set document(title: "…", author: "…", keywords: ("one", "two"))
```

only when non-empty, so existing PDFs are unchanged.

## Heading outline

Typst already derives PDF outline/bookmark entries from Markdown headings. The
exporter emits headings as Typst headings, so `# First` and `## Second` become a
nested outline. `outlineDepth` emits `#show heading.where(level: N): set
heading(bookmarked: false)` for levels below the limit; the headings still
render in the body. Both the default nested outline and depth-limited outline
are covered by real PDF regressions.

## Verification

`test/export-pdf.test.ts` adds a real PDF with title/author metadata and two
headings. Using pdfjs it asserts:

- typst source contains the document metadata declaration;
- PDF `Title`, `Author` and `Keywords` metadata match;
- the PDF outline's first entry is `First` with nested `Second`;
- a second export with `outlineDepth: 1` contains only `First` and suppresses
  `Second`/`Third` bookmarks while still rendering the body headings;
- the PDF is valid.

Full root suite: **342 tests, 339 pass, 3 Poppler raster skips** on macOS arm64.
`tsc --noEmit` passes.

## Package

- File: `dist/one-markdown-0.0.25.vsix`
- Bytes: 21,875,201 (20.86 MiB)
- SHA-256: `423da0efe5b301d4de5dac9c23f3c1bca1fe90dd79bf49e882a196b4e230e9f7`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.24 was removed by the
  single-package policy.

## Boundaries

- Outline labels/expansion style are Typst defaults; only depth is configurable.
- Keywords are comma-separated plain text; subject, language and custom PDF XMP
  metadata are not configurable.
- Metadata values are plain single-line text; no Markdown or template expansion.
- Physical PDF viewer bookmark inspection and installed-host UI remain separate
  checks.
