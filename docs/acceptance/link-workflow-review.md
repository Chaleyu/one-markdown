# Native Markdown link workflow review

- Reviewed: 2026-10-31
- VS Code: 1.144.0
- one-markdown: fixed 0.0.2 VSIX
- Host: isolated trusted empty window

## Scope

This review determines which ordinary Markdown link workflows can be reused
from the built-in editor instead of implementing another link parser.

The probes use only public VS Code APIs:

- `vscode.executeDefinitionProvider`;
- `vscode.executeReferenceProvider`;
- `vscode.executeCompletionItemProvider`;
- `vscode.executeLinkProvider`;
- `vscode.executeDocumentRenameProvider`.

No fixture is rendered through a private editor API or DOM. No real user
settings, workspace trust state, root build output, or package output is used.

## Reproduction

Run:

```powershell
node scripts/verify-link-workflow.mjs
```

The script:

1. installs the fixed `dist/one-markdown-0.0.2.vsix` into an isolated extension
   directory;
2. starts VS Code 1.144 without a folder argument, using the previously tested
   trusted empty-window method;
3. opens only fixtures copied under `.acceptance/link-workflow/<run>/fixtures`;
4. records provider exceptions separately from locations;
5. counts only locations with a real URI and range as resolved;
6. exits nonzero when the environment, fixed version, or any required workflow
   check fails.

Latest result:

```text
.acceptance/link-workflow/latest.json
```

Fixed package:

| Item | Value |
| --- | --- |
| Version | `0.0.2` |
| Bytes | `21,708,313` |
| SHA-256 | `943E5F68DA6ACF0F4B3B8E06421330104772B38F7CA3A1168B7B701427EF6B7D` |

Environment checks:

| Check | Result |
| --- | --- |
| VS Code version | `1.144.0` |
| Workspace trusted | `true` |
| `--disable-workspace-trust` present | `false` |
| Installed extension version | `0.0.2` |
| Markdown validation effective value | `true` |
| Reference-link validation | `warning` |

## Results

Latest required checks:

| Required check | Result |
| --- | --- |
| Trusted empty window | pass |
| Fixed 0.0.2 extension loaded | pass |
| Same-file anchor definition | pass |
| Cross-file anchor definition | pass |
| Relative file completion | pass |
| Cross-file anchor completion | pass |
| Same-file anchor completion | pass |
| Heading references | pass |
| Rename updates cross-file heading links | pass |

`success=true` means all required checks passed. Provider exceptions are kept
in per-operation `error` fields and are never counted as locations.

### Definition and anchors

| Request | Result |
| --- | --- |
| Definition from relative file path `target.md` | no locations |
| Definition from file-link label `File` | no locations |
| Definition from same-file link `#index` | Index heading, line 1 |
| Definition from cross-file link `target.md#target` | Target heading, line 1 |

The two required anchor checks compare the returned URI and line, rather than
only checking whether the provider returned a non-empty array.

`vscode.executeLinkProvider` returned five link ranges for the index document,
but their public `target` values were empty. Therefore this API did not expose a
resolved file target. The probe does not claim that file links lack click
behavior in the UI; it records that the requested public definition/target
result was unavailable.

Reuse decision:

- same-file and cross-file heading anchors: use the built-in definition provider;
- ordinary file links: retain the host's native open behavior and do not build a
  duplicate file-link parser.

### Completion

At `[file](./t`, completion returned 12 items. The workspace entries included:

- `completion.md`;
- `index.md`;
- `other.md`;
- `target.md`.

At `[anchor](target.md#`, completion returned:

- `#child`;
- `#target`.

At `[same anchor](#ind`, completion returned the current document's heading
`#completion`.

Reuse decision: built-in relative file and heading-anchor completion is
sufficient for this workflow. one-markdown should not register a competing
completion provider.

### References and heading rename

`vscode.executeReferenceProvider` at `# Target` returned three locations:

- the declaration in `target.md`;
- `index.md` link to `target.md#target`;
- `other.md` link to `target.md#target`.

`vscode.executeDocumentRenameProvider` was supported and returned an applicable
workspace edit. Renaming `# Target` to `# Renamed Target`:

- changed the target heading;
- changed `index.md` to `target.md#renamed-target`;
- changed `other.md` to `target.md#renamed-target`.

Reuse decision: built-in heading references and rename are reliable for this
fixture and should be reused unchanged.

The heading-reference check requires the target declaration in `target.md`, the
`index.md` link at line 7, and the `other.md` link at line 3. The rename check
requires the new heading and both updated cross-file fragments.

### Diagnostics

The effective Markdown validation settings were enabled, but the trusted empty
window produced no `link.no-such-*` diagnostics during the probe window. The
fixtures include:

- missing `missing.md`;
- missing same-file anchor `#missing`;
- missing ordinary reference `missing-ref`.

No expected link diagnostic code was observed. Therefore:

- the missing-file diagnostic is not assessed;
- the missing-anchor diagnostic is not assessed;
- the ordinary reference diagnostic is not assessed;
- an empty diagnostic list is not counted as a pass.

A separate earlier probe observed `link.no-such-reference` for footnotes in a
saved profile with diagnostics present, but that run is not used as a baseline
for the assertions in this work.

## Host limitations

- `executeDefinitionProvider` does not expose an ordinary relative file-link
  destination.
- `executeLinkProvider` exposes link ranges but unresolved public targets in
  this environment.
- The trusted empty window did not establish a link-diagnostic baseline.

These are interface/acceptance limitations, not evidence of a broken UI.
Resolving them would require a different documented host API or a later VS Code
behavior. They do not justify a second Markdown link parser.

No physical mouse click, keyboard activation, completion menu rendering, or
rename UI gesture is claimed by this probe. It verifies public provider results
and the applied workspace edit.

## Verification boundary

- Fixed 0.0.2 VSIX installed in an isolated extensions directory.
- Own fixtures under `test/link-workflow/fixtures`.
- Isolated user-data and extension directories.
- No folder argument and no workspace-trust override.
- No real user or global configuration changed.
- No root build, package, `out`, or `dist` write.
- No Git operation by the worker.

## Coordinator repetition

The coordinator inspected the suite and runner, checked syntax and repeated the
fixed-package host. All nine required checks passed; evidence:
`.acceptance/link-workflow/2026-10-31T14-21-12-491Z/result.json`.
Provider errors are recorded separately from locations and cannot count as
resolved targets. Regressions in the known working anchor, completion,
references or rename paths now make the runner exit nonzero. Unavailable
ordinary-file definition and diagnostic-baseline observations remain optional
and are not counted as successful functionality.
