# Source-file human/AI handoff acceptance

Date: 2026-10-31 (Asia/Shanghai)

## Scope and evidence

This review tests the ordinary Markdown file synchronization contract using
only public VS Code APIs and an isolated profile.

- VS Code: `1.144.0`
- Candidate: `dist/one-markdown-0.0.2.vsix`
- Candidate size: 21,708,313 bytes
- Candidate SHA-256:
  `943E5F68DA6ACF0F4B3B8E06421330104772B38F7CA3A1168B7B701427EF6B7D`
- Host: isolated user-data and extension directories, trusted empty window
- Fixture: private copy under `.acceptance/source-sync/`
- Human edit: public `TextEditor.edit`
- AI edit: direct filesystem write outside the VS Code text model
- Runner: `scripts/verify-source-sync.mjs`
- Suite: `test/source-sync/vscode-suite.cjs`

Latest evidence:
`.acceptance/source-sync/2026-10-31T14-14-11-935Z/report.json`.

## Public UI surfaces

The built-in Markdown Preview command resolved and created a
`mainThreadWebview-markdown.preview` webview tab.

The native Markdown visual editor command resolved and its active input was a
`TabInputCustom` with view type `vscode.markdown.editor`.

The test did not inspect private DOM, Webview HTML, pixels, or computed styles.
It therefore does not claim rendered content, scroll synchronization, theme
correctness, or visual editing behavior.

The test host logged that VS Code refused to show a workspace-trust dialog
because it was running in test mode. The harness did not click or answer that
prompt.

## Saved document: external AI write refreshes

The document was saved and clean with initial text. The test then wrote new AI
content directly to the same file.

Observed:

- TextDocument version advanced from 1 to 2.
- `onDidChangeTextDocument` fired with the AI disk content.
- `document.isDirty` returned `false`.
- The in-memory text exactly matched the new disk text.

This verifies automatic refresh for a clean source document through the public
TextDocument model.

## Unsaved human edit: AI write does not overwrite memory

The test then replaced the document text through public `TextEditor.edit`,
leaving the document dirty, and externally wrote different AI content.

Observed:

- Document version remained 3 before and after the external write.
- In-memory text remained the human unsaved content.
- Disk bytes remained the AI content.
- `document.isDirty` remained `true`.
- Save events before and after the external write both remained 0.
- No save was issued by the harness.

The two versions were both retained:

- Memory: `# Source sync\n\nHuman unsaved content.\n`
- Disk: `# Source sync\n\nAI content written outside TextDocument.\n`

After separately reading the disk through `fs.readFile`, the test created two
independent untitled snapshots and opened a public `vscode.diff` titled
`Human unsaved memory vs AI disk snapshot`.

The suite verified:

- The human snapshot text equals the in-memory unsaved human content.
- The AI snapshot text equals the separately read disk content.
- The snapshot texts differ.
- `TabInputTextDiff.original` points to the human snapshot URI.
- `TabInputTextDiff.modified` points to the AI snapshot URI.

This is an explicit comparison of the human in-memory snapshot and an AI disk
snapshot. It is not evidence that the built-in save-conflict resolution UI was
opened or resolved.

The test did not save or revert the dirty TextDocument, and did not overwrite or
revert the disk file. It did not click a save-conflict prompt or choose an
overwrite/reload resolution. No structured save-conflict prompt text was
observed in host stderr.

## Remaining limits

- Physical keyboard/IME input was not used; edits came through
  `TextEditor.edit`.
- Save-conflict and trust dialogs were not interacted with.
- Preview and visual editors were verified only by public tab/type creation.
- No DOM, pixel, visual scroll synchronization, or formatting evidence is
  claimed.
- This run is Windows x64 only.
- Long-duration file-watcher behavior and network or virtual file systems were
  not tested.

## Coordinator verification

The coordinator reviewed the runner and suite, checked their JavaScript syntax,
and independently reran the corrected host against the same fixed package.
Evidence: `.acceptance/source-sync/2026-10-31T14-17-27-572Z/report.json`.
The clean document refreshed from version 1 to 2. The dirty document retained
version 3 and human text while the disk retained different AI text, with zero
saves. Two distinct untitled snapshots contained the corresponding exact text,
and the public diff input's original/modified URIs matched those snapshots.

The earlier harness compared a human snapshot against the original dirty file
URI. That URI may resolve to the dirty in-memory model, so a diff tab alone
could not establish that AI disk content was displayed. The corrected test
reads disk bytes separately and compares two verified snapshots. It does not
claim that the built-in save-conflict resolution interface was exercised.
