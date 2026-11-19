# one-markdown

Native VS Code Markdown enhancements for VS Code 1.147:

- Offline Pele Mermaid and WaveDrom rendering in Preview and the native Markdown Editor.
- Native Preview footnotes, source-editor insertion, source navigation,
  explicit definition checks and atomic label rename.
- Source-preserving table of contents creation and refresh.
- Source-only GFM table row/column editing and formatting with escaped-pipe,
  code-span, and East Asian width support.
- markdownlint diagnostics with a conservative safe-fix command.
- Accessible diagram zoom, reset, and refresh controls in both render surfaces.
- Offline, content-complete PDF export with bundled PDF tooling and CJK fonts.
- Source Editor list continuation, task-list reset, indentation and ordered-item
  renumbering in Markdown files.
- Source-only quick Markdown edits and explicit local image insertion.
- Built-in Markdown link validation enabled by default through one-markdown.

The `.md` file remains the only content source. The extension does not replace
the native Markdown editor, preview, undo stack or IME. Source list editing is
an explicit opt-out-able enhancement; the native visual Markdown Editor keeps
its own list behavior.

## Commands and native entry points

Use the Command Palette while a source document or native Markdown Editor tab is
active:

- `one-markdown: Format Markdown Tables` (`mde.formatTable`)
- `one-markdown: Format Document` (`mde.formatDocument`)
- `one-markdown: Insert Image from File` (`mde.insertImage`)
- `one-markdown: Edit Table` source context submenu with insert/delete row,
  insert/delete column, and left/center/right column alignment
- `one-markdown: Create or Update Table of Contents` (`mde.toc.createOrUpdate`)
- `one-markdown: Insert Footnote` (`mde.footnote.insert`)
- `one-markdown: Check Footnote Definitions` (`mde.footnote.check`)
- `one-markdown: Rename Footnote` (`mde.footnote.rename`)
- `one-markdown: Export Diagram as SVG` (`mde.exportDiagramSvg`)
- `one-markdown: Export Markdown as PDF` (`mde.exportPdf`)
- `one-markdown: Select Markdown Theme` (`mde.theme.select`)
- `one-markdown: Import Markdown Theme` (`mde.theme.import`)
- `one-markdown: Export Markdown Theme` (`mde.theme.export`)
- `one-markdown: Import Markdown Theme Folder` (`mde.theme.importFolder`)
- `one-markdown: Reload Markdown Theme Folder` (`mde.theme.reloadFolder`)
- `one-markdown: Apply Safe Markdownlint Fixes` (`mde.fixMarkdownlintSafe`)
- `one-markdown: Check Markdown` (`mde.lintMarkdown`)
- `one-markdown: Convert Selected Typst Formula to LaTeX`
  (`mde.typst.convertSelection`)
- `one-markdown: Paste Typst Formula as LaTeX` (`mde.typst.pasteAsLatex`)

Source Markdown also provides nine atomic editing commands: Toggle Bold,
Toggle Italic, Toggle Strikethrough, Toggle Inline Code, Toggle Code Block,
Increase Heading Level, Decrease Heading Level, Toggle Inline Link, and Toggle
Task List. Bold, italic, strikethrough, heading up/down and task toggling have
default keys; the other three are available from the Command Palette. The
defaults stand down when Markdown All in One is installed and can be overridden
through VS Code's Keyboard Shortcuts editor.

Format and safe-fix are also available from the Markdown Editor title menu.
Safe fixes appear as Quick Fixes on one-markdown diagnostics.

The five existing source Editor title actions use compact built-in VS Code
Codicons while retaining their complete command titles for hover, accessibility
and the Command Palette. Icon mapping and tested-host evidence are recorded in
`docs/UI_ACCEPTANCE.md`.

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

**Insert Image from File** is a separate explicit workflow for selecting one or
more local images. It copies them into a relative `assets` directory beside the
Markdown file, inserts portable relative paths, preserves existing same-name
files with incremental names, and leaves inserted assets in place when the text
edit is undone. If the active source Editor is the document, insertion uses its
selection. The native visual Markdown Editor does not expose a cursor to the
public extension API. With no reliable active source cursor, the command does
not guess a position: it offers VS Code's own workspace image command instead.
The command does not read the system clipboard.

## Changes in 0.0.36

Markdown Preview code blocks now get a **Copy** button in the top-right corner.
It uses the clipboard API, falls back to selecting/copying the code block, shows
`Copied`/`Copy failed`, restores the label after 1.2 s, and is keyboard-focusable.
Diagram source blocks are skipped. The button uses VS Code button/focus theme
variables and appears on hover/focus.

## Changes in 0.0.35

PDF header/footer vertical placement is configurable:
`mde.export.headerAscentPt` and `mde.export.footerDescentPt` accept 0-72 points.
Zero keeps Typst's default; positive values add `header-ascent`/`footer-descent`.
Defaults preserve existing PDFs.

## Changes in 0.0.34

The imported custom theme folder is now watched. After Import or Reload, changes
to `.json` files in that folder are debounced (500 ms), revalidated and written to
the generated collection; the current theme name is preserved. The watcher is
disposed on deactivation. Reload remains available for manual refresh.

## Changes in 0.0.33

The generated TOC accepts an optional `oneMarkdown.toc.title` plain-text line
above the list. The stale-TOC CodeLens and update command compare the title as
part of the block, so changing it marks the TOC out of date.

## Changes in 0.0.32

Import Markdown Theme Folder now remembers the source folder in
`oneMarkdown.customThemeFolder`. **Reload Markdown Theme Folder** rescans that
folder, validates all files, rejects duplicate names, rewrites the combined
global-storage collection and keeps the current theme name when it still exists.
This is explicit reload, not a filesystem watcher.

## Changes in 0.0.31

PDF `mde.export.header` and `mde.export.footer` now accept embedded newlines
(`\n`); each line is escaped and joined with a Typst line break. The limit is
400 characters for header/footer. Title, author and keywords stay single-line
metadata.

## Changes in 0.0.30

**Import Markdown Theme Folder** scans a folder of JSON theme files, validates
single-theme and `themes`-collection shapes, rejects duplicate names, writes a
combined collection to extension global storage, and asks which theme to use.
This provides folder/gallery-style import without executing theme code. The
combined file is then referenced by `customThemePath`/`customThemeName`.

## Changes in 0.0.29

A custom theme file can now contain a `themes` array. Import shows a QuickPick
when multiple themes are present and stores the selected name in
`oneMarkdown.customThemeName`; an empty name uses the first theme or a
single-theme file. The collection is still data-only, fully validated, and
cached by path/mtime/name.

```json
{
  "themes": [
    { "name": "Warm", "light": { "...": "..." }, "dark": { "...": "..." } },
    { "name": "Cool", "light": { "...": "..." }, "dark": { "...": "..." } }
  ]
}
```

## Changes in 0.0.28

PDF page-number style is now configurable with `mde.export.pageNumberFormat`:
`number` (default, plain counter), `page` (`Page N`) or `page-of-total`
(`Page N of M`). The default output is unchanged. The formatted footer uses the
configured footer alignment/font size and the same context-aware counters.

## Changes in 0.0.27

PDF page header/footer layout is now configurable: `mde.export.headerAlign` and
`mde.export.footerAlign` accept `left`, `center` or `right`, and
`mde.export.headerFontSizePt` / `mde.export.footerFontSizePt` accept 6-12 pt
(default 8). Defaults preserve the previous centered 8pt output.

## Changes in 0.0.26

PDF text language is now configurable with `mde.export.language` (for example
`zh` or `zh-CN`). The tag is split into Typst `lang`/`region` parameters, so the
PDF info dictionary reports the requested language and line-breaking rules use
it. The setting is empty by default (Typst's default English).

## Changes in 0.0.25

PDF outline depth is now configurable with `mde.export.outlineDepth` (1-6,
default 6). Deeper headings are still rendered in the document but are excluded
from PDF bookmarks via Typst `heading(bookmarked: false)` rules. Defaults keep
the full heading outline.

## Changes in 0.0.24

PDF export now supports optional `mde.export.keywords`. A comma-separated setting
is written as Typst document keywords metadata (`Keywords` in the PDF info
dictionary); empty values remain omitted. Title/author keywords/outline are
covered by the PDF metadata regression.

## Changes in 0.0.23

PDF export now writes optional `mde.export.title` and `mde.export.author`
metadata using Typst's document metadata support. Both default empty. Heading
outlines/bookmarks were already produced by Typst from Markdown headings and are
now covered by a regression using PDF metadata/outline inspection.

## Changes in 0.0.22

Add a single-file custom theme workflow. **Import Markdown Theme** validates a
JSON file and sets `oneMarkdown.customThemePath` plus
`oneMarkdown.theme: "custom"`; **Export Markdown Theme** writes any built-in
theme or the loaded custom theme as JSON. The file must contain a name and
complete light/dark palettes of six-digit hex colors. No JavaScript is read or
executed. A missing or invalid custom file falls back to native Preview and
causes PDF export to fail with a clear message.

## Changes in 0.0.21

PDF export now supports opt-in single-line page headers and footers through
`mde.export.header` and `mde.export.footer`. Text is escaped and rendered at 8pt
in the paper's muted color. When `mde.export.pageNumbers` is enabled and a
footer exists, the page number is appended to the footer with a context-aware
counter; without a footer, Typst's default page numbering is used. Both default
to empty, so existing PDFs are unchanged.

## Changes in 0.0.20

Named themes now accept optional light/dark color overrides through
`oneMarkdown.themeOverrides`. Only six-digit hex colors and known palette keys
are applied; invalid or unknown values are ignored. The same overrides are
embedded in the Preview palette payload and used by PDF export. `auto` Preview
continues to leave native VS Code styling untouched; auto PDF uses the overrides
with its neutral light/dark palette.

```json
{
  "oneMarkdown.themeOverrides": {
    "light": { "accent": "#c15f3c" },
    "dark": { "accent": "#e08a68" }
  }
}
```

## Changes in 0.0.19

The generated table of contents is now configurable. `oneMarkdown.toc.maxDepth`
limits the heading levels included (1-6, default 6), and
`oneMarkdown.toc.numbered` switches from bullets to hierarchical numbered
entries (`1.`, `1.1.`, `1.2.`). The command and the stale-TOC CodeLens use the
same options, so changing either setting correctly reports an existing TOC as
outdated. Generation remains source-only and uses the existing marker/undo
behavior.

## Changes in 0.0.18

Fix a VS Code 1.147 host error in source list-editing context refresh. When a
document shrank and the editor still reported an active line past the new end,
the resolver called `TextDocument.lineAt` with an invalid line. The active line
is now clamped before line lookup in both context resolution and the primary
selection check. A regression covers a stale line after a document shrink. The
installed-host suite also passed on VS Code 1.147.0, including commands, quick
edits, source lists, tables and footnote navigation.

## Changes in 0.0.17

PDF details summaries now accept a safe inline HTML subset: `<strong>/<b>`,
`<em>/<i>`, `<code>`, `<br>` and attribute-free `<span>` are converted to the
corresponding Markdown/Typst styling without passing raw HTML through. Other
tags, nested code HTML and unbalanced tags fail with `unsupported-details`.

PDF tables and themes received finishing touches: header rows and alternating
body rows use the active palette (`tableHeader`/`surface`), and
`mde.export.pageNumbers` adds opt-in page numbers. The default remains off, so
existing PDFs are unchanged unless requested.

## Changes in 0.0.16

Markdown **Format Selection** now works through a registered range formatting
provider. It formats only complete top-level blocks fully covered by the
selection — paragraphs, lists, tables, blockquotes, fenced/indented code and
rules. A selection that cuts a block in half is left unchanged, raw HTML and
math blocks are skipped, and text outside the selected blocks is never
rewritten. The provider reuses the offline Prettier core and keeps CRLF/LF,
EOF newline state, cancellation and document-version guards.

`pnpm package` now keeps only the current VSIX and checksum in `dist/`: it
writes `one-markdown-0.0.16.vsix.sha256`, then removes older
`one-markdown-*.vsix` and checksum files. Cleanup runs only after the new
package passes the size budget and checksum write.

## Changes in 0.0.15

The extension now targets **VS Code 1.147** (`engines.vscode: ^1.147.0`).
Type definitions use the latest published `@types/vscode` 1.146.0; no
1.147-specific public API is needed by this release.

PDF export now supports `<details>` / `<summary>` sections. The content is
always expanded in PDF, with the summary rendered as a bold accent line and the
body inside a bordered surface block. Blank-line-separated Markdown bodies,
compact single-block HTML, nested details, Markdown summaries, tables, lists,
links and code are supported. Malformed or unclosed details fail with
`unsupported-details`; other raw HTML remains rejected.

VS Code 1.147 renders `<details>` as collapsible sections in the native
Markdown Editor. Named Preview themes also color `details`/`summary`. The
native table cell-by-cell editor is left untouched: one-markdown's table
commands and formatter remain source-only.

## Changes in 0.0.14

Markdown rendering now has an explicit palette layer. Preview continues to
follow VS Code exactly in the default `auto` mode. Setting
`oneMarkdown.theme` or running **one-markdown: Select Markdown Theme** switches
to embedded Drake, Vue, Claude-like, or GitBook palettes; each theme has a
light and a dark variant selected from the active VS Code color theme. The same
palette is applied to PDF export, including headings, links, inline and block
code, borders and diagrams. Named themes are palette-level interpretations, not
a wholesale import of Typora CSS or layout.

## Changes in 0.0.13

PDF export now honors VS Code's built-in `markdown.math.macros` setting. A
formula that relies on a configured command such as `\RR` renders in Preview
and PDF instead of failing as an undefined control sequence. Macros with
`#1`–`#9` arguments are supported. The setting is validated before the PDF
worker starts: malformed names, non-string or oversized expansions, invalid
argument references, and direct or indirect macro cycles fail with
`invalid-math-macros`; no PDF is written. Macros are expansion-only and cannot
read files or the network. See
[PDF math macros](docs/acceptance/math-macros-review.md).

The same candidate resolves Windows-style document paths correctly on
non-Windows hosts and makes the Poppler-dependent raster tests skip explicitly
when the external tool is unavailable. These are development and test-host
corrections, not a cross-platform UI claim.

## Changes in 0.0.12

PDF export now holds its single-operation guard from document selection through
the destination dialog and file write. Repeated invocation cannot start a second
export while the first dialog is open. A cancellation received after rendering
finishes but before writing prevents the output file from being overwritten.
Once a file write has started, the filesystem operation cannot be cancelled.
These command-flow regressions do not establish physical Cancel-button or
notification acceptance; those UI checks remain outstanding.

## Changes in 0.0.11

This candidate fixes six confirmed audit findings: TOC markers inside literal
examples are protected; generated heading anchors remain unique; removing all
headings clears the old generated TOC; a footnote inserted at the end of prose
stays attached to that prose; unavailable or rejected source editing and footnote
rename commands explain why; and commands from Preview offer explicit document
selection when the public API cannot identify the target.

These fixes do not expand source-only commands into the native visual editor.
Preview task checkboxes remain static. Format on Save and automatic Typst input
conversion remain opt-in. Passing automated tests does not establish that every
physical interaction or platform has been verified.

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

## Diagram controls

Each rendered diagram provides keyboard-accessible zoom out, reset, zoom in,
and refresh controls. In Preview, `Alt` plus the mouse wheel also zooms the
diagram under the pointer. Refresh restores the latest Markdown source.

## Table formatting and editing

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
menu exposes **one-markdown: Edit Table**. It can insert a row before or after,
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

Pele 1.13.0 and WaveDrom 3.5.0 are bundled and render offline. Code-block
content remains canonical Markdown. Diagram code is parsed as data and is never
executed as JavaScript. Native Editor code-block editors require a trusted
workspace.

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

- **one-markdown: Convert Selected Typst Formula to LaTeX**
- **one-markdown: Paste Typst Formula as LaTeX**

Ordinary Preview paste remains unchanged. The extension does not patch private
Editor DOM or inject a Typst renderer.

A `typst` fence remains an ordinary code block in Preview, the native Markdown
Editor, and PDF export. The PDF implementation uses Typst as a private
typesetting compiler; users do not need to know that implementation detail.

`mde.exportPdf` converts the current `TextDocument` snapshot and compiles an
offline PDF using a bundled compiler, templates, MathJax for `$` formulas, and
fonts. Opening or editing ordinary Markdown does not initialize the PDF
compiler. The first PDF export can take several seconds while the compiler,
fonts, and any required math support initialize; later exports in the same
extension process reuse that runtime until it idles out. The compiler runs as
WebAssembly in a dedicated Node worker and uses CPU and memory while exporting.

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
sequences that the bundled offline fonts cannot render reliably fail with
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

Use the Command Palette command **one-markdown: Select Markdown Theme** to pick
a theme. **Import Markdown Theme** accepts a file like:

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
| Pele Mermaid | Yes, markdown-it plugin | Yes, static code-block provider |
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
| Zoom/reset/refresh | Yes | Yes, inside block editor |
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
command manifest. The suite loads the bundled PDF compiler,
generates a real PDF, and checks content for tables, LaTeX formulas,
diagrams, images, code, links, and footnotes.

Markdown files expose an offline Prettier-based document formatter. Choose
**one-markdown** in VS Code's **Format Document With...** picker if you want to
use it for normal Format Document or format-on-save. The extension does not
change `editor.defaultFormatter` or `editor.formatOnSave`; an existing Prettier
selection remains authoritative. The explicit `one-markdown: Format Document`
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

The packaged extension is written to
`dist/one-markdown-0.0.36.vsix`. Install it with:

```sh
code --install-extension dist/one-markdown-0.0.36.vsix
```

`pnpm package` keeps only the current candidate in `dist`: after a successful
package it removes older `one-markdown-*.vsix` and checksum files and writes a
fresh `<name>-<version>.vsix.sha256`. Current candidate: 0.0.36. Historical package hashes in project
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
