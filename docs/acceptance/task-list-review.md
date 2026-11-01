# Task-list rendering acceptance

Recorded: 2026-11-01, Windows and VS Code 1.144.

Physical 0.0.7 acceptance exposed a GFM gap: `- [ ] second` remained literal
text in native Preview and the exported PDF. Version 0.0.9 adds shared task
recognition to Preview and PDF parsing. It keeps standard Markdown source;
checkboxes are static presentation, without click-to-edit behavior.

The parser recognizes markers in the first paragraph of a list item before
inline parsing. This gives the marker priority over a same-named reference
link definition. Inline tokens then receive a dedicated checkbox token. Bare
text, escaped brackets, code, later list paragraphs and non-task markers remain
literal. Unordered, ordered, nested, uppercase checked markers and a newline
after the marker have regression coverage. The behavior follows the
[GFM task-list section](https://github.github.com/gfm/#task-list-items-extension-).

Preview produces a disabled semantic HTML checkbox. PDF draws the box and check
as vectors in the paper foreground color, avoiding dependence on checkbox font
glyphs. It preserves surrounding text and LaTeX formulas.

The coordinator reran the old renderer's captured regression bundles: both
missing checkbox rendering and the newline/reference-priority boundaries fail
before their fixes. The new rebuilt root suite passes **261/261**, including
six task-rendering tests and a real PDF compilation. `pnpm check` passes.

Native Markdown Editor rendering remains the host's responsibility. Source
task-editing shortcuts were physically verified in 0.0.7; the new static Preview
and PDF rendering does not claim native visual-editor or interactive-checkbox
support. Package/host and PDF visual evidence follow.

## Fixed 0.0.9 package

The VSIX is 21,854,138 bytes, SHA-256
`a03a2d8542ee6cce3ac2a20225d20751e3c6bd8a39b936de83ede37956300224`.
All 26 packaged files plus manifest semantics match the fresh build/source.
The parent independently reran the installed rendering host: eight disabled
checkboxes, four checked, newline/reference priority and literal controls pass.
This is public API HTML output, not native Preview pixel acceptance.

The actual packaged worker exported the parent fixture as a 23,740-byte A4 PDF
with two math assets. Poppler whole-page and 200 dpi detail inspection confirmed
empty and checked boxes, nested/ordered tasks, literal controls, formulas and
footnote content. An initial 0.0.43 candidate placed checks above the box border;
0.0.9 fixes that geometry. Both packages and the failed detail remain preserved.

Local evidence: `.acceptance/parent-061-root-tests.log`,
`.acceptance/parent-061-package-audit.json`, `.acceptance/parent-061-task-host.log`,
`.acceptance/parent-package-061/task-list.pdf` and
`.acceptance/parent-task-060/checked-detail-061.png`.

The later fixed 0.0.9 physical UI run also inspected native Preview under Dark
2026 and Light 2026: unchecked, checked, uppercase and nested task states were
visible with the existing WaveDrom register, formulas and footnote. This closes
the recorded static-checkbox pixel gap for those two themes and that fixture;
it does not add interactive checkbox editing or native Markdown Editor support.

## Cross-page packaged-worker repeat

The fixed 0.0.9 worker also exported a 10,428-byte mixed fixture as five pages
(86,537 PDF bytes, four math assets). Its 96 task items span pages 1–3:
40 unchecked and 56 checked, including uppercase markers, eight ordered items
and eight nested items. All 96 labels occur exactly once in extracted text.
Ten complete prose paragraphs, the footnote body and six literal-marker controls
survive the export.

The coordinator compared the extracted export host and worker with their VSIX
entries before rerunning the fixture using Windows Node.js 24.22.1. Text
extraction used WSL Poppler; page rendering used the available Poppler renderer.
An independent check counted actual label occurrences, all 96 generated vector
controls and 56 checked states, and compared complete normalized prose rather
than sentinel presence alone. The coordinator viewed the task-page boundaries,
first-page footnote, final literal page and the integral, Euler identity and sum.
Checks stay inside their boxes and the reviewed content is not clipped.

The parent PDF SHA-256 is
`f76dd53640e5234036357faa061bfec46c9cff1d9b67b8e64733a96f503a3343`.
Fixture SHA-256:
`ffd8de7797cb63921f076bd4c34b6cbe06becbf8a6480f20b95fe4d863b9ddaf`.
Local evidence is under `.acceptance/task-pagination-061/`; the independent
Windows run is `runs/2026-11-01T14-48-46-669Z-A03A2D85/`, including
`result.json`, `parent-independent.json`, PDF, Typst, text and page PNGs.
The reusable local runner is `node .acceptance/task-pagination-061/run.mjs`.

The worker's separate WSL Node run is supplementary evidence, not a Linux VS Code
installation check. The process network guard recorded no blocked operations;
this does not establish a genuinely offline fresh-machine installation. No
product source, package or native UI was changed for this repeat.
