# Large mixed-document PDF acceptance

Reviewed: 2026-11-01. This exercises the extracted package's `ExportHost` and
actual worker in Node, with a minimal VS Code API adapter. It is not a physical
PDF-button, progress-dialog or native Preview performance test.

## Fixture and checks

The deterministic 558,283-byte BOM/CRLF Markdown fixture contains 576 complete
Chinese/English paragraphs, 96 footnotes, nested lists, 16 formula assets,
eight Mermaid/WaveDrom diagrams, a 180-row table and two local images. Its 26
assets remain below the existing 256-asset budget; source remains below 2 MiB.
The fixture does not force page breaks to manufacture its page count.

The harness checks full paragraph reconstruction using PDF tagged footnote
regions, all footnote text, source markers, every table cell exactly once in
order, repeated table headers, the final marker on the final page, excluded
front matter, missing glyphs and text outside the paper. All pages are rasterized;
selected formula/table pages receive larger renders and contact sheets.

The real worker is reused for warm export, exits after the default 30-second
idle interval, and is recreated for the next export. Cancellation and a bounded
50-ms timeout exercise real warm workers, verify typed errors and worker exit,
then verify successful recovery with a fresh worker. The 50-ms timeout is a test
override; the normal 120-second budget is unchanged.

Network hooks block fetch/http/https/net/tls in parent and workers; the worker
also rejects modules outside the extracted package. No blocked operation was
attempted. This is an instrumented offline check, not an operating-system
firewall or a fresh-machine installation test. The VSIX hash and actual disk
Markdown are checked before/after use.

## Fixed 0.0.4 result

Package SHA-256:
`2F83D54815B8D20014BC165549CC98AC8CCCE447829B7D5AA0DA5C4F205AA04D`.
The coordinator independently ran the harness in
`.acceptance/large-document/parent-055-independent/`: 115 pages, 1,145,263-byte
PDF, 26 assets and 33 checks passed. Complete paragraphs, footnotes and table
cells had no missing entries; disk source hash and package hash were unchanged.
The final script adds that independently performed disk-source comparison as
an explicit automated assertion.

| Measurement | Independent run |
| --- | ---: |
| First export | 2,879 ms |
| Warm export | 4,965 ms |
| Warm parent event-loop p99 / max interval | 11.583 / 13.376 ms |
| Peak whole Node process RSS, including workers | 543.523 MiB |

These are measurements on this Windows machine, not universal performance
guarantees. Other runs varied; for example the earlier `055-verified` run's warm
event-loop maximum was 137.830 ms. Worker disposal does not guarantee immediate
return of RSS to its baseline. They do not establish VS Code activation cost,
ordinary editing overhead or native webview memory.

The coordinator inspected the contact sheet for pages 41–60, including inline
math, matrix math, diagrams, repeated table headers and table continuation, and
the final page at larger resolution. Those samples were readable and complete.
This does not claim manual inspection of every individual page at full size.

Reproduce with Node 22+, repository development dependencies and Poppler:

```powershell
node --test test/large-document/fixture.test.mjs
node --expose-gc scripts/verify-large-document.mjs `
  --vsix dist/one-markdown-0.0.4.vsix --expected-version 0.0.4 `
  --sha256 2F83D54815B8D20014BC165549CC98AC8CCCE447829B7D5AA0DA5C4F205AA04D
```

These are development acceptance dependencies; installed users do not need them.
The older 0.0.4 deep-container formula defect remains documented separately in
[the container review](math-container-review.md), and is not hidden by this
large fixture's passing ordinary formulas.

## Fixed 0.0.5 repeat

After the container-math fix, the coordinator repeated the final script against
0.0.5, SHA-256
`AB95A6974DD14D972AF177DE327EB63361EA7FAAC23ED5C8467D6E4EB9E7A9DD`.
All 34 checks passed: 115 pages, 26 assets, 1,147,076-byte PDF, unchanged disk
Markdown and unchanged VSIX. First/warm exports took 2,581/4,462 ms;
warm parent event-loop p99/max intervals were 13.052/13.737 ms and peak whole
process RSS was 543.684 MiB. These retain the measurement limitations above.
The formula/diagram/table detail on page 55 was independently inspected and
remained readable. Evidence: `.acceptance/large-document/parent-056-final/` and
`.acceptance/parent-large-056.log`. Use the same command with `--expected-version
0.0.5`, its VSIX and hash to repeat this version.
