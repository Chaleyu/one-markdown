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
blockquotes and lists without relying on line-oriented regexes. It also
compares rendered HTML for the full document.

If Prettier would change parsed literal content or rendered semantics,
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

Version 0.0.0 registers:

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

Current isolated result: 9/9 tests pass and TypeScript 7 type-checking passes.

## Not measured or not implemented

- VS Code range formatting provider.
- Real format-on-save and provider-choice UI behavior when this provider and
  the Prettier extension are both installed.
- Exact visual formatting compatibility with the installed Prettier extension.
- Large-document latency, cancellation, worker isolation, and memory.
- Preserving arbitrary site-specific Markdown extensions outside Prettier's
  Markdown grammar.
- Byte-for-byte preservation of prose whitespace or fence delimiter length;
  semantic rendering and literal code content are the required invariants.
