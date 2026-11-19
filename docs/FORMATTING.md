# Whole-document Markdown formatting core

Updated: 2026-11-01 (Asia/Shanghai)

## Scope

`src/document/markdown-formatter.ts` provides a pure, asynchronous formatting
core:

```ts
import { format } from "./document/markdown-formatter";

const formatted = await format(markdown, {
  printWidth: 80,
  tabWidth: 2,
  useTabs: false,
  proseWrap: "preserve",
  endOfLine: "auto"
});
```

The API accepts one in-memory Markdown string and a narrow options object. It
does not read the active document, resolve `.prettierrc`, inspect workspace
settings, execute JavaScript configuration, or write files.

This is whole-document formatting requested by the user. It is separate from
markdownlint safe fixes and from the existing table-only command.

## Dependency and package cost

The formatter uses:

```json
{
  "prettier": "3.9.10"
}
```

No additional parser or plugin package is required. Prettier includes both the
standalone entry point and Markdown plugin.

Verified from npm metadata and an isolated install:

| Item | Actual value |
| --- | --- |
| License | MIT |
| Copyright | James Long and contributors |
| Node engine | `>=14` |
| Runtime dependencies | none |
| Optional dependencies | none |
| Peer dependencies | none |
| Published package unpacked size | 9,959,033 bytes |
| `standalone.mjs` | 81,957 bytes |
| `plugins/markdown.mjs` | 293,233 bytes |
| Minified CJS bundle using only Prettier's standalone and Markdown entries | 373,972 bytes |
| Formatter core bundle including existing `markdown-it` token guard | 735,708 bytes |

The final package must retain Prettier's MIT notice. The isolated dependency
and measurement workspace is `.acceptance/formatting`.

## Formatting behavior

- The parser is fixed to `markdown`.
- The explicit `prettier/plugins/markdown` plugin is loaded from the bundle.
- `embeddedLanguageFormatting` is forced to `off`; callers cannot override it.
- `proseWrap` defaults to `preserve`.
- `endOfLine` defaults to `auto`, preserving the document's existing LF or
  CRLF convention.
- Options are limited to `printWidth`, `tabWidth`, `useTabs`, `proseWrap`, and
  `endOfLine`.
- Parser, plugin, file path, configuration, and embedded formatter options
  cannot be injected through the public API.

The regression suite covers:

- Whole-document formatting and byte-stable second formatting.
- LF and CRLF endings.
- GFM tables, reference links, footnotes, Chinese text, emphasis, and inline
  code.
- Exact fenced content for Mermaid, WaveDrom, and Typst.
- Blockquote- and list-nested fenced code with unchanged rendered HTML.
- Exact inline-code and `<pre>` content.
- Validation failures for invalid public options.
- No loading or execution of a workspace `.prettierrc.cjs`.

## Literal-code safety

The guard parses both source and formatted output with the project's mature
`markdown-it` parser. It compares the resulting `fence`, `code_block`,
`code_inline`, and HTML `<pre>` token content. This covers fences nested in
blockquotes and lists without relying on line-oriented regexes. It does not
compare raw rendered-HTML strings, so ordinary prose wrapping is not treated as
a code change.

If Prettier would change fenced, indented, inline or `<pre>` code content,
`format()` rejects with `MarkdownFormatError` and code
`LITERAL_CODE_CHANGED`; the caller must not apply an edit.

GFM table cells should still escape a literal pipe inside inline code:

```markdown
| Name | Value |
| --- | --- |
| code | `a\|b` |
```

This is explicit GFM source syntax and avoids ambiguity between cell separators
and code-span content.

## Error model

`MarkdownFormatError.code` is one of:

- `INVALID_SOURCE`: source is not a string.
- `INVALID_OPTIONS`: a public option is outside its accepted range.
- `FORMAT_FAILED`: Prettier rejected malformed or unsupported input.
- `LITERAL_CODE_CHANGED`: formatting would alter literal code content.

Integration code should keep the original document and show a diagnostic or
notification when formatting rejects.

## Current VS Code integration

The fixed 0.0.4 package, introduced in 0.0.0 and retained through 0.0.4,
registers:

- `one-markdown: Format Document` (`mde.formatDocument`).
- A Markdown document formatting edit provider and a Markdown range formatting
  edit provider through `src/extension/formatting-service.ts`.

The provider reads
`oneMarkdown.formatting.printWidth`, `.proseWrap`, `.tabWidth` and `.useTabs`;
when invoked through VS Code it uses the caller's `tabSize` and
`insertSpaces`. `endOfLine` remains `auto`. Both the provider and explicit
command reject stale document versions.

The manifest does not change `editor.defaultFormatter` or
`editor.formatOnSave`. Users select this provider when choosing between it and
the Prettier extension; format-on-save operates only when the user has already
enabled it and selected this provider.

## Range formatting

Since 0.0.16 the extension registers a Markdown
`DocumentRangeFormattingEditProvider`. **Format Selection** uses
`src/document/markdown-blocks.ts` to obtain top-level MarkdownIt source maps,
then formats only blocks whose complete line range is covered by the selection.
A selection that starts or ends inside a paragraph, list, table or fence is left
unchanged. Raw HTML and math blocks are excluded because formatting them as
Markdown fragments could alter literals.

Each complete block is sent to the same Prettier core independently. The
provider preserves the document's CRLF/LF convention, skips blocks that format
to identical bytes, keeps the no-final-newline state for a block at EOF, and
rechecks cancellation and document version after every asynchronous format.
Edits are returned only for the selected block ranges; text outside them is not
rewritten. Existing Format Document and format-on-save behavior are unchanged.

The pure core module itself still does not register providers, read settings or
implement format-on-save; the VS Code adapter is a separate integration.

## Verification

The root dependency is owned by the package owner. The core can be type-checked
and tested without rebuilding the root `out/` directory by pointing the
isolated acceptance config at `prettier@3.9.10`:

```powershell
node node_modules/typescript/bin/tsc -p .acceptance/formatting/tsconfig.json
node_modules/.pnpm/@esbuild+win32-x64@0.28.2/node_modules/@esbuild/win32-x64/esbuild.exe `
  test/markdown-formatter.test.ts --bundle --platform=node --format=cjs `
  --target=node22 --outfile=.acceptance/formatting/out/markdown-formatter.test.cjs `
  --alias:prettier/standalone=./.acceptance/formatting/node_modules/prettier/standalone.mjs `
  --alias:prettier/plugins/markdown=./.acceptance/formatting/node_modules/prettier/plugins/markdown.mjs
node --test .acceptance/formatting/out/markdown-formatter.test.cjs
```

Current isolated core result: 10/10 tests pass and TypeScript 7 type-checking
passes.

The dedicated VS Code 1.144 formatting host was historically rerun against the
`one-markdown-0.0.1.vsix` with SHA-256
`4D779E53638638A51A6B0518EF14902FEAD64AC0269F3D98B867078FABDF76CD`.
Evidence: `.acceptance/formatting-host/result.json`.

- Document formatting provider returned three edits and produced the expected
  text.
- Large fixture formatting returned edits.
- Explicit `mde.formatDocument` produced the expected text.
- Isolated format-on-save produced the expected text after the test enabled
  `editor.formatOnSave`.
- The formatter module was not loaded after ordinary Markdown open and loaded
  only when formatting was requested.

## Formatter coexistence and user choice

The final fixed `one-markdown-0.0.4.vsix` was exercised in isolated
`prettier` and `all-four` folder hosts. Both workspaces remained untrusted and
the harness did not answer or bypass the trust prompt. Test settings were
written only into each copy:

- `editor.formatOnSave = true`
- `editor.defaultFormatter` selected one-markdown or Prettier explicitly
- one-markdown used print width 24 with `proseWrap: "never"`
- Prettier used print width 24 with `proseWrap: "always"`

Both selections completed one real `TextDocument.save()` in each profile,
produced the expected text, and made zero edits after save. The two output
texts differed. The formatter picker UI itself was not clicked.

An initial cold-start `prettier` profile left the inserted trailing space after
saving; a clean rerun passed. The prepared-provider runs above probe the
selected provider before the real save, so they do not establish cold-first-save
correctness.

A separate public-API investigation now distinguishes formatter-cold and
activation-cold runs. The activation-cold group does not activate one-markdown
manually; opening a Markdown file triggers its natural onLanguage activation.
All groups perform the first real `TextDocument.save()` before any format
provider command or probe. Folder workspaces remained untrusted; no trust
prompt was answered or bypassed.

Corrected results:

- explicit activation with prewritten MDE settings: 0/9 first saves formatted;
- natural Markdown activation with prewritten MDE settings: 0/9;
- explicit activation with settings updated immediately before save: 1/5;
- explicit activation with Prettier as the selected default: 0/6.

A 500 ms settings settle improved only to 3/9 and is not treated as a fix.

Across red and green samples, `editor.edit()` returned true, the pre-save text
contained the inserted trailing space, the document was dirty at version 2,
`TextDocument.save()` returned true, one save event occurred, and no timeout,
post-save content edit, or subsequent-edit failure appeared. Successful saves
contained one formatter content change and advanced to version 3. Failed saves
contained no formatter content change and remained at version 2 with the
trailing space. A provider probe performed after the failed save returned the
corrective edit.

The natural-activation group confirmed the product was inactive before opening
Markdown and active after the language-open wait. The prewritten group had zero
configuration writes before save and correct `formatOnSave` and
`defaultFormatter` readbacks. The Prettier-default control shows the first-save
skip is not specific to this formatter.

A language-scope probe exercised conflicting base values and `[markdown]`
overrides. URI-only configuration reported the invalid base formatter and
`formatOnSave=false`; both `{uri, languageId: "markdown"}` and TextDocument
scope returned one-markdown with `formatOnSave=true`. The workspace remained
untrusted while the Markdown model and active `TabInputText` editor were ready.
This matches the installed workbench source, which reads formatter settings
with `overrideIdentifier=languageId` and `resource=uri`.

A subsequent fresh natural-activation run applied those Markdown overrides
through `.vscode/settings.json`. Its URI-only readback remained intentionally
invalid/false, target-language readback was MDE/true, and the first save still
skipped formatter entry. The post-save probe then invoked it.

A bounded provider wrapper in an isolated installed extension copy removed the
remaining ambiguity. In a red sample, no provider `start/end` occurred during
the first save; after the save completed, the probe invoked the provider,
which saw document version 2 and returned one correction with a non-cancelled
token. In a green sample, provider `start/end` occurred before the save settled,
with version 2 input, a non-cancelled token, and one edit in 21 ms; the save
event then observed version 3.

The public `workbench.action.files.save` command was also run in the same
natural-activation/prewritten configuration. It was 0/3, with the same red
trace: command resolution, one save event, and no provider entry until the
post-save probe. The command exposes no boolean return, so it is compared by
resolution and event order. The copied extension is experimental and marked
`eligibleAsFixed055: false`; the fixed package was not modified.

No formatter-skip reason appeared in the public host logs. The installed
workbench bundle shows that its formatter selector receives the currently
available provider list, matches the configured extension ID in that list, and
only then invokes `provideDocumentFormattingEdits`. The red trace proves the
method was not entered. It does not capture the actual provider list or the
selector's decision during that save, so the reason for skipping invocation
remains unresolved.

A dev-only formatter registered directly by an isolated test harness was also
active and correctly configured, with a ready Markdown model and active source
editor, but was likewise not entered on the first save in either an untrusted
folder or trusted-empty host. Since that test-harness provider was not exposed
through the same selection path as an installed provider, this control is
inconclusive and is not counted as a pass.

Even the prepared path is not completely deterministic: a later two-profile
rerun passed `prettier`, while one-markdown selected inside `all-four` skipped
the formatter edit after the readiness probe. The probe remains in the suite
and the real-save assertions remain required. Evidence:
`.acceptance/compat/runs/2026-10-31T17-21-00-763Z/summary.json`.

Evidence:

- `.acceptance/compat/runs/2026-10-31T17-18-03-974Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-15-34-962Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-19-12-204Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-16-43-588Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-33-48-823Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-34-10-171Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-34-58-194Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-51-23-182Z/cold-first-save-summary.json`
- `.acceptance/compat/provider-control/2026-10-31T17-50-58-408Z/result.json`
- `.acceptance/compat/cold-config-scope/2026-10-31T17-49-06-833Z/result.json`

The cold probe is not picker interaction and cannot substitute for the real
save, save count, post-save-content-change, or distinct-output checks. Empty
metadata-only change events are recorded separately and do not count as content
edits.

Evidence:
`.acceptance/compat/runs/2026-10-31T16-33-53-168Z/summary.json`.

### Historical 0.0.1 coexistence evidence

The fixed 0.0.1 package was exercised in isolated `prettier` and `all-four`
workspace hosts. The test selected each formatter through isolated workspace
settings and used a real `TextDocument.save()` call; it did not invoke the
document-formatting provider command and present that as a picker interaction.

Evidence:
`.acceptance/compat/runs/2026-10-31T13-56-50-330Z/summary.json`.

- One-markdown was selected with
  `oneMarkdown.formatting.proseWrap: "never"` and print width 24. It preserved
  the long paragraph, saved once, and made no post-save edits.
- Prettier was selected with `prettier.proseWrap: "always"` and print width 24.
  It wrapped the paragraph, saved once, and made no post-save edits.
- The two output texts were different in both isolated profiles, proving that
  the selected provider and its settings controlled the save operation.
- The all-four profile behaved the same with All in One, markdownlint,
  Prettier, and MPE installed.

The VS Code formatter picker UI itself was not clicked. This verification uses
workspace configuration to represent the user's explicit provider choice;
real picker interaction remains a UI acceptance item.

## Not measured or not implemented

- UI behavior for choosing this provider when the Prettier extension is also
  installed; programmatic workspace selection plus real save is verified.
- Exact visual formatting compatibility with the installed Prettier extension.
- Large-document latency, cancellation, worker isolation, and memory.
- Preserving arbitrary site-specific Markdown extensions outside Prettier's
  Markdown grammar.
- Byte-for-byte preservation of prose whitespace or fence delimiter length;
  semantic rendering and literal code content are the required invariants.
- Range formatting never cuts a block to fit a partial selection; it is a
  no-op in that case rather than a partial rewrite.
- Raw HTML/math blocks are intentionally skipped by range formatting.
