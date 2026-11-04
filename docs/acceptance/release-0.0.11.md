# 0.0.11 Windows user-test delivery

Updated: 2026-11-04 (Asia/Shanghai)

This local candidate fixes the six confirmed findings from the code audit. It
is not a claim that every planned feature, native visual-editor interaction or
platform is complete. No third-party extension is required.

## Confirmed fixes

| Finding | Corrected behavior | Evidence |
| --- | --- | --- |
| TOC markers inside literal examples were overwritten | Only standalone top-level HTML marker tokens delimit generated TOCs; fenced code, inline code, front matter and HTML literals are preserved | LF/CRLF/BOM regressions; actual installed command preserves a fenced example |
| A, A, A-1 headings generated duplicate anchors | Slugs are allocated against every previously used slug | Algorithm and installed command produce a, a-1, a-1-1 |
| Deleting every heading left stale TOC links | Inspection marks the block stale; the update command removes the closed generated block | Installed command preserves surrounding prose and one undo restores the source |
| EOF footnote reference moved away from prose | The reference stays immediately after the last character, followed by the definition separator | LF/CRLF tests and installed command/undo |
| Rejected editing/rename commands appeared to do nothing | Command adapters display the service's unavailable/rejected reason and preserve result values; successful operations stay quiet | Notification-call regressions; installed rejected bold operation preserves text |
| Preview commands could not resolve multiple documents or guessed a hidden document | When no public tab URI is available, document-wide commands ask for an open Markdown document; cancellation makes no edit | Resolver selection/cancellation regressions; installed explicit-URI operation preserves the other document |

The picker lists short trailing path components, never full filesystem paths.
Source-only quick edits, footnote rename and Typst conversion retain their source
cursor requirement; choosing a document does not grant a visual-editor cursor.

## Development recovery and verification

The relocated checkout still had dependency links to its previous location.
Dependencies were reinstalled from the existing frozen lockfile. The offline
store lacked some archives, so 217 locked packages were fetched to restore the
development environment. The lockfile and dependency versions were unchanged.
This development download is separate from the packaged extension's runtime.

- Parent type check and all **290** root tests pass; the two process-ownership
  tests also pass. Cleanup targets only the child process launched by its runner.
- Old algorithms and command adapters fail the new behavior regressions. The
  actual installed **0.0.10** package also fails the fenced TOC preservation check;
  **0.0.11** passes all six added public-command checks and the existing writing
  host suite on VS Code **1.144.1**.
- A fresh profile with the actual 0.0.11 package verifies that valid footnotes
  have no native false warning, four missing-reference forms produce MD052,
  and native missing-file and heading diagnostics remain enabled.
- Every one of the **26 non-manifest payload files** matches the current build;
  the package manifest matches the source manifest. There are 29 ZIP entries
  including manifest and VSIX metadata. No extensionDependencies or extensionPack
  is introduced. The historical 0.0.10 VSIX hash is unchanged.
- The extracted packaged PDF host and worker successfully export a **16,770-byte**
  sample containing Chinese prose, table, tasks, math and a footnote. The test
  blocks network APIs in both processes and disallows external worker modules;
  no network attempt is recorded and the source is unchanged. PDF host, worker
  and compiler WASM are byte-identical to 0.0.10. This is a runtime smoke check,
  not a new visual-layout or fresh-offline-machine certification.

Evidence: .acceptance/repair-063-tests-final.log,
.acceptance/repair-063-installed-red.log, .acceptance/repair-063-writing.log,
.acceptance/repair-063-diagnostics.log and .acceptance/release-063/.
The source/service RED-GREEN runs are under .acceptance/toc-regression-current/,
.acceptance/repair-063-worker/ and .acceptance/repair-063-tab/.
Permanent regressions live in test/ and the writing-host suite.

## Package and installation

- File: dist/one-markdown-0.0.11.vsix
- Size: **21,855,591 bytes** (20.84 MiB)
- SHA-256: ac94b352a06e2400e94f8bd38d99386f84d7c92ad21e1042c3bd8b99b3962ae5
- Checksum file: dist/one-markdown-0.0.11.vsix.sha256
- Requires VS Code 1.144 or later within the supported engine range.

Use Extensions > ... > Install from VSIX, select the package, and reload when
prompted. From the project root, the equivalent command is:

~~~sh
code --install-extension dist/one-markdown-0.0.11.vsix
~~~

For independent testing, use a profile containing only one-markdown. Neither the
All in One nor Prettier extension, Node.js, TeX, nor a runtime download is needed.
Try the corrected TOC and footnote cases on copies of documents, including undo.

## Remaining capability and acceptance boundaries

The picker and warning notification are covered by public-API mocks, not physical
click/pixel verification in this batch: the required Computer Use tools were not
available. Actual-host command checks do not replace those UI checks.

Table structural editing, quick editing, footnote maintenance/navigation and
Typst conversion retain their documented source-only boundaries. Preview task
checkboxes are static; native clipboard/drop is delegated to VS Code. Format on
Save and automatic Typst input conversion remain opt-in. Diagram rendering does
not gain an independent cancellable worker from this fix; PDF's existing worker
lifecycle remains separate.

The early test-host save-dispatch miss remains open despite the earlier normal
desktop first-save pass. Physical PDF cancel/timeout, remaining clipboard/drop,
menus/keys, hover/narrow layouts and Preview/visual interaction checks are still
incomplete. Cross-platform and truly offline fresh-machine installation remain
deferred. Native visual-editor body footnote rendering remains excluded by the
user; source footnotes, Preview and PDF footnotes are retained.
