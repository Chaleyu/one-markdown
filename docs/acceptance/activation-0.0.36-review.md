# Activation probe review (0.0.36, VS Code 1.147)

Updated: 2026-11-20 (Asia/Shanghai)

Candidate: `one-markdown 0.0.36`.

## Command

```sh
node scripts/verify-writing-host.mjs --activation-probe \
  --candidate-version=0.0.36 \
  --candidate-sha256=<current-dist-vsix-sha256>
```

## Result

- Run directory: `.acceptance/writing-host/activation-2026-11-19T16-20-35-677Z`
- Three isolated fresh profiles, all `status: 0`, `success: true`, no failures.
- Extension version: 0.0.36 in every host.
- All cold-eligible.
- Activation wall times: 12.38 ms, 11.89 ms, 14.10 ms.
- Lazy-loading and pre-activation command checks remain covered by the probe.

## Scope

Real VS Code extension-host measurement only; not native UI frames, native
visual editor or total VS Code memory. Linux/other VS Code versions/fresh
offline machines remain separate.

Evidence:

- `.acceptance/writing-host/activation-2026-11-19T16-20-35-677Z/report.json`
- `/tmp/md-activation-0280.log` from this run
