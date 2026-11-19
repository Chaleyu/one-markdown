# Markdown range formatting review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.16` (local, not published).

## Scope

Version 0.0.16 registers a Markdown `DocumentRangeFormattingEditProvider`, so
VS Code's **Format Selection** action formats only the complete top-level
Markdown blocks covered by the selection. Format Document, format-on-save and
the formatter picker behavior are unchanged.

## Boundaries and behavior

- `src/document/markdown-blocks.ts` parses `blankFrontMatterLines(source)` with
  MarkdownIt and returns top-level block line ranges from source maps.
- Formattable block types: paragraph, heading, blockquote, bullet/ordered list,
  GFM table, fenced code, indented code and horizontal rule.
- Raw HTML (`html_block`) and math blocks are excluded. Formatting them as a
  Markdown fragment could alter literal/HTML content. The existing details
  export path is independent.
- A block is formatted only when its entire line range is inside the selection.
  A selection starting or ending inside a block returns no edit for that block;
  this avoids partial rewrites and broken list/table structure.
- Each block is passed to the existing offline Prettier core separately, with
  the same settings as document formatting. Literal-code preservation runs for
  each block.
- The provider preserves the document's CRLF/LF convention, removes a trailing
  newline added only for a final block whose source has no final newline,
  skips blocks that format to identical bytes, and rechecks cancellation and
  document version after each asynchronous format.
- The provider returns edits only for the selected complete block ranges, not a
  whole-document replacement. It never rewrites text outside those blocks.

## Verification

- `test/formatting-service.test.ts` adds five range cases: one complete block,
  partial-block and next-line no-ops, multiple blocks with CRLF, cancellation
  and version change, and raw-HTML/details no-op.
- Full root suite: **328 tests, 325 pass, 3 Poppler raster skips** on macOS
  arm64.
- `tsc --noEmit` passes.
- `test/extension.test.ts` verifies both document and range provider
  registrations and confirms the manifest does not change default formatter or
  format-on-save settings.
- Packaged runtime is unchanged by this feature: normal document with details
  and macro document export successfully, no `merror`, zero observed network
  API use.

## Package retention

`pnpm package` now writes the current VSIX plus `.sha256`, then removes older
`one-markdown-*.vsix` and checksum artifacts. After packaging 0.0.16, `dist/`
contains only:

- `one-markdown-0.0.16.vsix`
- `one-markdown-0.0.16.vsix.sha256`

The removal is performed only after the new package passes the size budget and
its checksum is written; a failed packaging run leaves the previous artifacts
untouched. Historical hashes in acceptance reports remain as provenance.

## Package

The 0.0.16 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.16.vsix`
- Bytes: 21,868,866 (20.86 MiB)
- SHA-256: `990b71ded3af86d8d3ca5ae6707392d2fb4a97a90ff366027c5aca62374f18c9`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.

## Boundaries

- Only unit/service tests with a VS Code mock exercise Format Selection; a
  physical VS Code 1.147 key sequence and picker interaction are not claimed.
- Range formatting intentionally does no partial-block work. A user selecting
  half a paragraph must select the complete block.
- Raw HTML, details and math blocks are not reformatted by the range provider.
- Large-document range performance and cross-platform UI remain separate
  checks.
