# Isolated local installation acceptance

Reviewed: 2026-11-01; Windows x64, existing VS Code 1.144.0.
Fixed 0.0.5 VSIX: 21,712,930 bytes, SHA-256
`AB95A6974DD14D972AF177DE327EB63361EA7FAAC23ED5C8467D6E4EB9E7A9DD`.

The run began with new user-data and extension directories under
`.acceptance/fresh-offline-056-20261101-bounded/`. Updates, Sync and proxy
settings applied only to this isolated profile. Local installation exited 0;
CLI listing contained exactly `local-development.one-markdown@0.0.5`.
The fixed VSIX hash was unchanged after the run.

The real public extension host confirmed the exact isolated installed path,
activated 0.0.5, registered 34 commands and saved the expected source edit
`中文 **word**`. The Preview command resolved, but the immediate tab snapshot
did not establish Preview creation or rendering. This is not native UI proof.

The installed copy's actual PDF worker produced the normal M01–M10 sample:
13 assets, two pages, 97,158 bytes, every marker present and no extracted NUL
or replacement character. Node network/module guards logged no attempted
network access or external worker-module load. The coordinator independently
compared all 23 installed payload files against the extracted VSIX, byte for
byte, and confirmed manifest equality after removing installer `__metadata`.
No new PDF pixel review is claimed by this run.

The first PDF helper completed its export/text assertions and wrote evidence,
then exited 1 because an optional cleanup used a missing `destroy()` method.
The helper call was corrected without repeating the export. This is therefore
successful export evidence, not an entirely clean helper-process pass.

The proxy endpoint was confirmed unlistened, but no reliable Marketplace
negative control was established. A proxy is not an OS firewall and does not
guarantee interception of arbitrary extension Node/raw-socket traffic. This
proves installation and the specified functions on this existing machine with
isolated profile/extension storage; it does not prove an offline new machine,
native visual rendering, system clipboard/drop, or a native PDF-button flow.
No global settings, workspace trust or OS network configuration were changed.

Evidence: `install.json`, `list.json`, `host-result.json`, `pdf-result.json`,
`manifest-comparison.json`, `normal-math.pdf` and the blocked-operation log in
the run directory above.
