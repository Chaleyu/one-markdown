# Configurable table of contents review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.33` (local, not published).

## Settings

- `oneMarkdown.toc.maxDepth`: integer 1-6, default 6.
- `oneMarkdown.toc.numbered`: boolean, default false (bullet list).
- `oneMarkdown.toc.title`: optional plain-text line above the list.

All three settings are resource-scoped. The explicit Create or Update Table of
Contents command and the stale-TOC CodeLens read the same values, so changing an
option changes the expected block and marks an existing TOC stale.

## Behavior

- `maxDepth` filters headings above the selected level. If no headings remain,
  the generated TOC is removed using the existing no-heading behavior.
- `title` inserts the trimmed plain-text line plus a blank line after the
  opening marker; changing it marks the TOC stale.
- `numbered` emits hierarchical ordered-list labels. Heading level changes
  increment/truncate the counter stack, so `# A`, `## B`, `### C`, `## D`, `# E`
  becomes `1.`, `1.1.`, `1.1.1.`, `1.2.`, `2.`.
- Bullet mode keeps the previous indentation and `- [text](#slug)` output
  unchanged when the new settings are left at defaults.
- Slugs are still allocated across all headings (including filtered levels), so
  duplicate heading anchors remain consistent with MarkdownIt output.
- The TOC remains source-only and uses the marker block, one-edit replace and
  existing undo behavior.

## Tests

`test/navigation.test.ts` adds:

- maxDepth 2 keeps only levels 1/2, excludes level 3, and `inspectToc` with
  maxDepth 2 is current while maxDepth 3 marks it stale;
- numbered generation produces `1.`, `1.1.`, `1.1.1.`, `1.2.`, `2.` and is
  idempotent/current when inspected with the same option.

Full root suite: **335 tests, 332 pass, 3 Poppler raster skips** on macOS arm64.
`tsc --noEmit` passes.

## Package

The 0.0.19 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.19.vsix`
- Bytes: 21,878,383 (20.86 MiB)
- SHA-256: `65af8c92d16bfd403dc302b06d3d8dd10e2c00863fa008b14ac7f16fdd39682b`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.32 was removed by the
  single-package policy.

## Boundaries

- Number label style, separator, TOC placement and heading inclusion beyond
  level filtering are not configurable; the title is one plain line.
- The CodeLens physical interaction and All in One coexistence are not run in
  this review.
- TOC generation remains a source `WorkspaceEdit`; the native visual Editor's
  headings are not patched.
