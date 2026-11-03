# Footnote source navigation and maintenance

Updated: 2026-11-04 (Asia/Shanghai)

## Scope

This feature adds source Markdown operations for labeled footnotes:

- jump from a `[^label]` reference to its `[^label]:` definition;
- find references from either a reference or a definition;
- explicitly report missing definitions and duplicate definitions;
- rename one unambiguous label across all effective references and its
  definition.

The existing Preview renderer and back-reference behavior are unchanged.
`src/document/footnotes.ts` remains responsible for insertion and Preview
continues to use `markdown-it-footnote`.

The implementation is source-only:

- [footnote-navigation.ts](../src/document/footnote-navigation.ts)
- [footnote-navigation-service.ts](../src/extension/footnote-navigation-service.ts)

It does not access private DOM in the native visual Markdown Editor.

## Native Markdown Editor limitation (VS Code 1.144)

The user reported literal footnote syntax in the editable Markdown Editor.
That view does not use the extension's MarkdownIt renderer. Its bundled parser
and AST/view support math, tables, task items and strikethrough, but not
footnote reference/definition nodes. The native editor therefore keeps the
footnote source as ordinary text rather than rendering a numbered reference
and definition section.

`extendMarkdownIt`, Preview styles and Preview scripts apply to Markdown
Preview. The code-block editor provider only replaces fenced blocks. None of
these public hooks adds native inline footnote syntax. one-markdown does not
patch the installed editor, private DOM or bundled parser to bypass this limit.

Use source editing with Markdown Preview to the side for rendered footnotes.
The source F12/reference/rename commands do not imply those operations work
from the native visual cursor. Preview footnote links and PDF footnotes were
physically checked in 0.0.7; the 0.0.9 packaged PDF task/math fixture also retains
the footnote. On 2026-11-02 the user explicitly excluded native visual-editor
body footnote rendering from scope. It is not pending implementation or a
completion gate. No custom body editor will be built for this feature. Source
maintenance, Preview rendering and PDF footnotes remain in scope.

Official integration reference:
[Markdown Preview extensions](https://code.visualstudio.com/api/extension-guides/markdown-extension).
The installed 1.144 source at
`extensions/markdown-language-features/markdown-editor-src/editor.ts` constructs
the native `EditorView` independently of the Preview renderer. Replacing that
view with a custom editor would be a separate architectural change, rather
than a small footnote-renderer fix.

The official `@vscode/markdown-editor@0.0.2-0` source map provides corroborating
parser/AST/view source: `_micromarkAdapter.ts` enables math, tables, tasks and
strikethrough; `ast.ts` and `blockView.ts` have no footnote nodes or views.
See the [official package source](https://github.com/microsoft/vscode-packages/tree/main/vscode-team-tools/packages/markdown-editor).
The installed 1.144 bundle separately has no `gfmFootnote`,
`footnoteReference` or `footnoteDefinition` identifiers. This source audit and
the user's native-editor report are separate from a parent native screenshot
reproduction: the window was minimized and the attempted recovery reported
user input, so the coordinator stopped UI actions.

## VS Code 1.144 capability audit

The extension package sets `markdown.validate.enabled` to true through
`configurationDefaults`. A real isolated VS Code 1.144 probe confirmed that the
effective default is true.

The same probe found these gaps in the built-in source Markdown language
service:

| Location | Definition | References | Document links |
| --- | --- | --- | --- |
| Footnote reference | none | two footnote references | none |
| Footnote definition | none | none | none |
| Ordinary reference definition | none | link reference and definition | none |

The built-in validation also treats valid footnote references as missing
ordinary links:

```text
link.no-such-reference: No link definition found: '^note'
```

This happens even when a matching `[^note]:` definition exists. VS Code does not
provide an API for an extension to filter another extension's diagnostics.
Version 0.0.10 replaces this inaccurate native reference-only check by default:

- `markdown.validate.referenceLinks.enabled` defaults to `ignore`; native file
  and heading/fragment checks remain enabled.
- The bundled markdownlint MD052 rule defaults to `shortcut_syntax: true`,
  accepting defined labeled footnotes and reporting missing footnote, full,
  collapsed and shortcut references. Code and front matter are excluded.
- User/workspace settings and explicit markdownlint rule overrides still win.
  No global or workspace settings file is rewritten. If reference validation is
  explicitly set to warning/error, the native false positive can still appear.
- Existing source-only missing/duplicate footnote checks remain available.
  There is no second background footnote diagnostic collection.

The source audit and probe below describe the native 1.144 limitation, not the
new default reference-checking behavior. Body rendering in the native visual
editor remains excluded from scope.

Probe evidence:

```text
.acceptance/footnotes/latest-probe.json
```

## Public API

The pure core API is:

```ts
import {
  findFootnoteAt,
  findFootnoteDefinition,
  findFootnoteReferences,
  inspectFootnoteProblems,
  inspectFootnotes,
  planFootnoteRename
} from "./document/footnote-navigation";
```

- `inspectFootnotes(source)` returns ordered reference and definition
  occurrences with the full syntax range, label-only range, line, and label.
- `findFootnoteAt(index, offset)` resolves the occurrence containing a source
  offset.
- `findFootnoteDefinition(index, label)` returns the first indexed definition.
- `findFootnoteReferences(index, label)` returns all references for an exact,
  case-sensitive label.
- `inspectFootnoteProblems(sourceOrIndex)` returns missing-definition and
  duplicate-definition problems. Unused definitions are intentionally not
  reported.
- `planFootnoteRename(source, offset, newLabel)` returns atomic label-only
  edits, or a typed refusal.

The VS Code service is:

```ts
import {
  FootnoteNavigationHost,
  createFootnoteNavigationService
} from "./extension/footnote-navigation-service";
```

`FootnoteNavigationHost` registers:

- a Markdown definition provider;
- a Markdown reference provider;
- a Markdown rename provider;
- `mde.footnote.check`;
- `mde.footnote.rename`.

Root activation integration:

```ts
context.subscriptions.push(new FootnoteNavigationHost());
```

This integration is present in the current 0.0.2 source:

- `src/extension.ts` constructs `FootnoteNavigationHost`;
- `package.json` declares the two explicit commands and their activation
  events;
- `scripts/build.mjs` includes the core and service test entries;
- `test/extension.test.ts` checks the source-only enablement.

The host does not require `ExtensionContext` and does not read workspace
configuration. All providers and commands require the active source Markdown
TextEditor. A native visual Editor cannot invoke a private source write through
this service.

## Commands and keybindings

The integrated manifest commands are:

```json
[
  {
    "command": "mde.footnote.check",
    "title": "Check Footnote Definitions",
    "category": "one-markdown",
    "enablement": "editorLangId == markdown && activeEditor == workbench.editors.files.textFileEditor"
  },
  {
    "command": "mde.footnote.rename",
    "title": "Rename Footnote",
    "category": "one-markdown",
    "enablement": "editorLangId == markdown && activeEditor == workbench.editors.files.textFileEditor && !editorReadonly"
  }
]
```

The matching `onCommand` activation events and Command Palette entries are
also registered. The check command intentionally does not require
`editorTextFocus`: its manifest permits use from the Command Palette while the
active source Markdown document is stable, including read-only documents.
Rename requires a writable source editor. Actual Palette UI interaction remains
a separate acceptance item.

No new keybindings are required:

- F12 uses the registered definition provider;
- Shift+F12 uses the registered reference provider;
- F2 uses the registered rename provider.

Those standard keys remain user-configurable by VS Code.

## Navigation behavior

The footnote scanner uses markdown-it block context and excludes:

- leading closed YAML front matter;
- fenced code;
- indented code;
- HTML blocks and inline HTML tags/comments;
- inline code spans;
- escaped `\[^label]` text;
- inline image labels and reference-link labels;
- link destinations and autolinks.

Top-level definitions and definitions nested under ordinary blockquote or list
container prefixes are indexed. Definition labels are case-sensitive, matching
`markdown-it-footnote`. A definition body may contain multiple paragraphs;
navigation targets the definition label line and rename changes only the label.

Definition provider behavior:

- from a reference, return the matching definition location;
- from a definition, return no definition.

Reference provider behavior:

- from either a reference or definition, return all references for the label;
- include the definition when VS Code requests the declaration;
- do not return results when the request did not originate from the active
  source TextEditor.

## Explicit checks

`mde.footnote.check` reports:

- one missing-definition problem for each referenced label with no definition;
- one duplicate-definition problem for each label with more than one definition.

It does not report unused definitions. Results are presented only after explicit
invocation. The feature does not register a diagnostic collection, so it adds no
background warning noise.

## Rename behavior

The rename provider and `mde.footnote.rename` command require:

- one unambiguous definition for the current label;
- no existing reference or definition using the new label;
- a non-empty label containing no whitespace or `]`;
- all changes to be planned from one source snapshot.

The rename edits only label bytes inside effective references and the single
definition. It preserves:

- definition paragraphs and formatting;
- escaped examples;
- fenced and indented code;
- HTML and front matter;
- CRLF or LF line endings;
- unrelated references and definitions.

`mde.footnote.rename` captures the document version and complete selection array
while prompting for the new label. It rejects the operation if either changes.
All replacements are applied through one `editor.edit` transaction with
`undoStopBefore` and `undoStopAfter`; one undo restores the original source.

Duplicate or missing-definition labels are refused because a whole-document
rename would otherwise be ambiguous. The explicit check command should be used
to resolve them first.

## Verification

The isolated unit/service build writes only beneath `.acceptance/footnotes`:

```powershell
pnpm exec esbuild test/footnote-navigation.test.ts `
  --bundle --platform=node --format=cjs --target=node22 --sourcemap `
  --outfile=.acceptance/footnotes/out/footnote-navigation.test.cjs

pnpm exec esbuild test/footnote-navigation-service.test.ts `
  --bundle --platform=node --format=cjs --target=node22 --sourcemap `
  --alias:vscode=./test/footnote-navigation-vscode-mock.test.ts `
  --outfile=.acceptance/footnotes/out/footnote-navigation-service.test.cjs

node --test `
  .acceptance/footnotes/out/footnote-navigation.test.cjs `
  .acceptance/footnotes/out/footnote-navigation-service.test.cjs
```

Current isolated result: **14/14 tests pass**.

Coverage includes:

- literal, front-matter, escaped, link, and container context;
- multiple references, blockquote/list definitions, and case-sensitive labels;
- missing and duplicate explicit checks;
- successful and refused renames;
- multi-paragraph definition and CRLF preservation;
- source-only provider gating;
- one edit callback and undo-stop configuration;
- version/selection guard during rename input.

A real VS Code 1.144 extension-development harness independently verified:

- footnote definition provider: F12 target found;
- footnote reference provider: two references plus declaration found from a
  definition;
- rename across references and definition;
- one undo restoring the exact original CRLF source;
- no background footnote diagnostic collection from one-markdown.

Evidence:

```text
.acceptance/footnotes/latest-host.json
```

## Not included

- Rendering changes or Preview back-reference changes;
- automatic background diagnostics;
- anonymous inline footnotes `^[...]`;
- whole-document link validation replacement;
- automatic file-move link updates;
- changes to the existing insertion command;
- native visual Editor editing or private DOM access;
- a custom keybinding, default formatter, global setting, automation, or release.
