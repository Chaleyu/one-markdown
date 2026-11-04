# 0.0.12 PDF command lifecycle correction

Updated: 2026-11-04 (Asia/Shanghai)

This local Windows candidate fixes two reproduced command-flow defects while
physical UI acceptance remains blocked by unavailable Computer Use tools.
It does not complete the full feature plan or the picker/notification UI cases.

## Root causes and corrections

The previous PDF command checked its busy flag before awaiting the destination
dialog, but set the flag only after the dialog returned. Overlapping invocations
could both request a dialog and enter export; one completion could clear the
shared flag while another operation was still active. The coordinator now owns
one gate from before document selection through the dialog, export and write,
releasing it in finally on every exit.

The previous command also wrote the returned PDF without rechecking cancellation.
When the worker result and cancellation arrived together, cancellation could be
ignored and an existing target overwritten. The command now checks the token
immediately after rendering and before writing. Already-started filesystem writes
are not cancellable; no rollback or post-write cancellation guarantee is claimed.

The coordinator lives in src/extension/pdf-export-service.ts so controlled
asynchronous ordering can be exercised directly. Existing public commands,
settings, error location/Show Source behavior and lazy worker loading remain.
Passive success, cancellation and busy notifications do not await dismissal.
During integration, an awaited-notification regression was caught and corrected
before packaging; it was never shipped as a fixed candidate.

Sibling review checked the other save-dialog/operation paths: SVG has no shared
PDF-style busy flag or queued host; formatting and image insertion use their own
version/selection guards. No additional instance of this busy-flag pattern was
identified. The historical cold-save anomaly is unrelated and remains open.

## Verification and evidence

- Type checking and **299 root tests** pass, including nine new command-flow
  regressions for gate lifetime, cancellation, timeout, retry, and unresolved
  notification promises.
- Against the actual extracted **0.0.11 activation bundle**, controlled public-API
  adapters observe two destination dialogs and one write after cancellation;
  the existing target sentinel changes. The same registered-command probe against
  **0.0.12** observes one dialog, zero late-cancel writes and an unchanged target.
  This is packaged command behavior with mocked boundaries, not physical UI.
- The real installed writing-host suite and six previous audit regressions pass
  on **VS Code 1.145.0**. The installed activation bundle matches the new VSIX.
  The host differs from the historical 1.144.1 checks; those are not relabelled.
- A fresh installed diagnostics profile on **1.145.0** confirms valid footnotes
  produce no native reference false warning, four missing reference forms produce
  MD052, and native missing-file/heading diagnostics remain enabled.
- All **26 non-manifest payload files**, full manifest and 29 ZIP entries are
  verified. The 0.0.10 and 0.0.11 historical packages retain their hashes.
- The packaged PDF host/worker emits a **16,708-byte** sample with Chinese prose,
  tasks, table, math and footnote while network APIs and external worker modules
  are blocked in the test. No network attempts occur and source text is unchanged.
  Host, worker, WASM and markdownlint chunks are byte-identical to 0.0.11; no new
  PDF visual-layout claim is made.

Evidence: .acceptance/pdf-command-064/ for source RED/GREEN runs;
.acceptance/pdf-command-parent/ for old/new packaged-command probes, root tests,
package output and installed writing checks; .acceptance/release-064/ for package,
diagnostics and offline runtime checks. Permanent regressions are in
 test/pdf-export-command.test.ts (part of the root suite).

## Local installation package

- File: dist/one-markdown-0.0.12.vsix
- Bytes: 21,856,274 (20.84 MiB)
- SHA-256: dd8eba31d4151f43116d1d1c1c183fcedadc4791a19aa9abc528f919c63604cc
- Checksum: dist/one-markdown-0.0.12.vsix.sha256
- Manifest engine: VS Code ^1.144.0; this candidate's installed tests used 1.145.0.

~~~sh
code --install-extension dist/one-markdown-0.0.12.vsix
~~~

No All in One/Prettier extension, Node.js, TeX or runtime download is required.
This package is not published. Use a single-extension profile for user testing.

## Remaining acceptance

The [picker/notification cases and remaining UI list](ui-0.0.11-follow-up.md)
remain open, now to be exercised against 0.0.12. In particular, controlled
cancellation tests do not prove the physical Cancel click or timeout notification.
No screenshot, keyboard/mouse automation or security/trust change was performed.
Source-only commands, static Preview checkboxes and native clipboard/drop
boundaries remain. Native body footnotes are excluded; cross-platform and truly
offline fresh-machine installation remain deferred by the user.
