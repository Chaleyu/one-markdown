# Source Markdown quick editing

Updated: 2026-10-31 (Asia/Shanghai)

## Scope

This feature adds the common Markdown All in One source-editing commands that
VS Code 1.144 does not ship itself:

- bold, italic, strikethrough, and inline code;
- fenced code block;
- heading level up/down;
- inline link;
- task-list checkbox.

The implementation uses the active source `TextEditor`. It does not inspect or
modify the native visual Markdown Editor's private DOM, and it does not create
another document model, live-preview renderer, diagram renderer, PDF path, or
Typst feature.

The core is [markdown-editing.ts](../src/document/markdown-editing.ts). The
VS Code adapter is
[markdown-editing-service.ts](../src/extension/markdown-editing-service.ts).

## Reference behavior

The command semantics were derived from the actual
[yzhang-gh/vscode-markdown](https://github.com/yzhang-gh/vscode-markdown)
implementation at commit
`066996a8d053f0f8d69978663a41222417b352a8` (MIT:
Copyright (c) 2017 张宇). In particular, this implementation follows its
source behaviors for:

- wrapping/unwrapping emphasis markers;
- quick styling the word at a cursor;
- using list-body text for strikethrough quick styling;
- ATX heading marker changes;
- toggling task checkboxes; and
- wrapping selected text in a fenced block.

The local implementation is a smaller offset-based planner. It does not copy
the upstream visual decoration, math, completion, TOC, list interception, or
print systems.

The locally installed VS Code 1.144 `markdown-language-features` manifest was
also checked. It supplies the native visual editor and Markdown preview
commands, but not the All in One toggle set above. The source
`markdown-basics/language-configuration.json` contains auto-closing pairs; it
does not install commands that toggle these structures. This is the observed
gap that justifies the source-editing service.

## Public service API

Root activation integration is:

```ts
import {
  MarkdownEditingHost
} from "./extension/markdown-editing-service";

context.subscriptions.push(new MarkdownEditingHost());
```

`MarkdownEditingHost` registers all commands and owns the integration context.
It does not need a document URI argument and never searches `visibleTextEditors`
for a different editor. It requires all of the following:

1. `vscode.window.activeTextEditor` exists.
2. Its document language is `markdown`.
3. The active tab input is `TabInputText` for the same document URI.

The reusable service API is:

```ts
import {
  DefaultMarkdownEditingService
} from "./extension/markdown-editing-service";

const service = new DefaultMarkdownEditingService();
const result = await service.execute({
  kind: "inline",
  style: "bold"
});
```

`execute` returns one of:

- `{ status: "applied", plan }`
- `{ status: "unchanged", plan }`
- `{ status: "unavailable", message }`
- `{ status: "rejected", message }`

`MARKDOWN_EDITING_COMMANDS` is the canonical command metadata list.
`MARKDOWN_EDITING_CONTEXT_KEY` is
`oneMarkdown.markdownEditingContext`.

The pure planner can be used without VS Code:

```ts
import {
  planMarkdownEditing
} from "./document/markdown-editing";

const result = planMarkdownEditing({
  source,
  selections: [{ anchor: start, active: end }],
  operation: { kind: "inline", style: "italic" }
});
```

It returns minimal text edits and projected selections. It does not apply files
or access a workspace.

## Commands and default keys

The integration team owns root `package.json` and `src/extension.ts`. The required commands
are:

| Command | Title | Suggested default |
| --- | --- | --- |
| `mde.editing.toggleBold` | Toggle Bold | `ctrl+b`, macOS `cmd+b` |
| `mde.editing.toggleItalic` | Toggle Italic | `ctrl+i`, macOS `cmd+i` |
| `mde.editing.toggleStrikethrough` | Toggle Strikethrough | non-macOS `alt+s` |
| `mde.editing.toggleCodeSpan` | Toggle Inline Code | none |
| `mde.editing.toggleCodeBlock` | Toggle Code Block | none |
| `mde.editing.toggleHeadingUp` | Increase Heading Level | `ctrl+shift+]` |
| `mde.editing.toggleHeadingDown` | Decrease Heading Level | `ctrl+shift+[` |
| `mde.editing.toggleLink` | Toggle Inline Link | none |
| `mde.editing.toggleTask` | Toggle Task List | non-macOS `alt+c` |

Commands should have category `one-markdown` and a source Markdown enablement.
Code-span, code-block, and link deliberately have no contributed shortcut.

Every suggested default keybinding should include:

```text
editorTextFocus &&
!editorReadonly &&
editorLangId == markdown &&
activeEditor == workbench.editors.files.textFileEditor &&
oneMarkdown.markdownEditingContext
```

The host sets `oneMarkdown.markdownEditingContext` to true only for an active
source Markdown tab without `yzhang.markdown-all-in-one` installed. Therefore:

- installing All in One suppresses one-markdown's same-key defaults;
- explicit user keybindings for the `mde.editing.*` commands still work;
- Command Palette entries remain available for explicit invocation;
- one-markdown does not change global keybindings or another extension's
  bindings.

This is a coexistence policy, not a claim that the combined real VS Code
keyboard sequence has already passed acceptance.

## Editing behavior

### Inline styles

With a non-empty selection, bold/italic/strikethrough wrap the selection. If
the selection or the immediately surrounding source already has the matching
marker, the marker is removed. Applying the same command again reverses the
first edit.

Inline formatting requires the selection to stay within one Markdown inline
block. A selection that crosses separate paragraphs, list items, or other block
structures is rejected without changing the source. A soft line break inside
one paragraph remains supported. Splitting one multi-block selection into
separate inline edits is intentionally not inferred because it would change
the selected structure and can alter list or heading meaning.

With an empty cursor, the planner quick-styles the adjacent word. If there is no
word, it inserts an empty pair and puts the caret between the markers.
Strikethrough also mirrors the upstream list-body behavior: a cursor in a list
or task item styles the remaining body of that item.

Inline code chooses a backtick run longer than any run inside the selected text.
When punctuation would make the boundary ambiguous, it adds the CommonMark
padding space. Choosing inline code inside a complete code span removes that
span. Partly overlapping or unmatched backtick context is rejected.

### Headings

Heading up inserts `# ` on an ordinary line, adds one `#` to levels 1-5, and
leaves level 6 unchanged. Heading down removes one `#`, or removes the complete
`# ` marker from a level-1 heading. The planner edits ATX marker offsets only.
It does not rewrite Setext headings, reflow content, or alter line endings.

Thematic breaks and literal blocks are refused.

### Task lists

For selected existing tasks, the first task determines the target checked
state. Other tasks in the opposite state are changed, matching the upstream
command's group behavior. A newly encountered plain list item gets an unchecked
`[ ] ` marker. Empty or non-list lines are unchanged.

### Code blocks

A non-empty selection is wrapped with triple-backtick fences. A selected fence
can be removed only when the complete block, including both fences, is
selected. Partial edits inside a fence are refused.

An empty cursor inserts an empty triple-backtick fence pair with the caret in
the blank content line. Inserted line breaks use CRLF when the source contains
CRLF.

### Links

The link command wraps selected text, or the word at the cursor, as
`[label]()`, then puts the caret inside the empty destination. An inline link
containing the selection can be toggled back to its label. Images, autolinks,
reference definitions, and reference-style links are left for their existing
host or future dedicated workflows.

## Safety and application

The planner protects:

- leading closed YAML front matter;
- fenced code;
- indented code;
- HTML blocks;
- inline HTML tags and comments;
- inline code spans;
- thematic breaks for heading changes.

The source is not parsed and serialized back. Edits cover only the target
markers, selected content, or the explicit code-block/header range needed for
the command. Source outside those ranges is byte-preserved.

Multi-selection rules:

- each selection is planned against the same immutable source snapshot;
- overlapping selections are rejected;
- exact duplicate edits are coalesced;
- all non-overlapping edits are passed to one `editor.edit` callback;
- `undoStopBefore` and `undoStopAfter` are both true;
- the complete selection array is restored after the edit and keeps anchor and
  active direction where the operation permits.

The adapter rechecks the document version immediately before applying the edit.
It does not retry with stale offsets.

## Verification

The isolated acceptance build is under `.acceptance/editing`; it does not
rebuild or write root `out/`:

```powershell
pnpm exec esbuild test/markdown-editing.test.ts `
  --bundle --platform=node --format=cjs --target=node22 `
  --outfile=.acceptance/editing/out/markdown-editing.test.cjs

pnpm exec esbuild test/markdown-editing-service.test.ts `
  --bundle --platform=node --format=cjs --target=node22 `
  --alias:vscode=./test/support/vscode-list-mock.ts `
  --outfile=.acceptance/editing/out/markdown-editing-service.test.cjs

node --test `
  .acceptance/editing/out/markdown-editing.test.cjs `
  .acceptance/editing/out/markdown-editing-service.test.cjs
```

Current isolated result: **19/19 tests pass**. Coverage includes:

- all nine command operations and public host registration;
- multiple selections in one edit call and one undo policy;
- overlapping and invalid selection refusal;
- source editor versus native visual editor gating;
- fenced, indented, inline, HTML, and front-matter protection;
- LF/CRLF code-block insertion and heading preservation;
- cursor/selection projection and reversed selections;
- inline backtick delimiter and padding behavior.

The bundled planner was also timed with Node 22 on a synthetic 48,000-byte
Markdown document containing headings, inline syntax, and tasks. Twenty
in-process bold quick-style plans produced one minimal edit with p50
`12.933 ms`, p95 `25.383 ms`, and max `67.314 ms`. This measures the
command-time planner in isolation, including its Markdown literal-context
parse. It is not extension-host or typing-loop latency.

## Remaining acceptance

- The integration team must register the commands, keybindings, and activation host.
- A trusted real VS Code 1.144 source Editor must verify physical key input,
  one-step undo/redo, multi-cursor behavior, and menu/keymap conflicts.
- The combined install with Markdown All in One still needs an independent
  keyboard test. The contributed-key `when` clause deliberately avoids the
  overlap, but this has not yet been exercised in a real host.
- This work does not change the formatter provider, image insertion, global
  keybindings, default formatter, format-on-save, or publishing state.
