# 0.0.10 Windows user-test delivery

Updated: 2026-11-04 (Asia/Shanghai)

This is a local candidate for the user's machine, not a published release or a
claim that every interaction and cold-start condition has passed. Cross-platform
and genuinely offline fresh-machine acceptance are deferred by the user. Native
visual-editor body footnote rendering is excluded from scope.

## Fix and project layout

VS Code's native reference validator treats a valid labeled footnote as an
undefined ordinary link. Its reference branch does not consult ignoredLinks,
and extensions cannot filter another diagnostic owner's collection. Version
0.0.10 defaults only that reference branch to ignore and uses the already bundled
markdownlint MD052 with shortcut syntax for references. Native file and heading
checks remain enabled. Defined footnotes pass; undefined footnotes and full,
collapsed and shortcut references are reported. Explicit settings/rule overrides
continue to win, and no user settings file is rewritten.

The correction stays in the existing layers: pure rules in src/document, VS Code
adapters in src/extension and src/integration, tests in test, launch/packaging
tools in scripts, and reports in docs/acceptance. No duplicate diagnostic engine,
third-party extension dependency or custom body editor was added. Local profiles,
runs and launch helpers remain ignored under .acceptance/.local; out is generated
and dist contains delivery artifacts. Existing history was not moved or removed.

## Verification

- Parent pnpm check, 265 root tests, two process-ownership regressions, syntax
  checks and diff checks pass. No Code processes were closed by test cleanup.
- Fixed VSIX is 21,854,315 bytes (20.84 MiB); SHA-256:
  8a82212cf45b66b475a2edd23b1b442d37af3c66df3514bc4c8b1df0e7735919.
- All 26 non-manifest extension payload files match the current source/build
  bytes. The manifest is version 0.0.10 with no extensionDependencies or
  extensionPack; fonts, WASM and notices are included. Historical 0.0.9 is intact.
- Actual installed VS Code 1.144.1 host verifies valid footnote has no native
  false warning, four missing-reference forms produce MD052, and native missing
  file and heading diagnostics remain. Installed writing-host commands pass.
- The primary physical profile installs only one-markdown 0.0.10. Source
  Enter continues one bullet; Tab indents; Shift+Tab outdents; three undos
  restore the original clean document. The valid footnote has no warning.
- In another fresh normal desktop profile, the first physical Ctrl+S, with
  opt-in formatter settings prewritten only in that isolated profile and no
  provider prewarm, aligns the table and removes prose trailing whitespace.
- The physical table context submenu inserts a row after the current row; one
  undo restores the saved document. Ordinary source editing remains responsive.
- Toolbar PDF export produced a 1,861,600-byte long-prose PDF and a
  1,294,920-byte 128-diagram PDF. Both finished before a valid Cancel click;
  they prove actual export, not cancellation. No cancellation pass is claimed.

Evidence is under .acceptance/release-062, .acceptance/standalone-062-ui-* and
.acceptance/interactive-cold-062-*; root logs are parent-062-root-tests.log,
parent-062-package.log, parent-062-diagnostics.log and parent-062-writing.log
under .acceptance. Screenshots were inspected through Computer Use, not private
editor DOM.

## Remaining limits

The early extension-test save miss is not closed. Two fresh controls on 0.0.9
and VS Code 1.144.1 omit both native whitespace trimming and formatting on first
and warm saves, while a public formatter probe returns edits. This narrows the
problem to the native save-participant group rather than formatting core. Source
inspection finds no intentional test-mode skip; the exact missing lifecycle
registration instant remains unmeasured. The normal desktop first-save pass
does not erase that evidence, and no fixed-delay or extra save hook was added.

Physical PDF Cancel/timeout, actual file drag/drop, raw bitmap/native-visual
paste, remaining menu/key combinations, hover and narrow layout are not fully
verified. The resize attempt did not change window width. These are retained
as limits for user testing, not silently marked complete.

## Offline installation on the user's existing VS Code

Use Extensions > ... > Install from VSIX and select
dist/one-markdown-0.0.10.vsix, then reload when VS Code asks. Alternatively:

```sh
code --install-extension dist/one-markdown-0.0.10.vsix
```

For an independent test, install only one-markdown in a clean VS Code profile.
No All in One, Prettier extension, Node.js, TeX installation or runtime download
is required by this package. Test a defined and missing footnote, a missing
ordinary reference, list Enter/Tab, table commands and PDF on copies of files.
Format on Save remains opt-in: choose one-markdown as the default formatter and
enable it if desired. If reference validation is explicitly set to warning or
error in existing settings, that setting can restore the native footnote warning.
