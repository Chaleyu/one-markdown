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

The coordinator independently repeated three fresh profiles in
`.acceptance/writing-host/activation-2026-10-31T18-09-33-509Z/`. All were cold
eligible and completed 60 edits. Activation wall times were 135.782, 134.507
and 128.202 ms, with maximum activation timer gaps of 110.015, 112.684 and
107.464 ms. This independently confirms the activation concern. Typecheck and
script syntax checks passed. No product runtime or fixed package was changed.
