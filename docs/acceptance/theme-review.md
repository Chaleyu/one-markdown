# Preview and PDF theme review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.14` (local, not published).

## Scope and root cause

The previous renderer colors were split: native Preview followed VS Code, while
PDF always used the fixed light `DEFAULT_EXPORT_PAPER`. There was no shared
palette and no user-facing switch, so a dark editor still exported a white PDF
and the diagram shell stayed on VS Code variables only.

Version 0.0.14 adds one palette registry shared by the Preview script and the PDF
core, plus the `oneMarkdown.theme` setting and the
**one-markdown: Select Markdown Theme** command.

## Embedded palettes

| Name | Light | Dark | Character |
| --- | --- | --- | --- |
| `auto` | neutral white paper | neutral `#1e1e1e` paper | Follows the active VS Code light/dark kind; Preview stays completely native |
| `drake` | white / `#e95f59` accent / navy headings | `#232326` / coral accent | Typora Drake-inspired; dark code blocks in light mode |
| `vue` | white / `#42b883` accent / slate text | `#202020` / Vue green | Typora Vue-inspired |
| `claude` | `#faf9f5` warm paper / terracotta `#c15f3c` | `#1f1e1b` / lighter terracotta | Claude-like warm documentation palette |
| `gitbook` | white / GitBook blue `#4183c4` | `#1e1e1e` / lighter blue | Clean GitBook documentation palette |

The palettes are independently authored color sets. No upstream Typora CSS was
vendored or executed. The names identify the visual inspiration only.

## Preview integration

- `src/renderers/preview-theme.ts` adds a hidden `.mde-theme-marker` element at
  the start of each rendering. It carries the selected name and both light/dark
  palette JSON payloads, with attribute escaping.
- `src/webview/preview.ts` selects the payload from the body's
  `vscode-light`/`vscode-dark`/high-contrast class, writes
  `--mde-theme-*` custom properties, and reapplies them when the body class
  changes. `auto` removes every override so native VS Code Preview is untouched.
- `media/preview-theme.css` styles the Preview body, headings, links, inline
  and block code, blockquotes, table borders/headers, rules, selection and the
  diagram shell. It consumes only the palette variables; it contains no theme
  colors of its own.
- The marker is read on every render, so changing `oneMarkdown.theme` and
  reloading Preview plugins updates an open Preview. The command asks
  `markdown.api.reloadPlugins` to do that after writing the setting.

The native visual Markdown Editor is not patched. Its body text and syntax
colors remain controlled by VS Code.

## PDF integration

- `src/theme/markdown-themes.ts` is the single palette source. Extension code
  resolves the theme and the active `ColorThemeKind` at export time and passes
  the resulting paper overrides through the existing host/worker request.
- `src/export/types.ts`, `src/export/paper.ts` and
  `src/export/markdown-to-typst.ts` add `heading`, `codeForeground` and
  `inlineCode`; headings, links, inline code, block code, page/background,
  borders and diagram assets use the palette.
- `src/export/svg-assets.ts` maps the light short/full white, black and surface
  colors to the paper palette, including `#fff`, `#1f1f1f` and `#f3f3f3`, so a
  dark paper keeps Mermaid/WaveDrom text readable.
- Typst 0.7's Tree-sitter highlighting uses a fixed light theme that ignores
  the enclosing text fill. For dark code surfaces the language tag is omitted,
  keeping code readable; light code surfaces retain syntax highlighting.
- Table header fill was deliberately not added: wrapping every header cell in
  `table.cell(fill: ...)` shifted the 18-column regression text out of its
  column bounds. The theme still colors table borders and the page.

## Verification

- `pnpm check` / `tsc --noEmit` pass.
- Root suite: **319 tests, 316 pass, 3 skipped** (the three Poppler raster cases
  skip explicitly on this macOS host).
- `test/markdown-themes.test.ts` checks every palette field for both schemes,
  auto resolution, theme options, the stylesheet variable coverage, and a real
  dark PDF with a Mermaid asset.
- `test/preview-theme.test.ts` checks auto markers, both palette payloads,
  per-render provider reads and attribute escaping.
- `test/extension.test.ts` checks the command, setting, Preview stylesheet and
  VSIX allowlist wiring.
- `scripts/verify-markdown-themes.mjs` serves the built `out/preview.js` and
  `media/preview-theme.css` to headless Chrome for all four named themes in both
  schemes plus both auto schemes. It checks computed body, heading, link, code
  and diagram colors and writes 10 PNGs plus
  `.acceptance/theme-preview/theme-computed.json`. All 10 pages pass. Auto keeps
  the fixture's native background and leaves `data-mde-theme` unset.
- The Drake dark PDF is 13,262 bytes, SHA-256
  `17d8164441a15ae310ccfef135e5d51016974f81ad146a9e38b463932e37e211`, with one
  diagram asset. Its rendered page shows readable headings, link, quote, table,
  code and dark Mermaid nodes.

Reproduce the checks:

```sh
pnpm check
pnpm test
pnpm package
node scripts/verify-markdown-themes.mjs
```

## Package

The 0.0.14 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.14.vsix`
- Bytes: 21,864,697 (20.85 MiB)
- SHA-256: `fb943836f67cdb2a09259590cddc043799abc1d9a87f762edc420ab44081c12f`
- 30 ZIP entries; every rebuilt runtime bundle and `media/preview-theme.css`
  match the extracted payload byte-for-byte.
- Extracted packaged runtime: normal 16,759-byte PDF plus the macro PDF, no
  `merror`, zero observed network API uses.

## Boundaries

- Themes are palette-level interpretations, not complete Typora CSS, fonts or
  layout ports. Named themes do not change Markdown parsing, spacing or native
  Preview behavior beyond colors.
- The native VS Code Preview host, live light/dark switching, the command
  QuickPick and the workspace/user setting target were exercised through the
  packaged script and Chrome, not through a physical VS Code window. Physical UI
  acceptance remains open.
- `auto` Preview intentionally makes no changes. Only PDF resolves auto to
  concrete neutral colors, because a PDF needs a static paper palette.
- The native visual Markdown Editor body, block-editor source panels and
  non-Markdown UI remain controlled by VS Code.
- macOS, Linux, later VS Code releases and a genuinely offline fresh-machine
  install remain separate acceptance items.
