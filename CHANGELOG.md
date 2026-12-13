# Changelog

All notable changes to one-markdown are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/lang/zh-CN/).

## Unreleased

## 0.9.5 - 2026-12-14

- Reuse Markdown parsing and line indexes for source edits and list renumbering. Preserve task checkboxes with uneven spacing and avoid invalid ten-digit list markers.
- Skip unnecessary footnote scans and avoid assigning a new definition to an existing unresolved reference.
- Preserve YAML front matter during formatting and check fence metadata and inline code in image labels.
- Apply independent Markdownlint fixes on the same line in one pass while protecting metadata, code and display math.
- Keep Chinese writing hints out of URLs and inline HTML code, and return hints in source order even at the diagnostic limit.

## 0.9.4 - 2026-12-14

- Preserve Setext headings and literal labels in tables of contents. Stop before ambiguous markers and correct anchor locations after multiline inline content.
- Reduce repeated parsing and allocation during table formatting, bulk edits, document statistics, link checks and PDF generation.
- Preserve spreadsheet padding, reject invalid selections and protect fullwidth formula prefixes.
- Generate image destinations on demand, honor cancellation during file checks and preserve literal filenames and document line endings.
- Validate SVG dimensions and PNG structure before processing. Reject stale and conflicting shared link repairs.

## 0.9.3 - 2026-12-13

- Update only subsequent line offsets on single-line table edits and enforce the source size limit during incremental updates.

- Preserve original SVD XML and verify explicit reset edits by reimporting. Support aliases, write constraints, masked resets, wildcard and default enums. Offer separate flat export.
- Resolve BibLaTeX shared data and alternate IDs, decode common accents, and repair citations with page locators.
- Track inline rendering, table cells, code and Typst diagnostic call sites for PDF source navigation.

## 0.9.2 - 2026-12-13

- Test the installed VSIX on Windows and recycle busy PDF workers between jobs.
- Map Typst error columns back to Markdown text, including Unicode and chapter offsets.
- Check large workspace metadata concurrently, retaining per-file validation.
- Support Unicode citations, shared BibTeX macros and cross-file inheritance.
- Expand nested SVD clusters, field arrays and inherited peripherals. Preserve read and write side effects.

## 0.9.1 - 2026-12-13

- Virtualize wide grid editors, add undoable column suggestions, collapse signal groups and improve high-contrast focus and selection.
- Retain image conversion reports in secret storage and offer Trash recovery for unchanged copies.
- Map Typst errors to Markdown blocks, reset chapter columns, import register arrays, and repair missing image links, citations and short table rows.
- Reduce repeated filesystem checks and add worker stress tests.

## 0.9.0 - 2026-12-13

- Bring navigation and publishing together in Explorer, show address gaps and export selected logic windows as SVG.

## 0.8.10 - 2026-12-13

- Refresh changed Explorer entries and support 200000 grid cells and windowed 200 by 5000 wave editing.

## 0.8.9 - 2026-12-13

- Set diagnostic severity by group and synchronize local figures, tables and equations with a chapter-aware Quick Fix.

## 0.8.8 - 2026-12-13

- Review link repairs after single-file moves and merge citations across chapters and bibliography files.

## 0.8.7 - 2026-12-13

- Configure PDF layouts interactively, alternate running headers and footers and switch column count.

## 0.8.6 - 2026-12-13

- Inspect SVG dimensions and review deduplicated output savings in a session-only conversion history.

## 0.8.5 - 2026-12-13

- Edit matrix cells, select KaTeX errors, copy SVG markup and preview supported LaTeX in Typst.

## 0.8.4 - 2026-12-13

- Exchange flat CMSIS-SVD register maps with checked field ranges, reset masks and enumerations.

## 0.8.3 - 2026-12-13

- Choose hierarchical VCD signals and bus radix, measure binary clocks and add timing examples and wheel zoom.

## 0.8.2 - 2026-12-13

- Find and replace visible cells, highlight duplicates and invalid values, remember widths and preview file imports.

## 0.8.1 - 2026-12-13

- Preserve register metadata, isolate vector identifiers, reconcile book diagnostics and references and skip literal citations.

## 0.8.0 - 2026-12-13

- Create unsaved technical Markdown documents from bilingual starters and link diagnostic settings from Actions.

## 0.7.10 - 2026-12-13

- Batch workspace reads and parsing, index 10000 files, virtualize up to 100000 cells and bound larger PDF worker inputs.

## 0.7.9 - 2026-12-13

- Report active document publishing and waveform issues in Problems, with configurable groups and prose quick fixes.

## 0.7.8 - 2026-12-13

- Pick chapter equations and captions, insert BibTeX citations, build references and insert a Git short ID on request.

## 0.7.7 - 2026-12-13

- Choose publication presets or validated JSON layouts, probe fonts and switch page orientation in Markdown.

## 0.7.6 - 2026-12-13

- Browse images by usage, size and duplicate status, jump to references and access optimization from the image menu.

## 0.7.5 - 2026-12-13

- Save workspace equation favorites and export standalone SVG using the existing offline math worker.

## 0.7.4 - 2026-12-13

- Build document register maps with overlap checks and generate C, SystemVerilog or Rust constants.

## 0.7.3 - 2026-12-13

- Import sampled scalar VCD signals, shift digital groups and preview local waveform windows.

## 0.7.2 - 2026-12-13

- Resize columns, inspect numeric selection statistics and insert or remove multiple rows and columns with undo.

## 0.7.1 - 2026-12-13

- Align filtered edits with displayed rows, validate enums after resizing and locate repeated equations, book numbers and unit issues accurately.

## 0.7.0 - 2026-12-13

- Group book publishing and settings, sort visible rows by multiple keys and bound PDF match caching.

## 0.6.10 - 2026-12-13

- Virtualize large table bodies, track dirty cells incrementally and cache 5000 files within the byte budget.

## 0.6.9 - 2026-12-13

- Preflight terminology, physical units, duplicate IDs and broken chapter anchors alongside caption checks.

## 0.6.8 - 2026-12-13

- Browse configured chapters, drag to reorder with confirmation and review continuous figure, table and equation numbering.

## 0.6.7 - 2026-12-13

- Offer opt-in compressed PNG paste, center crop with size reporting and reviewed duplicate reference merging without deletion.

## 0.6.6 - 2026-12-13

- Highlight PDF search matches, count hits per page, adapt continuous layout to page dimensions and report compiler font warnings.

## 0.6.5 - 2026-12-13

- Detect equations at the cursor, preview configured macros and insert sized matrices with display boundaries.

## 0.6.4 - 2026-12-13

- Pad reserved bits, edit register enums and generate C or SystemVerilog constants.

## 0.6.3 - 2026-12-13

- Shift-drag binary edges, configure clock high time and phase and insert five protocol examples.

## 0.6.2 - 2026-12-13

- Navigate visible cells, filter multiple columns, freeze headers and undo cell deltas.

## 0.6.1 - 2026-12-13

- Protect filtered rows and native undo, reuse an open grid, preserve equation whitespace and register width.

## 0.6.0 - 2026-12-13

- Export a standalone Typst project and local assets without loading a compiler. Access the new workflows from One Markdown actions.

## 0.5.10 - 2026-12-13

- Page signal grids in 24 × 64 windows, avoid full SVG work for large models and cache up to 1000 indexed files within existing byte budgets.

## 0.5.9 - 2026-12-13

- Save chapter order, insert a globally numbered chapter outline or cross-file link and review findings across chapters.

## 0.5.8 - 2026-12-13

- Resize batches of still images and export PNG, WebP or JPEG copies with identical output deduplication and overwrite protection.

## 0.5.7 - 2026-12-13

- Edit selected LaTeX or insert equations with an offline MathML preview, symbols and matrix templates.

## 0.5.6 - 2026-12-13

- Validate register access and reset values and convert field tables into new Markdown buffers in either direction.

## 0.5.5 - 2026-12-13

- Generate clocks and labelled buses, measure cursor time across periods and phases.

## 0.5.4 - 2026-12-13

- Filter rows, drag to fill, copy TSV blocks and opt into local encrypted draft recovery. Send cell deltas while typing.

## 0.5.3 - 2026-12-13

- Search PDF text by page, scroll continuously and retain page and zoom on manual or save-triggered refresh.

## 0.5.2 - 2026-12-13

- Inspect native compiler versions, select a backend and configure PDF font families.

## 0.5.1 - 2026-12-13

- Protect multiline code, table drafts, wave continuations and dangling figure IDs. Improve mixed Chinese spacing.

## 0.5.0 - 2026-12-13

- Find tools in a grouped action picker with workspace recents. PDF export and preview require Tinymist or Typst CLI in a trusted workspace.

## 0.4.10 - 2026-12-13

- Navigate PDF bookmarks and source headings in both directions. Enable mde.export.plainCover to restart page numbers after the cover.

## 0.4.9 - 2026-12-13

- Number figures, tables and equations together, insert equation links from the reference picker and navigate a document report.

## 0.4.8 - 2026-12-13

- Check mixed Chinese prose and physical units and select fixes for a single undoable edit.

## 0.4.7 - 2026-12-13

- Review image sizes, select unused files for confirmed Trash cleanup and configure a copy folder with oneMarkdown.images.directory.

## 0.4.6 - 2026-12-13

- Sort grid rows by the active column, fill series, transpose and replace literal text in a selection.

## 0.4.5 - 2026-12-13

- Measure WaveDrom slot deltas, set the ruler origin, find signals and insert an AXI write template.

## 0.4.4 - 2026-12-13

- Select a WaveDrom rectangle with click and Shift-click, copy or paste states, and insert or delete cycles across selected signals.

## 0.4.3 - 2026-12-13

- Reuse unchanged disk snapshots during workspace scans and cancel superseded Explorer work.

## 0.4.2 - 2026-12-13

- Undo and redo grid edits, recover closed drafts and restore unchanged link snapshots after failed image renames.

## 0.4.1 - 2026-12-13

- Guard orphan captions, preserve WaveDrom trailing comments and update explicit self links. PDF export now uses Tinymist or Typst CLI.

## 0.4.0 - 2026-12-13

- Snapshot VS Code math macro settings before sending PDF or HTML work to a background thread.
- Verify packaged Chinese Quick Fix edits and undo, grid and diagram controls, offline PDF rendering, workspace navigation and release assets.

## 0.3.10 - 2026-12-13

- Inspect planned Markdown changes in native diffs. Save and select workspace PDF layout profiles. Improve keyboard labels and verify optional bundle sizes.

## 0.3.9 - 2026-12-13

- Preview compiled PDFs offline in memory. Export linked lists of managed captions, chapter-relative figure numbers and explicit page breaks.

## 0.3.8 - 2026-12-13

- Offer opt-in Chinese writing hints and single Quick Fix actions for mixed spacing, punctuation, units and configured terms.

## 0.3.7 - 2026-12-13

- Edit Markdown tables in a grid with rectangular TSV paste, range selection, row and column dragging and a single guarded write.

## 0.3.6 - 2026-12-13

- Group and ungroup signals, edit edge lists and bus values, and save reusable WaveDrom templates per workspace.

## 0.3.5 - 2026-12-13

- Paint waveform cells by dragging, page through long signals, zoom the timeline and undo or redo form edits before applying.

## 0.3.4 - 2026-12-13

- Show referenced images and their source locations in Explorer. Rename a local image and update indexed Markdown links with confirmation.

## 0.3.3 - 2026-12-13

- Browse Markdown files, headings, incoming links and unfinished tasks in the Explorer view. Refresh visible results on source or file changes.

## 0.3.2 - 2026-12-13

- Parse workspace files in the background and reuse unchanged heading, link and task records in a bounded cache.

## 0.3.1 - 2026-12-13

- Move leading JSON5 comments with waveform rows and refuse ambiguous rewrites. Keep captions stable across extra blank lines and skip unfinished diagram fences.

## 0.3.0 - 2026-12-13

- Integrate the workspace, writing, table, image, diagram and publishing workflows. Verify manifest command coverage, worker reuse, localized actions and offline browser interactions.

## 0.2.10 - 2026-12-13

- Search grouped actions from the Markdown editor context menu, pin favorites and open focused settings. Translate common workflow errors.

## 0.2.9 - 2026-12-13

- Customize PDF cover subtitles, heading numbers, watermark text and header/footer fields. Load ordered chapter paths from workspace settings after confirmation.

## 0.2.8 - 2026-12-13

- Add numbered chapter navigation, figure and table captions with stable links and a configurable terminology review.

## 0.2.7 - 2026-12-13

- Index local Markdown headings and backlinks on demand. Preview and apply workspace heading renames with a single workspace edit.

## 0.2.6 - 2026-12-13

- Edit individual cells, fill blank cells in a column and sort by multiple ascending or descending keys in one undoable edit.

## 0.2.5 - 2026-12-13

- Click waveform cells to cycle logic states and drag register boundaries while keeping the total width fixed. Show field offsets and flag register overflow.

## 0.2.4 - 2026-12-13

- Preserve JSON5 comments on scalar waveform edits and confirm structural rewrites. Edit grouped signals, bus data and nodes. Add AHB, CAN and DDR timing sketches.

## 0.2.3 - 2026-12-13

- Add an image action picker, document/date naming and optional lossless PNG recompression for organized copies. Keep original files intact.

## 0.2.2 - 2026-12-13

- Reuse a short-lived analysis worker and cache the latest section index. Large section lookups and rename planning support cancellation.

## 0.2.1 - 2026-12-13

- Protect image batches against conflicts and rejected edits. Keep statistics visible while typing and move large manual counts off the extension thread.

## 0.2.0 - 2026-12-13

- Consolidate the writing, diagrams and export tools. Test section selection, table undo and large-document review in the packaged extension and verify offline HTML theme switching.

## 0.1.22 - 2026-12-13

- Large export reviews run in a cancellable worker. Live statistics reuse a single parse, cache by document version and update individual checkbox edits incrementally. Structural edits trigger a fresh scan.

## 0.1.21 - 2026-12-13

- Enable oneMarkdown.writingStatus for live word counts, estimated reading time and task progress in the source editor. Click the status item for selection statistics. Automatic updates are limited to 512 Ki characters.

## 0.1.20 - 2026-12-13

- PDF report and compact presets, optional title and contents pages, and page breaks before top-level H1 headings are available under mde.export. Combined PDF remembers the order of reselected files in this workspace. HTML has script-free light and dark reading modes.

## 0.1.19 - 2026-12-13

- Edit flat WaveDrom signal and register rows with a live SVG preview, reordering, period and phase controls. Apply rewrites the fence body as JSON without comments. JSON5 syntax errors reveal their source location. UART and SPI mode 3 templates are included.

## 0.1.18 - 2026-12-13

- Find display equations and check missing references, duplicate numbers and stale labels. Run Number Display Equations to refresh managed captions and links. Manual TeX tags are excluded.

## 0.1.17 - 2026-12-13

- Batch Name Images creates numbered copies under assets, sharing one target for identical content of the same format. The preview shows changed paths and byte totals. Originals are retained for other documents and undo.

## 0.1.16 - 2026-12-13

- Transpose a table (resetting alignment), add a numbered column or summarize decimal cells. Import UTF-8 CSV/TSV on a blank line and export to a new file using the same clipboard safeguards.

## 0.1.15 - 2026-12-13

- Select the current section, find heading references and rename plain headings with same-document link updates in one edit. Refresh generated TOC labels separately.

## 0.1.14 - 2026-12-13

- Correct source lines after multiline code and link titles, ignore formula contents in review, flag duplicate anchors and speed up footnote indexing.

## 0.1.13 - 2026-12-13

- Repair Broken Document Link lets you choose a heading or HTML anchor in the current Markdown source, including unsaved files. Preview the destination and confirm to update it in one undo step.
- Extend local link repair to shared Markdown reference definitions and escape parentheses in anchor destinations.

## 0.1.12 - 2026-12-13

- Go to Next Export Review Line cycles through flagged lines. Review Before Export checks same-document Markdown links against headings and HTML anchors, including numbered equations. File and web links stay outside this offline check.

## 0.1.11 - 2026-12-13

- Go to Next Unfinished Task wraps at the end of the document. Complete Selected Tasks and Reopen Selected Tasks update the selected lines in one undo step. Empty cursors are ignored, as is the last line when the selection ends at column zero.
- Exclude inline math and task checkboxes from prose counts. Separate words on either side of images.
- Skip display math when collecting headings and reuse the next available suffix for repeated heading anchors.

## 0.1.10 - 2026-12-13

- Review Before Export lists skipped heading levels, empty Markdown image alt text, unfinished tasks, stale generated contents and missing or duplicate footnotes. Select a result to jump to its source. This optional check never blocks export.

## 0.1.9 - 2026-12-13

- Sort Table by Column in the Edit Table menu orders data rows by the active column. Decimal columns sort numerically, text uses natural ordering, ties remain stable and empty cells stay last.

## 0.1.8 - 2026-12-13

- Move Section Up or Down swaps the current section and its children with an adjacent sibling in one edit. Moves that change heading anchors are refused. Refresh any generated TOC afterwards.

## 0.1.7 - 2026-12-13

- Insert Heading Link uses the selected text or heading title as the label. Copy Heading Link copies a same-document Markdown link. Both use the table of contents anchor rules.

## 0.1.6 - 2026-12-13

- Go to a Task and Toggle Task from List show completion counts and searchable source lines. Toggling edits only the checkbox character.

## 0.1.5 - 2026-12-13

- Show Writing Statistics counts Han characters, other words, headings, tables and fences for the document or primary selection, with estimated reading time at 400 Han characters or 200 words per minute.

## 0.1.4 - 2026-12-13

- Localize commands, settings, WaveDrom templates and common dialogs for Simplified Chinese, with English fallback.
- Preserve POSIX image paths when processing Markdown on Windows.
- Run checks on Windows, macOS and Linux in GitHub Actions and verify packaged translations on Linux.

## 0.1.3 - 2026-12-13

### Fixed

- Organize up to 100 inline images even when a paragraph repeats the same destination more than 32 times.
- Protect images referenced by HTML and YAML front matter in Markdown during unused image review.
- Resolve links between included PDF chapters, including duplicate heading slugs and numbered equations.

### Performance

- Locate inline image and equation references in batches. Load resource commands on first use.
- Reuse WaveDrom completion context until the document version changes.

## 0.1.2 - 2026-12-13

### Changed

- Replaced the dark icon tile with a transparent blue and teal Markdown symbol for light and dark VS Code themes.

## 0.1.1 - 2026-12-13

### Added

- One Markdown now has a dedicated icon in the VS Code Extensions view.

## 0.1.0 - 2026-12-12

### Added

- Stable local package with offline export, writing tools and safeguards against linked export targets and out-of-folder PDF images.

## 0.0.43 - 2026-12-12

### Added

- Export ordered Markdown chapters to one PDF. File exports avoid transferring intermediate assets and Typst source back to the extension host.

## 0.0.42 - 2026-12-12

### Added

- Convert CSV and Excel TSV to and from Markdown tables. Number display equations and insert stable equation links in the source editor.

## 0.0.41 - 2026-12-12

### Added

- Share seven WaveDrom templates between the native insert menu and a source command, with property completions inside WaveDrom fences.

## 0.0.40 - 2026-12-12

### Added

- Export a self-contained HTML document with local media, diagrams, MathML, syntax highlighting, navigation and collapsible sections.

## 0.0.39 - 2026-12-12

### Added

- Check local links, repair inline destinations, organize image copies and review duplicate or potentially unused images.

## 0.0.38 - 2026-12-12

### Added

- Added an editable WaveDrom timing diagram to the native Markdown Editor's
  **+** menu on builds supporting `insertActions`.

### Changed

- The native Markdown Editor uses VS Code's Mermaid provider. Preview and
  standalone SVG export retain Pele. PDF exports preserve Mermaid source as
  code and continue to render WaveDrom.

### Fixed

- Corrected the native image paste guide and validated file paste and drop settings independently.

- Source **Format Selection** preserves `$$` display math, including formulas
  with blank lines. Lists and blockquotes containing display math or raw HTML
  blocks are skipped as a whole.

## 0.0.37 - 2026-12-02

### Added

- Added offline Mermaid and WaveDrom diagram rendering to Markdown Preview and the
  native Markdown Editor, with keyboard-accessible zoom, reset and refresh
  controls.
- Added footnotes in Preview plus source insertion, definition checking, and
  source-only reference navigation and rename.
- Added a source-preserving generated table of contents with configurable depth,
  hierarchical numbering and an optional title, refreshed through a stale-TOC
  CodeLens or command.
- Added source-only GFM table formatting and row, column and alignment editing,
  with escaped-pipe, code-span and East Asian width support.
- Added markdownlint diagnostics with a conservative safe-fix command, including
  footnote-aware reference checks.
- Added offline Markdown-to-PDF export with bundled Typst and CJK fonts, covering
  metadata (title, author, keywords, language), configurable headers and footers,
  page numbering, outline depth, `<details>` sections, tables and math.
- Added named Preview and PDF themes (auto, Drake, Vue, Claude-like and GitBook)
  with light/dark variants, per-theme color overrides, and data-only custom theme
  import/export including folder import, reload and watching.
- Added source list editing (continuation, indent/outdent, ordered-item
  renumbering and task reset), nine atomic Markdown editing commands, explicit
  local image insertion, and a keyboard-focusable Copy button on non-diagram
  Preview code blocks.

### Changed

- Reset version numbering to 0.0.37; earlier local candidate numbers are superseded
  and are not recorded individually in this file.
- Preview defaults to `auto` and matches native VS Code styling; named palettes
  and PDF theming are opt-in.
- Retargeted the extension to VS Code 1.147 (`engines.vscode: ^1.147.0`).
- Kept source-only boundaries explicit: table cell editing in the native visual
  Markdown Editor remains VS Code's, and Preview task checkboxes are static.

### Fixed

- Corrected the native image paste guide and validated file paste and drop settings independently.

- Fixed footnote handling so valid labeled footnotes no longer produce native
  reference false warnings, while missing footnote and ordinary reference
  definitions remain checked.
- Fixed PDF output for wide tables and inline formulas, and serialized PDF export
  commands so dialogs cannot overlap and late cancellation cannot overwrite the
  output file.
- Fixed stale selection lines after documents shrank, cursor and table-column loss
  after edits, Typst input loss on metadata-only events, and assorted findings in
  the table of contents, footnotes and command feedback.

### Security

- Preserved offline operation: theme files are data-only and never executed, raw
  HTML remains unsupported except the documented safe `<details>` handling, and
  PDF math macros are expansion-only with no file or network access.
