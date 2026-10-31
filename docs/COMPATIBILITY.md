# VS Code 1.144 compatibility acceptance

Last executed: 2026-10-31 (Asia/Shanghai)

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
  remains present in the fixed 0.0.1 package and routes through `ImageService`.
- Version 0.0.0 registered `mde.formatDocument` and a Markdown document
  formatting edit provider. It intentionally does not register a Markdown range
  formatting provider; both registrations remain present in 0.0.1.
- The fixed one-markdown 0.0.1 candidate has now passed the complete six-profile
  matrix. Candidate and evidence are recorded below.

## Final one-markdown 0.0.1 fixed-candidate matrix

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

These remain unverified rather than passing. The successful empty-window proof
for fixed 0.0.1 includes the complete addon matrix, All in One source-provider
commands, MPE webview creation, document formatting provider, explicit format
command, and isolated format-on-save. It does not establish native visual IME,
physical All in One key handling, MPE pixel rendering, or cross-platform
behavior. Further bounded checks can reuse installed addon directories with
`--reuse-addons`.
