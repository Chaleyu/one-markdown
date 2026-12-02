# VS Code compatibility acceptance

## 0.0.37 target: VS Code 1.147

`one-markdown 0.0.37` declares `engines.vscode: ^1.147.0`. The latest published
type package at build time is `@types/vscode` 1.146.0; no 1.147-only public API
is used. The test and host evidence here was measured on the pre-reset 0.0.36
candidate; the 0.0.37 reset changes version metadata only. It is verified by
`tsc --noEmit`, 346 root tests (343 pass, 3 Poppler raster skips), real details
and page-numbered PDFs, range-formatting
service tests, the 10-page headless Chrome theme check, the extracted packaged
runtime and an isolated installed VS Code **1.147.0** extension-host suite
(26 commands, quick edits, source lists, tables and footnote navigation).

Native table cell editing, collapsible details, physical Format Selection and
Preview theme interaction remain separate UI checks. Details are in the
[activation probe](acceptance/activation-0.0.24-review.md),
[PDF metadata review](acceptance/pdf-metadata-review.md),
[custom theme review](acceptance/custom-theme-review.md),
[PDF header/footer review](acceptance/pdf-header-footer-review.md),
[theme overrides review](acceptance/theme-overrides-review.md),
[TOC options review](acceptance/toc-options-review.md),
[installed 1.147 host review](acceptance/host-1.147-review.md),
[PDF polish review](acceptance/pdf-polish-review.md),
[range formatting review](acceptance/range-formatting-review.md) and
[VS Code 1.147 review](acceptance/vscode-1.147-review.md).

## Historical VS Code 1.144 acceptance

Last executed: 2026-11-01 (Asia/Shanghai)

## Fixed 0.0.9 refresh

All six empty-window profiles passed their required checks on the fixed
0.0.9 candidate:

- File: `dist/one-markdown-0.0.9.vsix`
- Size: 21,854,138 bytes
- SHA-256:
  `A03A2D8542EE6CCE3AC2A20225D20751E3C6BD8A39B936DE83EDE37956300224`
- Packaged manifest snapshot:
  `.acceptance/compat/manifests/one-markdown-0.0.9-parent-package.json`
- Snapshot SHA-256:
  `895236B7C22813011C5689A7B5986E49F8BE494F64017DE704722E60BD79997C`
- VS Code: 1.144.0

The run used `--modes=empty --repetitions=1`, installed the local VSIX, and
reused the existing addon cache: All in One 3.6.3, markdownlint 0.62.1,
Prettier 12.4.0 and MPE 0.8.40. It did not download Marketplace packages
again. One-markdown-only, All in One, markdownlint, Prettier, MPE and all-four
all completed their required checks and exited naturally with code 0. Each
profile recorded ready, suite-start, suite-result and two retained
non-blocking mutex log signals. The candidate hash was unchanged after the
run. No root build, package rebuild, global setting or trust override was used.
Required checks covered product activation and commands, table edits,
one-markdown document formatting edits, and non-duplicated automatic
diagnostics. All in One's provider toggled a source line in the all-in-one and
all-four profiles. Its optional direct `markdown.extension.onEnterKey`
availability probe remained false in the all-in-one profile; the required
provider mutation still passed. The all-four profile exposed the Enter API and
inserted exactly one line.
Prettier produced formatting edits in the Prettier and all-four profiles. MPE
opened its webview and completed `syncPreview` in the MPE and all-four profiles.

The matrix opened the native Markdown Preview webview in every profile, but it
did not inspect preview content or pixels and contains no task-checkbox
assertion. It therefore does not prove Preview task checkbox pixels. The
standard matrix also did not request cold-first-save:
`coldFirstSaveRequested` remained false in all six hosts. Physical table,
Preview-task pixel and image-picker results are separate acceptance evidence,
not claims from this matrix.

Evidence:
`.acceptance/compat/runs/2026-11-01T02-37-16-089Z/summary.json`
(SHA-256
`4C176899CEE93884F46A6B7B3C923F0526A0E9B7F6305FA43C2AE57BDE4E0D2A`).

## Fixed 0.0.7 refresh

All six empty-window profiles passed their required checks on fixed 0.0.7,
21,852,345 bytes, SHA-256
`0BF4E1F044CB73FCF35B590A143DDE97FE9BED2AD28EF4720EC96C7C3E8BC853`.
The actual packaged manifest was used; the package hash was unchanged before
and after the run. Source-only, All in One, markdownlint, Prettier, MPE and
all-four profiles exited naturally with the product active. There was no root
build, trust bypass or global settings change. The coordinator checked the
summary; this standard matrix did not request the cold-first-save experiment.
It does not override the existing first-save failures or prove physical UI.
Evidence: `.acceptance/compat/runs/2026-10-31T18-57-26-313Z/summary.json`.

## Current fixed 0.0.5 evidence

The six empty-window profiles passed their required checks on the unchanged
21,712,930-byte package, SHA-256
`AB95A6974DD14D972AF177DE327EB63361EA7FAAC23ED5C8467D6E4EB9E7A9DD`:
one-markdown-only, All in One, markdownlint, Prettier, MPE and all-four.
The actual packaged manifest was used, with no root rebuild, trust bypass or
global configuration change. Evidence:
`.acceptance/compat/runs/2026-10-31T17-52-41-186Z/summary.json`.

This standard matrix does not request the cold-save experiment and does not
establish physical key handling or pixel rendering. A separate coordinator
fresh-profile 0.0.5 probe reproduced the first-save miss with correct Markdown
language overrides: save returned true, the trailing space survived, and the
document stayed at version 2. Evidence:
`.acceptance/compat/runs/2026-10-31T17-55-39-986Z/cold-first-save-summary.json`.
The scope regression intentionally sets invalid/false URI-only base values
while `[markdown]` selects one-markdown and enables format-on-save. Both scopes
are recorded; acceptance uses the target-language values.

## Brand transition

The product's final manifest name and display name are now `one-markdown`.
All evidence later in this document through the
`2026-10-31T11-40-44-764Z` run was collected from the historical `oen.md`
package and `local-development.oen-md` extension ID. Those results remain valid
as legacy-brand functional evidence, including the mutex non-blocking proof,
but they are not final `one-markdown` package identity acceptance.

The compatibility harness now reads `name`, `displayName`, `publisher`, and
`version` from the root manifest, derives the extension ID, and selects the
matching VSIX from `dist`. A final `one-markdown` manifest cannot fall back to
an old-brand VSIX. Historical evidence files and run directories are retained
unchanged.

## Current integration status

- Version 0.0.0 registered `mde.insertImage` with the file-media icon; it
  remains present and callable in the fixed 0.0.4 package.
- Version 0.0.0 registered `mde.formatDocument` and a Markdown document
  formatting edit provider. It intentionally does not register a Markdown range
  formatting provider; both registrations remain present in 0.0.4.
- The fixed one-markdown 0.0.4 candidate has now passed the complete six-profile
  matrix and the two-profile prepared-provider formatter save check. Candidate
  and evidence are recorded below. The separate cold-first-save path remains a
  known failure.

## Final one-markdown 0.0.4 fixed-candidate matrix

The final candidate was built and frozen by the package owner:

- File: `dist/one-markdown-0.0.4.vsix`
- Size: 21,711,842 bytes
- SHA-256:
  `2F83D54815B8D20014BC165549CC98AC8CCCE447829B7D5AA0DA5C4F205AA04D`
- Manifest snapshot:
  `.acceptance/compat/manifests/one-markdown-0.0.4-parent-package.json`
- Snapshot SHA-256:
  `377BCE27244FF02B7ADFAECB99E50BE920A80C3AE1159170DC674E16AA4103EF`
- Extension ID: `local-development.one-markdown`
- VS Code: `1.144.0`

The complete matrix reused the existing All in One 3.6.3, markdownlint 0.62.1,
Prettier 12.4.0, and MPE 0.8.40 extension directories from the prior all-four
profile. It copied only required addons, staged their isolated metadata, and
installed the local 0.0.4 VSIX. Marketplace packages were not downloaded
again.

Six trusted empty-window profiles passed:

- `one-markdown-only`, `all-in-one`, `markdownlint`, `prettier`, `mpe`, and
  `all-four`.
- Every profile had ready, suite-start, suite-result, and natural-exit
  evidence, with no timeout.
- Every profile retained two non-blocking mutex log signals.
- Automatic diagnostics used only the product lint source without official
  markdownlint, and only official `markdownlint` when it was loaded. Explicit
  lint exposed both five-diagnostic sets.
- All in One activated and its source list provider changed the copied
  fixture. Its Enter command inserted exactly one line.
- MPE opened `mainThreadWebview-markdown-preview-enhanced` and its sync command
  completed.
- Native `markdown.preview` created its webview tab; pixel rendering was not
  inspected.
- The image command `mde.insertImage` and formatter command `mde.formatDocument`
  were present in the loaded 0.0.4 host.

Evidence:
`.acceptance/compat/runs/2026-10-31T16-34-17-308Z/summary.json`.

The formatter provider-choice save acceptance ran separately in folder-mode
`prettier` and `all-four` profiles. Both workspaces remained untrusted; the
harness did not answer or bypass the trust prompt. The one-markdown provider
and Prettier each produced four edits in their probes. Through real
`TextDocument.save()` calls:

- one-markdown formatted once with `proseWrap: "never"`, leaving no inserted
  trailing space and making no second edit after save.
- Prettier formatted once with `proseWrap: "always"`, making no second edit
  after save.
- The outputs differed, proving both selections were effective in each
  profile.

An initial cold-start attempt in `prettier` left the inserted trailing space
after saving; a clean rerun passed. The passing runs explicitly probe provider
readiness before the real save, so they establish prepared-provider behavior,
not cold-first-save correctness. The probe is not counted as picker interaction
and does not replace the real save, zero post-save-content-change or
distinct-output checks. No product source changed.

Evidence:
`.acceptance/compat/runs/2026-10-31T16-33-53-168Z/summary.json`.

A later rerun of the same prepared two-profile suite passed `prettier` but
failed the one-markdown selection inside `all-four`: the save-count and
post-save-content checks passed, but the formatter edit was skipped. This is
not hidden by skipping the readiness probe. Evidence:
`.acceptance/compat/runs/2026-10-31T17-21-00-763Z/summary.json`.

### Cold-first-save investigation

The bounded `--devmode=cold-format-save` runner uses the existing installed
extensions, creates a fresh isolated workspace/profile, writes a real Markdown
file, performs one `editor.edit()` that inserts a trailing space, and then
calls `TextDocument.save()` before any format-provider command, formatting
command, provider probe, or command-list inspection.

It distinguishes two starting states:

- `formatter-cold`: required extensions are explicitly activated, but no
  formatter provider has been loaded.
- `activation-cold`: the product is not activated manually; opening the
  Markdown document triggers its natural `onLanguage:markdown` activation.

It also distinguishes settings delivery:

- `before-save`: isolated workspace settings are updated from the test just
  before the edit/save.
- `prewritten`: isolated `.vscode/settings.json` is written before Code starts;
  the probe records zero settings writes before the first save.

The folder workspaces remained untrusted. The harness did not disable trust
checks, answer a trust prompt, or change global settings.

An isolated configuration-scope probe set a conflicting base
`editor.defaultFormatter="example.invalid-formatter"` and
`editor.formatOnSave=false`, with Markdown overrides selecting
`local-development.one-markdown` and enabling save formatting. Before any
provider call it recorded:

- URI-only scope: invalid base formatter and `formatOnSave=false`.
- `{uri, languageId: "markdown"}` scope: MDE formatter and
  `formatOnSave=true`.
- The same MDE/true values under TextDocument scope.
- `workspace.isTrusted=false`; the Markdown model and active `TabInputText`
  editor were ready, with matching URI and language ID.
- `mde.formatDocument` and `mde.insertImage` were registered.

The installed VS Code 1.144 workbench bundle independently shows that the save
participant builds `{ resource: model.uri, overrideIdentifier:
model.getLanguageId() }` before reading formatter settings. This confirms that
URI-only reads omit language overrides and is not the live workbench lookup.

A subsequent fresh natural-activation run used the same conflicting base and
`[markdown]` overrides. It again skipped formatting on the first save while the
target-language readback was MDE/true. The provider trace had no entry between
save start and save completion; the post-save probe then entered it.

The public host logs did not emit an explicit formatter-skip reason. The
workbench source narrows the silent result: its formatter selector receives the
current formatter-provider list, looks for the configured extension ID in that
list, and only invokes a provider if one is selected. When the configured
extension exists but is absent from that supplied list, the code produces a
formatter-selection explanation instead of calling the provider.

An isolated development harness also registered its own Markdown formatter.
The extension was active, target-language configuration selected it, and the
source editor/model were ready, but its first save did not enter the provider
in either the untrusted-folder or trusted-empty variant. Because the
extension-test harness provider was not exposed through the same formatter
selection path, this control is inconclusive and is retained rather than
counted as a pass.

Corrected fresh-profile results:

| Scenario | Fresh runs | First saves formatted |
| --- | ---: | ---: |
| explicit activation, prewritten MDE default | 9 | 0 |
| natural language activation, prewritten MDE default | 9 | 0 |
| explicit activation, before-save MDE default | 5 | 1 |
| explicit activation, prewritten Prettier default | 6 | 0 |
| natural activation, prewritten MDE, traced TextDocument.save | 3 | 0 |
| natural activation, prewritten MDE, traced save command | 3 | 0 |

A separate 500 ms settle experiment still passed only 3/9, so a fixed delay is
not a fix.

In the successful cold sample:

- `editor.edit()` returned true and inserted the expected trailing space.
- The document was dirty at version 2 immediately before save.
- `TextDocument.save()` returned true and emitted one save event.
- `onWillSaveTextDocument` fired once.
- One formatting content change removed the inserted space, advancing the
  document to version 3.
- Editor and disk text matched the expected text.
- No timeout, cancellation signal, or post-save content change occurred.

In a failed sample with the same correct default formatter readback:

- `editor.edit()` returned true, the document was dirty at version 2, and the
  pre-save text contained the inserted space.
- `TextDocument.save()` returned true and emitted one save event.
- `onWillSaveTextDocument` fired once.
- No provider/content edit occurred; editor and disk text remained at version 2
  with the trailing space.
- There was no timeout or post-save content change; a later edit still produced
  normal change events.
- A provider probe performed only after the save returned one corrective edit.

For natural activation, the product was inactive before opening Markdown and
was confirmed active after the language-open activation wait (447–581 ms in the
prewritten 3×3 run). The prewritten group also recorded zero configuration
writes before save and correct `editor.formatOnSave` and
`editor.defaultFormatter` readbacks. This rules out failure to activate the
extension, failure to persist the settings, and the few-millisecond timing gap
from updating settings immediately before save.

The same failure occurs when the installed Prettier extension is the selected
default formatter, so it is not specific to one-markdown's formatting core.

A second bounded experiment wrapped the provider in an isolated installed
extension copy. The fixed VSIX and product source were unchanged. The copy
recorded provider entry and exit, document version, cancellation state, edit
count and elapsed time. Its metadata records original/modified hashes and
`eligibleAsFixed055: false`.

Provider trace results:

- In a red first save, there was no provider `start/end` between
  `first-save-start` and `first-save-api-settled`. The save returned true and
  emitted one event; only the post-save probe then entered the provider. That
  post-save invocation saw document version 2, the trailing space and a
  non-cancelled token, then returned one correction.
- In a green first save, provider `start/end` occurred before the save promise
  settled. The token was not cancelled, input was version 2, and the provider
  returned one edit in 21 ms. The save event then observed version 3 without
  the trailing space.
- The selected formatter and activation state were already correct in both.
  The miss therefore occurs before provider entry, not inside `format()` or
  the one-markdown formatter core.

The public `workbench.action.files.save` command was compared with
`TextDocument.save()` under the same natural-activation, prewritten MDE
settings. Command runs were 0/3: each command resolved, one save event occurred,
and the provider was invoked only by the post-save probe. The command has no
boolean return value, so its evidence compares command resolution and the same
event/trace sequence instead of inventing `saveReturned=true`.

A subsequent read-only audit of the same installed 1.144 workbench narrows the
remaining evidence gap. The formatting path snapshots providers before selecting
one; an empty list or an absent formatter selector returns without provider
invocation. Both the selector contribution and the save-participant contribution
are registered at lifecycle phase 3. Existing failing-run logs do not record
participant entry, the live provider list or selector presence. Lifecycle timing
therefore remains an unconfirmed hypothesis, rather than a diagnosed cause.
No fixed delay, save hook or product change was introduced. The extracted
snippets, offsets and installed bundle hash are retained in
`.acceptance/first-save-dispatch-audit-061/report.json`.

Evidence:

- `.acceptance/compat/runs/2026-10-31T17-18-03-974Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-15-34-962Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-19-12-204Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-16-43-588Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-10-48-605Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-33-48-823Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-34-10-171Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-34-58-194Z/cold-first-save-summary.json`
- `.acceptance/compat/runs/2026-10-31T17-51-23-182Z/cold-first-save-summary.json`
- `.acceptance/compat/cold-config-scope/2026-10-31T17-49-06-833Z/result.json`
- `.acceptance/compat/provider-control/2026-10-31T17-50-58-408Z/result.json`

Some early exploratory runs are retained but excluded from the table because
the probe referenced a misspelled result field or a misnamed settings timeline
variable. They remain under `.acceptance/compat/runs/` and were not deleted.
This is an extension-host-native experimental harness, not a physical VS Code
keyboard or picker UI acceptance.

Representative cold checks:

```powershell
node scripts/compat.mjs --devmode=cold-format-save `
  --cold-activation=natural-on-language --cold-settings=prewritten `
  --cold-default-formatter=product --cold-provider-trace `
  --cold-save-api=document --repetitions=3 --only=one-markdown-only `
  --manifest=.acceptance/compat/manifests/one-markdown-0.0.4-parent-package.json `
  --candidate=dist/one-markdown-0.0.4.vsix `
  --reuse-addons=.acceptance/compat/runs/2026-10-31T13-49-06-087Z/all-four/extensions

node scripts/compat.mjs --devmode=cold-format-save `
  --cold-activation=natural-on-language --cold-settings=prewritten `
  --cold-default-formatter=product --cold-provider-trace `
  --cold-save-api=command --repetitions=3 --only=one-markdown-only `
  --manifest=.acceptance/compat/manifests/one-markdown-0.0.4-parent-package.json `
  --candidate=dist/one-markdown-0.0.4.vsix `
  --reuse-addons=.acceptance/compat/runs/2026-10-31T13-49-06-087Z/all-four/extensions
```

The renderer-related static assets in 0.0.4 are byte-identical to the fixed
0.0.2 package used by the browser harness. Seven files matched in size and
SHA-256:

- `out/block-editor.js`
- `out/preview.js`
- `media/block-editor/mermaid.html`
- `media/block-editor/wavedrom.html`
- `media/block-editor/block-editor.css`
- `media/wavedrom-theme.css`
- `media/preview.css`

Evidence: `.acceptance/compat/asset-parity-055.json`. This is a source-package
parity check, not a new browser-rendering pass for 0.0.4.

## Historical one-markdown 0.0.1 fixed-candidate matrix

The final candidate was built and frozen by the package owner:

- File: `dist/one-markdown-0.0.1.vsix`
- Size: 21,703,757 bytes
- SHA-256:
  `4D779E53638638A51A6B0518EF14902FEAD64AC0269F3D98B867078FABDF76CD`
- Extension ID: `local-development.one-markdown`
- VS Code: `1.144.0`

All six profiles ran in independent trusted empty-window hosts with separate
user-data and extension directories. Marketplace addons were copied from the
previous installed all-four profile; only the local 0.0.1 VSIX was installed.

Evidence:
`.acceptance/compat/runs/2026-10-31T13-49-06-087Z/summary.json`.

All six scenarios passed every required check:

- `one-markdown-only`, `all-in-one`, `markdownlint`, `prettier`, `mpe`, and
  `all-four`.
- Each has `finalAcceptanceEligible: true`.
- Harness-ready, suite-start, suite-result, trusted workspace, and natural host
  exit were present for every profile.
- Each profile recorded two non-blocking mutex log signals.

An intermediate same-version build with hash
`0FFBFB6013948C4C614F46D34FE797B4F21479D28CE3B3B242BABD413C53A6A0`
was superseded and is not counted as final 0.0.1 evidence. The first harness run
against that build also exposed a test-only sampling race: an unrelated
source-less VS Code diagnostic arrived before markdownlint, and the suite
stopped waiting too early. The suite now waits specifically for the expected
markdownlint source. The fixed-candidate run above includes that correction.

Diagnostics behavior:

- Without the official extension, automatic diagnostics included the expected
  five `one-markdown markdownlint` findings. VS Code also emitted one unrelated
  source-less diagnostic.
- With official markdownlint installed, automatic diagnostics contained only
  the five `markdownlint` findings.
- Explicit `mde.lintMarkdown` exposed both five-diagnostic sets, with five
  overlapping rule/line pairs.

All in One and MPE behavior:

- All in One 3.6.3 activated in its standalone and all-four profiles.
- The source list-toggle command changed the copied fixture.
- The internal `markdown.extension.onEnterKey` command was not exposed through
  the command API in these profiles, so physical Enter/Tab/Backspace behavior
  remains unverified.
- MPE 0.8.40 activated in standalone and all-four profiles.
- `markdown-preview-enhanced.openPreview` created a
  `mainThreadWebview-markdown-preview-enhanced` tab and
  `markdown-preview-enhanced.syncPreview` completed.

The dedicated formatting host also ran against this fixed package and passed:

- Document formatting provider returned edits and produced the expected text.
- Explicit `mde.formatDocument` passed.
- Format-on-save passed in the isolated profile after enabling the setting.
- Formatting service remained unloaded after ordinary Markdown open and loaded
  only when formatting was requested.
- Evidence: `.acceptance/formatting-host/result.json`.

The formatter coexistence acceptance ran separately in isolated trusted
folder workspaces for `prettier` and `all-four`. It selected each provider
through `editor.defaultFormatter` in workspace settings, then triggered a real
`TextDocument.save()` with format-on-save enabled:

- one-markdown used `proseWrap: "never"` and kept the long paragraph on one
  line.
- Prettier used `proseWrap: "always"` and wrapped the same paragraph.
- In both profiles, each selected provider completed exactly one save with
  zero text changes after the save event.
- The two outputs differed, proving the selected provider and its isolated
  options were active.
- The formatter-selection picker UI itself was not clicked and remains pending.

Evidence:
`.acceptance/compat/runs/2026-10-31T13-56-50-330Z/summary.json`.

The 0.4.3 and 0.4.4 sections below are retained as historical candidate
evidence.

This document records actual isolated runs of the `oen.md` 0.4.2 VSIX with
public Marketplace extensions. It distinguishes installed extensions,
extensions loaded by the extension host, tests that ran, and checks blocked by
VS Code startup or workspace trust.

## Environment and safety boundary

- VS Code: `1.144.0`, x64, commit
  `2c33b50b16c472efe58357d1d2a8a5414bc23fbf`.
- Candidate: `dist/oen.md-0.4.2.vsix`, 21,065,746 bytes, SHA-256
  `CE2A43F9741627051F8DA195E9C6A505DF75BE9D7489D376DC66F157966C4399`.
- Each profile uses a separate `extensions` and `user-data` directory below
  `.acceptance/compat/runs/<run-id>/`.
- The CLI version/install calls and direct `Code.exe` test host receive a
  sanitized environment. Harness code removes `ELECTRON_RUN_AS_NODE`,
  `CLIRUNASNODE`, `NODE_OPTIONS`,
  `NODE_PATH`, `VSCODE_DEV`, `VSCODE_CWD`, `VSCODE_PID`, `VSCODE_CLI`,
  `VSCODE_IPC_HOOK*`, `VSCODE_GIT_ASKPASS*`, `VSCODE_HANDLES_*`, and related
  instance/profile variables before spawn. Removed key names are recorded in
  each result. Separate `--user-data-dir` and `--extensions-dir` arguments are
  still passed.
- The installed `bin/code.cmd` sets `ELECTRON_RUN_AS_NODE=1` inside `setlocal`
  and runs the packaged `cli.js`; it does not leak that value to the parent
  process. The harness uses that CLI only for version checks and isolated
  extension installation, and launches the test host as direct `Code.exe`.
- Read-only inspection of this 1.144 installation found that
  `afterWindowOpen()` calls `installMutex()`. `installMutex()` constructs a
  Windows mutex inside `try/catch`; a construction error goes to
  `logService.error` and does not itself mean the window failed to open. The
  same main process can forward its environment to an existing instance and
  set `VSCODE_PID`. This is why the harness filters inherited instance keys and
  does not interpret the mutex line as a startup verdict.
- Fixtures are copies. The tracked fixtures and all three
  `docs/acceptance/*.md` files are hashed before and after the run.
- The folder-mode host used an untrusted workspace. The harness did not pass
  `--disable-workspace-trust`, select a trust action, or edit workspace trust
  storage.
- No root build or root test run was started by this harness. It consumed the
  already built VSIX. The parent run independently reported 88/88 passing.
- The parent-owned `parent-ui-042` window was not manipulated or closed.

## Executed profiles (legacy 0.4.2)

| Profile | Installed actual versions | Host-loaded | Result |
| --- | --- | --- | --- |
| oen-only | `local-development.oen-md@0.4.2` | oen.md | Passed in untrusted folder mode and a separate trusted empty-window host |
| All in One | oen.md 0.4.2; `yzhang.markdown-all-in-one@3.6.3` | oen.md only | Installation verified; All in One functional checks blocked by workspace trust |
| markdownlint | oen.md 0.4.2; `DavidAnson.vscode-markdownlint@0.62.1` | both | Passed in untrusted folder mode |
| Prettier | oen.md 0.4.2; `esbenp.prettier-vscode@12.4.0` | both | Passed in untrusted folder mode |
| MPE | oen.md 0.4.2; `shd101wyy.markdown-preview-enhanced@0.8.40` | oen.md only | Installation verified; MPE functional checks blocked by workspace trust |
| all four | the versions above | oen.md, markdownlint, and Prettier | Partial: duplicate and formatter behavior verified; All in One and MPE not loaded |

All in One 3.6.3 and MPE 0.8.40 do not declare untrusted-workspace support.
Their installed folders and `extensions.json` entries existed, and the CLI
listed them, but `vscode.extensions.getExtension()` returned no extension in
the untrusted folder host. This is distinct from a missing install.

The evidence for this folder pass is
`.acceptance/compat/runs/2026-10-31T11-21-41-660Z/summary.json`.

## Diagnostics and duplicate behavior

The lint fixture produced the same five rules for oen.md and the official
markdownlint extension: `MD001`, `MD019`, `MD022`, `MD032`, and `MD042`.

- oen-only automatically published 5 diagnostics with source
  `oen.md markdownlint`.
- With official markdownlint loaded, automatic mode published 5 diagnostics
  with source `markdownlint` and none from `oen.md markdownlint`. The intended
  deferral worked.
- Explicit `mde.lintMarkdown` published both sets: 5 oen.md diagnostics and 5
  official diagnostics. All five rule/line pairs overlapped. Explicit checks
  therefore expose rather than hide the overlap.
- The all-four profile showed the same automatic and explicit counts for the
  two extensions that actually loaded.

No diagnostic loop was observed during these finite host runs. This does not
cover a long interactive save/type session.

## Formatter and provider behavior (legacy 0.4.2)

- Prettier activated through the actual VS Code API and
  `vscode.executeFormatDocumentProvider` returned four edits for the copied
  format fixture. This is a real provider run, not a manifest inspection.
- With oen.md alone, setting `editor.defaultFormatter` to
  `local-development.oen-md` produced no edits. oen.md did not claim a document
  formatting provider.
- In the all-four untrusted profile, the same oen.md formatter setting returned
  four edits identical to the Prettier provider result. The supported
  inference is that VS Code fell back to another available formatter when the
  configured extension had no provider; it is not evidence that oen.md
  registered one.
- This fallback is a native configuration conflict to report to users. A stale
  or incorrect `editor.defaultFormatter` value can silently select another
  installed provider.

## Native and third-party behavior

- In untrusted folder mode, `markdown.showPreviewToSide` returned without
  throwing and created a `markdown.preview` webview tab. The harness did not
  inspect pixels or claim that Mermaid, WaveDrom, or math rendering completed.
- All in One's `markdown.extension.onEnterKey` command was unavailable because
  that extension was not loaded under workspace trust. List continuation was
  not accepted or failed.
- MPE's `markdown-preview-enhanced.openPreview` path did not run because MPE
  was not loaded under workspace trust.
- A later no-folder host attempt was intended to load extensions without a
  workspace trust decision. The first attempt emitted:

  `Error: Error mutex already exists`

  That run is retained only as evidence of the earlier harness defect: the
  harness saw the string in live stderr and killed its own child before the
  test suite could report whether the window was usable. The resulting
  `startup-blocked` result is invalid as a mutex diagnosis. Evidence:
  `.acceptance/compat/runs/2026-10-31T11-27-58-842Z/mpe/result.json`.
- The harness no longer treats an error line as a startup verdict. It records
  a harness-ready marker, a suite-start marker, and the final suite result.
  A startup-blocked verdict now requires a natural child-process exit with no
  ready marker and no suite result. A timeout remains `timed-out`; a process
  that exits after ready remains `exited-after-ready`. A written suite result
  takes precedence, even if a mutex line appears in a log.
- After a launcher exits naturally, the harness waits 15 seconds (configurable
  with `--post-exit-grace-ms`) for an already-running Code instance to forward
  the extension test and write ready/result markers. This covers normal CLI
  IPC handoff without treating the launcher's early exit as a verdict.
- The parent/user window was never targeted. The harness no longer uses
  `taskkill` or process-tree termination. On its own timeout it requests
  termination of only the direct PID returned by `spawn()`. It never enumerates
  processes by name and never kills descendants separately. The parent window's
  disappearance is outside this harness and is not attributed to the mutex log
  line.
- If that direct PID is still running five seconds after the termination
  request, the harness records `processStillRunningAfterTimeout` and stops
  starting further host modes for that profile. It does not escalate to a
  process-tree or image-name kill.

## Mutex non-blocking host proof

A bounded `--only=oen-only --modes=empty` rerun was executed after the detector
fix. It copied the already installed extension directory from the prior
`oen-only` profile, used a new isolated user-data directory and copied fixtures,
and performed zero extension installs.

Evidence:
`.acceptance/compat/runs/2026-10-31T11-40-44-764Z/summary.json`.

- Run result: `passed`; scenario aggregate status: `passed`.
- Workspace trust: `true` because the host had no opened folder. No trust
  prompt was answered or bypassed.
- Harness ready: yes, extension-host PID `64760`, VS Code `1.144.0`.
- Suite start: yes. Suite result: yes.
- Host exit: natural; timeout: false.
- oen.md `0.4.2` activated and all six required checks passed.
- Automatic diagnostics: 5 with source `oen.md markdownlint`.
- Table command changed the copied fixture.
- Native `markdown.preview` webview tab was created.
- The output and profile-local `main.log` each contained
  `Error: Error mutex already exists` (two signals). Those signals did not
  prevent ready, suite start, result, or the final `passed` status.

This directly verifies that this mutex line is non-fatal for the tested
empty-window host. It does not identify why another parent UI profile lacked
renderer/exthost logs or why its window disappeared.

## Final one-markdown 0.4.3 bounded proof

After the brand transition, the root manifest reported:

- `name`: `one-markdown`
- `displayName`: `one-markdown`
- `publisher`: `local-development`
- `version`: `0.4.3`
- Derived extension ID: `local-development.one-markdown`
- Automatically selected candidate: `dist/one-markdown-0.4.3.vsix`
- Candidate SHA-256:
  `AC80D90434E528C29C3DE919C42C68CBA664B69309574AAB6EA2F0D17217B7F0`

A bounded `--only=one-markdown-only --modes=empty` run then installed only the
local candidate. It did not download All in One, markdownlint, Prettier, or MPE.
Evidence:
`.acceptance/compat/runs/2026-10-31T11-49-30-625Z/summary.json`.

- `finalAcceptanceEligible: true`, candidate status: `final-brand`.
- Installed and host-loaded: `local-development.one-markdown@0.4.3`.
- Workspace: trusted; harness ready; suite started; suite result
  written, natural exit, no timeout, no required failures.
- Ready marker recorded extension-host PID `64508`.
- Diagnostics source changed to `one-markdown markdownlint`; five automatic
  diagnostics were observed.
- Table formatting and native Markdown Preview checks passed.
- Two mutex log signals were retained as non-blocking evidence.

Before that successful run, the final manifest was deliberately paired with
the historical `oen-md` extension directory. The harness rejected it because
`local-development.one-markdown` was absent. Evidence:
`.acceptance/compat/runs/2026-10-31T11-49-24-593Z/summary.json`. This verifies
that an old profile cannot satisfy final-brand acceptance.

## Final one-markdown 0.4.4 trusted addon matrix

The integration team reported that its isolated `ui-044` screenshot was complete and cleared
the compatibility sidecar to run without touching that profile. The following
runs all used VS Code `1.144.0`, the same current
`one-markdown-0.4.4.vsix` SHA-256
`10F59E67B038A713E68B7FBA6EBCE6C96AAB3A1DF485539A50DF7ED680E7B018`,
separate empty trusted windows, and copied fixture files.

Marketplace addon directories came from the previously installed all-four
profile. Each new profile copied only the required addon directories, staged
their new locations, and installed only the local `one-markdown` VSIX.
No All in One, markdownlint, Prettier, or MPE package was downloaded.

| Profile | Host-loaded extensions | Result evidence |
| --- | --- | --- |
| All in One | one-markdown 0.4.4; All in One 3.6.3 | `.acceptance/compat/runs/2026-10-31T12-07-28-112Z/summary.json` |
| MPE | one-markdown 0.4.4; MPE 0.8.40 | `.acceptance/compat/runs/2026-10-31T12-07-50-644Z/summary.json` |
| all four | one-markdown 0.4.4; All in One 3.6.3; markdownlint 0.62.1; Prettier 12.4.0; MPE 0.8.40 | `.acceptance/compat/runs/2026-10-31T12-07-10-540Z/summary.json` |

All three scenarios passed every required check:

- `workspaceTrusted: true`; no trust prompt was answered or bypassed.
- Harness-ready, suite-start, suite-result, and natural process exit.
- Two non-blocking mutex log signals per host.
- `finalAcceptanceEligible: true` for each independently run summary.

All in One checks:

- Extension activated in both standalone and all-four profiles.
- `vscode.executeDocumentSymbolProvider` returned one source symbol for the
  fixture heading.
- `markdown.extension.editing.toggleList` was callable and changed the copied
  source fixture from `plain item` to `plain item\n- ` under the API-driven
  selection path.
- In all-four, `markdown.extension.onEnterKey` was callable and inserted one
  line. This proves the API path executes; it does not reproduce a physical
  Enter key event or establish the final marker visually.
- Its formatter probe produced no edits when installed alone. In all-four the
  probe returned four edits matching the Prettier provider, which is recorded
  as VS Code fallback behavior.

MPE checks:

- MPE activated in standalone and all-four profiles.
- With the Markdown source active, `markdown-preview-enhanced.openPreview`
  added a tab with view type
  `mainThreadWebview-markdown-preview-enhanced`.
- `markdown-preview-enhanced.syncPreview` completed successfully.
- In all-four, automatic diagnostics came only from official markdownlint;
  the native preview command and MPE webview both ran without terminating the
  host.

## Reproducible checks

The harness has no root package dependency. Run:

```powershell
node scripts/compat.mjs
node --test test/compat/contract.test.mjs
```

Run only one profile or one host mode while diagnosing:

```powershell
node scripts/compat.mjs --only=markdownlint --modes=folder
node scripts/compat.mjs --only=mpe --modes=empty --timeout-ms=90000
node scripts/compat.mjs --only=one-markdown-only --modes=empty `
  --reuse-extensions=.acceptance/compat/runs/<prior-run>/one-markdown-only/extensions
node scripts/compat.mjs --only=all-in-one,mpe,all-four --modes=empty `
  --reuse-addons=.acceptance/compat/runs/<prior-run>/all-four/extensions
node scripts/compat.mjs --manifest=.acceptance/compat/manifests/<snapshot>.json `
  --candidate=dist/<fixed-branded-candidate>.vsix --modes=folder `
  --reuse-addons=.acceptance/compat/runs/<prior-run>/all-four/extensions
```

Each invocation creates a new run directory and writes `summary.json`,
per-mode `result.json`, extension-install logs, extension-host output, and
fixture hashes. `--only` accepts the profile names `one-markdown-only`,
`all-in-one`, `markdownlint`, `prettier`, `mpe`, and `all-four`. The historical
alias `oen-only` resolves to `one-markdown-only`.

`scripts/compat.mjs` installs the existing candidate and public Marketplace
extensions with the VS Code 1.144 CLI into isolated paths. The candidate and
product extension ID are manifest-derived; there is no fixed VSIX filename or
legacy extension ID in the runtime checks. It starts
`extensionTestsPath` in the real extension host through `Code.exe`. A missing
result, a timeout, or an untrusted-workspace block is never reported as
passing. A mutex line by itself is retained as log evidence and does not
change the result.

`--reuse-extensions` copies an already installed profile below
`.acceptance/compat` into the new run before host execution. It is limited to
one `--only` scenario and skips extension installation, allowing bounded
host-only reruns without changing the prior evidence directory.

`--reuse-addons` also copies only the addon directories required by each
selected profile from an existing installed profile. It rewrites their staged
`extensions.json` locations and installs only the current manifest-selected
local product VSIX. Marketplace addons are not downloaded again. The source
profile remains unchanged.

`--manifest` loads an explicit manifest snapshot under `.acceptance/compat`.
Together with `--candidate`, it allows a frozen candidate to be retested after
the root manifest advances. The snapshot and candidate version must match.

## Still not tested

- Physical keyboard Enter/Tab/Backspace behavior through All in One; only its
  callable editing commands were exercised.
- Pixel-level MPE content, preview locking, scrolling synchronization, and
  long interactive updates. API creation of the MPE webview and sync command
  are proven.
- Native visual Markdown Editor, IME composition, Mermaid/WaveDrom painter
  output, workspace trust prompts, and a trusted folder UI pass.
- Long interactive typing/save loops, idle memory, CPU, activation latency,
  resource release, PDF UI execution, and package installation on a fresh
  machine.
- macOS, Linux, later stable releases, and prerelease VS Code builds.

These remain unverified rather than passing. The successful empty-window proofs
for fixed 0.0.1 and 0.0.4 include the complete addon matrix, All in One
source-provider commands, MPE webview creation, document formatting provider,
explicit format command, and isolated format-on-save. They do not establish
native visual IME, physical All in One key handling, MPE pixel rendering, or
cross-platform behavior. Further bounded checks can reuse installed addon
directories with `--reuse-addons`.


## 0.0.10 delivery: ordinary save versus early test-host controls

On VS Code 1.144.1, a fresh ordinary desktop profile containing only 0.0.10
passed its first physical Ctrl+S without a formatter-provider prewarm. Both
table alignment and trailing-whitespace removal occurred, and the saved text
was independently read back. Opt-in default-formatter/format-on-save/trim settings
were prewritten only in this isolated profile. This is an ordinary interactive
first-save pass, not evidence that an immediate startup save race is fixed.

Two additional fresh test-host controls used fixed 0.0.9 and enabled native
files.trimTrailingWhitespace along with format-on-save. On both first and warm
saves, neither trimming nor table formatting ran, although the post-save public
provider control returned 13 edits. This narrows the miss beyond a delayed
format provider: the complete native save-participant group was not observed
running. The warm saves are not cold-green evidence.

Read-only inspection of the current installed 1.144.1 workbench finds no
intentional test-mode skip in the central participant runner or normal save
bridges. A truthy skipSaveParticipants option skips the group, but neither
TextDocument.save nor the normal Save command passes that option. The native
trim/code-action/format/newline group is registered through one AfterRestored
contribution. Existing public evidence still does not measure its exact runtime
registration instant; an absent or not-yet-ready group remains the hypothesis.
No installed files, trust settings or product save hooks were changed.

The current bundle inspected is resources/app/out/vs/workbench/workbench.desktop.main.js
under build 261c84cb1e, SHA-256
2b9b74b72a64429d9165babad937fc5c4dcb3f04b7aa77f08328964bf412e93d.
Earlier 1.144 bundle hashes remain historical evidence. The cross-participant
controls are under .acceptance/cold-dispatch-062-investigation; the normal
physical result is under .acceptance/interactive-cold-062-*.
