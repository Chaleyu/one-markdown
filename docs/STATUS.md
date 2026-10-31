# one-markdown Development Status

Updated: 2026-10-31 (Asia/Shanghai)

## Current baseline

PDF layout acceptance is not complete. The 0.0.1 package's confirmed wide-table
overlap is corrected in 0.0.3 by measured cell wrapping and explicit refusal
when readable content cannot fit. The coordinator rebuilt all 231 tests and
checked all 15 runtime/asset files against the candidate. Very long formulas
still become too small after width scaling. See
[the content review](acceptance/pdf-content-review.md). Passing the tested
tables, Chinese paragraphs and ordinary math does not establish arbitrary-width
layout correctness.

- Version: `0.0.3`; target VS Code: `1.144`.
- Parent verification: `pnpm check`, rebuilt **231/231** tests, 18-column
  cell reconstruction and no-overlap geometry, 180-row pagination with repeated
  headers, typed overflow/glyph errors, and all 15 packaged runtime/asset byte
  comparisons passed. The fixed package exported the unchanged two-page math
  sample (13 assets, 96,443 bytes) through its actual worker. Table footnote
  export also passed an independent before/after package probe.
- Current 0.0.3 candidate: 21,711,165 bytes, SHA-256
  `277b5202abb17141ddc6cc7251160784928d6f4af48e51ac1a27a6e3ce7d0fa9`.
  Evidence: `.acceptance/parent-pdf-layout-root-tests.log`,
  `.acceptance/table-layout-fix/`, `.acceptance/parent-package-054/`.
  Physical UI and the new host-event measurement fix remain separate checks.
- Existing code covers native Preview and Markdown Editor diagram blocks,
  diagram controls and SVG export, table formatting, footnotes, TOC, safe
  markdownlint fixes, and offline PDF export.
- The previous `dist/mde-markdown-0.4.1.vsix` remains in place for rollback.
- The prior `dist/onemarkdown-0.4.2.vsix` remains in place but is superseded.
- The parent independently installed and exercised
  `dist/one-markdown-0.0.0.vsix` in an isolated VS Code 1.144 host; all 10
  source-writing checks passed.
- The parent independently accepted and committed the guarded table-editing
  batch as `41256db`. The 0.0.1 package passed build/check, 203 root tests,
  packaged asset byte comparison, and installed writing-host align/undo/insert
  checks. The right-click menu's visual layout remains the only table UI check
  that was not independently captured.
- Version 0.0.2 adds source-only footnote navigation/rename integration.
  The parent rebuilt `pnpm check` and **219/219** root tests, then independently
  installed the rebuilt package. Its separate public-API host passed **13/13**
  checks, including definition/reference lookup and rename-provider edits with
  one undo restoring the exact source and literal code. The permanent writing
  host also passed, including table align/undo/insert and footnote providers.
  Actual Command Palette interactions remain unverified.
- Parent-rebuilt 0.0.2 VSIX: 21,708,313 bytes, SHA-256
  `943e5f68da6acf0f4b3b8e06421330104772b38f7ca3a1168b7b701427ef6b7d`.
  Evidence: `.acceptance/parent-footnote-root-tests.log`,
  `.acceptance/parent-footnote-writing-host.log`, and
  `.acceptance/parent-real-host-1793455539003/result.json`.
- `dist/one-markdown-0.0.42.vsix` remains as the preceding writing candidate.
- The previous `dist/oen.md-0.4.2.vsix` remains available for rollback and
  predates the worker lifecycle fixes.
- The approved Typst formula-input-to-LaTeX feature was introduced in 0.4.2
  and remains in 0.4.4.
  Typst fences remain ordinary code blocks, and converted formulas use
  standard LaTeX `$`/`$$` delimiters.

## Work completed in this continuation

- Read the development plan, README, manifest, extension entry point, document
  tab resolver, edit adapter, build/package scripts, tests, and VS Code 1.144
  editor source material already captured in the project.
- Confirmed the native Markdown Editor publishes edits to the same
  `TextDocument`; the existing tab resolver can find its document from
  `TabInputCustom` without `activeTextEditor`.
- Confirmed VS Code's public `TextDocumentChangeEvent` exposes document content
  changes and optional Undo/Redo reason. It does not expose input type,
  composition state, selection, or a formula-completion event.
- Established the input bridge constraints: automatic conversion may inspect
  a newly inserted closing marker and a candidate formula introduced in the
  same edit session, but IME composition cannot be reported reliably through
  the public API, especially inside the native visual Markdown Editor.
- This agent actually installed the conversion dependencies from the project
  root with exact pins:
  `tex2typst@0.6.2` (Apache-2.0) and `katex@0.19.1` (MIT). The root install
  completed successfully under pnpm 11.25.0.
- The converter core worker supplied its integration contract:
  `convertTypstMath(input): TypstMathConversionResult`, synchronous, for one
  explicitly supplied candidate. It accepts bare math, one exact `$...$`
  wrapper, or one exact `$$...$$` wrapper. Success contains
  `{ok:true, source, kind, latex, markdown}`; failure contains
  `{ok:false, source, kind, latex:null, markdown:null, code, message}`.
- `pnpm check` passed immediately after the root dependency update.
- Added `src/extension/typst-input-session.ts`, a converter-independent session
  that recognizes only delimiters typed in one observed edit flow. It keeps the
  opening marker, rejects escaped delimiters and fenced code, distinguishes
  inline/display delimiters, requires both closing `$` characters for display
  math, and refuses multi-change/multi-cursor events. Existing formulas are not
  scanned or claimed.
- Added seven focused tests in `test/typst-input-session.test.ts` and wired the
  suite into the normal build/test scripts. The targeted suite passed 7/7, and
  `pnpm check` passed with the new module.
- Integrated the team's `convertTypstMath` core into the extension.
- Added source-Editor automatic conversion behind explicit
  `oenMd.typstInput.mode = "sourceEditor"` (default `"off"`). The trigger requires
  one insertion event, an active `TabInputText`, one collapsed cursor exactly
  after the typed closing delimiter, a source doc version check before writing,
  expected-event loop suppression, fenced/inline-code exclusion, and one
  `WorkspaceEdit`.
- Added `mde.typst.convertSelection` and `mde.typst.pasteAsLatex` for explicit
  source-Editor conversion. Multiple selections are planned as one atomic edit;
  one failing formula rejects the batch and preserves all source.
- The native visual Markdown Editor remains explicitly unsupported for
  automatic conversion and selection/paste commands because VS Code 1.144 does
  not expose its cursor, selection, composition state, or formula-completion
  event. No private DOM is accessed.
- Added focused planner tests for multiple selections, collapsed paste
  insertion, failure atomicity, converter/source mismatch, malformed Markdown,
  overlap, and changed source.
- Root `pnpm test` passed after rebuilding: **88/88**. This includes the team's
  current 14 focused converter tests, the integration planner tests, input
  tracker tests, dynamic manifest checks, and the existing PDF/diagram suite.
- During the 0.4.2 interim, the formal brand was `oen.md`; historical facts
  below remain as recorded. VSCE's local validation rule is
  `^[a-z0-9][a-z0-9\-]*$`, so a dot is invalid in the manifest machine `name`.
  The manifest therefore uses `name: "oen-md"` and
  `displayName: "oen.md"`. Command categories use `oen.md`, and the generated
  package filename uses the visible spelling `oen.md-<version>.vsix`.
  Internal `mde.*` command IDs, provider IDs, and runtime keys remain unchanged.
- The final formal brand is exactly `one-markdown` for package `name`,
  `displayName`, command categories, messages, README and VSIX filename. The
  package script derives output from manifest `name`. The visible setting is
  `oneMarkdown.typstInput.mode`; an explicit user value wins, otherwise the
  former `oenMd.typstInput.mode` is read as compatibility fallback.
- Declared limited support for untrusted workspaces so Markdown commands and
  Typst conversion activate while native code-block editors continue to follow
  VS Code trust restrictions. An isolated VS Code 1.144 window first exposed
  the missing declaration; after the fix, all nine commands appeared in the
  Command Palette. The final oen.md package is statically checked and installed
  separately, but its refreshed Command Palette label was not interactively
  recaptured after the rename.
- `pnpm verify:editor-browser` passed for the static Markdown code-block
  editor bootstrap and Mermaid script across the tested origins.
- `pnpm verify:visual` passed all six signal/register Dark, Light, and High
  Contrast pixel checks.
- A source Editor change event can arrive before the text selection catches up
  with the inserted delimiter. Added a zero-delay barrier followed by fresh
  document-version and cursor checks; this fixed auto-conversion in the real
  VS Code 1.144 window.
- Real isolated VS Code 1.144 source Editor acceptance passed for automatic
  `$frac(1, 2)$` conversion, single undo restoring the Typst source, redo
  restoring the LaTeX, automatic `$$sum_(k=1)^n k$$` display conversion, and
  explicit selection conversion.
- The final `oenMd.typstInput.mode` setting was re-tested after the brand
  namespace change and automatically converted a newly typed inline formula.
- The native visual Markdown Editor opened a VS Code workspace-trust warning.
  Per computer-use safety rules, the automation did not choose "Open Anyway".
  Native visual editor behavior and IME composition therefore remain
  unverified and are not claimed as passing.

### 2026-10-31 performance sidecar

- Confirmed the old synchronous PDF path blocked the extension-host JS thread.
  A 47,586-byte, 38-page fixture showed a 1.923 s timer gap during first
  export and approximately the full 2.0–3.6 s duration blocked during hot
  exports.
- Moved PDF conversion and Typst WASM execution into a lazily created Node
  worker. The host snapshots the document, serves package-local asset and
  image reads over a typed message protocol, and rechecks the document
  version before returning the PDF.
- With the worker, the same long fixture had event-loop p95 11.081 ms and max
  13.059 ms on first export, with no timer gap over 50 ms. Hot export wall time
  remained 2.0–3.1 s, so total compilation is not claimed to be faster.
  `dispose()` terminates the worker; source measurement dropped from
  492.168 MiB hot RSS to 144.934 MiB after dispose.
- Ordinary Markdown remained light: 400 change/save callbacks had p95 listener
  cost 0.023 ms, and no PDF asset was read. The source `export-host.cjs` no
  longer bundles the compiler; `export-worker.cjs` owns the compiler.
- Added a current-source isolated VSIX containing the worker and extracted it
  to an independent directory. It is 21,474,277 bytes (20.48 MiB), has 25
  entries, contains no `node_modules`, and packaged runtime export passed.
  WASM/font reads came from the extracted package, source assets were not
  read, and an input image was read from its document directory.
- Packaged small-document measurements were 720.904 ms first export and
  25.607 ms hot export; event gaps were all below 50 ms. Exact paths, hashes,
  environment and limitations are in `docs/PERFORMANCE.md`.
- Fixed the parent-discovered PDF nested-list missing glyph. Export now sets
  `#set list(marker: [•])`. Real PDF extraction has no `NUL`/`U+FFFD`,
  contains three verified `•` markers including the nested item, and the
  packaged rendered page was visually checked.
- Fixed `pasteTypstAsLatex` comparing clipboard source against selected
  document text. Selections now carry separate `originalSelectedText` and
  `conversionInput`; clipboard reads recheck document version and exact
  source-editor selection before writing.
- Source selection and automatic input no longer use an arbitrary visible
  split. Commands require an active matching `TabInputText` plus matching
  `activeTextEditor`; the input host cursor check also uses
  `activeTextEditor`.
- Typst input session now parses markdown-it tokens only when a candidate
  closes. Indented code, HTML literal, closed multiline inline code, and
  blockquote fences return no candidate. The parent reproduction reports
  `false` for all four; closure parse on the 47,586-byte fixture had p50
  6.947 ms, p95 18.765 ms and max 38.201 ms.
- Bound every worker message, error, exit and asynchronous resource callback
  to the worker instance that produced it. A late event from a terminated
  worker cannot terminate a replacement or answer its resource request.
- Added VS Code progress cancellation. Cancellation and a 120 s default
  timeout terminate the worker, so synchronous WASM cannot delay the abort.
  Any worker failure is recoverable by a later export with a fresh instance.
  A successful export arms a 30 s idle timer that terminates the worker.
- Permanent lifecycle tests cover stale worker error/exit/result/resource
  handling, cancel plus retry, bounded timeout plus retry, idle release plus
  reload, and dispose during export. The real-worker and real-PDF isolated run
  passed 5/5 and 1/1 respectively.
- `pnpm check` passed. The branded root rebuild and `pnpm test` passed
  **113/113**, including the team's isolated math rendering suite and the legacy
  setting fallback.
  `pnpm package` produced `dist/one-markdown-0.4.3.vsix` at 21,476,546 bytes,
  below the 30 MiB budget. Its extracted package runtime
  export passed with local WASM/font/image reads and no missing list glyphs.
- Worker serialization preserves `code` and a valid non-negative `line`.
  Block and inline math rendering failures inherit the known Markdown token
  line, while located errors keep their supplied line. A packaged real-worker
  raw HTML failure round-tripped as `unsupported-markdown` at source line 2
  and displayed user line 3.
- Added native Codicons to all nine commands while keeping their complete
  titles. The five existing editor-title actions retain their original order
  and render as compact host-themed icons. All nine IDs were checked against
  the local VS Code 1.144 Codicon CSS; no custom icon assets were added.
- Real isolated VS Code window `71170` showed the five icons in Dark Modern
  and Light Modern and exposed all five complete button names through
  accessibility. Dark and light screenshots are recorded in
  `docs/UI_ACCEPTANCE.md`. Narrow-width and hover screenshots were not
  captured and are not claimed.
- Added source Markdown list editing with a narrow context gate: active source
  text editor, non-readonly keybinding context, cursor list line, outside code,
  no suggestion/snippet/rename state, and no Markdown All in One installation.
  Enter continues bullets/tasks/ordered items and ends empty items; Tab and
  Shift+Tab indent/outdent; ordered siblings are renumbered. Non-list contexts
  do not match the keybinding.
- Real source Editor acceptance observed `- item` → `- item\n- done`,
  `- [x] done` → unchecked next task, `1. first` → items 1/2/3, Tab indentation
  and Shift+Tab outdent. Evidence is stored under
  `.acceptance/ui-writing-050/list-key-results.json`.
- Excluded closed leading YAML front matter from TOC headings and added a
  source CodeLens when an existing TOC is stale. The lens does not rewrite on
  open or save. In isolated window `71496`, clicking
  “one-markdown: TOC is out of date” added the missing heading while preserving
  the front matter.
- Integrated the pure offline Prettier 3.9.10 formatter core and its eight
  regressions. Added a lazy `DocumentFormattingEditProvider`, explicit
  `mde.formatDocument`, cancellation/version guards and opt-in format-on-save.
  No range formatting provider is registered.
- Real isolated VS Code 1.144 formatting host passed: ordinary Markdown did not
  load `formatting-service.cjs`; the first formatting call loaded it in about
  151 ms; provider edits, explicit command and user-selected format-on-save
  passed. A 58,407-byte document formatted through the host API in 569 ms.
- Corrected source-list preservation: each ordered list keeps its starting
  number, renumbering is scoped to the active ordered-list sibling block, and
  HTML, front matter and multiline inline-code literals are excluded. Non-empty
  Enter selections fall back to VS Code's normal replacement behavior.
- Integrated the team's source-only GFM table editing core and service. The nine
  `mde.table.*` commands cover insert/delete body row, insert/delete column and
  left/center/right alignment. They are exposed in the editor context submenu
  and Command Palette only while a source table cell has one selection. The
  existing five title-bar actions are unchanged; no table action was added to
  the title bar.
- Table editing uses Markdown token/source maps, preserves CRLF, escapes,
  inline formatting, CJK, quote/list nesting and content outside the target
  table, and applies one explicit-undo edit only after document/selection guards.
  The root suite includes the team's 10 core cases, 6 service cases and a host
  command/context-key regression.
- Table menu-context parsing is cached as a bounded two-document LRU. Cache keys
  distinguish document URI and version, selection changes within one version do
  not reread source, document/selection events coalesce for 50 ms, closing a
  document deletes its entry, and host disposal clears the cache. Edit commands
  still re-read and validate the complete current source before applying.
- A 162,026-byte table-context fixture parsed once at 77.858 ms; 15 subsequent
  same-version queries had p50 0.010 ms and p95 0.112 ms with exactly one source
  read. The uncached comparison had p50 46.127 ms and p95 93.203 ms. This is
  core/host-adapter evidence, not a general claim that every editing path is
  below 1 ms.
- Integrated Ampere's source-only footnote navigation host and two explicit
  commands, `mde.footnote.check` and `mde.footnote.rename`. Markdown source
  Definition, Reference and Rename providers handle F12, Shift+F12 and F2.
  Missing and duplicate definitions are surfaced only on explicit check;
  background diagnostics are not registered.
- Footnote rename requires one unambiguous definition and a valid unused new
  label, guards document version and the complete selection array while the
  input box is open, changes only label ranges in one explicit-undo editor edit,
  and preserves CRLF, definition bodies, literals, HTML and front matter.
  VS Code 1.144's built-in footnote validation false positive is documented;
  ordinary reference validation remains enabled.

### Files changed by this integration thread

- `package.json` and `pnpm-lock.yaml`: pinned conversion/validation dependencies
  and added the input-session test to the normal test command.
- `scripts/build.mjs`: builds converter, planner, and input-session tests.
- `scripts/package.mjs`: reads manifest name/version, emits
  `dist/<name>-<version>.vsix`, and enforces the 30 MiB budget.
- `src/integration/typst-formula-edit.ts`: multi-selection/collapsed-insertion
  edit planning against the team's core result type.
- `src/integration/typst-input-host.ts`: source-Editor automatic-conversion
  event host, selection-settle barrier, version guard, and loop suppression.
- `src/extension/typst-formula-service.ts`: explicit selection/paste commands.
- `src/extension/markdownlint-service.ts`: one-markdown diagnostics/UI branding.
- `THIRD_PARTY_NOTICES.md`: one-markdown name plus `tex2typst`/KaTeX notices.
- `src/extension/typst-input-session.ts`: converter-independent delimiter
  tracking and candidate extraction.
- `test/typst-formula-edit.test.ts`: integration edit-plan tests.
- `test/typst-input-session.test.ts`: seven focused input-session tests.
- `README.md`: one-markdown branding, setting compatibility and Typst
  command/limitation documentation.
- `docs/STATUS.md`: implementation evidence and continuation state.

### Files changed by the writing sidecar

- `src/document/list-editing.ts`, `src/extension/list-editing-host.ts`,
  `test/list-editing.test.ts`, `test/list-editing-host.test.ts` and
  `test/support/vscode-list-mock.ts`: source list planning, context gating,
  command fallback and regressions.
- `src/document/frontmatter.ts`, `src/document/toc.ts`,
  `src/extension/toc-code-lens.ts` and `test/navigation.test.ts`: shared
  front-matter boundary, heading exclusion and explicit stale-TOC CodeLens.
- `src/document/markdown-formatter.ts`, `test/markdown-formatter.test.ts` and
  `docs/FORMATTING.md` from the team; `prettier@3.9.10`, root build/test entries
  and MIT notice wired by this integration.
- `package.json`, `scripts/build.mjs`, `README.md`, `docs/FEATURE_MATRIX.md`:
  version 0.0.1, source list settings, root test wiring and actual capability
  ledger.
- `src/document/table-editing.ts` and
  `src/extension/table-editing-service.ts` from the team; root manifest
  contributions, `src/extension/table-editing-host.ts`,
  `test/table-editing-host.test.ts`, build/test entries and documentation
  integrated by this thread.
- `src/document/footnote-navigation.ts`,
  `src/extension/footnote-navigation-service.ts`,
  `test/footnote-navigation.test.ts`,
  `test/footnote-navigation-service.test.ts` and `docs/FOOTNOTES.md` from
  Ampere; root activation, two source-only commands, build/test entries and
  capability documentation integrated by this thread.

### Files changed by the performance sidecar

- `src/integration/export-host.ts`: lazy PDF worker client, resource RPC,
  worker-identity guards, cancellation, timeout, idle release,
  document-version guard and deterministic termination.
- `src/typst/pdf-worker.ts`, `src/typst/worker-protocol.ts`: worker-side PDF
  execution and typed host/worker protocol.
- `src/export/markdown-to-typst.ts`: verified bullet marker for all levels.
- `src/extension/typst-formula-service.ts`,
  `src/integration/typst-formula-edit.ts`,
  `src/integration/typst-input-host.ts`,
  `src/extension/typst-input-session.ts`: selection/paste, active editor and
  Markdown literal-context fixes.
- `test/typst-formula-service.test.ts`,
  `test/export-host.test.ts`, `test/support/vscode-mock.ts`,
  `test/support/vscode-export-mock.ts`, `test/typst-formula-edit.test.ts`,
  `test/typst-input-session.test.ts`, `test/export-pdf.test.ts` and
  `test/extension.test.ts`: permanent regressions, lifecycle tests and worker
  package checks.
- `src/extension.ts`: cancellable PDF progress and cancellation-specific
  completion feedback.
- `scripts/build.mjs`, `package.json`, `.vscodeignore`: build and include
  `out/export-worker.cjs`; register the service-level regression.
- `scripts/measure*.mjs`: isolated performance, input-context, PDF and package
  verification harnesses.
- `docs/PERFORMANCE.md`: measurements, evidence paths, limitations and next
  actions.

## Not yet complete

- Native visual Editor UI acceptance and real IME composition testing. Source
  Editor automatic conversion, explicit selection, undo, and redo were
  exercised in isolated VS Code 1.144.
- End-to-end UI testing of the paste command was not repeated after its
  collapsed-insertion behavior passed the integration planner test.
- The packaged 0.4.3 PDF command was not manually re-run in a real host window;
  its offline compiler/export path passed the rebuilt automated PDF suite and
  extracted-package runtime test.
- A reliable native visual Editor IME/completion path; none is exposed in the
  VS Code 1.144 public API. The automated host attempt stopped at VS Code's
  untrusted-workspace security prompt.
- Compatibility combinations with All in One, markdownlint, Prettier, and MPE.
- Real VS Code 1.144 activation/edit/PDF UI acceptance using the new worker
  package. Isolated activation, ordinary-edit, PDF first/hot/release and
  packaged-runtime measurements are recorded in `docs/PERFORMANCE.md`.
- Diagram hot-update, mixed-diagram worker resource behavior, and idle-memory
  measurements under a real `code` extension host.
- Narrow-width and hover screenshots for the new command icons. Dark and light
  default-width real-host screenshots are recorded in `docs/UI_ACCEPTANCE.md`.
- Source keyboard acceptance inside fenced code and coexistence with an
  installed Markdown All in One instance. Both are mock-tested but not yet
  accepted in a trusted real source host.
- Real keyboard acceptance of the implemented quick-edit shortcuts and their
  All-in-One coexistence policy remains pending. The parent's 0.0.0 real host
  exercised the commands, undo/redo and multi-selection behavior.
- End-to-end image clipboard/drop relative-path behavior. VS Code 1.144
  registers source paste/drop providers and defaults to workspace media files,
  but real clipboard/drop path and conflict behavior remain untested.
- Competition with the real Prettier extension in the formatter picker. The
  one-markdown provider is implemented and verified alone; coexistence should be
  tested without changing workspace/user default settings.
- macOS, Linux, other VS Code stable versions, and cross-platform results.

## Next actions

1. Run native visual Editor and IME acceptance only if the user or a trusted
   host provides an approved way past the workspace-trust prompt. Do not infer
   success from TextDocument tests.
2. Repeat PDF/input acceptance in an isolated real VS Code 1.144 window using
   `dist/one-markdown-0.0.2.vsix`, including progress cancellation, timeout feedback
   and idle-worker reload.
3. Independently accept the 0.0.1 table context submenu and source commands in
   a trusted VS Code 1.144 host.
4. Independently install the 0.0.2 package and verify the final combined
   footnote commands and providers in an isolated trusted source host.
5. Validate on macOS, Linux, and later VS Code stable releases when available.

## Resume handoff

- The core is integrated from `src/document/typst-converter.ts`; its focused
  suite is part of the root run and the current core reports 14/14.
- Root `pnpm check` passed and root `pnpm test` passed after list/TOC/formatter
  integration: **143/143**. The team's `test/export-math-rendering.test.ts` and
  the team's `test/markdown-formatter.test.ts` are part of the root build/test.
- The parent independently confirmed 112/112, VSIX SHA-256 `7AFB...`,
  extracted-package worker export, two-page visual review, and packaged
  invalid-fraction/unknown-command rejection with preserved `code`/`line`.
  The team then added the final merror-reason refinement and test. That old-brand
  package and hash remain historical evidence.
- Prior synchronous package SHA-256:
  `CE2A43F9741627051F8DA195E9C6A505DF75BE9D7489D376DC66F157966C4399`.
- That prior synchronous VSIX contains 24 entries and no test, acceptance, or
  research entries. Isolated installation listed
  `local-development.oen-md@0.4.2` after the rename.
- Warm Node 24 converter benchmark, 2,000 conversions: p50 0.075 ms, p95
  0.207 ms, p99 0.416 ms, max 0.735 ms, RSS 57.5 MiB. This is pure converter
  evidence, not VS Code activation/main-thread overhead.
- Sidecar measurements, exact roots, hashes and unverified areas:
  `docs/PERFORMANCE.md`.
- Prior isolated worker VSIX (0.4.2 measurement candidate):
  `.acceptance/performance/package-1793445941196/oen.md-0.4.2.vsix`,
  21,474,277 bytes, SHA-256
  `9BEA5FDD9949A66BF98124625BC85E308CD200449232CF168EC9605844BA4B7F`.
- Prior oen-brand 0.4.3 candidate:
  `dist/oen.md-0.4.3.vsix`, 21,476,046 bytes,
  SHA-256
  `7AFBB2E2D92F023803898250A24C2F6DAD00053444E9F656921BC7F123A9631A`.
- Current one-markdown candidate: `dist/one-markdown-0.4.3.vsix`,
  21,476,546 bytes, SHA-256
  `AC80D90434E528C29C3DE919C42C68CBA664B69309574AAB6EA2F0D17217B7F0`.
- Current icon candidate: `dist/one-markdown-0.4.4.vsix`, 21,476,737 bytes,
  SHA-256
  `10F59E67B038A713E68B7FBA6EBCE6C96AAB3A1DF485539A50DF7ED680E7B018`.
- Current writing candidate: `dist/one-markdown-0.0.42.vsix`, 21,481,888 bytes,
  SHA-256
  `0A35093DC6EC098E40D82FD962B28F0B05ACDC8D1C44B3ADD3D0762D91F59E38`.
- Current formatter/list preservation candidate: `dist/one-markdown-0.0.0.vsix`
  (hash recorded after final repackage).
- Latest parent literal-context reproduction:
  `.acceptance/review-typst-context.cjs`, all four contexts excluded.
- Latest input/planner/service isolated output:
  `.acceptance/performance/typst-services-1793446016606`.
