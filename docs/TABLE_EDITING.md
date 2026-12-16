# Source GFM table editing

This feature edits an existing GFM table through the active Markdown **source
editor**. It inserts or deletes body rows and columns, and sets a column's left,
center or right alignment. It uses the existing table formatter without changing
that formatter's implementation.

The native visual Markdown Editor's table controls remain the host's responsibility.
VS Code 1.147 adds native cell-by-cell table editing there; this service does not
intercept it. This service requires a public `TextEditor` selection and a matching
active `TabInputText`; it does not access private visual-editor DOM, infer a visual
selection from a retained source editor, or add title-bar buttons. Desktop command,
menu and real undo acceptance are separate from the algorithm and service tests
recorded below.

## Spreadsheet exchange

**Convert CSV Selection or Clipboard to Table** and **Convert Excel TSV Selection
or Clipboard to Table** consume complete selected lines. On an empty line with
no selection the explicit command reads plain text from the clipboard. The first
row supplies the header. Use a rectangular range of 2–64 columns, up to 999
rows and 512 Ki characters. Quoted fields support doubled quotes and line
breaks. A line break becomes `<br>`, also recognized by HTML and PDF export.
The source edit is one undo step.

**Copy Table as CSV** and **Copy Table for Excel (TSV)** copy the current
top-level GFM table as plain cell values without the separator row. Inline
formatting and link targets are omitted. Formula-like prefixes receive a
leading apostrophe for spreadsheet safety. Negative decimal numbers stay
numeric. No workbook, macros or external spreadsheet process are opened.

## Operations and selection

Use one cursor, or one selection entirely within one source cell. Cross-cell,
cross-row and multiple selections are rejected. Offsets and all line, row and
column indices in the APIs below are zero-based UTF-16 positions.

| Operation | Behavior |
| --- | --- |
| Insert row before/after | Inserts an empty body row beside the selected body row. From the header or delimiter, both choices insert the first body row after the delimiter. |
| Delete row | Deletes the selected body row. The last body row can be removed, leaving the header and delimiter. Header and delimiter deletion is refused. |
| Insert column before/after | Inserts an empty column in the header and all body rows, plus an unaligned delimiter cell. |
| Delete column | Removes the selected column from every source row, including the delimiter. Keeps at least two columns because the existing formatter requires two. |
| Align left/center/right | Changes only the selected column's alignment semantics. The formatter may adjust spacing throughout the selected table. |

The service lets VS Code track the live selection rather than moving it after an
asynchronous edit. The pure planner also returns a suggested cursor offset for
clients that can safely use it.

## Source mapping and validation

`src/document/table-editing.ts` uses markdown-it's GFM block parser. An observer
registered immediately before the existing `table` rule records `bMarks` and
`tShift` while quote and list containers have adjusted them. The observer never
authorizes an edit by itself: actual `table_open` and `tr_open` tokens and their
source maps must confirm every mapped table row and cell.

The implementation then:

1. Blanks leading closed frontmatter through the existing shared helper, retaining
   line numbers, and maps those lines back to the original source.
2. Separates container prefixes from raw cell text. Splits cell separators using
   markdown-it's GFM behavior, including escaped pipes. A pipe in a code span
   must be escaped under GFM; backticks alone do not protect a pipe separator.
3. Plans the row, column or alignment change, calls `formatMarkdownTables` on
   only the logical table fragment, and restores each original container prefix.
   New body rows use the delimiter's continuation prefix, never a list marker.
4. Parses the complete proposed document again. Expected table cells, alignments
   and source maps must match; tokens outside the edited table, including their
   inline children and container structure, must retain their semantics.
5. Emits at most one replacement inside the original table bounds, trimming its
   common prefix and suffix. Text and line endings outside that range are copied
   unchanged. It never rewrites the whole document for a table operation.

Regular pipe-bounded and unbounded tables, Unicode cell text, escaped pipes,
escaped pipes in code spans, multi-backtick code spans, links and emphasis are
covered. Plain, quoted, list-item, ordered-list, nested-quote and quote/list tables
are covered, including CRLF source. Frontmatter, fenced or indented code, HTML
blocks and ordinary pipe-containing prose do not become editing targets.

The implementation deliberately refuses uncertain inputs instead of discarding
cells: unequal source cell counts (including GFM's implicit padding or ignored
extra cells), single-column tables, cross-cell selections, unsupported formatter
shapes, mixed line endings inside the edited table, lone CR, NUL, or any proposal
that fails the second parse. A valid GFM table can therefore render but still be
outside this initial editing subset. Inline HTML already inside a valid table cell
is preserved as cell content; HTML blocks containing table-like text are excluded.

Resource bounds are 2,097,152 source UTF-16 code units, 1,000 source lines per
table including header and delimiter, and 64 columns. Insertions cannot expand
past these bounds. A context query confirms a source mapping; an operation can
still be refused by the formatter or final semantic validation.

## Public API and command integration

The pure document module exports:

```typescript
getTableEditingContext(text, { start, end }): TableEditingContext | undefined
planTableEdit(text, { start, end }, operation): TableEditResult
```

`TableEditingContext` contains `startLine`, exclusive `endLine`, `row`, `rowKind`
(`header`, `delimiter`, `body`), `column`, `columnCount`, `bodyRowCount`,
`canDeleteRow` and `canDeleteColumn`. Source row 0 is the header, row 1 is the
delimiter, and rows 2 onward are body rows. A successful plan contains `edits`,
`cursorOffset` and the resulting `context`; a refusal contains `ok: false` and
`message`. The planner does not mutate its input or a document.

`src/extension/table-editing-service.ts` exports:

```typescript
editSourceTable(operation, argument?): Promise<SourceTableEditResult>
```

The service checks the active source tab, URI, Markdown language, open document
and single selection. It captures the version, source and selection direction,
then checks them immediately before entering the edit and again in the edit
callback. A context-menu URI for another document is refused. One
`TextEditor.edit` call uses `undoStopBefore: true` and `undoStopAfter: true`.
Rejected and unchanged operations do not write; host edit refusal or exceptions
produce a failure result. Any document change while VS Code commits the edit is
also subject to the host's versioned edit handling. The service does not register
commands, install keybindings, change user settings or intercept typing.

Results are `status: applied | unchanged | not-applicable | stale | failed`;
the last three also include a user-facing message. Context queries are silent;
refused command executions show a warning.

Pass the quoted argument to run a specific operation without the picker.

| Command and optional argument | Operation |
| --- | --- |
| `mde.table.insert` + `"insertRowBefore"` | `{ kind: "insert-row", side: "before" }` |
| `mde.table.insert` + `"insertRowAfter"` | `{ kind: "insert-row", side: "after" }` |
| `mde.table.deleteRow` | `{ kind: "delete-row" }` |
| `mde.table.insert` + `"insertColumnBefore"` | `{ kind: "insert-column", side: "before" }` |
| `mde.table.insert` + `"insertColumnAfter"` | `{ kind: "insert-column", side: "after" }` |
| `mde.table.deleteColumn` | `{ kind: "delete-column" }` |
| `mde.table.align` + `"alignLeft"` | `{ kind: "align-column", alignment: "left" }` |
| `mde.table.align` + `"alignCenter"` | `{ kind: "align-column", alignment: "center" }` |
| `mde.table.align` + `"alignRight"` | `{ kind: "align-column", alignment: "right" }` |

Use `oneMarkdown.tableEditingContext` for the source table submenu and
`oneMarkdown.tableCanDeleteRow` / `oneMarkdown.tableCanDeleteColumn` for deletion.
Refresh context on source-editor, selection, document and tab changes; recheck
inside command execution even if a menu context is stale. No title-bar actions
are needed. The worker implementing this module did not change root registration,
package files, formatter, image or list services.

## Regression evidence and reproduction

Permanent tests are `test/table-editing.test.ts` (10 cases) and
`test/table-editing-service.test.ts` (6 cases). They exercise the actual
markdown-it parser, existing formatter and bundled service. The service test
replaces only public VS Code APIs, verifies one edit transaction and explicit undo
boundaries, rejects stale versions and changed selections, handles host failures,
and confirms that a later live selection is not overwritten. Its undo stack is a
test double; it is not evidence of a desktop undo action.

The isolated run passed **24/24** tests: these 16 plus the existing formatter's
8 tests. No dependency was added. The service test compiles the service to memory
with the existing esbuild dependency, so its outer test bundle must keep
`esbuild` external; no extra VS Code mock build plugin is required.

```powershell
pnpm check
pnpm exec esbuild test/table-editing.test.ts --bundle --platform=node --format=cjs --target=es2022 --outfile=.acceptance/table-editing/table-editing.test.cjs
pnpm exec esbuild test/table-editing-service.test.ts --bundle --external:esbuild --platform=node --format=cjs --target=es2022 --outfile=.acceptance/table-editing/table-editing-service.test.cjs
pnpm exec esbuild test/table-formatter.test.ts --bundle --platform=node --format=cjs --target=es2022 --outfile=.acceptance/table-editing/table-formatter.test.cjs
node --test .acceptance/table-editing/table-editing.test.cjs .acceptance/table-editing/table-editing-service.test.cjs .acceptance/table-editing/table-formatter.test.cjs
```

Output stays under `.acceptance/table-editing`; these commands do not rebuild
root `out`. Root `scripts/build.mjs` and `scripts.test` entries, integrated suite
checks, desktop command/menu acceptance and the Git commit remain the coordinating
agents' responsibility. This document describes this source-table batch, not
completion of the whole all-in-one project.

## Independent integrated acceptance

The coordinator rebuilt and verified version 0.0.1 on Windows / VS Code 1.144:

- `pnpm check` and the rebuilt root suite: 203/203 passed.
- The isolated installed-package writing host passed, including table column
  centering, exact source restoration with one undo, and body-row insertion.
- The right-click submenu's visual interaction has not been independently tested.
- VSIX: 21,703,757 bytes (20.70 MiB), SHA-256
  `4d779e53638638a51a6b0518ef14902fead64ac0269f3d98b867078fabdf76cd`.
- All 15 packaged runtime/asset files checked against the build inputs matched.
  The archive contains 26 entries and no source, tests, local profiles or maps.

Local reports: `.acceptance/parent-table-root-tests.log`,
`.acceptance/parent-table-package.log`, and
`.acceptance/parent-table-writing-host-retest.log`. The writing harness compares
undo results to the document's actual pre-edit snapshot, including line endings.
