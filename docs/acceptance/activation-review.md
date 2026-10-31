# VS Code activation and ordinary-editing probe

- Date: 2026-11-01
- Host: Windows x64, VS Code 1.144.0
- Candidate: `dist/one-markdown-0.0.5.vsix`
- Candidate SHA-256:
  `AB95A6974DD14D972AF177DE327EB63361EA7FAAC23ED5C8467D6E4EB9E7A9DD`
- Profiles: three fresh `user-data` and extension directories

## Scope

This probe measures the installed `local-development.one-markdown@0.0.5`
extension through public VS Code APIs. Each fresh host starts without an open
Markdown document, confirms `Extension.isActive === false`, then records:

- wall time around `Extension.activate()`;
- same-host timer gaps while idle and during activation;
- 60 ordinary `TextEditor.edit()` calls after opening Markdown;
- document version and text mutation success;
- same-host timer gaps during those edits;
- whether known PDF-heavy modules entered `require.cache`.

The probe does not call the PDF command, read private editor DOM, start a native
visual-editor session, or measure native VS Code window memory/frame time. Wall
time, event-loop sampling and edit API await time are reported separately.

Reproduction:

```powershell
node scripts/verify-writing-host.mjs --activation-probe
```

The optional mode leaves the existing default writing-host checks unchanged.

## Results

All three profiles completed with natural host exit, a ready marker, a result
file and a cold-eligible activation:

| Profile | Active before → after | Activation wall | Idle loop p95 | Activation loop p95 / max | Activation gaps >50 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | `false → true` | 101.451 ms | 16.063 ms | 96.345 / 96.345 ms | 1 |
| 2 | `false → true` | 114.579 ms | 21.977 ms | 109.371 / 109.371 ms | 1 |
| 3 | `false → true` | 154.447 ms | 21.942 ms | 124.872 / 124.872 ms | 1 |

The activation wall time is not a synchronous-work percentile. The separate
event-loop samples show one >50 ms main-thread gap in every activation window.
With only four or five timer samples in each activation window, the probe cannot
resolve a precise long-task distribution, but it does not support a claim that
activation synchronous work meets the 50 ms p95 budget.

After opening Markdown and performing 60 edits per profile:

| Profile | Edit API p50 / p95 / max | Edit loop p95 / max | Loop p95 delta vs idle | Edits and version |
| --- | ---: | ---: | ---: | --- |
| 1 | 2.480 / 17.447 / 91.108 ms | 23.666 / 43.590 ms | +7.603 ms | 60/60, `1 → 61` |
| 2 | 2.596 / 21.945 / 93.887 ms | 19.941 / 33.788 ms | −2.036 ms | 60/60, `1 → 61` |
| 3 | 4.243 / 30.963 / 186.421 ms | 21.469 / 52.045 ms | −0.473 ms | 60/60, `1 → 61` |

The edit API p95 is await latency, not synchronous work time. Using the
same-host idle gap as a coarse baseline, the edit-window event-loop p95 delta is
below 10 ms in all three samples. This is an observation, not an isolated
measurement of plugin overhead: editing also exercises the host and RPC, and no
otherwise identical plugin-disabled editing control was run. It does not prove
the ordinary-edit overhead budget or native-UI latency.

At every checkpoint, these match no loaded module:

```text
export-host
export-worker
formatting-service
typst-compiler.wasm
```

The module cache was empty before activation, after activation and after all
ordinary edits. This supports lazy loading of the PDF/formatting runtime for the
tested path. It does not monitor arbitrary filesystem reads or prove the memory
behavior of a native window.

## Outcome

- Cold eligibility and command registration: **pass** in 3/3 profiles
  (`mde.*` command count changed from 0 to 34).
- Ordinary edit completion: **pass**, 180/180 total edits with no failed edit.
- PDF-heavy module laziness on activation and ordinary editing: **pass** for the
  recorded module-cache scope in 3/3 profiles.
- Activation main-thread budget: **not demonstrated**; each activation window
  contained one event-loop gap above 50 ms.
- Ordinary-edit timer-gap delta: **observed below 10 ms** after idle-baseline
  subtraction in 3/3 profiles; plugin-attributable overhead is **not isolated**.
- Native VS Code window memory and presentation latency: **not measured**.

## Evidence

- Latest aggregate:
  `.acceptance/activation/latest.json`
- Full run:
  `.acceptance/writing-host/activation-2026-10-31T17-59-47-057Z/report.json`
- Console log:
  `.acceptance/activation-probe-run.log`

Each profile contains its own `host.log`, `ready.json`, `result.json`, workspace
and isolated extension/user-data directories below the full run directory.

## 0.0.6 lazy-runtime follow-up

The 0.0.6 candidate keeps the same measurement scope and budget. The optional
diagram, Typst converter and Markdownlint implementations are now separate
runtime chunks. The public `extendMarkdownIt` hook installs a small fence
dispatcher; the diagram runtime is required only when a Mermaid/WaveDrom fence is
rendered.

- Candidate: `dist/one-markdown-0.0.6.vsix`
- Bytes: `21,852,266`
- SHA-256:
  `A5F93FB2993BDA81163733FD8D7FB246FF8189A4FC011AF446DCB2F8464F3242`
- Main `out/extension.cjs`: 452,018 bytes, down from the 3.29 MB pre-split bundle
- Lazy chunks: `diagram-runtime.cjs`, `typst-converter.cjs`,
  `markdownlint-service.cjs`
- Package: 29 entries and 20.84 MiB; all 23 packaged runtime/asset/media files
  matched the fresh build byte-for-byte.

Intermediate 0.0.6 packages `A871...` and `1F3B...`, and their reports, were
superseded and are not acceptance inputs.

The final bundle metafile contains none of Pele, WaveDrom, KaTeX, tex2typst,
Markdownlint or re2js. The activation bundle fell to 452,018 bytes. The existing
default writing host also remained green after the lazy split, including all
command registrations, list/search edits, footnote providers and table undo.

Three fresh profiles again started with the product extension inactive. The
public activation probe used:

```powershell
node scripts/verify-writing-host.mjs --activation-probe `
  --candidate-version=0.0.6 `
  --candidate-sha256=A5F93FB2993BDA81163733FD8D7FB246FF8189A4FC011AF446DCB2F8464F3242
```

| Profile | Activation wall | Idle loop p95 | Activation loop p95 / max | Gaps >50 ms | Edits |
| --- | ---: | ---: | ---: | ---: | --- |
| 1 | 55.764 ms | 22.660 ms | 26.550 / 26.550 ms | 0 | 60/60 |
| 2 | 68.497 ms | 16.939 ms | 27.718 / 27.718 ms | 0 | 60/60 |
| 3 | 32.249 ms | 18.803 ms | 26.777 / 26.777 ms | 0 | 60/60 |

The activation event-loop samples are below the 50 ms budget in this run. Wall
time remains separate evidence and is not converted into a synchronous-work
percentile.

Module-cache observations:

- No optional runtime chunk was loaded during activation in 3/3 profiles.
- Opening Markdown loaded only `markdownlint-service.cjs`, which is the expected
  automatic-lint path.
- After 60 edits, the cache was unchanged. Diagram, Typst converter, formatter
  and PDF modules remained unloaded.
- A focused unit regression compares eager and lazy HTML for ordinary fences,
  footnotes, Mermaid, WaveDrom and escaped error output, and confirms that the
  preview hook returns a renderer only when a diagram fence is rendered.
- A separate regression instantiates the real Markdownlint service through the
  lazy host with an already-open Markdown document and confirms the first lint
  is scheduled.

Raw ordinary-editing event-loop p95 was 20.99, 25.18 and 20.80 ms. One profile
contained a 52.66 ms gap; the other two contained none. Subtracting the same-host
idle p95 produces −1.67, 8.25 and 2.00 ms, but that subtraction is not a
plugin-disabled baseline and therefore does not prove the 10 ms
additional-overhead budget. The editor target remains **not demonstrated**.

The 0.0.6 evidence is:

- `.acceptance/activation/latest.json`
- `.acceptance/writing-host/activation-2026-10-31T18-32-26-876Z/report.json`
- `.acceptance/activation-057-core-freeze-summary.json`
- `.acceptance/activation-probe-057-frozen.log`
- `.acceptance/candidate-057-core-freeze-20261101-023222-245/package-byte-comparison.json`
- `.acceptance/activation-bundle-057-core-freeze.json`
- `.acceptance/writing-host/2026-10-31T18-32-55-452Z/result.json`
- `.acceptance/candidate-057-final-20261101-022215-012/package-byte-comparison.json`
- `.acceptance/activation-bundle-057-final.json`

This remains Node extension-host evidence. It is not a native VS Code UI frame,
native memory, or visual-editor acceptance result.

### Independent 0.0.6 verification and remaining first-use defect

The coordinator repeated typecheck and all **250/250** rebuilt tests, matched
all 26 packaged files against the checkout/build (including the license-name
mapping), checked manifest contributions, and reran the default installed
writing host successfully. The packaged worker exported the normal 13-asset,
two-page, 97,158-byte math sample. Evidence:
`.acceptance/parent-lazy-057-root-tests.log`, `.acceptance/parent-package-057/`
and `.acceptance/parent-writing-057.log`.

Three independent fresh no-Markdown profiles had activation wall times of
48.288/51.513/54.396 ms and maximum timer gaps of 21.521/24.740/25.271 ms.
Evidence: `.acceptance/writing-host/activation-2026-10-31T18-39-47-291Z/`.
This confirms the improvement for this specific activation path, not every
first-document operation.

The separate natural first-Markdown-open probe observed MD001 diagnostics,
successful initial Mermaid/WaveDrom rendering, escaped invalid-fence output,
and first explicit Typst selection conversion with undo. Its full open-through-
diagnostic window still contained a 128.816 ms maximum timer gap; that includes
other host activity and is not isolated to this plugin. It must not be described
as an all-path sub-50-ms result.

That probe also reproduced a real existing automatic Typst input failure:
an empty `contentChanges` metadata event after the opening `$` clears the
pending session. Explicit conversion and lazy loading work, but automatic
conversion leaves `$frac(1, 2)$` unchanged. The coordinator independently
reproduced this with fixed 0.0.6. The failure remains open for a separate fix;
0.0.6 is not complete first-use acceptance. Evidence:
`.acceptance/parent-first-use-057.log` and
`.acceptance/lazy-first-use-review/runs/2026-10-31T18-40-29-613Z-A5F93FB2/`.

### Active/disabled ordinary-edit control

A separate bounded sidecar compared three pairs of fresh 0.0.6 profiles,
alternating active/disabled order. The control used the public disable-extension
flag and exposed no active product or product commands; active hosts exposed
34 commands. All six runs completed 60 edits each, 360 edits total.

Across the three pairs, API-await mean differences were −1.268/+0.095/+4.374 ms
and p95 distribution differences were −2.548/+5.561/+11.140 ms. Median p95
timer-gap difference was −3.592 ms. There was no consistent >10 ms edit penalty,
but one pair exceeded that value and order/noise affected the result. These
three pairs do not certify the synchronous p95 budget or native UI performance.
This comparison uses a disabled-product editing control, not idle subtraction.

Evidence:
`.acceptance/edit-overhead-control-2026-10-31T18-34-53-983Z/report.json` and
`analysis.json` in the same directory. The coordinator checked the recorded
control states and sample counts; it did not independently repeat these pairs.

The coordinator independently repeated three fresh profiles in
`.acceptance/writing-host/activation-2026-10-31T18-09-33-509Z/`. All were cold
eligible and completed 60 edits. Activation wall times were 135.782, 134.507
and 128.202 ms, with maximum activation timer gaps of 110.015, 112.684 and
107.464 ms. This independently confirms the activation concern. Typecheck and
script syntax checks passed. No product runtime or fixed package was changed.
