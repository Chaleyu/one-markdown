# Activation probe review (0.0.24, VS Code 1.147)

Updated: 2026-11-20 (Asia/Shanghai)

Candidate: `one-markdown 0.0.24` (local, not published).

## Command

```sh
node scripts/verify-writing-host.mjs --activation-probe \
  --candidate-version=0.0.24 \
  --candidate-sha256=<current-dist-vsix-sha256>
```

The portable launcher installed the candidate into three isolated fresh
profiles and ran `test/writing/activation-probe.cjs` in each real VS Code
1.147.0 extension host.

## Result

- Run directory: `.acceptance/writing-host/activation-2026-11-19T16-02-06-423Z`
- Three profiles, all `status: 0`, `success: true`, no failures.
- Extension active before open:
  - profile 1: 12.62 ms wall (cold-eligible)
  - profile 2: 15.28 ms wall (cold-eligible)
  - profile 3: 10.33 ms wall (cold-eligible)
- Extension version reported by every host: 0.0.24.
- Lazy loading observed: the extension bundle is not eagerly pulled at
  activation; opening Markdown and editing loads `out/markdownlint-service.cjs`
  only when needed.
- No activation command was registered before explicit activation.

## Scope

This is real VS Code extension-host evidence (Node wall/event-loop/module-cache
measurements), not native UI frame, native visual editor, or total VS Code
memory. It does not cover Linux, other VS Code versions or a fresh offline
machine.

## Evidence

- `.acceptance/writing-host/activation-2026-11-19T16-02-06-423Z/report.json`
  (or the launcher's captured report)
- `.acceptance/writing-host/latest-activation.json` if written by the current
  launcher version
- `/tmp/md-activation-0160.log` from the run
