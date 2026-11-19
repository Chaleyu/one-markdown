# Contributing

Use Node.js 22 or newer, pnpm 11.25.0 and VS Code 1.144 or newer. Experimental
Markdown Editor APIs are validated against the versions recorded in the project
reports; the engine range alone is not proof that another version was tested.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm package
```

`pnpm package` writes `dist/<package-name>-<version>.vsix` and its `.sha256`
checksum, then removes older `one-markdown-*.vsix` and checksum files so only
the current candidate remains in `dist/`. The extension bundles
its runtime and fonts; end users do not need Node.js, pnpm, an external TeX
installation or a browser driver to use the installed extension.

Browser, desktop and compatibility checks are separate acceptance steps. See
[the documentation index](docs/README.md) for actual coverage and limitations.
Run them in isolated VS Code profiles and write evidence under `.acceptance/`.
Do not modify the user's global editor settings or target unrelated windows.

Process cleanup must use the `ChildProcess` handle returned by the current
launch. Never stop VS Code by executable name, enumerate and close all Code
processes, or kill a PID recovered from an old acceptance record. The UI launcher
records its own PID and isolated paths in `launch.json`. Use
`node scripts/ui-acceptance-launch.mjs <unique-run-name> --wait` to keep the
launcher attached; SIGINT/SIGTERM then request termination of that direct child
only. Without `--wait`, the window is left open and no shutdown is requested.

## Change delivery

1. Keep each change focused and preserve other contributors' work.
2. Review the diff and run checks relevant to the change. Update the feature
   matrix when a capability or its support boundary changes.
3. Commit each completed logical change. Prefix messages with `feat:`, `fix:`,
   `docs:` or `chore:` as appropriate. Record material verification and remaining
   limitations in the commit body or project status.
4. In a shared checkout, only the coordinator stages and commits. Workers report
   their file set and evidence so unrelated edits are not accidentally combined.

Dependencies, compiled output, VSIX packages, local editor profiles and temporary
acceptance evidence are ignored. Permanent tests, source fixtures, runtime assets
and licenses are tracked. No automatic Git hook is installed that commits files
or changes global configuration.
