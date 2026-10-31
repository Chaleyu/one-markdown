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
