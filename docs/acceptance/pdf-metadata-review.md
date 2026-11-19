# PDF metadata and heading outline review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.23` (local, not published).

## Settings

- `mde.export.title`: optional PDF document title metadata, default empty.
- `mde.export.author`: optional PDF document author metadata, default empty.
- `mde.export.keywords`: optional comma-separated keywords, default empty.
- `mde.export.outlineDepth`: 1-6, default 6; limits heading levels included in
  PDF bookmarks (headings still render).
- `mde.export.language`: optional BCP-47-like tag such as `zh` or `zh-CN`;
  split into Typst `lang`/`region` and reflected in PDF `Language`.
- `mde.export.headerAlign`/`footerAlign`: left, center or right (default center).
- `mde.export.headerFontSizePt`/`footerFontSizePt`: 6-12 pt (default 8).
- Header/footer text may contain newlines (up to 400 characters); title/author/
  keywords remain single-line.
- `mde.export.headerAscentPt`/`footerDescentPt`: 0-72 pt, default 0 (Typst
  default).
- `mde.export.pageNumberFormat`: `number` (default), `page` (`Page N`) or
  `page-of-total` (`Page N of M`).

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
- PDF `Title`, `Author`, `Keywords` and `Language` metadata match;
- the PDF outline's first entry is `First` with nested `Second`;
- a second export with `outlineDepth: 1` contains only `First` and suppresses
  `Second`/`Third` bookmarks while still rendering the body headings;
- the header/footer test uses a two-line header, left/right alignment, 9pt/7pt
  sizes, 24pt ascent and 18pt descent, and asserts the Typst line break/offsets;
- a `page-of-total` export produces `Page 1 of 1` in the extracted PDF text;
- the PDF is valid.

Full root suite: **345 tests, 342 pass, 3 Poppler raster skips** on macOS arm64.
`tsc --noEmit` passes.

## Package

- File: `dist/one-markdown-0.0.35.vsix`
- Bytes: 21,879,127 (20.87 MiB)
- SHA-256: `0f622dc777aef1d98e9e311ad635be9180568c6a8a1417a6f4144a4a2aaed369`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.34 was removed by the
  single-package policy.

## Boundaries

- Outline labels/expansion style are Typst defaults; only depth is configurable.
- Keywords are comma-separated plain text; subject and custom PDF XMP metadata
  are not configurable. Language accepts one region subtag; scripts/extensions
  are not separately exposed.
- Metadata values are plain single-line text; no Markdown or template expansion.
- Physical PDF viewer bookmark inspection and installed-host UI remain separate
  checks.
