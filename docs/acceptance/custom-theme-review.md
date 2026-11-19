# Custom theme import/export review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.34` (local, not published).

## Workflow

- `oneMarkdown.customThemePath` points to a JSON theme file (single theme or a
  `themes` collection), absolute or relative to the first workspace folder.
- `oneMarkdown.customThemeName` selects a theme from a collection; empty uses the
  first theme or a single-theme file.
- `oneMarkdown.theme: "custom"` selects it.
- **Import Markdown Theme** opens a JSON file, parses and validates it. A
  collection opens a QuickPick, then the command writes the absolute path and
  selected `customThemeName`, sets `theme` to `custom`, and asks the built-in
  Markdown extension to reload Preview plugins.
- **Import Markdown Theme Folder** scans a folder's `.json` files, combines all
  single/collection themes, rejects duplicate names, writes a generated
  collection to extension global storage, selects one theme and remembers the
  source folder in `oneMarkdown.customThemeFolder`.
- **Reload Markdown Theme Folder** rescans the remembered folder, rewrites the
  combined collection and keeps the current theme name when present.
- After Import/Reload the folder is watched; `.json` changes are debounced
  (500 ms), revalidated and regenerated, preserving the current name.
- **Export Markdown Theme** offers the four built-in themes and the loaded
  custom theme, then writes `{ name, light, dark }` JSON to a selected path.
- The built-in **Select Markdown Theme** list includes `Custom theme file`; if
  no valid custom file is loaded, it warns and leaves the setting unchanged.

## File validation

A custom file must contain:

- an optional `name` string (defaults to `Custom theme`), or a `themes` array of
  complete theme objects;
- complete `light` and `dark` objects;
- every known palette key (`background`, `foreground`, `heading`, `muted`,
  `border`, `accent`, `surface`, `codeBackground`, `codeForeground`,
  `inlineCode`, `tableHeader`, `blockquoteBackground`, `diagramBackground`)
  as a six-digit hex color.

Additional keys are ignored. No JavaScript, HTML, CSS or external code is
executed; the file is read as JSON data. The loaded theme is cached by resolved
path and file mtime, so editing the file is picked up on the next render/export.

## Failure behavior

- Invalid import: show an error and leave existing settings unchanged.
- Missing/invalid custom file with `theme: custom`:
  - Preview falls back to native auto styling;
  - PDF export fails with an explicit custom-theme error instead of silently
    using another palette.
- Missing `customThemePath` with custom selected is treated the same as an
  invalid file.

## Tests

- 1.147 installed-host test: a two-theme folder reloads successfully; modifying a
  theme file changes the generated accent from `#aa0000` to `#cc0000` within
  the watcher window.
- `test/markdown-themes.test.ts`: complete custom file parsing, collection
  parsing/selection, light/dark resolution, Preview/PDF palette selection,
  missing dark palette and invalid color rejection.
- `test/preview-theme.test.ts`: custom selection marker contains both palettes.
- `test/extension.test.ts`: Import/Export commands and theme enum entries are
  declared in the manifest.
- Full root suite: **346 tests, 343 pass, 3 Poppler raster skips**.
- `tsc --noEmit` passes.
- Packaged runtime remains network-blocked; normal/details and macro PDFs still
  export with no `merror`.

## Package

The 0.0.34 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.34.vsix`
- Bytes: 21,878,836 (20.87 MiB)
- SHA-256: `d33b7476dbd29834bdb4e474cea4f3e0b8d6af563e9ae5a01332d8e8dbbfbf40`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.33 was removed by the
  single-package policy.

## Chrome computed-color follow-up (0.0.28)

`scripts/verify-markdown-themes.mjs` now includes a parsed custom theme fixture
in both schemes. The harness serves the custom marker/palettes and
`media/preview-theme.css` to headless Chrome, then checks computed body, heading,
link, code and diagram colors.

- Pages: **14** (4 named themes x 2, auto x 2, custom x 2, Drake overrides x 2); all pass.
- Custom light heading computes to `rgb(35, 69, 103)`; dark to
  `rgb(118, 84, 50)`.
- Custom screenshots: `.acceptance/theme-preview/custom-light.png` and
  `custom-dark.png`; computed values in `theme-computed.json`.
- This is still Chrome/served-asset evidence, not a physical VS Code Preview
  window or live theme switch.

## Boundaries

- One custom theme file is selected at a time. Folder import builds a combined
  collection snapshot; after Import/Reload a watcher refreshes it, with Reload
  still available manually.
- Custom themes are color palettes only; fonts, layout and syntax-token colors
  are not imported from Typora CSS.
- Import/Export dialog and QuickPick behavior were not physically exercised in
  a VS Code window; the code paths are covered by manifest/core tests and the
  isolated host infrastructure is available for a follow-up.
- Native visual Editor body styling remains controlled by VS Code.
