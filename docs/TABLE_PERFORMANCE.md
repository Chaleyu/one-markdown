# Table editing context performance

Updated: 2026-10-31 (Asia/Shanghai)

## Scope

The source table context menu previously called the markdown-it table parser for
every selection event inside a pipe-containing line. This document measures the
bounded menu-context cache only. It does not claim end-to-end editor latency or
cover the one-shot table edit transactions.

## Cache behavior

- Cache maximum: two documents.
- Cache key: document URI managed by `TableEditingHost`.
- Cache invalidation: VS Code `TextDocument.version`.
- Same URI/version: reuse the parsed token and source index without calling
  `TextDocument.getText()` again.
- Version change from one non-line-breaking edit inside a known table: reparse
  only that table and incrementally shift later line starts.
- Structural edits, edits outside a known table, multi-change events, invalid
  local tables, or line-count changes fall back to the full document index.
- Incremental updates require consecutive document versions. A failed refresh
  or multi-change event deletes that document entry immediately, so a later
  same-line edit cannot reuse a context made stale by an earlier structural
  change.
- Empty document-change events preserve the last valid cache and do not request
  a context refresh. VS Code can emit these events for dirty or metadata state
  after a real edit; treating them as failed incremental updates forced an
  unnecessary full-source read.
- Document close: delete its entry.
- Host dispose: clear every entry.
- Selection and document events: coalesced by a 50 ms refresh timer.
- Commands: `editSourceTable()` still reads the complete current source and
  performs its original version/selection validation before one editor edit.

## Measurements

Script:

```powershell
node scripts/measure-table-context.mjs
```

The script bundles the current core with esbuild and creates a 162,026-byte
Markdown fixture containing 6,000 heading/paragraph pairs followed by a table.
It performs one initial context lookup, then 15 same-version cursor lookups.

Latest result:

| Metric | Same-version cache | Incremental version update | Uncached |
| --- | ---: | ---: | ---: |
| Samples | 15 | 15 | 15 |
| Source reads | 1 total | 1 per changed version | 15 |
| p50 | 0.006 ms | 0.420 ms | 46.222 ms |
| p95 | 0.041 ms | 1.121 ms | 174.093 ms |
| max | 0.041 ms | 1.121 ms | 174.093 ms |

The first-cache parse took 74.554 ms. That cost remains when no usable cached
table exists, including the initial index and table-structure changes. It is
deliberately not described as removed by debounce.

For the 15 non-line-breaking edits above, only the containing table was parsed
again. The full-document parse count stayed at one, while the incremental
update count reached 15.

## VS Code host evidence

The parent's source-bundled real-host probe measured a 94 ms cold/reindex path
and 0.160 ms warm same-version lookups on a true `TextDocument`. That probe was
run separately with the cache source in an extension host; it was not the
installed fixed 0.0.2 package. The fixed package did not contain this cache and
must not be described as having passed these cache measurements.

The current writing-host harness is instrumented to repeat cold, warm and
incremental measurements against the current core with a real VS Code
`TextDocument`. No post-fix host JSON was generated in this batch because root
versioning and packaging remain frozen for the parent's combined release flow.

Evidence:

- `.acceptance/performance/table-context-2026-10-31T14-23-36-989Z.json`
- `.acceptance/performance/table-context-latest.json`

## Verification

- `pnpm check`
- focused table core/service/host tests: 22/22
- permanent cache correctness/eviction regression
- permanent bounded single-table version-update regression
- permanent stale-context regression: an outside-table fence change invalidates
  the cache before a later equal-length cell edit
- permanent host regression: a real cell change followed by a same-version
  empty event performs two total reads, not a third full-document fallback
- permanent host close/dispose regression
- permanent selection-event coalescing regression

The full root tree contained concurrent in-progress PDF layout changes during
this checkpoint; its unrelated export expectations were not used to validate
the table batch. The coordinator reruns the complete root suite at integration.

## Remaining limits

- The measurement runs in Node against the real bundled core and synthetic
  source; actual VS Code menu timing still needs independent host acceptance.
- The 74.554 ms cold parse remains a visible cost when a large document or a
  structural table change requires a full reindex.
- The cache stores parser tokens and line starts for at most two documents. It
  is not a workspace-wide index and is not shared across extension processes.

## Coordinator repetition

The coordinator reran `pnpm check` and rebuilt all **222/222** root tests.
An independent Node measurement returned a 119.025 ms first parse, cached
p95 0.037 ms and uncached p95 107.880 ms on the same 162,026-byte fixture.
The public VS Code host also passed: its separately bundled current cache,
driven by a real TextDocument, parsed once in 94.013 ms and queried at
p95 0.160 ms with one source read. That measures the cache in an extension
host, not physical typing latency or the cache inside the fixed 0.0.2 VSIX.
The installed fixed package predates this cache change; the next package must
include the committed implementation before claiming installed-cache coverage.

Local evidence: `.acceptance/parent-table-cache-root-tests.log`,
`.acceptance/parent-table-cache-measurement.log`, and
`.acceptance/parent-table-cache-writing-host.log`. The initial/changed-version
parse remains above the 10 ms editing target and requires further improvement;
warm-cache timings do not resolve that limitation.

## Incremental update review

The coordinator repeated the 162,026-byte incremental benchmark: first parse
97.246 ms, changed-version p50 0.870 ms and p95 3.073 ms across 15 edits.
These are source-bundled core timings, not physical keyboard latency.

Independent review found a stale-context case: replacing preceding prose with
an opening fence, then editing a former table cell before the debounce, could
reuse the old index. The fix requires consecutive versions and deletes failed
incremental entries. The coordinator's original repro now agrees with a fresh
parse that the former table is protected code; a permanent host regression
covers the event sequence.

`pnpm check` passed. After rebuilding, 35 focused table/list-host/editing-service
tests passed. The same full root run had 222 passes and two PDF assertion
failures while the separate PDF table-layout changes were in progress. It is
not recorded as a green integrated run; that run must be repeated after PDF
integration. Evidence: `.acceptance/parent-incremental-root-tests.log`,
`.acceptance/parent-incremental-focused-tests.log`, and
`.acceptance/parent-incremental-measurement.log`.
