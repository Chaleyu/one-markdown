# Native VS Code UI acceptance (renderer automation, 1.147)

Updated: 2026-11-22 (Asia/Shanghai)

Candidate: `one-markdown 0.0.36`.

## Method

An isolated VS Code 1.147.0 window was launched on macOS with:

- a temporary HOME and `--user-data-dir` / `--extensions-dir`;
- the 0.0.36 VSIX installed into that profile;
- `--remote-debugging-port=9334`;
- the workspace `/tmp/md-native-ui/workspace` trusted through the real
  Workspace Trust dialog.

Input was delivered through the Chrome DevTools Protocol to the **real VS Code
workbench and its native editor/preview webviews** (`Input.dispatchKeyEvent`,
`Input.dispatchMouseEvent`, `Input.insertText`). This is renderer-level UI
automation, not the earlier extension-host API calls and not OS-level physical
keyboard/pointing-device events. Files were real files on disk and saves were
performed with the editor's normal save command.

## Observed results

### Native Markdown Editor table cell

- Opened `native.md` with the built-in **Markdown Editor**.
- Switched the editor from locked to editing mode.
- Clicked the table cell rendered for `| 1 |`, typed `9`, saved.
- The on-disk file changed from `| 1 | 2 |` to `| 19 | 2 |`.
- Screenshot: `assets/native-editor-1.147.png`.

### Native collapsible details

- The native editor rendered `.md-details` with
  `aria-expanded="false"` and `md-details-collapsed`.
- Clicking `.md-details-toggle` changed it to `aria-expanded="true"` and
  `md-details-expanded`; the body text became visible.
- Clicking again returned it to collapsed.
- The expanded state is visible in `assets/native-editor-1.147.png`.

### Native Markdown Preview

- Opened the built-in Markdown Preview side by side.
- Preview marker reported `data-mde-theme="drake"` and dark scheme; the
  heading computed to `rgb(242, 244, 248)`.
- Executed **one-markdown: Select Markdown Theme** from the real command
  palette, selected **Vue**, and observed the open Preview update live:
  - `data-mde-theme="vue"`;
  - heading `rgb(255, 255, 255)`;
  - link `rgb(66, 184, 131)`.
- Clicked the Preview code **Copy** button; its label changed to `Copied`, and
  `navigator.clipboard.readText()` returned `const value = 1;\n`.
- Screenshot: `assets/native-preview-vue-1.147.png`.

### TOC CodeLens

- Opened a Markdown file with a stale TOC.
- The editor rendered the real CodeLens `one-markdown: TOC is out of date`.
- Clicking the CodeLens updated the editor text, and saving persisted:
  `- [Second](#second)` and nested `- [Newer](#newer)`.
- Before-click screenshot: `assets/toc-codelens-1.147.png`.

### Format Document

- With an unformatted table, ran **Format Document** from the command palette
  and saved; the table became `| A   | B   |` with aligned rows.

## Not verified

- **Physical Format Selection** was attempted in the renderer with an exact
  table-line selection (line 5 column 1 through line 7 end). The command
  appeared in the palette but did not change the table in that two-group
  window. A separate installed-host test now sets a real `TextEditor` selection
  programmatically and executes `editor.action.formatSelection`; it formats the
  table successfully (`| A   | B   |`). This isolates the product command as
  working and leaves the CDP two-group physical focus/selection path as the
  remaining UI uncertainty.
- OS-level physical keyboard/mouse (CUA) was not used for this window; the
  evidence is actual workbench renderer input, not an external keyboard test.
- Linux, other VS Code versions, fresh offline machines and a second machine
  remain unverified.
- Native visual Editor body footnotes remain explicitly out of scope.

## Evidence

- `docs/acceptance/assets/native-editor-1.147.png`
- `docs/acceptance/assets/native-preview-vue-1.147.png`
- `docs/acceptance/assets/toc-codelens-1.147.png`
- Temporary workspace/file results were under `/tmp/md-native-ui/workspace`;
  no user workspace or global VS Code profile was modified.
