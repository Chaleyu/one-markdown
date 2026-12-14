# Documentation

## Product and progress

- [精简版迁移说明 / Migration guide](SIMPLIFICATION.md)

- [One Markdown 0.9.3 使用与验收记录](acceptance/release-0.9.3.md)
- [One Markdown 0.9.2 使用与验收记录](acceptance/release-0.9.2.md)
- [One Markdown 0.9.1 使用与验收记录](acceptance/release-0.9.1.md)
- [One Markdown 0.9.0 使用与验收记录](acceptance/release-0.9.0.md)
- [One Markdown 0.8.0 使用与验收记录](acceptance/release-0.8.0.md)
- [One Markdown 0.7.0 使用与验收记录](acceptance/release-0.7.0.md)
- [One Markdown 0.6.0 使用与验收记录](acceptance/release-0.6.0.md)
- [One Markdown 0.5.0 使用与验收记录](acceptance/release-0.5.0.md)
- [One Markdown 0.4.0 使用与验收记录](acceptance/release-0.4.0.md)
- [One Markdown 0.3.0 使用与验收记录](acceptance/release-0.3.0.md)
- [One Markdown 0.2.0 使用与验收记录](acceptance/release-0.2.0.md)
- [Development plan](DEVELOPMENT_PLAN.md)
- [Feature matrix](FEATURE_MATRIX.md)
- [Current implementation and outstanding acceptance](STATUS.md)

## Implementation guides

- [Source editing commands](EDITING.md)
- [Document formatting](FORMATTING.md)
- [Source table editing](TABLE_EDITING.md)
- [Footnote navigation and maintenance](FOOTNOTES.md)
- [Images](IMAGES.md)
- [Typst input conversion](TYPST_CONVERSION.md)
- [Offline PDF implementation](EXPORT_IMPLEMENTATION.md)
- [Front matter](FRONTMATTER.md)

## Verification

- [0.1.0 local package verification](acceptance/release-0.1.0.md)

- [0.0.24 activation probe](acceptance/activation-0.0.24-review.md)
- [0.0.36 native UI renderer review](acceptance/native-ui-renderer-1.147-review.md)
- [0.0.36 activation probe](acceptance/activation-0.0.36-review.md)
- [0.0.36 release readiness](acceptance/release-0.0.36-review.md)
- [0.0.36 Preview copy-code button](acceptance/preview-copy-review.md)
- [0.0.24 host editor API review](acceptance/host-editor-api-1.147-review.md)
- [0.0.23 native Markdown Editor host review](acceptance/native-editor-1.147-review.md)
- [0.0.35 PDF metadata, outline, language, header/footer layout and page-number style](acceptance/pdf-metadata-review.md)
- [0.0.34 custom theme collections, folder import/reload and watcher](acceptance/custom-theme-review.md)
- [0.0.21 PDF header and footer](acceptance/pdf-header-footer-review.md)
- [0.0.20 theme color overrides](acceptance/theme-overrides-review.md)
- [0.0.33 configurable table of contents](acceptance/toc-options-review.md)
- [0.0.18 format-on-save probe](acceptance/cold-save-review.md)
- [0.0.18 installed VS Code 1.147 host review](acceptance/host-1.147-review.md)
- [0.0.17 PDF details/table/page-number polish](acceptance/pdf-polish-review.md)
- [0.0.16 Markdown range formatting and package evidence](acceptance/range-formatting-review.md)
- [0.0.15 VS Code 1.147 follow-up and package evidence](acceptance/vscode-1.147-review.md)
- [0.0.14 Preview/PDF themes and package evidence](acceptance/theme-review.md)
- [0.0.13 PDF math macros and package evidence](acceptance/math-macros-review.md)
- [0.0.12 PDF command fixes and package evidence](acceptance/release-0.0.12.md)

- [0.0.11 physical UI cases and remaining checks](acceptance/ui-0.0.11-follow-up.md)

- [0.0.11 confirmed fixes, package and remaining limits](acceptance/release-0.0.11.md)
- [0.0.10 user-test package and known limits](acceptance/release-0.0.10.md)

- [Acceptance checklist](acceptance/CHECKLIST.md)
- [Human/AI source-file handoff](acceptance/source-sync-review.md)
- [Native links and anchors](acceptance/link-workflow-review.md)
- [Native source keyboard checks](acceptance/native-source-ui-review.md)
- [Task-list rendering](acceptance/task-list-review.md)
- [Actual-host activation](acceptance/activation-review.md)
- [Typst input metadata-event regression](acceptance/typst-metadata-review.md)
- [Isolated installation](acceptance/isolated-install-review.md)
- [Mixed-diagram browser protocol](acceptance/mixed-diagrams-review.md)
- [PDF math sample](acceptance/pdf-math.md)
- [PDF content review](acceptance/pdf-content-review.md)
- [Container-math PDF review](acceptance/math-container-review.md)
- [Large mixed-document PDF review](acceptance/large-document-review.md)
- [Math acceptance](MATH_ACCEPTANCE.md)
- [Long formula readability](acceptance/long-math-review.md)
- [Performance](PERFORMANCE.md)
- [Table context performance](TABLE_PERFORMANCE.md)
- [Extension compatibility](COMPATIBILITY.md)
- [Command icons](UI_ACCEPTANCE.md)

Only the current VSIX and its checksum are retained in `dist/`; historical
package hashes in reports are provenance, not files still present. Reports
distinguish source implementation, isolated tests, actual VS Code host tests
and unverified platforms. Older package names and hashes are historical
evidence, not the current product identity. Generated evidence remains in the
ignored `.acceptance/` directory; the permanent harnesses live in `scripts/` and
`test/` so checks can be repeated on another checkout.

## Research

- [Initial research](RESEARCH.md)
- [Upstream reference matrix](REFERENCE_MATRIX.md)
- Primary-source snapshots are retained under `research/`.

Local agent and scheduling state is described in [continuation policy](CONTINUATION.md).
