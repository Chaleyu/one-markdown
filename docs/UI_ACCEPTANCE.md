# one-markdown UI acceptance

Date: 2026-10-31

Candidate under test: `dist/one-markdown-0.4.4.vsix`

- Size: 21,476,737 bytes
- SHA-256:
  `10F59E67B038A713E68B7FBA6EBCE6C96AAB3A1DF485539A50DF7ED680E7B018`
- Root tests: 113/113 passed
- Codicon validation script: passed with all nine IDs present in the host CSS

## Scope

The editor title bar previously rendered five long command names because the
manifest contributed no command icons. The fix is limited to native VS Code
command icons:

- built-in Codicons only;
- 16 px host-rendered icons, following the active VS Code theme;
- complete command titles remain in the manifest for Command Palette, hover,
  accessibility and keyboard use;
- the original five editor-title commands remain at `navigation@20..24`;
- no custom icon files, third-party brand images, new toolbar groups or
  business-behavior changes.

## Validation source

The current VS Code 1.144 Codicon stylesheet was checked directly:

```text
<VS_CODE_ROOT>/resources/app/extensions/
  simple-browser/media/codicon.css
```

All nine IDs used below were present:

| Command | Title kept intact | Codicon |
| --- | --- | --- |
| `mde.formatTable` | Format Markdown Tables | `$(table)` |
| `mde.toc.createOrUpdate` | Create or Update Table of Contents | `$(list-tree)` |
| `mde.exportDiagramSvg` | Export Diagram as SVG | `$(file-media)` |
| `mde.exportPdf` | Export Markdown as PDF | `$(file-pdf)` |
| `mde.footnote.insert` | Insert Footnote | `$(references)` |
| `mde.fixMarkdownlintSafe` | Apply Safe Markdownlint Fixes | `$(lightbulb-autofix)` |
| `mde.lintMarkdown` | Check Markdown | `$(checklist)` |
| `mde.typst.convertSelection` | Convert Selected Typst Formula to LaTeX | `$(symbol-operator)` |
| `mde.typst.pasteAsLatex` | Paste Typst Formula as LaTeX | `$(copy)` |

`scripts/verify-command-icons.mjs` checks the manifest, existing editor-title
order and the local Codicon CSS. It is a manifest/source check, not a replacement
for the real-host visual check.

## Editor title order

The five existing title actions retain their visual order:

1. Format Markdown Tables — table icon
2. Apply Safe Markdownlint Fixes — lightbulb-autofix icon
3. Create or Update Table of Contents — list-tree icon
4. Export Diagram as SVG — file-media icon
5. Export Markdown as PDF — file-pdf icon

The accessibility tree for the running VS Code window exposed these as five
separate buttons with the complete titles above.

## Real VS Code evidence

The candidate was installed into an isolated profile with CLI environment
sanitization through `compat-lib.createIsolatedVSCodeEnvironment`:

- Window title: `one-markdown-icon-ui.md - Visual Studio Code`
- Window id: `71170`
- User data: `.acceptance/ui-044/user-data`
- Extensions: `.acceptance/ui-044/extensions`
- Workspace file:
  `.acceptance/ui-044/workspace/one-markdown-icon-ui.md`
- Installed identity: `local-development.one-markdown@0.4.4`
- Launch evidence: `.acceptance/ui-044/launch.log`

The dark default-width screenshot is:

![dark default editor title](./../.acceptance/ui-044/dark-default.png)

The light default-width screenshot is:

![light default editor title](./../.acceptance/ui-044/light-default.png)

The window showed the five compact editor-title icons in the original order.
The buttons exposed their complete accessible names. Restricted Mode was
visible; no trust prompt was bypassed.

## Visual gaps

- **Light theme:** passed at default width. The isolated profile was switched
  to `Light Modern`; all five icons remained visible in the original order and
  followed the host theme.
- **Narrow width:** not captured. One attempted window-edge drag did not resize
  the window. A second bounded attempt also left it at 1205×804 logical pixels.
  No repeated resize, CDP/Playwright control, or user-window manipulation was
  attempted.
- **Hover tooltip:** not captured. The Computer Use API used here has no
  pointer-move/hover operation; a click would execute a command and was avoided.
  Full button titles were verified through the accessibility tree and retained
  in the command manifest.

These gaps must not be reported as passing. Parent independent acceptance should
repeat light, narrow and hover checks if a screenshot-capable host is available.

## References

The compact action pattern follows comparable extensions:

- `yzhang-gh/vscode-markdown-all-in-one` uses Codicon strings such as
  `$(code)` and `$(list-unordered)` for editing actions.
- Markdown Preview Enhanced uses native command icons such as
  `$(type-hierarchy)` and Mermaid actions using `$(add)`, `$(edit)` and
  `$(copy)`.

This implementation uses only built-in VS Code Codicons and does not copy those
extensions' branded imagery.
