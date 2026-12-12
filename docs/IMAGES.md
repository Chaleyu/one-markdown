# Image insertion and native paste/drop behavior

Updated: 2026-12-12 (Asia/Shanghai)

## Native settings in VS Code 1.150

The installed `vscode.markdown-language-features` extension was inspected
directly. It already registers both a document paste edit provider and a
document drop edit provider for Markdown. The native visual Markdown editor
also has its own `ImagePasteController`, which reads media supplied by the
clipboard event and forwards it through the Markdown editor host.

VS Code 1.150 reads `markdown.editor.filePaste.enabled` and
`markdown.editor.filePaste.copyIntoWorkspace` in both the source and visual
editors. The former defaults to `smart` and also accepts `always` or `never`.
The visual editor requires `editor.pasteAs.enabled`, file paste enabled, a
saved document and `mediaFiles` for copying. Source drag/drop has separate
`markdown.editor.drop.enabled` and `markdown.editor.drop.copyIntoWorkspace`
settings. VS Code 1.147 declared the filePaste settings but its providers
read older keys. Do not rely on those overrides in 1.147.

`pnpm verify:writing-host` checks the four native Markdown defaults, sets
both file paste options to `never` in an isolated workspace, verifies that
drop settings stay unchanged and restores the overrides. This checks
configuration only. For physical acceptance, paste a PNG from the clipboard
in a saved file with copying enabled, verify the image and undo the reference,
then repeat with file paste disabled and check that no new media file is
created. Test source and visual modes separately and check source drag/drop
independently.

The source-side media path has these behaviors:

- A selected image already inside a workspace folder is referenced directly
  and is not copied.
- External or non-workspace media can be copied into the workspace. The default
  `markdown.editor.filePaste.copyIntoWorkspace` and
  `markdown.editor.drop.copyIntoWorkspace` value is `mediaFiles`.
- `markdown.copyFiles.destination` selects a destination using workspace path
  patterns and the documented filename/document placeholders.
- `markdown.copyFiles.overwriteBehavior` defaults to `nameIncrementally`.
  The destination loop tries `name.ext`, then `name-1.ext`, `name-2.ext`, and
  so on.
- Untitled Markdown documents are not used as a copy destination.
- The provider inserts a Markdown image snippet and creates copied file
  resources in the same edit flow.

The native visual editor's clipboard controller:

- Reads only media exposed by the paste event.
- Accepts image, video, and audio MIME types, preferring PNG.
- Rejects selections or documents that changed while clipboard data was being
  read.
- Copies pasted media through the same Markdown language-feature destination
  and naming logic.

The public extension API does not expose system clipboard image data or provide
a way to synthesize a real image paste event. The actual host checks therefore
record:

- The built-in Markdown extension and its image command are present.
- Early API-only checks did not execute clipboard image paste; the later
  physical file-clipboard result below supersedes that limitation for source
  file paste only.
- No system clipboard contents were read.

This avoids adding a second paste or drop provider. The explicit command below
covers a separate user workflow: choosing one or more local image files.

## Explicit insertion API

### Fixed 0.0.9 physical file-picker check

An isolated Windows source-editor run used the actual Command Palette and
native file dialog. The selected PNG was copied to `assets/sample.png` and
referenced relatively; copied bytes matched. One undo removed the reference
and preserved the resource. Repeating identical content reused the asset.
A different PNG with the same basename became `assets/sample-1.png`, preserved
the original file, appeared in Preview, and supported one undo. Both copied
files matched their corresponding inputs. A failed focus attempt was restored
and excluded before the successful retry. See the
[native UI report](acceptance/native-source-ui-review.md) for scope and recovery.
This verifies the explicit picker, not clipboard image paste or file drag/drop.

### Source service

The VS Code-facing service is
`src/extension/image-service.ts`:

```ts
const service = new ImageService();
const result = await service.insertFromPicker(
  document,
  { assetsDirectory: "media/assets" },
  cancellationToken
);
```

Version 0.0.0 introduced the command **one-markdown: Insert Image from File**
(`mde.insertImage`, icon `$(file-media)`), and it remains registered in the
fixed 0.0.4 package. The actual 0.0.4 package manifest and trusted empty-window
command list contain `mde.insertImage`; the extension entry point routes that
command to `ImageService.insertFromPicker`. It does not register a paste or
drop provider. The complete image-service host suite was not rerun for 0.0.4
in this compatibility batch, so the detailed host evidence below remains
version-specific to its recorded package.

The current command uses the service's default `assets` directory. The service
API accepts a nested relative `assetsDirectory`; exposing that value as a
command setting remains an integration decision.

The service uses `vscode.window.showOpenDialog` with image filters. In the real
host test, the dialog is injected with a known local path so automation does
not read or modify the user's system clipboard.

## Destination and naming rules

- Inserted files go to a relative assets directory. The default is `assets`.
- Nested directories such as `media/assets` are supported.
- Absolute paths and paths escaping the Markdown document's directory are
  rejected.
- File selection and insertion accept PNG, JPEG, GIF, WebP, SVG, AVIF, BMP,
  ICO, and TIFF.
- Chinese and other Unicode filenames are preserved.
- Destination files are created with exclusive-create semantics. An existing
  file is never overwritten.
- If a candidate has byte-for-byte identical content, it is reused without
  another copy.
- A different file with the same name uses `name-1.ext`, matching the native
  incremental naming convention.
- Destination checks follow the suffix sequence and stop at the first missing
  candidate. A fresh assets directory requires one existence probe, not a scan
  of all possible names.
- The Markdown reference uses a POSIX-style relative path and an angle-bracket
  destination, for example:

  ```markdown
  ![照片 图](<media/assets/照片 图.png>)
  ```

## Undo, cancellation, and original files

- The image bytes are created outside the text `WorkspaceEdit`.
- Only the Markdown image reference is inserted through `WorkspaceEdit`.
- Undo therefore removes the reference without deleting the copied image.
- Redo restores the reference.
- The selected source image is never moved, modified, or deleted.
- Cancelling the file picker returns `cancelled` before file or document
  writes.
- If cancellation occurs after one or more copies, the result is still
  `cancelled` and no Markdown edit is applied. Already copied assets remain and
  are not deleted automatically.
- The parent review's current-version reproducer observed
  `status=cancelled`, `checks=2`, `writes=1`, and `applied=0`. An earlier
  attempt stopped at `INVALID_DOCUMENT` because its harness still used the
  previous target schema; that attempt is not counted as a failing-core test.
- A document-version mismatch returns `document-changed` rather than applying a
  stale text edit.
- With an implicit source selection, the active tab must remain a matching
  `TabInputText` and `window.activeTextEditor` must keep the original anchor and
  active offsets. A change while the picker is open returns `target-changed`
  before any copy.

The explicit workflow performs no network requests and has no remote image
download path.

## Implemented files

- `src/document/image-insertion.ts`: pure destination, naming, Markdown
  reference, byte comparison, and insertion-flow core.
- `src/extension/image-service.ts`: VS Code file picker, workspace file I/O,
  exclusive local writes, document snapshot, and WorkspaceEdit adapter.
- `test/image-insertion.test.ts`: pure core tests.
- `test/image-service.host.test.ts`: real extension-host integration suite.
- `test/image-host-runner.mjs`: isolated VS Code 1.144 host launcher.

## Verification

The pure core tests pass 13/13 and TypeScript 7 type-checking passes for the image
files.

The latest real host run is recorded by
`.acceptance/image/latest-host-run.json`. It uses VS Code 1.144, a trusted empty
window, isolated user-data/extensions, and no clipboard access. The host suite
verified:

- File copied to `media/assets/照片 图.png`.
- Relative reference inserted into the Markdown document.
- Undo removed the reference while the image remained.
- Redo restored the reference.
- A second insertion of identical bytes created no additional file.
- A same-name file with different bytes became `照片 图-1.png`.
- Cancellation changed neither document version nor file count.
- The original selected image remained present.
- A same-URI split view selected the active source editor, not the first visible
  editor with that URI.
- The active native Markdown editor produced `CURSOR_UNAVAILABLE`, not a guessed
  insertion at document end.
- Changing the source selection while the picker was open produced
  `target-changed` with zero file and document writes.
- Explicit `selection` remained usable while the native visual editor was
  active, without searching a visible source editor by URI.

## Integration boundary and remaining limits

The command contribution, icon and extension entry-point wiring are present in
0.0.0. Do not add another paste/drop provider.

The default target is accepted only when the active tab is a matching
`TabInputText` and `window.activeTextEditor` is that document. Visible split
editors are never searched by URI, and the service never silently appends at
document end. When the native visual Markdown editor is active, the command
offers the public native `markdown.editor.insertImageFromWorkspace` path or
reports that a reliable cursor is unavailable.

An explicit `selection` argument remains an authorized insertion range. The
document version is still checked after the picker, but this explicit range
does not depend on the current source selection.

Not yet verified:

- Intentional file-picker dialog cancellation and multiple selection; the
  single-file picker, content reuse and same-name increment were physically
  verified in 0.0.9.
- Native visual editor insertion at the visual cursor backed by a reliable
  public cursor API; the current default path reports `CURSOR_UNAVAILABLE`.
- Raw bitmap/screenshot clipboard paste and native visual-editor paste.
  Explorer PNG file clipboard paste into source passed in 0.0.9, including
  copied bytes, relative reference, visible Preview and one undo. See the
  [native source UI report](acceptance/native-source-ui-review.md). Real
  drag/drop remains unverified.
- Multiple selected images through the real system file picker; the core test
  covers multiple paths and destination reservation, while the host test covers
  the injected single-file path.
- Remote document file systems and image size limits.
- Cleanup after a successful file copy followed by a document-version conflict;
  the current service leaves the copied asset and inserts no reference.
