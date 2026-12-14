# One Markdown

VS Code selects English (fallback) or Simplified Chinese for commands, settings, WaveDrom templates and common dialogs. Some technical diagnostics remain in English.

命令、设置、WaveDrom 模板和常用对话框跟随 VS Code 显示语言，支持简体中文和英文。部分技术诊断仍使用英文。

Native VS Code Markdown enhancements for VS Code 1.147 and later:

- Offline Mermaid and WaveDrom in Preview, with built-in Mermaid and bundled WaveDrom in the native Markdown Editor.
- Native Preview footnotes, source-editor insertion, source navigation,
  explicit definition checks and atomic label rename.
- Source-preserving table of contents creation and refresh.
- Source-only GFM table row/column editing and formatting with escaped-pipe,
  code-span, and East Asian width support.
- markdownlint diagnostics with a conservative safe-fix command.
- Accessible diagram zoom, reset, and refresh controls in both render surfaces.
- Single-document and multi-chapter PDF with Tinymist or Typst CLI. Mermaid
  stays as source in PDF. Standalone HTML embeds diagrams and local images.
- Local link repair, image organization, CSV and Excel-compatible TSV table
  conversion, equation references and WaveDrom templates.
- Source Editor list continuation, task-list reset, indentation and ordered-item
  renumbering in Markdown files.
- Source-only quick Markdown edits and explicit local image insertion.
- Built-in Markdown link validation enabled by default through one-markdown.

The `.md` file remains the only content source. The extension does not replace
the native Markdown editor, preview, undo stack or IME. Source list editing is
an explicit opt-out-able enhancement; the native visual Markdown Editor keeps
its own list behavior.

See [CHANGELOG.md](CHANGELOG.md) for the complete release history.

## Source editor tools

Open a Markdown file as text and search the Command Palette for **One Markdown**.
The native visual Markdown Editor has separate controls for inserting diagram blocks.

| Task | How to use it |
| --- | --- |
| Revise a section | Place the cursor under its heading. Select the section including children, move it among siblings, find references or rename a plain heading. Rename updates same-document link destinations in one edit. Refresh generated contents afterwards. |
| Check a draft | Show Writing Statistics measures the selection or document. Enable `oneMarkdown.writingStatus` for reading time and task progress. Select several tasks to complete or reopen them together. |
| Prepare a table | Import UTF-8 CSV or TSV on a blank line. Sort a column, summarize decimal values, number rows or transpose the table. Transpose resets alignment. Export to a new file. |
| Gather images | Review unused and duplicate images. Batch Name and Consolidate Images copies into `assets`, shares identical files of the same format and keeps originals. |
| Review equations | Number display equations, insert a reference, jump to a formula or check for missing and outdated numbers. |
| Edit a waveform | Run Edit WaveDrom Visually inside a top-level block. Edit grouped signals and bus values, click cells or resize register fields. Scalar edits preserve JSON5 formatting where possible. Confirm before a structural rewrite removes comments. |
| Prepare a release | Review Before Export checks links, duplicate anchors, headings, tasks and more. Cycle through issues or repair a document link. Large reviews can be cancelled. |
| Share | Choose `report`, `compact` or `custom` in `mde.export.preset` for PDF. Standalone HTML supports light and dark themes offline. |

### 合并后的命令 / Combined commands

在 Markdown 源码编辑器中打开 **One Markdown 操作面板**，搜索下表中的名称或 ID，再选择具体操作。快捷键可以通过 `args` 直接指定操作。旧 ID 仍按原动作执行，旧置顶项会归入对应的新命令。

Find these commands in **Open One Markdown Actions** in the Markdown source editor.
Choose an operation or pass its
name as the first argument to skip the picker. Legacy IDs still run their original
operation directly. Old pins and recent entries resolve to the combined command.

| 操作 | Command ID | Argument |
|---|---|---|
| 表格数据交换（CSV / TSV） | `mde.table.transfer` | `fromCsv`, `fromTsv`, `copyCsv`, `copyTsv`, `importFile`, `exportFile` |
| 表格排序 | `mde.table.sort` | `sortAscending`, `sortDescending`, `sortKeys` |
| 设置选中任务状态 | `mde.tasks.setStatus` | `completeSelected`, `reopenSelected` |
| 定位或切换任务 | `mde.tasks.browse` | `goTo`, `next`, `toggle` |
| 移动章节 | `mde.section.move` | `up`, `down` |
| 插入或复制标题链接 | `mde.heading.link` | `insertLink`, `copyLink` |
| 定位或检查公式 | `mde.equations.browse` | `goTo`, `check` |
| 导出前检查 | `mde.writing.preflight` | `review`, `nextReview` |
| 管理 WaveDrom 模板 | `mde.wavedrom.templates` | `saveTemplate`, `removeTemplate` |
| 插入表格行或列 | `mde.table.insert` | `insertRowBefore`, `insertRowAfter`, `insertColumnBefore`, `insertColumnAfter` |
| 设置表格列对齐方式 | `mde.table.align` | `alignLeft`, `alignCenter`, `alignRight` |
| 编辑或填充单元格 | `mde.table.cells` | `cell`, `fill` |
| 更新图表与公式编号 | `mde.writing.numbering` | `captions`, `numberAll` |
| WaveDrom 寄存器工具 | `mde.wavedrom.registers` | `registerMap`, `convertRegister`, `exportRegister` |
| 管理 Markdown 主题文件 | `mde.theme.files` | `import`, `export`, `importFolder`, `reloadFolder` |

~~~json
{
  "key": "ctrl+alt+shift+s",
  "command": "mde.table.sort",
  "args": "sortAscending",
  "when": "oneMarkdown.tableEditingContext && !editorReadonly"
}
~~~

### One Markdown 0.9

在 Markdown 源码编辑器的标题栏、右键菜单或命令面板中选择 **打开 One Markdown 操作面板**。
按名称或命令 ID 搜索，常用操作可置顶。低频源码命令已集中到这里，原有快捷键和命令 ID 继续可用。
选择 **扩展设置** 可查看设置分类。

Choose **Open One Markdown Actions** from the Markdown source editor title bar,
context menu or Command Palette. Search by name or command ID, including
specialized source actions grouped here. Existing keybindings and command IDs
still work. Choose **Extension settings** for settings shortcuts.
To pin actions and configure optional features,
start with these settings and adapt the example paths to your workspace.

~~~json
{
  "oneMarkdown.pinnedActions": ["mde.workspace.backlinks", "mde.wavedrom.editForm"],
  "oneMarkdown.writingStatus": true,
  "oneMarkdown.technicalDiagnostics": false,
  "oneMarkdown.ignoredChecks": "",
  "oneMarkdown.images.prefix": "{doc}-{date}",
  "oneMarkdown.images.compressPng": true,
  "oneMarkdown.images.pasteCompressed": false,
  "oneMarkdown.terms": ["VScode=VS Code"],
  "oneMarkdown.book.chapters": ["intro.md", "design.md"],
  "mde.export.preset": "report",
  "mde.export.subtitle": "Design review",
  "mde.export.header": "{title} · {author}",
  "mde.export.numberHeadings": true,
  "mde.export.watermark": "Draft"
}
~~~

- **0.9.1 tools** — Set column lists for editable suggestions, fold waveform groups, and review image conversion history before moving unchanged copies to Trash. Set `oneMarkdown.bibliographyFiles` to workspace-relative BibTeX paths for citation suggestions when diagnostics are enabled.
- **Explorer** — Expand One Markdown in a trusted local folder for current document links, diagrams, tasks, templates and publishing. Enable `oneMarkdown.reviewMovedLinks` only if another extension is not already updating links.
- **Waveforms** — Select up to 64 VCD signals and choose HEX, DEC or BIN. Import SVD keeps the device XML in a visible source fence. Export SVD checks for changes before reusing it. Export flat SVD writes just the projected register map and discards device metadata. Selection SVG is a logic-only snapshot.
- **Publishing** — Use `<!-- columns: 2 -->` and `<!-- columns: 1 -->` on separate lines. Split odd and even running text with `{even}`. Book tools can merge citations from up to eight local BibTeX files, with shared xdata, citation aliases and locators such as [@key, p. 3].
- **Workspace** — Browse headings and incoming links, or preview a cross-file heading rename.
  Local trusted folders only, with a 10000-file, 16 MiB scan limit and 2 MiB per file.
  Review the file list before applying. External documents and raw HTML links are outside the scan.
- **Tables** — Edit a cell, fill empty body cells or sort on multiple keys.
  Enter `1,-2` to sort by column 1 ascending and break ties by column 2 descending.
- **Technical writing** — Browse a numbered outline, number figures and tables,
  insert references and review configured terminology. Rerun numbering after changes.
- **Images** — Manage Image Resources groups the copy, deduplication and audit commands.
  Optional lossless PNG recompression affects newly organized copies only.
- **Export** — Set chapter order relative to the active workspace folder.
  Use `{title}` and `{author}` in PDF headers or footers. All template fields are plain text.

### Editing and preview

- In a trusted local workspace, expand **One Markdown** in Explorer for documents,
  open tasks, incoming links and referenced images. Use **Preview changes** before
  renaming an image or a heading across documents. Review the proposed files as
  a group. HTML attributes and documents outside the index need separate checks.
- **Open Table Grid** edits a source table with up to 200,000 cells. Shift-click
  selects a rectangle. Paste TSV into an existing area, or drag row and column
  headers to reorder them. Focus a header and use Alt + arrow keys for the
  keyboard equivalent. Apply commits the changes in one source edit.
- WaveDrom supports painting across a row, moving through 64-cell windows,
  zooming, undo/redo, grouping adjacent signals and editing edge lists.
  Save a template inside a supported source fence. Reuse it with **Insert
  WaveDrom Template** on a blank line in the same workspace.
- Set `oneMarkdown.chineseHints` to true for optional Chinese spacing, unit,
  punctuation and terminology Quick Fixes. Review each edit in plain prose.
- **Preview PDF without Saving** compiles a snapshot of the current file.
  Use Refresh or enable `mde.export.refreshOnSave`. **Manage PDF Layout Profiles** stores workspace
  layouts independently of title, author, watermark, header and footer text.
  Set `mde.export.figureList` and `mde.export.chapterFigures` for a linked
  directory and chapter-relative numbering of managed captions. Use a standalone
  `<!-- pagebreak -->` between blocks for an explicit PDF page break.

中文说明见 [0.9.3 使用与验收记录](docs/acceptance/release-0.9.3.md)。

### Changes since 0.4.0

- **0.4.1** Guard orphan captions, preserve WaveDrom trailing comments and update explicit self links. PDF export now uses Tinymist or Typst CLI.

- **0.4.2** Undo and redo grid edits, recover closed drafts and restore unchanged link snapshots after failed image renames.

- **0.4.3** Reuse unchanged disk snapshots during workspace scans and cancel superseded Explorer work.

- **0.4.4** Select a WaveDrom rectangle with click and Shift-click, copy or paste states, and insert or delete cycles across selected signals.

- **0.4.5** Measure WaveDrom slot deltas, set the ruler origin, find signals and insert an AXI write template.

- **0.4.6** Sort grid rows by the active column, fill series, transpose and replace literal text in a selection.

- **0.4.7** Review image sizes, select unused files for confirmed Trash cleanup and configure a copy folder with oneMarkdown.images.directory.

- **0.4.8** Check mixed Chinese prose and physical units and select fixes for a single undoable edit.

- **0.4.9** Number figures, tables and equations together, insert equation links from the reference picker and navigate a document report.

- **0.4.10** Navigate PDF bookmarks and source headings in both directions. Enable mde.export.plainCover to restart page numbers after the cover.

- **0.5.0** Find tools in a grouped action picker with workspace recents. PDF export and preview require Tinymist or Typst CLI in a trusted workspace.

- **0.5.1** Protect multiline code, table drafts, wave continuations and dangling figure IDs. Improve mixed Chinese spacing.

- **0.5.2** Inspect native compiler versions, select a backend and configure PDF font families.

- **0.5.3** Search PDF text by page, scroll continuously and retain page and zoom on manual or save-triggered refresh.

- **0.5.4** Filter rows, drag to fill, copy TSV blocks and opt into local encrypted draft recovery. Send cell deltas while typing.

- **0.5.5** Generate clocks and labelled buses, measure cursor time across periods and phases.

- **0.5.6** Validate register access and reset values and convert field tables into new Markdown buffers in either direction.

- **0.5.7** Edit selected LaTeX or insert equations with an offline MathML preview, symbols and matrix templates.

- **0.5.8** Resize batches of still images and export PNG, WebP or JPEG copies with identical output deduplication and overwrite protection.

- **0.5.9** Save chapter order, insert a globally numbered chapter outline or cross-file link and review findings across chapters.

- **0.5.10** Page signal grids in 24 × 64 windows, avoid full SVG work for large models and cache up to 1000 indexed files within existing byte budgets.

- **0.6.0** Export a standalone Typst project and local assets without loading a compiler. Access the new workflows from One Markdown actions.

- **0.6.1** Protect filtered rows and native undo, reuse an open grid, preserve equation whitespace and register width.

- **0.6.2** Navigate visible cells, filter multiple columns, freeze headers and undo cell deltas.

- **0.6.3** Shift-drag binary edges, configure clock high time and phase and insert five protocol examples.

- **0.6.4** Pad reserved bits, edit register enums and generate C or SystemVerilog constants.

- **0.6.5** Detect equations at the cursor, preview configured macros and insert sized matrices with display boundaries.

- **0.6.6** Highlight PDF search matches, count hits per page, adapt continuous layout to page dimensions and report compiler font warnings.

- **0.6.7** Offer opt-in compressed PNG paste, center crop with size reporting and reviewed duplicate reference merging without deletion.

- **0.6.8** Browse configured chapters, drag to reorder with confirmation and review continuous figure, table and equation numbering.

- **0.6.9** Preflight terminology, physical units, duplicate IDs and broken chapter anchors alongside caption checks.

- **0.6.10** Virtualize large table bodies, track dirty cells incrementally and cache 5000 files within the byte budget.

- **0.7.0** Group book publishing and settings, sort visible rows by multiple keys and bound PDF match caching.

- **0.7.1** Align filtered edits with displayed rows, validate enums after resizing and locate repeated equations, book numbers and unit issues accurately.

- **0.7.2** Resize columns, inspect numeric selection statistics and insert or remove multiple rows and columns with undo.

- **0.7.3** Import sampled scalar VCD signals, shift digital groups and preview local waveform windows.

- **0.7.4** Build document register maps with overlap checks and generate C, SystemVerilog or Rust constants.

- **0.7.5** Save workspace equation favorites and export standalone SVG using the existing offline math worker.

- **0.7.6** Browse images by usage, size and duplicate status, jump to references and access optimization from the image menu.

- **0.7.7** Choose publication presets or validated JSON layouts, probe fonts and switch page orientation in Markdown.

- **0.7.8** Pick chapter equations and captions, insert BibTeX citations, build references and insert a Git short ID on request.

- **0.7.9** Report active document publishing and waveform issues in Problems, with configurable groups and prose quick fixes.

- **0.7.10** Batch workspace reads and parsing, index 10000 files, virtualize up to 100000 cells and bound larger PDF worker inputs.

- **0.8.0** Create unsaved technical Markdown documents from bilingual starters and link diagnostic settings from Actions.

- **0.8.1** Preserve register metadata, isolate vector identifiers, reconcile book diagnostics and references and skip literal citations.

- **0.8.2** Find and replace visible cells, highlight duplicates and invalid values, remember widths and preview file imports.

- **0.8.3** Choose hierarchical VCD signals and bus radix, measure binary clocks and add timing examples and wheel zoom.

- **0.8.4** Exchange flat CMSIS-SVD register maps with checked field ranges, reset masks and enumerations.

- **0.8.5** Edit matrix cells, select KaTeX errors, copy SVG markup and preview supported LaTeX in Typst.

- **0.8.6** Inspect SVG dimensions and review deduplicated output savings in a session-only conversion history.

- **0.8.7** Configure PDF layouts interactively, alternate running headers and footers and switch column count.

- **0.8.8** Review link repairs after single-file moves and merge citations across chapters and bibliography files.

- **0.8.9** Set diagnostic severity by group and synchronize local figures, tables and equations with a chapter-aware Quick Fix.

- **0.8.10** Refresh changed Explorer entries and support 200000 grid cells and windowed 200 by 5000 wave editing.

- **0.9.0** Bring navigation and publishing together in Explorer, show address gaps and export selected logic windows as SVG.

- **0.9.5** Speed up source editing, lists and footnote navigation. Protect literal content during formatting and writing fixes.
- **0.9.4** Improve large document and table performance, image insertion, anchor navigation and PDF export.
- **0.9.3** Keep the SVD source alongside its register map, resolve shared bibliography data and trace PDF errors across escaped text, tables, links and code.
- **0.9.2** Recycle busy PDF workers, locate source columns, accelerate index refreshes and resolve cross-file bibliography references.
- **0.9.1** Virtualize wide grid editors, add undoable column suggestions and extend v0.9 recovery and verification.

## Versioning

One Markdown follows [Semantic Versioning](https://semver.org/lang/zh-CN/).

## Commands and native entry points

Use the Command Palette while a source document or native Markdown Editor tab is
active:

- `One Markdown: Format Markdown Tables` (`mde.formatTable`)
- `One Markdown: Format Document` (`mde.formatDocument`)
- `One Markdown: Insert Image from File` (`mde.insertImage`)
- `One Markdown: Edit Table` source context submenu with insert/delete row,
  insert/delete column, and left/center/right column alignment
- `One Markdown: Create or Update Table of Contents` (`mde.toc.createOrUpdate`)
- `One Markdown: Insert Footnote` (`mde.footnote.insert`)
- `One Markdown: Check Footnote Definitions` (`mde.footnote.check`)
- `One Markdown: Rename Footnote` (`mde.footnote.rename`)
- `One Markdown: Export Diagram as SVG` (`mde.exportDiagramSvg`)
- `One Markdown: Export Markdown as PDF` (`mde.exportPdf`)
- `One Markdown: Select Markdown Theme` (`mde.theme.select`)
- `One Markdown: Manage Markdown Theme Files…` (`mde.theme.files`), available even without an open editor
- `One Markdown: Apply Safe Markdownlint Fixes` (`mde.fixMarkdownlintSafe`)
- `One Markdown: Check Markdown` (`mde.lintMarkdown`)
- `One Markdown: Convert Selected Typst Formula to LaTeX`
  (`mde.typst.convertSelection`)
- `One Markdown: Paste Typst Formula as LaTeX` (`mde.typst.pasteAsLatex`)

Source Markdown also provides nine atomic editing commands: Toggle Bold,
Toggle Italic, Toggle Strikethrough, Toggle Inline Code, Toggle Code Block,
Increase Heading Level, Decrease Heading Level, Toggle Inline Link, and Toggle
Task List. Bold, italic, strikethrough, heading up/down and task toggling have
default keys; the other three are available from the Command Palette. The
defaults stand down when Markdown All in One is installed and can be overridden
through VS Code's Keyboard Shortcuts editor.

Format and safe-fix are also available from the Markdown Editor title menu.
Safe fixes appear as Quick Fixes on one-markdown diagnostics.

The source editor title bar shows Actions and Export PDF. Open **More Actions**
(…) for table formatting, safe fixes, table of contents and diagram SVG export.
The native visual editor retains PDF export and the overflow commands.

Commands resolve the current document from `TabInputText`,
`TabInputTextDiff`, or `TabInputCustom`. This allows commands to work from the
native Markdown Editor without relying on `activeTextEditor`. When Preview
or another webview does not expose its document URI, document-wide commands
ask you to select an open Markdown document. Cancel leaves documents unchanged;
the extension never guesses a hidden document from a stale source-editor focus.

Use VS Code's built-in **Markdown: Open Preview to the Side** command or
Preview control for Preview. Use **Open With...** and select the built-in
Markdown Editor to enter visual editing. Use its built-in source/visual toggle
to switch representations.

In source Markdown files, Enter continues bullet, task and ordered list items;
Enter on an empty item ends the current level; Tab and Shift+Tab indent or
outdent list lines; sibling ordered items are renumbered. These key handlers
activate only while the active source cursor is on a list line outside fenced
or indented code. They automatically stand down when Markdown All in One is
installed, and `oneMarkdown.listEditing.enabled` can disable them. The native
visual Markdown Editor is not patched.

VS Code's built-in Markdown language feature registers source Editor image/file
paste and drop edit providers and defaults to copying new media into the
workspace. End-to-end clipboard/drop relative-path behavior is still a release
acceptance item rather than a claimed passing feature.

Enable `oneMarkdown.images.pasteCompressed` to offer a compressed PNG edit for trusted local source documents. The new file is placed beside the Markdown document. This option defaults to off.

**Insert Image from File** is a separate explicit workflow for selecting one or
more local images. It copies them into a relative `assets` directory beside the
Markdown file, inserts portable relative paths, preserves existing same-name
files with incremental names, and leaves inserted assets in place when the text
edit is undone. If the active source Editor is the document, insertion uses its
selection. The native visual Markdown Editor does not expose a cursor to the
public extension API. With no reliable active source cursor, the command does
not guess a position: it offers VS Code's own workspace image command instead.
The command does not read the system clipboard.

## Table of contents and footnotes

`mde.toc.createOrUpdate` manages only the generated block between
`<!-- mde:toc -->` and `<!-- /mde:toc -->`. It uses Markdown heading tokens,
stable GFM-style slugs, duplicate suffixes, and leaves fenced-code headings
alone. A closed leading YAML front matter block is excluded without interpreting
its values. `oneMarkdown.toc.maxDepth` (1-6, default 6) limits included
heading levels and `oneMarkdown.toc.numbered` generates hierarchical ordered
entries instead of bullets, and `oneMarkdown.toc.title` adds an optional
plain-text heading line above the block. When an existing TOC becomes stale, a source-editor CodeLens offers
an explicit refresh; opening or saving the file does not rewrite it.

Footnote rendering uses the standard `[^label]` and `[^label]: definition`
syntax through `markdown-it-footnote` in Markdown Preview. The insertion
command generates a unique label and adds the definition at the document end.
It requires a source Editor cursor; native visual Editor rendering of footnote
definitions is governed by VS Code and is not claimed by this extension.

In a source TextEditor, Go to Definition from a footnote reference resolves its
single definition, Find All References works from either a reference or a
definition, and Rename Symbol changes the label across references and the
definition in one undoable edit. The explicit **Check Footnote Definitions**
command reports only missing and duplicate definitions; unused definitions are
not treated as errors. These navigation providers do not publish a separate diagnostic collection.
Background reference checking is supplied by the bundled markdownlint service.

VS Code's built-in Markdown language service does not resolve footnote
definition/reference links correctly and can report a valid `[^label]` as a
missing ordinary reference. Version 0.0.10 replaces this native reference-only
check by default with bundled markdownlint MD052, including shortcut references.
Valid labeled footnotes no longer generate that false warning; missing footnote
and ordinary reference definitions remain checked. Native file and heading-link
validation remains enabled. Explicit user/workspace settings and markdownlint
rule overrides still take precedence; no settings files are rewritten.

## Standalone HTML

Run **One Markdown: Export Standalone HTML** from a saved file in a trusted
local workspace. The export embeds local images, static Mermaid and WaveDrom
SVGs, math as MathML, and a snapshot of the selected theme. It includes a
linked contents panel, collapsible heading sections, footnotes and offline
highlighting for JS, TS, JSON, Python, Bash and Verilog. Other fences remain
plain code. HTML markup in the Markdown is shown literally. The generated
page needs no scripts, fonts from a CDN, or development server.

Use a MathML-capable browser. Missing, remote or out-of-folder images stop the
export. Ordinary links remain links. The worker accepts up to 10 MiB of Markdown,
16 MiB per image and 48 MiB of encoded assets, and stops after 60 seconds.
Use `node scripts/verify-html.mjs` after building for an offline Chrome check.

## Local links and images

Open a saved file in a trusted local folder. Run these **one-markdown** commands
from the Command Palette.

- **Check and Repair Local Links** checks Markdown links and images in the
  current document, including top-level Markdown heading fragments. Select a
  missing destination to pick a file, heading or anchor and preview the edit.
  Both repair commands can update a reference definition. For a shared
  definition the confirmation shows how many parsed links will change.
  Mixed image and ordinary link references require a manual edit.
  Generated TOC entries should be refreshed with the TOC command. Paths starting with
  `/` resolve from the workspace folder. Remote URLs are never fetched.
- **Organize Images in Current Document** previews copies of local inline
  images under `assets/` with content-based names. Matching bytes reuse a
  file. Originals stay in place and undo restores the document references.
  Missing files must be fixed first. The limits are 100 images, 512 KiB of
  Markdown, 16 MiB per image and 64 MiB of image data.
- **Review Unused and Duplicate Images** compares file contents and looks
  for references in saved and unsaved Markdown files in the workspace folder.
  It checks Markdown links, HTML `img` and `source` attributes (`src`, `srcset`)
  and local paths in YAML front matter, including nested cover images.
  Invalid YAML stops the review. Preview each candidate before confirming.
  The extension rescans before moving a file to Trash. Standalone HTML and
  YAML files, scripts, other folders, `.git` and `node_modules` are outside
  this check. The scan stops at 5,000 files, 32 MiB of
  Markdown or 256 MiB of images.

## Diagram controls

Diagrams rendered by one-markdown provide keyboard-accessible zoom out, reset, zoom in,
and refresh controls. In Preview, `Alt` plus the mouse wheel also zooms the
diagram under the pointer. Refresh restores the latest Markdown source.

## Table formatting and editing

Select CSV or TSV lines, or put one cursor on a blank line to import the
clipboard. Run **Convert CSV Selection or Clipboard to Table** or **Convert
Excel TSV Selection or Clipboard to Table**. Use **Copy Table as CSV** or
**Copy Table for Excel (TSV)** inside a table to copy its plain values.
See [spreadsheet exchange](docs/TABLE_EDITING.md#spreadsheet-exchange) for
quoting, limits and formula protection.

Tables use ordinary GFM syntax:

````markdown
| 名称 | Value |
| :--- | ---: |
| 中文 | `a\|b` |
````

The command changes only recognized table blocks. It preserves escaped pipes,
backtick code spans, surrounding prose, existing line endings, and column
alignment. Display widths account for CJK and emoji graphemes. Running the
command again is idempotent. Malformed tables are left unchanged and reported
in the result message.

When one selection is inside a source Markdown table cell, the editor context
menu exposes **One Markdown: Edit Table**. It can insert a row before or after,
delete a body row, insert a column before or after, delete a column, or set the
active column to left, center, or right alignment. Each operation is one
version-guarded, single-undo source edit and never rewrites content outside the
current table. The nine commands are also in the Command Palette while the
table context is active. This is a source-editor feature; the public VS Code API
does not expose a corresponding cell/cursor model for one-markdown to patch in
the native visual Markdown Editor. VS Code 1.147 adds native cell-by-cell table
editing in that editor; one-markdown does not intercept it, and its source-only
commands remain available when the source editor owns the selection.
Menu-context parsing is cached for at most
two documents by source version and refreshed after short typing bursts;
closing a document or disposing the extension releases its entry.

## markdownlint

The extension bundles markdownlint and publishes diagnostics in Problems for
open Markdown documents. With the official
`DavidAnson.vscode-markdownlint` extension installed, diagnostic publishing is
deferred to that extension in `auto` mode to avoid duplicates. one-markdown commands
still use the same Markdown file and supported project configuration.

The safe-fix command only applies explicit markdownlint `fixInfo` entries from
a conservative whitespace and block-boundary rule allowlist. Structural link,
heading-content, list-indent, and other ambiguous rewrites stay as diagnostics.
The implementation applies line-scoped `WorkspaceEdit` changes.

one-markdown reads the following project configuration files:

- `.markdownlint.json`, `.jsonc`, `.yaml`, or `.yml`
- `.markdownlint-cli2.jsonc`, `.yaml`, or `.yml`
- Relative JSON/YAML `extends` chains
- VS Code `markdownlint.configFile` and `markdownlint.config`

Project JavaScript configurations (`.cjs`/`.mjs`) and custom JavaScript rules
are never executed. If a JavaScript-only configuration is in effect,
one-markdown shows
a configuration warning and does not lint with a partial configuration.

Set `mde.markdownlint.diagnosticsMode` to `always`, `auto` (default), or
`never`. Use **Problems** for navigation and the editor Quick Fix menu for safe
fixes.

one-markdown contributes a default for VS Code's own
`markdown.validate.enabled` setting so source Markdown link validation is
available without requiring a manual setup. This is a default value, not a
write to a user settings file; an explicit user `false` remains authoritative.
The workflow uses VS Code's Markdown language service rather than a second
one-markdown link parser. File-move link updating remains at VS Code's default
`never` and is not silently changed.

## Diagram blocks

```mermaid
flowchart LR
  A[Markdown] --> B[Pele SVG]
```

```wavedrom
{ signal: [{ name: 'clk', wave: 'p......' }] }
```

In the native Markdown Editor, standard `mermaid` fences use VS Code's
built-in Mermaid extension and its controls. If it is disabled, one-markdown
does not register a fallback editor. Preview and **Export Diagram as SVG**
retain the bundled offline Pele 1.13.0 renderer. PDF exports show Mermaid
as source code. To include a rendered diagram in a PDF, export it as SVG
and reference that file as a Markdown image.

WaveDrom 3.5.0 renders offline in Preview, the native editor and PDF.
In a trusted workspace on builds that support `insertActions`, use **+ → Blocks
→ WaveDrom** on a blank line in the native Markdown Editor with
`markdown.editor.insertActions.enabled` enabled. Edit the inserted
`clk`, `valid` and `data` signals directly in the Markdown fence. VS Code
1.150 and earlier support the source command **Insert WaveDrom Template**
on a blank line. Both entry points share templates for timing, register
layout, valid/ready, SPI, I²C, APB, AXI reads, UART, SPI Mode 3, AHB, CAN and DDR. These are editable examples,
not protocol validators. Use **Trigger Suggest** inside a WaveDrom fence at a
property position for JSON5 snippets. Source completion skips documents larger
than 512 Ki characters or 10,000 lines.

Code-block content remains canonical Markdown. Diagram code is parsed as data and is never
executed as JavaScript. Native Editor code-block editors require a trusted
workspace.

## Equation numbers and references

In the source editor, run **Number Display Equations** to add numbered
captions immediately before top-level `$$` blocks. The command leaves LaTeX
unchanged and skips manual `\tag{…}` displays. Use **Insert Equation Reference**
in prose to insert a link such as `[(1)](#eq-1)`. Move a caption with its
equation and rerun numbering to update the displayed numbers and generated
link labels. Keep the anchor ID unique. A caption uses ordinary Markdown and
an HTML anchor, for example `<a id="eq-1"></a> **(1)**`. The exporter recognizes
this exact standalone form. Numbering is explicit and limited to 512 Ki
characters. Both standalone HTML and PDF support these local links.

## Combined PDF

Run **Export Multiple Markdown Files as PDF** in a trusted workspace. Select
2–64 local Markdown documents. Pick chapters in sequence or accept the
remaining paths in the displayed natural order. Each chapter starts on a
new page. The exporter uses the current in-memory text, skips each file's
front matter, resolves images relative to their own chapter, and keeps
footnotes and equation targets separate. Relative links to selected chapters,
top-level heading fragments and numbered equations become internal PDF links.
For example, `[Timing](bus.md#timing)` jumps to that heading in the included
chapter. Unresolved links retain their original URL. The first document supplies the
math macro configuration. The combined source has a 10 MiB limit (2 MiB per chapter) and shares
the normal PDF asset limits. Changing or closing a chapter while rendering
cancels the write. Source files are never concatenated on disk.

## Math and PDF export

Inline and display formulas continue to use ordinary `$...$` and `$$...$$`
LaTeX syntax. Native Preview uses VS Code's built-in math support. one-markdown does not
replace the native Markdown Editor's math renderer and does not add a private
rendering hook.

### Typst formula input

Typst is an optional formula-input syntax, not a persistent Markdown syntax.
The extension converts one explicitly selected or just-completed Typst formula
to standard LaTeX and writes only that source range back to the `.md` file.
Supported examples include fractions, roots, sums, scripts, and simple
matrices. Unsupported identifiers, programs, tables, strings, comments,
custom definitions, and malformed formulas leave the original source
unchanged.

Set `oneMarkdown.typstInput.mode` to `sourceEditor` to enable automatic
conversion after the closing `$` or `$$` is typed in the active source Editor.
The mode is off by default. The former `oenMd.typstInput.mode` value remains a
read-only compatibility fallback when the new setting has no explicit user
value. The input tracker only follows the delimiter pair typed in that edit
flow, does not scan other formulas or code, checks the document version before
writing, and uses one edit for undo. The same `WorkspaceEdit` behavior keeps an
automatic conversion to one undo step that restores the original Typst source.
Empty metadata-only document events do not discard a pending formula. Actual
multi-change events, source drift, or selection drift still cancel
conversion atomically.

The public extension API does not expose the native visual Markdown Editor's
cursor, selection, IME composition state, or formula-completion event.
Automatic conversion and the selection/paste commands are therefore limited to
the source Editor and are not claimed as verified there. The commands are
available from the Command Palette and source Editor context menu:

- **One Markdown: Convert Selected Typst Formula to LaTeX**
- **One Markdown: Paste Typst Formula as LaTeX**

Ordinary Preview paste remains unchanged. The extension does not patch private
Editor DOM or inject a Typst renderer.

A `typst` fence remains an ordinary code block in Preview, the native Markdown
Editor, and PDF export.

### PDF export and preview requirements

PDF 导出、合并导出和预览需要受信任的工作区。优先使用扩展宿主上安装的
Tinymist Typst，找不到其可执行文件时使用 PATH 中的 Typst CLI。两者均不可用时，
提示可打开 Tinymist 扩展详情页或 Typst 安装说明。远程开发时请在远程环境安装。

In a trusted workspace, PDF export, multi-chapter export and preview use
[**Tinymist Typst**](https://marketplace.visualstudio.com/items?itemName=myriad-dreamin.tinymist)
first. If its executable is unavailable, One Markdown searches the extension
host PATH for the [Typst CLI](https://github.com/typst/typst#installation).
If neither is found, the notification offers both installation options.
Restart VS Code after changing PATH. Ordinary Markdown editing and Preview
work without either compiler.

Each compilation uses the current document snapshot, including unsaved edits.
The generated Typst source, referenced assets, fonts and PDF are staged in a
private temporary directory and removed after compilation, failure or cancellation.
Preview opens the result without saving a PDF in your workspace.

PDFs use MathJax for LaTeX formulas and
bundled math and monospace fonts. Chinese text uses a system font on the
extension host (including remote sessions). Supported options include Arial
Unicode MS or Hiragino Sans GB on macOS, Microsoft YaHei or SimSun on Windows,
and WenQuanYi or Noto Sans CJK at standard system paths on Linux. No font is
downloaded. If no supported font is found, Chinese PDF export and preview
report the paths checked. Font metrics and pagination may vary by host.

Optional heavy engines remain lazy: Mermaid/WaveDrom preview rendering, Typst
conversion, Markdownlint analysis, formatting, and PDF work are loaded only by
their relevant preview, command, document-event or export path.

PDF export does not use or scrape the Preview DOM. Page layout may differ from
Preview. The core rejects unsupported HTML, missing or unsafe images, unsafe
links, unrenderable math, and diagram failures instead of silently dropping
them. Image resources for PDF export are read only when explicitly referenced
by Markdown and must remain inside the document's allowed root.

Wide tables use measured column widths and adaptive cell insets; plain text and
inline code can wrap at grapheme boundaries without reducing the configured
body font size. Tables that cannot remain readable fail with
`table-layout-overflow` and the originating Markdown line. Emoji presentation
sequences that the available PDF fonts cannot render reliably fail with
`table-glyph-unsupported` instead of producing `.notdef` glyphs or NUL text.
Long ordinary tables retain repeating headers across pages.

PDF tables use the active theme for header and alternating-row fills. Set
`mde.export.pageNumbers` to `true` to add page numbers; the default is off and
does not change existing exports. `mde.export.header` and
`mde.export.footer` add optional single-line page header/footer text in the
theme's muted style; alignment and 6-12pt font size are configurable, header/footer may span multiple lines and their vertical offset is configurable; page numbers can be plain,
`Page N` or `Page N of M`. `mde.export.title`, `mde.export.author` and
`mde.export.keywords` add PDF document metadata; Typst derives PDF outline entries from Markdown headings; `mde.export.outlineDepth`
limits the heading levels included; `mde.export.language` sets PDF text language
(for example `zh-CN`). If a footer and page numbers are both enabled, the
number is appended to the footer.

Long formulas are measured by their actual MathJax base font size before PDF
export. With the default 10.5 pt body text, the minimum readable base is
8.4 pt; formulas that would shrink below that threshold fail with
`math-layout-overflow` and the originating Markdown line. Readable constrained
inline formulas are promoted to an independent PDF block without changing the
original LaTeX or MathJax `display: false` input, so surrounding Chinese text
is not stretched across the line. Use standard LaTeX `aligned` rows inside
`$$...$$` or choose a larger paper when a formula cannot fit readably.
Promoted formulas also check the actual Typst layout width, so a formula that
fits the page can still fail explicitly inside a deeper quote or list container
instead of being clipped.

### Math macros

PDF export reads the resource-scoped built-in setting
`markdown.math.macros`. Keys may be written as `\RR` or `RR`; values are TeX
expansions, and `#1` through `#9` are passed as macro arguments:

```json
{
  "markdown.math.macros": {
    "\\RR": "\\mathbb{R}",
    "\\vect": "\\mathbf{#1}"
  }
}
```

The setting is applied to every formula in one export with a fresh MathJax TeX
state per formula, so explicit `\newcommand`/`\def` definitions inside one
formula still do not leak into another. Definitions are bounded to 256 entries,
64-character names, 2,000-character expansions, and a 64 KiB total. Malformed
entries and macro cycles are rejected before the PDF compiler runs. Commands
that MathJax cannot expand still fail with `invalid-math` and the Markdown line
rather than producing a PDF with error glyphs. This is a PDF capability; native
Preview math and the native visual Markdown Editor continue to use VS Code's
own rendering behavior.

### Themes

`oneMarkdown.theme` accepts:

| Value | Palette |
| --- | --- |
| `auto` (default) | Native Preview follows the active VS Code theme; PDF uses a neutral light or dark palette |
| `drake` | Coral accent, navy headings, dark code blocks; light and dark variants |
| `vue` | Vue green accent and slate text; light and dark variants |
| `claude` | Warm paper and terracotta accent; light and dark variants |
| `gitbook` | Documentation-oriented blue accent and clean surfaces; light and dark variants |

Named themes keep the Markdown content flow and native VS Code layout; they
replace palette colors for the Preview body, headings, links, inline and block
code, blockquotes, table borders/headers, horizontal rules, diagram shells and
theme-aware Mermaid/WaveDrom output. The light or dark variant follows
`window.activeColorTheme`, so switching VS Code between light and dark updates
the rendered Preview and the next PDF export.

Use `oneMarkdown.themeOverrides` to tune individual colors of a named theme:

```json
{
  "oneMarkdown.themeOverrides": {
    "light": { "accent": "#c15f3c", "heading": "#1f1c18" },
    "dark": { "accent": "#e08a68" }
  }
}
```

Only known palette keys and six-digit hex colors are applied; invalid entries
are ignored. `auto` Preview remains native and does not consume overrides.

Use the Command Palette command **One Markdown: Select Markdown Theme** to pick
a theme. Choose **Manage Markdown Theme Files…** in the Command Palette for the following operations. **Import Markdown Theme** accepts a file like:

```json
{
  "name": "My Theme",
  "light": {
    "background": "#ffffff",
    "foreground": "#333333",
    "heading": "#273849",
    "muted": "#777777",
    "border": "#dfe2e5",
    "accent": "#e95f59",
    "surface": "#f8f8f8",
    "codeBackground": "#2b2b2b",
    "codeForeground": "#a9b7c6",
    "inlineCode": "#d63200",
    "tableHeader": "#f8f8f8",
    "blockquoteBackground": "#fdefee",
    "diagramBackground": "#ffffff"
  },
  "dark": { "...": "same keys with dark colors" }
}
```

All palette keys are required and must be six-digit hex colors. The file is
read as data only. A file may instead contain a `themes` array; Import asks
which theme to use and records it in `oneMarkdown.customThemeName`. **Import Markdown Theme Folder** combines all theme JSON files in a chosen folder into a generated collection; **Reload Markdown Theme Folder** rescans the remembered folder; after Import/Reload the folder is also watched for `.json` changes.
**Export Markdown Theme** writes a single-theme shape for a built-in theme or
the currently loaded custom theme. A missing/invalid custom
file leaves Preview native and makes PDF export report an error instead of
silently using another theme. With an open workspace the choice is written to workspace settings;
otherwise it is written to user settings. The command asks the built-in
Markdown extension to reload Preview plugins so an open Preview refreshes.

`auto` deliberately leaves the native Preview alone, including all VS Code
syntax and diff colors. PDF always needs concrete colors, so `auto` resolves to
a neutral light or dark paper palette. Named themes adapt their code treatment:
dark code surfaces omit the Typst language tag because Typst 0.7's fixed
syntax theme otherwise renders near-black code on a dark background.

### Collapsible details

VS Code 1.147 renders `<details>` and `<summary>` as collapsible sections in
the Markdown Editor. one-markdown leaves that native behavior intact and adds
PDF support:

```markdown
<details open>
<summary>More details</summary>

Hidden **Markdown** content.

</details>
```

PDF is paginated, so details content is always exported expanded. The summary
is bold and accent-colored, and the body sits in a bordered surface block with
the active theme colors. A compact form without blank lines
(`<details><summary>Title</summary>**Body**</details>`), nested details and
Markdown in the summary are supported. The summary also accepts a safe inline
HTML subset: `<strong>/<b>`, `<em>/<i>`, `<code>`, `<br>` and attribute-free
`<span>`; other tags and unbalanced markup are rejected. The `open` attribute
only affects the native editor/Preview; PDF has no collapsed state.

Raw HTML other than `<details>`/`<summary>` remains unsupported with
`unsupported-markdown`. Malformed details report `unsupported-details` at the
source line. Footnote definitions inside a details body are collected for that
export.

### Compatibility matrix

| Feature | Native Preview | Native Markdown Editor |
| --- | --- | --- |
| Mermaid | Bundled Pele markdown-it plugin | VS Code built-in Mermaid |
| WaveDrom | Yes, themed inline SVG | Yes, themed static iframe |
| `typst` fence | Ordinary code block | Ordinary code block |
| LaTeX math (`$`/`$$`) | VS Code Preview behavior | VS Code native Editor behavior; one-markdown adds no renderer |
| `markdown.math.macros` | VS Code Preview behavior | PDF export honors the setting; native Editor behavior is unchanged |
| `oneMarkdown.theme` | Native VS Code theme in `auto`; named palettes in Preview | PDF export uses the same palette; native Editor text remains VS Code-controlled |
| `<details>` / `<summary>` | Native VS Code 1.147 collapsible sections; named themes color them | PDF exports the content expanded with themed summary/body |
| Typst formula commands | Source Editor only | Source Editor only; native visual selection is unavailable |
| Typst automatic conversion | Source Editor only when enabled | Not claimed; no public completion/IME event |
| Footnote syntax | Yes, `markdown-it-footnote` | Only when VS Code itself renders it; insertion requires source cursor |
| TOC command | Yes, source `WorkspaceEdit` | Yes, source `WorkspaceEdit` |
| Zoom/reset/refresh | Yes | WaveDrom controls. Mermaid follows VS Code |
| PDF export | Source-based command | Source-based command |
| Diagram SVG export | Source-based command | Source-based command |

No cloud login, telemetry, CDN rendering, external Typst CLI, or browser driver
is used.

## Development

```sh
pnpm install
pnpm check
pnpm test
pnpm verify:editor-browser
pnpm verify:visual
pnpm package
```

`pnpm test` performs real Pele and WaveDrom rendering, applies table and
markdownlint changes to document text, verifies non-empty edits and
idempotency, checks project-config parsing and rule disabling, and validates
the extension command/tab contracts. It also exercises strict Typst conversion,
the source-only input tracker, multi-selection edit planning, and the bundled
command manifest. The suite requires the Typst CLI on PATH and a Chinese font,
generates a real PDF, and checks content for tables, LaTeX formulas,
diagrams, images, code, links, and footnotes.

Markdown files expose an offline Prettier-based document formatter. Choose
**one-markdown** in VS Code's **Format Document With...** picker if you want to
use it for normal Format Document or format-on-save. The extension does not
change `editor.defaultFormatter` or `editor.formatOnSave`; an existing Prettier
selection remains authoritative. The explicit `One Markdown: Format Document`
command always invokes this formatter without changing those settings.

A Markdown range formatting provider is also registered. **Format Selection**
formats only complete top-level blocks fully covered by the selection (for
example a paragraph, list, table or fenced block). A selection that cuts a block
in half is left unchanged, and raw HTML/math blocks are skipped. Each selected
block is formatted independently with the same options, cancellation and
document-version guards; text outside the selected blocks is not rewritten.

`pnpm verify:editor-browser` launches installed Chrome headlessly across
separate local resource and host origins. It verifies that the Markdown
Editor's injected inline bootstrap runs, the external Editor bundle and
stylesheet load across the resource origin, and the WebEditorClient startup
path is reached.

`pnpm verify:visual` renders the generated WaveDrom SVG in headless Chrome for
Dark, Light, and High Contrast host palettes. It checks background coverage,
neutral waveform lines, preserved bus colors, and unexplained black glyph area,
then writes PNGs under `out/visual/`.

The extension ID is `chale.one-markdown`. If you installed the earlier
`local-development.one-markdown` package, disable or uninstall it to avoid
duplicate commands. Update any `editor.defaultFormatter` entries using the old ID.

The packaged extension is written to
`dist/one-markdown-0.9.5.vsix`. Install it with:

```sh
code --install-extension dist/one-markdown-0.9.5.vsix
```

`pnpm package` keeps only the current candidate in `dist`: after a successful
package it removes older `one-markdown-*.vsix` and checksum files and writes a
fresh `<name>-<version>.vsix.sha256`. Current version: 0.9.5. Historical package hashes in project
reports remain as evidence, but old VSIX files are no longer retained.

## Scope

This build covers diagrams, table formatting/editing, safe linting, TOC, footnotes,
Typst formula input conversion, diagram controls, diagram SVG export, and
content-complete offline PDF export, including PDF support for the built-in
`markdown.math.macros` setting, shared Preview/PDF palette themes and expanded
`<details>` sections. VS Code 1.147's native Markdown table editing and
collapsible details remain native features; one-markdown's source-only table
commands and formatter do not patch them.
Native Editor rendering of footnote definitions and LaTeX formulas remains
governed by VS Code itself. Typst is converted to standard LaTeX; `typst`
fences remain ordinary code blocks.

## Project documentation

See [the documentation index](docs/README.md) for implementation reports,
acceptance coverage and unfinished features. Development and commit workflow
are documented in [CONTRIBUTING.md](CONTRIBUTING.md).
