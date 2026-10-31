# Whole-document Markdown formatting core

Updated: 2026-10-31 (Asia/Shanghai)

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

The fixed 0.0.1 package, introduced in 0.0.0, registers:

- `one-markdown: Format Document` (`mde.formatDocument`).
- A Markdown document formatting edit provider through
  `src/extension/formatting-service.ts`.

The provider reads
`oneMarkdown.formatting.printWidth`, `.proseWrap`, `.tabWidth` and `.useTabs`;
when invoked through VS Code it uses the caller's `tabSize` and
`insertSpaces`. `endOfLine` remains `auto`. Both the provider and explicit
command reject stale document versions.

The manifest does not change `editor.defaultFormatter` or
`editor.formatOnSave`. Users select this provider when choosing between it and
the Prettier extension; format-on-save operates only when the user has already
enabled it and selected this provider.

No Markdown range formatting provider is registered in 0.0.0. A range provider
remains future work and must reuse this core without changing text outside the
requested range.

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

The dedicated VS Code 1.144 formatting host was rerun against the fixed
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

- VS Code range formatting provider.
- UI behavior for choosing this provider when the Prettier extension is also
  installed; programmatic workspace selection plus real save is verified.
- Exact visual formatting compatibility with the installed Prettier extension.
- Large-document latency, cancellation, worker isolation, and memory.
- Preserving arbitrary site-specific Markdown extensions outside Prettier's
  Markdown grammar.
- Byte-for-byte preservation of prose whitespace or fence delimiter length;
  semantic rendering and literal code content are the required invariants.
