# one-markdown development

Build a lightweight, offline Markdown all-in-one extension. Standard `.md` is
the content source for both humans and file-editing AI tools. Reuse VS Code's
native source editor, visual Markdown Editor and Preview. Keep the distinction
between source-only features and verified visual-editor support explicit.

## Product principle

能复用 VS Code 原生能力就复用，能合并就合并，能删除就删除。

Prefer native VS Code behavior where it meets the editing need. Combine related
operations into one implementation. Remove redundant commands, background
services, settings and stored state instead of hiding their entry points.
Check source and visual editor support separately. Document migration paths
and preserve user files when retiring features.

## Git workflow

The user requires every completed source, configuration or documentation change
to enter a Git commit after verification. Use focused commits for a feature,
fix or documentation change; do not leave completed work uncommitted or create
empty commits. Initial repository setup does not mean the product is complete.

In a shared multi-agent checkout, the coordinating agent owns Git staging and
commits. Workers use disjoint write sets, report changed files and tests, and
wait for the coordinator's integration checkpoint. Workers must not stage,
commit, reset, stash or clean the shared checkout. Never discard another
worker's edits. Serialize all Git operations.

Check the intended diff and run `pnpm check` plus relevant tests before each
code commit. Run `pnpm test` for integrated changes and verify packaged assets
when build or runtime packaging changes. Use meaningful regressions for bugs;
do not mirror implementation constants in tests for cosmetic changes.

Keep commits local unless the user explicitly authorizes a remote operation.
Do not invent an author identity, amend history, push, publish or create releases
without the required user instruction.

## Project map

- `src/`: document algorithms, VS Code adapters, rendering and PDF runtime.
- `test/`: permanent unit, service and integration harnesses.
- `scripts/`: build, packaging and reproducible acceptance tooling.
- `media/`: packaged styles and code-block editor entry points.
- `assets/`: vendored offline runtime, fonts, fixtures and their licenses.
- `docs/README.md`: documentation index.
- `docs/STATUS.md` and `docs/FEATURE_MATRIX.md`: actual progress and remaining work.
- `.acceptance/`, `.local/`, `out/` and `dist/`: ignored local evidence/state/output.

Do not delete historical acceptance runs. Packaging intentionally retains only
the current VSIX in `dist/`; after a successful package the script removes older
`one-markdown-*.vsix` and checksum artifacts, while historical reports and
hashes remain tracked evidence. Local agent IDs, account quota details and scheduling checkpoints
belong in `.local/CONTINUATION.md`, not in new tracked project documentation.

Maintain offline operation and resource budgets. Never execute diagram input or
workspace JavaScript configuration. Preserve Markdown literal code, front matter,
line endings and unrelated content during editing. Do not bypass workspace trust
or use private editor DOM to claim unsupported capabilities.
