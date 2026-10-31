# Typst input across metadata-only document events

Reviewed: 2026-11-01; Windows x64, VS Code 1.144.0.

## Reproduced failure

In fixed 0.0.6, the real source host emits an empty `contentChanges` event
after the opening `$`. The session treated every change count other than one
as cancellation, so `$frac(1, 2)$` stayed unchanged even with explicit Typst
input mode enabled. The converter chunk was present and explicit conversion
worked. The coordinator independently reproduced this before the fix in
`.acceptance/parent-first-use-057.log`.

## Change and guards

0.0.7 ignores metadata-only events before configuration, session, cursor or
converter work; the pure input session also preserves pending input on an empty
change list. Genuine multiple changes still cancel the pending formula.
Version drift during the asynchronous cursor-settle interval still cancels
conversion. Source-range equality, one active source selection, explicit input
mode and one-edit undo behavior remain required.

Permanent regressions cover the actual opening → empty metadata → body → close
sequence, no early converter loading, and rejection after a later document
version change. These are semantic event tests, not implementation snapshots.

## Independent fixed-package acceptance

Fixed 0.0.7: 21,852,345 bytes, SHA-256
`0BF4E1F044CB73FCF35B590A143DDE97FE9BED2AD28EF4720EC96C7C3E8BC853`.
The coordinator passed `pnpm check` and all **253/253** rebuilt tests, compared
all 26 packaged files with the checkout/build and checked manifest identity and
contributions. The previous 0.0.6 package was preserved.

The coordinator independently repeated the installed first-use public-API
host. Default `off` retained the input without loading the converter. First
explicit selection conversion worked and one undo restored the exact selection
source. Automatic input, including the real empty metadata event, became
`$\frac{1}{2}$`; one undo restored `$frac(1, 2)$`. Lint and first diagram rendering
also passed. The separate installed writing host passed, and the actual
packaged PDF worker exported the normal 13-asset, two-page, 97,158-byte sample.

Evidence: `.acceptance/parent-058-root-tests.log`,
`.acceptance/parent-first-use-058.log`, `.acceptance/parent-writing-058.log`,
`.acceptance/parent-package-058/`, and the corresponding run under
`.acceptance/lazy-first-use-review/runs/`.

This verifies real document events and public source-editor APIs. It does not
claim physical keyboard/IME acceptance, native visual-editor automatic
conversion, or resolution of the separately documented format-on-save issue.
