# Local continuation policy

The current local development checkpoint is stored in
`.local/CONTINUATION.md`. It is intentionally ignored because it contains
machine-specific agent identities, account quota observations and scheduler
state. A developer resuming work on this machine should read that file together
with `docs/STATUS.md`, `docs/FEATURE_MATRIX.md` and `AGENTS.md`.

The original checkpoint was preserved before this policy document replaced its
tracked location. No acceptance evidence, source file or historical VSIX was
deleted during repository organization.

On a fresh clone, use the tracked feature matrix and status reports as the
starting point. Never assume that ignored local evidence or an old agent ID is
available, and never describe unexecuted acceptance steps as passing.
