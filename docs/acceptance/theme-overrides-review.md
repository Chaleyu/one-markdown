# Theme color overrides review

Updated: 2026-11-19 (Asia/Shanghai)

Candidate: `one-markdown 0.0.20` (local, not published).

## Behavior

`oneMarkdown.themeOverrides` accepts optional `light` and `dark` objects. Each
object may contain known `MarkdownThemePalette` keys with six-digit hex colors:

```json
{
  "oneMarkdown.themeOverrides": {
    "light": { "accent": "#c15f3c", "heading": "#1f1c18" },
    "dark": { "accent": "#e08a68" }
  }
}
```

- Unknown keys, non-string values and invalid hex colors are ignored; they never
  reach CSS or Typst.
- Named themes merge the matching light/dark override set. The default palette
  remains unchanged when no valid override exists.
- Preview's marker payload carries the merged light and dark palettes, so a VS
  Code light/dark switch selects the correct override set.
- PDF `themePaper()` merges the same overrides before resolving paper colors.
- `auto` Preview still leaves native VS Code styling untouched. Auto PDF uses
  its neutral light/dark palette plus any overrides.

No theme files are read or executed. This is a color-only JSON setting, not a
custom theme import/export mechanism.

## Tests

`test/markdown-themes.test.ts` adds a normalization/application case covering:

- valid light/dark accent and background overrides;
- ignored invalid color, unknown key and non-object input;
- `previewThemeSelection` carrying the dark override;
- `themePaper` using the dark background override.

`test/preview-theme.test.ts` adds a marker case verifying both light and dark
override accents are present in the serialized payload.

Full root suite: **346 tests, 343 pass, 3 Poppler raster skips** on macOS arm64.
`tsc --noEmit` passes.

## Chrome override follow-up (0.0.36)

The headless Chrome harness now includes Drake with a light/dark override
fixture (`accent`/`heading`). The 14-page run covers the four named themes, auto,
custom and the two overridden Drake pages; all pass. Computed heading colors:

- overridden Drake light: `rgb(17, 18, 19)`;
- overridden Drake dark: `rgb(208, 192, 176)`.

Screenshots: `.acceptance/theme-preview/drake-light-override.png` and
`drake-dark-override.png`; computed values in `theme-computed.json`. This
remains served-asset/Chrome evidence, not physical VS Code Preview pixels.

## Package

The 0.0.20 file was removed by the later single-package retention policy; the
following identity remains as provenance.

- Historical file: `dist/one-markdown-0.0.20.vsix`
- Bytes: 21,871,756 (20.86 MiB)
- SHA-256: `2822dc0c0a2c9d036f19f4ecd9d9eb5343e614d9d53795013b6be6095b4c0130`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.19 was removed by the
  single-package policy.

## Boundaries

- This does not implement custom theme file import/export or arbitrary Typora
  CSS/font/layout. It only overrides known color keys.
- Invalid values are ignored rather than producing a setting diagnostic.
- Named-theme physical Preview pixels, live theme changes and command QuickPick
  remain separate UI acceptance items.
- Native visual Editor body styling remains controlled by VS Code.
