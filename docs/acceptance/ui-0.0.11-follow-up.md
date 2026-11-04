# 0.0.11 physical UI follow-up

Updated: 2026-11-04 (Asia/Shanghai)

Status: **not executed**. The current session exposes neither node_repl nor
Computer Use sky tools. Plugin discovery did not return an eligible Computer Use
entry. No screenshot, keyboard input, UI activation or trust change was performed.
This is a tool-availability blocker, not evidence of a product failure or a locked
desktop. The fixed 0.0.11 package hash still matches its delivery report.

Four disposable fixture documents, baseline hashes and empty isolated profile
settings are prepared under .acceptance/ui-063-followup/. The latest.json pointer
identifies the run. No VS Code window was launched and no product source was
changed. Preparation is not a UI pass.

The next candidate for these cases is now **0.0.12**. The subsequent
[PDF command correction](release-0.0.12.md) is verified at code/package boundaries;
all physical rows below remain not run. The original 0.0.11 fixtures are preserved.

## Picker and notification acceptance

Use only the fixed one-markdown 0.0.12 package in the primary profile. Keep the
settings defaults; do not preconfigure formatting on save or alter trust. Bind a
fresh visible window through Computer Use before interacting. Only the process
launched for this session may be closed by cleanup.

| Case | Physical action | Required observation | Status |
| --- | --- | --- | --- |
| Two Markdown documents behind Preview | Open alpha/README.md and beta/README.md; focus native Preview; invoke one-markdown Create or Update Table of Contents from the Command Palette; choose Beta | Picker visibly distinguishes both documents with short descriptions; only Beta receives a TOC; one undo restores it | Not run |
| Picker cancellation | Invoke the same command from Preview, then press Escape | Picker closes, both document texts and dirty states remain unchanged, no success/error message is fabricated | Not run |
| One candidate behind Preview | Repeat in a fresh window with only one Markdown document; cancel the picker | Explicit selection is still required; cancelling never changes the hidden source document | Not run |
| Rejected source edit | Select First paragraph through Second paragraph in notifications.md and invoke Toggle Bold | A visible warning explains the unsupported cross-paragraph edit; source and selection remain intact | Not run |
| Rename outside a footnote | Put the source caret in ordinary prose; invoke Rename Footnote | A visible warning asks for a footnote reference or definition label; no rename occurs | Not run |
| Source-only command in visual editor | If the native visual editor is already usable, invoke Toggle Bold and Rename Footnote | Each displays the source-editor requirement; hidden source text is untouched | Not run |
| Successful command | Select one source word, Toggle Bold, then undo; rename n to a fresh label and undo | Text changes atomically and restores with undo; no warning accompanies success | Not run |

Record fresh screenshot/accessibility evidence and source readback for each case.
A mock QuickPick return value or command result does not satisfy these rows. If
trust or another security decision blocks the visual editor, leave that row open.

## Remaining-item reconciliation

| Area | Existing accepted subset | Still to verify |
| --- | --- | --- |
| Menus and source keys | Single-extension bullet/task/ordered list operations, several styles, second-column alignment and row-after insertion with undo | Other row/column operations, inline/code/link command entries, fenced-code physical key sequences and TOC CodeLens interaction |
| Formatter and coexistence | Explicit one-markdown selection and formatting/undo; ordinary desktop first save passed previously | All in One Enter/Tab coexistence remains a separate secondary profile check; early test-host save-participant misses remain unresolved |
| Images and clipboard/drop | Image picker copy/reuse/collision, relative references, Preview and undo; Explorer file clipboard to source | Raw bitmap clipboard, native visual paste and actual file drag/drop |
| Layout and notifications | Historical default-width Dark/Light toolbar and Preview checks | New picker/warning UI, hover tooltips, genuinely resized narrow windows and live theme changes |
| Preview/visual and file handoff | Source external-file refresh, selected Preview diagram updates and footnote links | Synchronized scrolling, click-to-source, completion/link interaction, visual external updates, dirty document handoff comparison, native IME and long-document interaction |
| PDF lifecycle | Packaged API cancellation/timeout/recovery and actual toolbar export | Physical Cancel before completion, timeout notification and post-idle physical retry; an export that finishes before Cancel is not a cancellation pass |
| Resource behavior | Historical empty-window activation and synthetic/runtime measurements | Visible native diagram views, long-session memory, first-document and interaction latency |
| Platforms and fresh offline machine | Windows installed-host and packaged-runtime checks | macOS/Linux and genuinely offline fresh-machine installation remain deferred by the user |

Native visual-editor body footnote rendering remains excluded. Source-only
features and static Preview task checkboxes are capability boundaries, not rows
that can be marked implemented by adding UI evidence. No new confirmed product
bug was established by this read-only reconciliation, and no new VSIX was built.
