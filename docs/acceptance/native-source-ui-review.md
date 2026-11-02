# Native source keyboard acceptance

Recorded: 2026-11-01. Windows, VS Code 1.144.0, fixed one-markdown 0.0.3
candidate SHA-256
`277b5202abb17141ddc6cc7251160784928d6f4af48e51ac1a27a6e3ce7d0fa9`.

The coordinator opened an isolated profile and extension directory with a private
Markdown fixture. Inputs used native keyboard/mouse events through Computer Use,
not `executeCommand`. The window showed Restricted Mode; no trust/security
setting or prompt was changed. These results cover that source-editor context,
not a trusted visual-editor session or an All in One combination.

Observed sequence:

1. Click the final `- item` source line; Enter visibly creates a new `- `.
2. Type `second`; Tab indents the item by two spaces, Shift+Tab removes them.
3. Ctrl+S saves the file. Reading its disk contents confirms the exact ending
   `- item\n- second`.
4. Ctrl+B on `second` visibly produces `- **second**`.
5. One Ctrl+Z visibly restores `- second` and the clean source tab.

The next attempted Ctrl+I reported `failed to activate captured window`.
The coordinator refreshed the returned window selection, rehydrated the unique
test window and attempted activation once; the same error persisted. No further
desktop input was issued. No lock window was observed, so this is recorded as
an activation failure rather than a confirmed locked desktop.

Italic, strikethrough, heading/task shortcuts, table context menu, footnote
physical keys, formatter picker, clipboard/drop, visual editing and rendered
external-file refresh remain unverified in this run. No system clipboard or
private editor DOM was used; unrelated Welcome windows were not operated on.

Local fixture and startup evidence are under
`.acceptance/native-ui-054-parent/`. The saved file is
`ONE_NATIVE_ACCEPTANCE_054.md`; the unique observed window ID was `28579160`.
Window IDs and screenshots are ephemeral and must be refreshed before further
inputs. This report does not treat source keyboard success as visual-editor or
newer-package acceptance.

## Later read-only desktop check

On 2026-11-01 the coordinator freshly selected the same uniquely named test
window and requested a read-only screenshot. Accessibility still described the
background editor, but the displayed screenshot showed the Windows lock screen.
This later observation confirms a locked desktop at that point; it does not
retroactively establish the cause of the earlier activation errors.
No activation, key, mouse or authentication input followed. The user was asked
to unlock the desktop before further physical UI acceptance. Prior coordinates
and screenshot IDs remain invalid for resumed work.

## Resumed fixed 0.0.7 source and Preview acceptance

The user confirmed unlocking the desktop. The coordinator freshly observed an
unlocked editor, then opened a separate isolated profile with the immutable
0.0.7 package, SHA-256
`0bf4e1f044cb73fcf35b590a143dde97fe9bed2ad28ef4720ec96c7c3e8bc853`.
The old 0.0.3 fixture was left untouched. Restricted Mode remained enabled;
no trust, authentication or security prompt was acted on.

Actual keyboard/mouse observations in the 0.0.7 source editor:

- Ctrl+B, Ctrl+I and Alt+S wrapped the selected word in bold, italic and
  strikethrough syntax. One undo restored the original word after each.
- Ctrl+Shift+] and Ctrl+Shift+[ raised and lowered the paragraph heading level.
- Alt+C changed a list item to an unchecked task. Enter continued a plain list;
  Tab indented the new item by two spaces and Shift+Tab removed that indentation.
- F12 on a footnote reference selected its definition. Shift+F12 from the
  definition navigated to the sole reference. F2 renamed both reference and
  definition; one undo restored both original labels.
- The first physical Ctrl+S formatted the initially unaligned table and saved
  the document, without a preceding format command or provider probe. A later
  save also completed. This profile explicitly selected one-markdown as default
  formatter and enabled format-on-save before launch. It is one successful
  physical run, not a resolution of the historical intermittent save misses.
- The table context submenu exposed all nine actions. Center alignment changed
  the second column and one undo restored the saved table. Two defects/boundaries
  were observed: a direct first right-click from outside the table lacked the
  submenu until a second right-click, and alignment moved the caret from the
  second column to the first. The caret defect requires a source fix and a new
  package; this report does not claim 0.0.7 has that fix.

The first-right-click limitation follows the host's menu snapshot timing:
the extension receives the selection event after the menu is collected. A
selection-derived asynchronous context key cannot guarantee the first menu
while retaining table-only visibility. The existing precise menu scope is
preserved; click into the table before opening its menu as a workaround.

Actual native Markdown Preview observations:

- Mermaid, a WaveDrom register, inline LaTeX and a display integral rendered.
  On the dark background, register labels and lines were light and readable,
  with no separate light rectangular canvas.
- The WaveDrom zoom button enlarged the register and displayed 140%; reset
  returned it to 100%. Footnote links scrolled to the definition and the
  return link scrolled back to the reference.
- After the human saved, a normal file edit changed only Mermaid's `AI` node
  label to `AI Updated`. The already open Preview visibly refreshed that node;
  the other diagram, table and formulas remained visible. This proves the
  clean-document Preview handoff for this fixture, not dirty-conflict UI or
  native visual-editor behavior.
- Clicking the PDF toolbar icon displayed conversion progress and produced
  `ONE_NATIVE_ACCEPTANCE_058.pdf` (26,040 bytes, one A4 page). The coordinator
  rendered the resulting PDF with Poppler and inspected the inline fractions,
  superscript, integral bounds/result, both diagrams, table, lists and footnote.
  They were legible and complete. Task syntax appeared as literal `[ ]`, not
  a checkbox control. Export finished before a subsequent Cancel click, so
  physical cancellation is not counted as passing.

Local source, baseline, isolated profile, AI-edit hashes and PDF/render evidence
are under `.acceptance/native-ui-058-parent/`. This run does not cover the
formatter picker, system clipboard/file drag-drop, native Markdown Editor/IME,
light-theme transitions, narrow layout, timeout UI or cross-platform behavior.

## Table caret fix: 0.0.8 packaged-host acceptance

Version 0.0.8 restores the table planner's cursor only after a successful edit,
when the active source editor and resulting document still match and the target
offset resolves to the planned row/column. A public selection event with an
explicit keyboard, mouse or command cause prevents restoration, preserving a
user move while the edit is pending. Concurrent text changes also prevent it.

The coordinator independently ran `pnpm check`, the rebuilt **255/255** root
tests and the actual installed 0.0.8 writing host. The host's new regression
aligns the second column center, then right without resetting its selection;
the first column stays unchanged and two undos restore the original table.
The standard writing-host checks also pass. All 26 packaged files plus manifest
semantics match the current build/source. The 0.0.8 VSIX is 21,852,556 bytes,
SHA-256 `0f9de3f3611ef142e7cb3cc2f8f5ffedf75cad0c115b81eb3e41c90bee813604`.
Physical menu confirmation against this new package remains separate from the
0.0.7 UI observations above.

Opening the native Markdown Editor in the 0.0.7 window subsequently displayed
the host's untrusted-file warning. No warning button was acted on; the user
was asked to handle this security decision. Other source/Preview evidence
remains valid; native visual-editor acceptance remains pending that decision.

## Fixed 0.0.9 physical UI continuation

The coordinator installed the fixed 0.0.9 package into a new isolated profile
and opened `ONE_NATIVE_ACCEPTANCE_061.md`. This run used actual Computer Use
keyboard, mouse and file-dialog input. Restricted Mode was left intact; the
older 0.0.7 window and the user's global profile were not changed.

Table selection and menu regression:

1. Click the second-column body cell, then open its context submenu.
2. Choose center alignment. The caret remains in that column (Ln 7, Col 8).
3. Without repositioning the source caret, use Shift+F10 and choose right
   alignment. Only the second column changes; the first column stays unchanged.
4. Two individual Ctrl+Z actions restore the original table and clean tab.

Preview pixel checks:

- Native Markdown Preview visibly renders unchecked, lowercase checked,
  uppercase checked and nested task items. The controls are static/disabled.
- The same fixture renders under the isolated profile's Dark 2026 and Light
  2026 themes. WaveDrom register lines/text follow the contrasting foreground,
  and inline/display formulas and the footnote definition remain visible.
- This checks both theme outputs after reopening Preview, not live theme-event
  delivery to an already open webview or every diagram type.

Actual image picker checks:

- The Command Palette opens **one-markdown: Insert Image from File** and its
  native file chooser. Selecting the test PNG inserts
  `![sample](<assets/sample.png>)`; copied bytes match the selected source.
- One undo removes the reference and restores the clean source tab while the
  resource remains on disk. Repeating the same image reuses that resource.
- A different PNG with the same basename inserts
  `![sample](<assets/sample-1.png>)`. Both copied files match their respective
  inputs and the first file is unchanged. The new image is visible in Preview.
- One undo also removes the incremented reference and restores the clean tab;
  both resource files remain. No system clipboard or real file drag/drop was
  used, so these do not prove native paste/drop behavior.

One collision-test attempt lost dialog focus and inserted the test path into
the private fixture. The chooser was cancelled and one undo restored the clean
document. That attempt is excluded; a single retry with explicit file-field
focus produced the verified incremented result above. A transient capture also
showed another Code surface: input stopped, fresh target selection and one
activation restored the unique test window. No input was sent to that surface.
An attempted edge drag did not establish a narrower window, so narrow-layout
acceptance remains open.

Local fixture, profile and preserved image inputs/resources are under
`.acceptance/native-ui-061-parent/`, `.acceptance/native-image-input-061/` and
`.acceptance/native-image-input-061-alt/`. Formatter picker, physical clipboard/
drop, hover, native visual/IME, PDF cancellation/timeout UI, other platforms and
All in One physical-key combinations remain separate outstanding checks.


## 0.0.9 resumed picker and system file clipboard (2026-11-03)

The coordinator resumed the prepared isolated coexistence profile after explicit
user authorization. The actual window was visible after one activation; no
input was sent to the unrelated surface in the first capture. The fixed 0.0.9
installation and cached Prettier 12.4.0 / All in One 3.6.3 were reused.

- Command Palette **Format Document With...** showed **Prettier - Code formatter**
  and **one-markdown**. Clicking one-markdown formatted the intentionally
  unaligned three-column table. One Ctrl+Z restored the original clean tab.
  No default formatter was configured; this does not resolve cold-save misses.
- All in One's extension details explicitly stated that it was disabled because
  the current workspace was not trusted. Thus this run proves only the two
  enabled formatter entries, not three-provider or All in One key coexistence.
  Trust/security settings were not changed.
- Explorer selected a 283-byte PNG and its toolbar Copy button placed the file
  on the system clipboard. Ctrl+V at a source blank line inserted
  `![alt text](clipboard-image.png)` and copied the image beside the Markdown
  file using VS Code's native Markdown provider. Preview visibly displayed
  the blue test image. The copied file SHA-256 was
  `5de43df16f504da8f0d2fddcf0fe77ed3f2960d282926516dca2075485d3ac20`,
  matching the input. Returning to source and one Ctrl+Z removed the reference
  and restored the clean document; the copied resource remained.
- The first Explorer Ctrl+C attempt had not acquired the selected file: source
  paste inserted pre-existing text. It was undone and excluded. Only the
  explicit Copy-button retry above counts as file-clipboard evidence. This
  does not establish raw bitmap/screenshot clipboard paste, native visual-editor
  paste, multiple images, or actual drag/drop.
- A 1,072,915-byte local prose fixture was prepared for a physical PDF Cancel
  check. Before opening it, the helper reported user input, then a minimized
  window. One recovery still reported user input; UI actions stopped. No export
  or Cancel action ran, so PDF cancellation/timeout UI remain unverified.

Private fixtures and copied resources are preserved under
`.acceptance/native-coexist-061/`. The original Markdown fixture stays unchanged.
