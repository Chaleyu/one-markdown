# VS Code 1.147 follow-up review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.15` (local, not published).

## Engine and type baseline

- `engines.vscode` is now `^1.147.0`.
- `@types/vscode` is pinned to **1.146.0**, the latest version published when
  this candidate was built. There is no 1.147 type package yet; this release
  uses no API introduced after 1.146.
- The extension still declares limited untrusted-workspace support and keeps
  the existing source-only/native-editor boundaries.

## VS Code 1.147 items addressed

### Markdown table cell editing

VS Code 1.147 adds cell-by-cell table editing in the native Markdown Editor.
one-markdown does not intercept or patch that editor. Its `mde.table.*`
commands, source context menu and table formatter remain source-editor features
and keep the existing `TextEditor`/`TabInputText` guards. The README and
`docs/TABLE_EDITING.md` now state this coexistence explicitly. Physical
coexistence in a 1.147 window is not claimed by this review.

### Collapsible `<details>` / `<summary>`

VS Code 1.147 renders `<details>` sections in the native Markdown Editor. PDF
export previously rejected every raw HTML block, so this new native content
would fail with a generic `unsupported-markdown` error. Version 0.0.15 adds a
safe, expanded PDF representation.

Supported forms:

```markdown
<details>
<summary>More **details**</summary>

Hidden Markdown paragraph.

- list
- items

</details>
```

- Compact single-raw-block form: `<details><summary>T</summary>**Body**</details>`.
- `<details open>` and other ordinary opening attributes are accepted; PDF has
  no collapsed state, so content is always expanded.
- Nested details sections.
- Markdown in the summary (emphasis, links, code, math) and Markdown body
  (paragraphs, lists, tables, code, images and footnotes).
- Footnote definitions inside a details body are collected for that export.

Rendering:

- The summary uses the paper accent color and bold weight.
- The body is placed in a breakable, bordered surface block with a left accent
  stroke and the active theme's `surface`/`border` colors.
- The inner layout is shrunk by the block's horizontal inset so tables and math
  use the reduced width.
- No raw `<details>`/`<summary>` text reaches the Typst document.

Failure behavior:

- An unclosed `<details>` or a malformed closing tag returns
  `unsupported-details` with the source line.
- Other raw HTML remains `unsupported-markdown`.
- Raw HTML inside a summary or body remains unsupported; only the `<details>`
  and `<summary>` containers are interpreted.

## Tests and evidence

- `test/export-details.test.ts`: blank-line-separated body, Markdown summary,
  compact block, nested block, real PDF, unclosed details, raw HTML rejection.
- Root suite: **323 tests, 320 pass, 3 Poppler raster skips**.
- `tsc --noEmit` passes with `@types/vscode` 1.146.0.
- Real details PDF: `.acceptance/details/details.pdf`, **11,066 bytes**, SHA-256
  `c08aaf57a300c662b914f0f4b91cd1d290a0c0cd60bf009eac4e904c7b63cccc`.
- Rendered page: `.acceptance/details/details.png` (SHA-256
  `0215c5a54703324437b981eb45b80fa4af41537049a2ea470eec2706b7986d95`). It shows
  the themed summary, expanded paragraph and table inside the details block.
- Headless Chrome theme harness still passes all 10 theme/scheme pages after
  adding `details`/`summary` Preview colors.
- Extracted packaged runtime: normal sample **17,585 bytes**, includes
  `DETAILS_PACKAGED_CONTENT` in extracted PDF text, plus the macro PDF with no
  `merror` and zero observed network API uses.

Reproduce:

```sh
pnpm check
pnpm test
pnpm package
node scripts/verify-markdown-themes.mjs
```

## Package

The 0.0.15 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.15.vsix`
- Bytes: 21,866,985 (20.85 MiB)
- SHA-256: `2ee60928ead03d3d5ac498104c4379e2e13363a0e6e9901991f61a0a08b7609b`
- 30 ZIP entries; every rebuilt runtime bundle, `media/preview-theme.css` and
  README match the extracted payload byte-for-byte.
- Engine: `^1.147.0`; type definitions: `@types/vscode` 1.146.0.

## Boundaries

- VS Code 1.147's native table editing and collapsible details were not
  exercised in a physical Markdown Editor window. No installed-host UI claim is
  made.
- PDF details are always expanded; the native collapsed/expanded state is not
  serialized.
- `<summary>` must precede the body. Other HTML containers and raw HTML inside
  a summary remain unsupported.
- The `@types/vscode` pin is 1.146.0 because no 1.147 package is published; this
  candidate does not depend on a 1.147-only API.
- macOS/Linux, later VS Code releases and a genuinely offline fresh-machine
  install remain separate acceptance items.
