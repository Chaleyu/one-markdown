# Preview copy-code button review

Updated: 2026-11-20 (Asia/Shanghai)

Candidate: `one-markdown 0.0.36` (local, not published).

## Behavior

`src/webview/preview.ts` enhances each non-diagram `pre` containing a `code`
element with a `<button class="mde-copy-code">Copy</button>`:

- button lives in the top-right, hidden until hover/focus;
- click uses `navigator.clipboard.writeText`;
- fallback selects the code and calls `document.execCommand("copy")`;
- label shows `Copied` or `Copy failed`, then returns to `Copy` after 1.2 s;
- `aria-label`/`title` are `Copy code`;
- diagram source blocks are skipped.

`media/preview.css` styles the button with VS Code button/focus variables and
adds a focus-visible outline.

## Verification

The headless Chrome theme harness now clicks `.mde-copy-code` on every theme
page, grants clipboard permission, reads the clipboard and checks the label.
All **14** pages (4 named x 2, auto x 2, custom x 2, Drake overrides x 2) passed:

- button exists;
- initial label is `Copy`;
- clicking copies `const value = 1;` to the clipboard;
- the button changes to `Copied`.

This is served Preview asset + Chrome clipboard evidence, not a physical VS Code
Preview click/focus interaction.

## Package

- File: `dist/one-markdown-0.0.36.vsix`
- Bytes: 21,879,783 (20.87 MiB)
- SHA-256: `c69da053e9c6c469076e5f63cab8dc422c66b988a4bb08835c0e8ea559897479`
- 30 ZIP entries; rebuilt bundles and README match the extracted payload.
- `dist/` contains only this VSIX and its `.sha256`; 0.0.35 was removed.

## Boundaries

- The Chrome click/clipboard path passes, but VS Code Preview focus/hover and the
  fallback branch are not physically exercised.
- The button is added to Preview DOM; native visual Editor code blocks and
  non-Markdown preview hosts are unchanged.
- Very large code blocks and screen-reader announcements are not separately
  measured.
