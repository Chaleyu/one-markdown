# one-markdown Development Status

Updated: 2026-12-14 (Asia/Shanghai)

当前开发分支已精简图片、表格、主题、写作和 PDF 排版功能。请参阅[迁移说明](SIMPLIFICATION.md)。下方各版本记录保留当时的验收范围。

See [0.1.0 verification](acceptance/release-0.1.0.md) for the offline Linux host results, macOS focus issue and remaining desktop checks.

## 0.9.3 verification

[Windows desktop CI](https://github.com/Chaleyu/vscode-one-markdown/actions/runs/49131606903) passed on VS Code 1.150.0 with 1099 main tests, 12 supplementary tests and no skips. The installed VSIX passed the writing and repair suites. See the [0.9.3 guide](acceptance/release-0.9.3.md) for SVD source preservation, citation inheritance, native compiler diagnostics and remaining format limits.

## 0.9.2 verification

See the [0.9.2 guide](acceptance/release-0.9.2.md) for Windows desktop evidence, full rescans, continuous compilation, register and citation support and PDF source mapping limitations.

## 0.9.1 verification

Offline Linux arm64 writing tests passed on VS Code 1.147, 1.150 and 1.151 Insiders. An isolated high-contrast session pasted a clipboard PNG. macOS tests applied all three new repairs. The explicit-break fixture rendered 2214 pages. See the [0.9.1 guide](acceptance/release-0.9.1.md) for timing, test scope and remaining gaps.

## 0.9.0 verification

Both offline Linux arm64 writing suites and isolated macOS tests passed, including a chapter-aware Quick Fix. The explicit-break fixture rendered 2214 pages. See the [0.9.0 guide](acceptance/release-0.9.0.md) for scope, limitations and the example workspace.

## 0.8.0 verification

The offline Linux arm64 suites passed on VS Code 1.147.0 and 1.150.0. Isolated macOS checks covered both PDF backends, localized commands, template creation and diagnostic filtering. All 1254 pages of the explicit-break fixture rendered. See the [0.8.0 guide](acceptance/release-0.8.0.md) for measured limits.

## 0.7.0 verification

The local VSIX passed both Linux arm64 writing suites and isolated macOS preview and localization checks. The extended fixture with explicit breaks rendered 586 pages. See the [0.7.0 guide](acceptance/release-0.7.0.md) for coverage and limitations.

## 0.6.0 verification

The final local package passed the Linux arm64 1.147.0 and 1.150.0 offline writing suites, isolated macOS preview checks with Tinymist and Typst CLI, and an extended 229-page PDF check. See the [0.6.0 guide](acceptance/release-0.6.0.md) for limits and coverage.

## 0.5.0 verification

The native PDF backends are Tinymist and the Typst CLI. The packaged extension
passed the offline Linux arm64 VS Code 1.147.0 and 1.150.0 writing suites.
Isolated macOS checks covered 96 Chinese command titles, pinned actions, link
repair and preview panels. The 115-page PDF fixture passed 35 checks including
cancellation and timeout recovery. See the [0.5.0 guide](acceptance/release-0.5.0.md)
for host requirements, workflow limits and remaining desktop checks.

## 0.4.0 verification

The packaged build was exercised in offline Linux arm64 VS Code 1.147.0
and 1.150.0, including Chinese Quick Fix application and undo. macOS
VS Code 1.150.0 checks covered three activation profiles, the 93 translated
command titles, backlinks, navigation, grid and PDF panel creation. Testing
identified a proxy serialization failure in export settings. The final build
snapshots those values before worker transfer. See the [0.4.0 guide and
acceptance scope](acceptance/release-0.4.0.md) for limits and reproduction.

## 0.3.0 verification

The packaged build passed the offline Linux arm64 writing suite on VS Code
1.147.0 and 1.150.0. The suite checked all 87 declared commands and exercised
review, section lookup and statistics in sequence. Three macOS profiles passed
activation checks. Simplified Chinese probes covered pinned actions, chapter
navigation and backlinks. See [usage, scope and timings](acceptance/release-0.3.0.md).

## 0.2.0 verification

The packaged build passed the offline Linux arm64 writing suite on VS Code
1.147.0 and 1.150.0. Both hosts found 64 requested commands and exercised
section selection, table transpose with undo and large-document review.
The Chinese macOS profile checked the 12 added command titles and link repair.
See the [usage guide and test scope](acceptance/release-0.2.0.md) for limitations.

## 0.1.13 verification

The source build passed 404 unit tests and 12 compatibility and large-document
checks. The packaged extension passed the offline Linux arm64 writing suites
on VS Code 1.147.0 and 1.150.0. Both exercised shared reference repair and
single-step undo. In a separate Simplified Chinese macOS profile, an unsaved
document with two references to one missing Chinese anchor was used to
verify the exact destination selection, cancellation, repair, a clean
preflight, undo and refusal to overwrite a concurrent document change.

Mixed image and ordinary link definitions still require manual editing.
The preflight and same-document command skip generated TOC rows.

## 0.1.12 verification

The source build passed 400 unit tests and 12 compatibility and large-document
checks. The packaged VSIX passed offline Linux arm64 writing suites in VS Code
1.147.0 and 1.150.0. Both verified that the HTML parser loads on demand, valid
explicit anchors are accepted, review navigation wraps and editing a missing
heading into the document refreshes the results. A separate Simplified Chinese
macOS profile verified the command title, the missing anchor and task entries,
navigation between those entries, and task undo.

The preflight checks Markdown fragment links in the current source buffer.
Use Check and Repair Local Links for links to other local files. Neither
command requests external URLs.

## 0.1.11 verification

The source build passed 395 tests and 12 compatibility and large-document
checks. The packaged VSIX passed the offline Linux arm64 writing suites on
VS Code 1.147.0 and 1.150.0. Both suites exercised multi-selection completion,
one-step undo, reopening tasks, wraparound and task lookup after editing.
An isolated Simplified Chinese macOS profile verified the three new command
titles and the existing review, toggle and undo flow.

A local Node benchmark parsed 4,000 identical Chinese headings using
`collectHeadings`. After one warm-up, three runs took 388, 383 and 380 ms
on 0.1.10 and 6, 4 and 4 ms on 0.1.11. Both produced `重复-3999` for the last
anchor. This fixture measures repeated slug allocation, not editor latency.

## 0.1.10 verification

The source build passed 391 unit tests and 12 additional compatibility and large-document checks. The packaged extension passed the
offline Linux arm64 writing suite in VS Code 1.147.0 and 1.150.0, including
statistics, clean preflight, heading links, moving sections and sorting a
numeric column. The suite verified that a single undo restores each section
move and table sort.

Three isolated macOS activation probes passed. In a separate Simplified
Chinese VS Code profile, all ten new command titles were translated. Selecting
an unfinished task in the preflight list revealed its source line. Toggling
that task and undoing the edit restored its original checkbox. Windows is
covered by CI, without a desktop interaction test.

## 0.1.4 verification

The packaged extension passed the offline Linux arm64 writing suites on VS Code
1.147.0 and 1.150.0. Isolated macOS profiles verified English and Simplified
Chinese command titles, WaveDrom labels and stale TOC CodeLens text. The Chinese
profile inserted a register diagram using both the translated and original
English command arguments. The default user profile was left unchanged.

GitHub Actions runs type checks, unit tests, compatibility checks, large-document
fixtures and link tests on Linux, Windows and macOS. The Linux job also checks
the VSIX checksum, archive integrity and packaged translation files.

## 0.1.3 verification

The same offline VSIX passed the VS Code 1.147.0 and 1.150.0 Linux arm64
writing suites, including first-use loading of the resource commands.
Three isolated macOS arm64 1.150.0 activation probes passed. The packaged
PDF test rendered all 115 pages with no missing markers, paragraphs,
footnotes or glyphs. A separate PDF regression resolves the actual link
annotations for chapter starts, duplicate Chinese headings, equations and
backlinks. Windows checks cover path handling only.

The local image planning benchmark compared 0.1.2 and 0.1.3 in one Node
process, alternating order after a warm-up and reporting the median of five
runs. Each input contained 2,900 short paragraphs with ordinary links followed
by inline references to the same local PNG in separate paragraphs. Every
reference had to produce an edit. Times include reading and hashing the
image and computing edits, excluding UI, copying and applying edits.

| References | Source bytes | 0.1.2 | 0.1.3 |
| ---: | ---: | ---: | ---: |
| 10 | 188,750 | 160 ms | 28 ms |
| 50 | 189,790 | 720 ms | 31 ms |
| 100 | 191,090 | 1,392 ms | 25 ms |

The timings are local observations. The same-paragraph regression separately
checks 100 repeated images interleaved with literal examples and preserved
titles. It also checks that the 101st image triggers the existing input limit.

## Local package evidence

- **0.9.5** · One Markdown (`chale.one-markdown`) · 1155 tests and 12 supplementary checks passed · SHA-256 `1bdb264646e2f3f9d4e79a5651f067689c0cb7d03254c4ac064513c2353195dc`

- **0.9.4** · One Markdown (`chale.one-markdown`) · 1130 tests and 12 supplementary checks passed · SHA-256 `b06ffb10438aeeaa2110afbb74c27fbeaea5ac9981f7adbcaf5c8d3f196b2f1f`

- **0.9.3** · One Markdown (`chale.one-markdown`) · 1099 tests and 12 supplementary checks passed · SHA-256 `8fa91283a3b12a5e924ef362cc305a3c3a2a89b4264e470c1aba565d628e2ad8`
- **0.9.3** (initial local build before Windows acceptance, superseded) · One Markdown (`chale.one-markdown`) · 1097 tests and 12 supplementary checks passed · SHA-256 `d4183cf8d142e5f0380885096d6c73e1337c6492bdfe9d6e4053da94727f98c7`

- **0.9.2** · One Markdown (`chale.one-markdown`) · 1090 tests and 12 supplementary checks passed · SHA-256 `0b23aba7661349df622f9a2a47f46673a0ef6c337d6e309c9af536f2998f4e60`

- **0.9.1** · One Markdown (`chale.one-markdown`) · 1084 tests and 12 supplementary checks passed · SHA-256 `f15aba286f08dc265bd2077260d4fa8c170b724f520d3fad021dcadaba43a54a`

- **0.9.0** · One Markdown (`chale.one-markdown`) · 1079 tests and 12 supplementary checks passed · SHA-256 `cf17d7108cc6d4c195fc1bcc97e80982b46141a1d88ec03ded751f69000b2fc9`

- **0.8.0** · One Markdown (`chale.one-markdown`) · 1064 tests and 12 supplementary checks passed · SHA-256 `103206b0459c60b4af45c89735d22856a2e5c5f91e4f1e6de742cf6c3147c704`

- **0.7.0** · One Markdown (`chale.one-markdown`) · 1053 tests and 12 supplementary checks passed · SHA-256 `8d24d6942dcdbd26fa9651e7ccaa991dd4fc49998d05311abefcd9643351e85f`

- **0.6.0** · One Markdown (`chale.one-markdown`) · 1040 tests and 12 supplementary checks passed · SHA-256 `296c3130501cd92475ec76152b1764c372a4f5deb2434e418006c7a19d0f74b4`

- **0.5.0** · One Markdown (`chale.one-markdown`) · 609 tests and 12 supplementary checks passed · SHA-256 `24994fad5391720862369aab280d3afac32ce890f0e8e6f43b1a18a1e366b679`

- **0.4.0** · One Markdown (`chale.one-markdown`) · 435 tests passed · SHA-256 `3ba7688d5fdefb0b2a7c77a66f8723e0f6d02ed32bf10c91250cde6c77d7a2b2`

- **0.3.10** · One Markdown (`chale.one-markdown`) · 434 tests passed · SHA-256 `03a53d73e12d398c1a0147b7f2d60e98623b9fdbdb99a03cfa6ef07e5572e598`

- **0.3.9** · One Markdown (`chale.one-markdown`) · 433 tests passed · SHA-256 `c101b01ce471eb9faca0681c49e7cdc8dc1e24d13fc9553fd5f669b5e2df3868`

- **0.3.8** · One Markdown (`chale.one-markdown`) · 432 tests passed · SHA-256 `13a1072f2671e41a8c7ec019ee9117fb84416c8047b5151b834d0628193bc21a`

- **0.3.7** · One Markdown (`chale.one-markdown`) · 431 tests passed · SHA-256 `c5ce3ff642310db002bea3c77864ad03934ba32648932ce0bcf257b7aa6b7540`

- **0.3.6** · One Markdown (`chale.one-markdown`) · 430 tests passed · SHA-256 `76fc2e1082a77820133bf287de3f97cf2150279553f382a2a6672035e376bb39`

- **0.3.5** · One Markdown (`chale.one-markdown`) · 429 tests passed · SHA-256 `094776e04642d8db5807b5e9296d9349771713928f1feb7a49752794224abd7b`

- **0.3.4** · One Markdown (`chale.one-markdown`) · 429 tests passed · SHA-256 `4770008cd33d5a7d10bb0998b8f983b3d33b1c633efbbc2f5b76efac258ea10b`

- **0.3.3** · One Markdown (`chale.one-markdown`) · 428 tests passed · SHA-256 `6625404cf87ba943166a98b0aca8d5ef4c5cd45618498bd40471251ddc269f26`

- **0.3.2** · One Markdown (`chale.one-markdown`) · 427 tests passed · SHA-256 `ea42e1567646121e6a36d8dd49c500b3b19648e24d292507a3dc9c5ed8da59f0`

- **0.3.1** · One Markdown (`chale.one-markdown`) · 426 tests passed · SHA-256 `dfd66f374199792ce8ed044eb6a046e483dcdc5ce8828f1fa943f03ad30d9a3c`

- **0.3.0** · One Markdown (`chale.one-markdown`) · 424 tests passed · SHA-256 `f1c4f22bd1075137e53e66c3b38a1ac4bc9031c79b5caba3ba1fe16c641c478a`

- **0.2.10** · One Markdown (`chale.one-markdown`) · 424 tests passed · SHA-256 `f653e5e4aa4b2e8430281a4e8f3b44f3180357fab03eec0115b4391291a768d8`

- **0.2.9** · One Markdown (`chale.one-markdown`) · 424 tests passed · SHA-256 `276f6a520937c03136db770e0d309a2b94a5806382dc7380ab06c8f871d4cbae`

- **0.2.8** · One Markdown (`chale.one-markdown`) · 424 tests passed · SHA-256 `3693e461fbf642441000cb40b9d1a662f7ba32a3dc501fcc9263b414e28c6965`

- **0.2.7** · One Markdown (`chale.one-markdown`) · 423 tests passed · SHA-256 `ae6d48ed5dbeea8b58ddd8b418ff8cf389918d5edaddc16dc176ac93791a1e2e`

- **0.2.6** · One Markdown (`chale.one-markdown`) · 422 tests passed · SHA-256 `7baf71ead02d86e222432ba6bd9cd409e4aa13d1008e1b581fe2f68f0fd45715`

- **0.2.5** · One Markdown (`chale.one-markdown`) · 421 tests passed · SHA-256 `6a948152cd0667942e40adb6999272bbbe59205eec32b6fc4bba0b866f5bd1d1`

- **0.2.4** · One Markdown (`chale.one-markdown`) · 420 tests passed · SHA-256 `f2a2d1b38d6f631a29c80f6d38fc6bd4028cd8848c2f7655b06eab959011ff13`

- **0.2.3** · One Markdown (`chale.one-markdown`) · 419 tests passed · SHA-256 `2b0185fd85a6a91373c94d40731726866177d2975d504c3f32847a63def37b6f`

- **0.2.2** · One Markdown (`chale.one-markdown`) · 418 tests passed · SHA-256 `ad198fa76bc55f9aa87541b8139dd98975e43ea8f339f533fbec6aa7c76dff0e`

- **0.2.1** · One Markdown (`chale.one-markdown`) · 417 tests passed · SHA-256 `e3b71022f67021061cecf3a9035ee38f75ebf7801b350a00fa34bd4b7e540cdb`

- **0.2.0** · One Markdown (`chale.one-markdown`) · 416 tests passed · SHA-256 `24c823acde89e95a0ad5a5fb88f7443127e021bf36aad4811a8bc1ac0c55bba6`

- **0.1.22** · One Markdown (`chale.one-markdown`) · 415 tests passed · SHA-256 `becb75c10283d6603abf0c8e6ca2250a316aa26473fb89e42f0115b9d7f8c145`

- **0.1.21** · One Markdown (`chale.one-markdown`) · 413 tests passed · SHA-256 `d125a5136a7ccc100497d2d9aa9b769387548a8bdc8d7232a6570c37d281f2f1`

- **0.1.20** · One Markdown (`chale.one-markdown`) · 412 tests passed · SHA-256 `e2106849dafdc7693725547c14f2cd8e157447cfeecc50d6ee9f9bb03f18b260`

- **0.1.19** · One Markdown (`chale.one-markdown`) · 411 tests passed · SHA-256 `064aa1db57d61d1a09679017157c4db09a15e2e0a4da780d69963bd518f31e34`

- **0.1.18** · One Markdown (`chale.one-markdown`) · 410 tests passed · SHA-256 `73dd064ffc59f95edd196072c9fa4e57b90524299fac6e512a50d446d03f0099`

- **0.1.17** · One Markdown (`chale.one-markdown`) · 409 tests passed · SHA-256 `5381167ee0a8f67e686813d2f8f19e2b961ab5fc4eca2331f223cc67bced46e4`

- **0.1.16** · One Markdown (`chale.one-markdown`) · 408 tests passed · SHA-256 `d01068b0d1818a3367941e273188d4b09108f2f0524f4e0ca7359bd0700d2f55`

- **0.1.15** · One Markdown (`chale.one-markdown`) · 407 tests passed · SHA-256 `17553ba1384ce907ccc2fa2ee1968e53c389be738c85f7ec0a3d0809ffde808c`

- **0.1.14** · One Markdown (`chale.one-markdown`) · 406 tests passed · SHA-256 `ccba2252cd8dc9821cb5b19bd1ecba1cdced51027727ec41683b91b722826c78`

- **0.1.13** · One Markdown (`chale.one-markdown`) · 404 tests passed · SHA-256 `7cc86028a9b82be67b9ddad303149f2b4c573db8cc1ec3889dca18afbcd5590d`



- **0.1.12** · One Markdown (`chale.one-markdown`) · 400 tests passed · SHA-256 `b6f2b0acd592d3971395a848780311010fad7ab70ac40091be32027567295aee`


- **0.1.11** · One Markdown (`chale.one-markdown`) · 395 tests passed · SHA-256 `2444617e54354f6a9a09dd39ad04d62fdcb164e8ad752e9b6948c990110f7248`

- **0.1.10** · One Markdown (`chale.one-markdown`) · 391 tests passed · SHA-256 `60b270260560e538c0352c7e2fa0ffcbe245d138c3e3f788b0349058d938abb5`

- **0.1.9** · One Markdown (`chale.one-markdown`) · 388 tests passed · SHA-256 `2388972198eee41dca9450a0ca94f037269cf4700aaa4ae7506a433c8c6edc51`

- **0.1.8** · One Markdown (`chale.one-markdown`) · 385 tests passed · SHA-256 `382ae18fad61cf3cfbca3adc13327b50c332e8dcdbb3b8bcf911ddf891efc902`

- **0.1.7** · One Markdown (`chale.one-markdown`) · 382 tests passed · SHA-256 `0c69a8f2e7f1813f130403b4c401442b060ff617d86944c700e81dfb4093aa7a`

- **0.1.6** · One Markdown (`chale.one-markdown`) · 380 tests passed · SHA-256 `8c36d7799291db5628b25d23906f0867ed79bf5d6ac67e85bf34f712ddd73d23`

- **0.1.5** · One Markdown (`chale.one-markdown`) · 378 tests passed · SHA-256 `2081016068ac626feccd7d66fca855f1bd2bdbe99a763a06ddc8ead7f948090c`

- **0.1.4** · One Markdown (`chale.one-markdown`) · 376 tests passed · SHA-256 `7212e46c0dd58e12269a96c1b049921318199150cde54e594c991d89d3b83570`

- **0.1.3** · One Markdown (`chale.one-markdown`) · 374 tests passed · SHA-256 `3c1b314b00688fbb32ce1f8ad347ca4d6c8c044b93add4396639298d5b2f27ed`

- **0.1.2** · One Markdown (`chale.one-markdown`) · 369 tests passed · SHA-256 `b75eb6d28bcbcd6ffcf35feb7bacd03e29b5a5f49fa1cb0ed4db787c428d536f`

- **0.1.1** · One Markdown (`chale.one-markdown`) · 369 tests passed · SHA-256 `29042897a940cc4976e4cc82e58501ca07c458167d8175cf4fab32aa0702735f`

- **0.1.0** · One Markdown (`chale.one-markdown`) · 369 tests passed · SHA-256 `e7444a71b91277a3e26722e771f277a750dc6f42e66ff1a1c48ee1a3ee023815`
- **0.1.0** · previous build (`local-development.one-markdown`) · 369 tests passed · SHA-256 `bb6eb4df76bbe04c70037aa15d7881f58bce02e5fa212cdd0f2026c425da02cc`
- **0.0.43** · 368 tests passed · SHA-256 `0cd5040d641001beaa07f9c854b533685b4518ab47d71b14b7fb5ebada9aa073`
- **0.0.42** · 366 tests passed · SHA-256 `68dcde04d2bfadafa5c01ce5d7d6821c76d3bbb340d47814de90f5363be89a23`
- **0.0.41** · 359 tests passed · SHA-256 `c559f13359319e545b1d7b19353ca698b01893c4f64251686004cc515dc52f43`
- **0.0.40** · 357 tests passed · SHA-256 `18a447023fc8698ea0b5870eec5dd5413c22d01d141d4a6e75487747c9718e1b`
- **0.0.39** · 355 tests passed · SHA-256 `e73ad5a50a3606891fefbf0e4678aa817ecde60d9951c2e81f6cc0e5a9b5f98d`
- **0.0.38** · 349 tests passed · SHA-256 `1377ea7e96352c39734d2b88e927c2f13a7facd80fd89eb1047965048d7e16ff`

## 0.0.38 diagram changes

VS Code owns native Mermaid fences. Only WaveDrom contributes a static block
editor. Preview and standalone SVG export still support both languages. PDF
renders WaveDrom and preserves Mermaid as a literal code block. The historical
two-provider acceptance results below describe earlier packages.

In 0.0.38 the WaveDrom provider supplied one `insertActions` template. A standalone
Chromium check using VS Code main `469102559f10`'s contribution parser,
action collector and `@vscode/markdown-editor` 0.0.2-198 clicked **+** and
**WaveDrom**, confirming one fenced block and the caret on the following
line. The installed 1.150.0 host lacks this menu. Its isolated suite passed,
including independent file paste and drop settings. The integrated suite
passed all 349 tests. The installed host's Mermaid selector and the packaged
WaveDrom selector each matched uniquely in the 1.150 editor's selection
function. Full native UI interaction on an Insiders build remains unverified.

## 0.0.38 source formatting fix

**Format Selection** now shares the PDF parser's `$$` block rule. Previously,
a blank line in display math could split the formula into separate Markdown
fragments and cause extra delimiters to be inserted. Lists and quotes that
contain display math or raw HTML blocks are skipped as a unit.

On macOS arm64, all 348 root tests passed. The isolated VS Code 1.150.0
installed-VSIX suite verified that `editor.action.formatSelection` preserved a
multiline formula with a blank line while formatting the adjacent table in the
same selection. This covers the source editor only.

## Current baseline

The current version is **0.9.1**, targeting **VS Code 1.147** and later.
The project keeps `@types/vscode` **1.146.0** as a conservative API check.
The registry skipped 1.147 through 1.149. The 1.150 types can expose newer
APIs that are unavailable on the minimum host.

## Historical baseline

The package, host and test evidence in this section was measured on the
pre-reset **0.0.36** candidate. The 0.0.37 reset changes version metadata and the
changelog only; runtime behavior is unchanged. Historical 0.0.36 and earlier
baselines below are retained as evidence and do not continue the current
version sequence.

Markdown range formatting from 0.0.16 remains: **Format Selection** formats only
complete top-level blocks fully covered by the selection; partial blocks and
raw HTML/math blocks are left alone, with CRLF/LF, EOF newline, cancellation and
document-version guards.

PDF export now writes optional `mde.export.title`, `mde.export.author` and
comma-separated `mde.export.keywords` metadata. `mde.export.outlineDepth` (1-6,
default 6) limits which heading levels become PDF bookmarks. `mde.export.language`
sets the PDF text language/region (for example `zh-CN`). Header/footer alignment
and 6-12pt font size are configurable, header/footer may span multiple lines, their vertical offset is configurable,
and default to the previous centered 8pt output. Page numbers can be plain, `Page N` or `Page N of M`. Typst already derives PDF outline entries from Markdown headings; a
regression now inspects both metadata and the heading outline.

Custom theme files can now contain a `themes` collection; Import selects one
and stores `oneMarkdown.customThemeName`. A single-theme file remains supported.
**Import Markdown Theme Folder** validates all JSON files, rejects duplicate
names, writes a combined collection to global storage and selects one theme.
**Reload Markdown Theme Folder** rescans the remembered folder and preserves the
current theme name when it still exists. After Import/Reload, the folder is
watched; `.json` changes are debounced, revalidated and regenerated.

A single-file custom theme workflow is now available. **Import Markdown Theme**
validates a JSON file and sets `oneMarkdown.customThemePath` plus
`oneMarkdown.theme: "custom"`; **Export Markdown Theme** writes any built-in or
the loaded custom theme. Custom files require complete light/dark palettes and
six-digit hex colors, are read as data only, and are cached by path/mtime.

Markdown Preview code blocks now have a Copy button (hover/focus, VS Code theme
variables, clipboard fallback, Copied/Copy failed feedback). Headless Chrome
clicks it on all 14 theme pages, reads the clipboard and checks the copied code
and Copied label; physical VS Code Preview focus/hover remains a UI item.

PDF exports now support optional single-line `mde.export.header` and
`mde.export.footer` text at 8pt in the paper's muted color. Both default empty.
With page numbers enabled, an existing footer gets a context-aware page counter;
without a footer, Typst's default page numbering is used.

Named themes now accept `oneMarkdown.themeOverrides` for light/dark palette
colors. Only known keys and six-digit hex values are applied; invalid entries are
ignored. Preview embeds the merged palette and PDF uses it; `auto` Preview stays
native, while auto PDF applies overrides to its neutral palette.

The generated TOC now supports `oneMarkdown.toc.maxDepth` (1-6),
`oneMarkdown.toc.numbered` hierarchical labels and an optional
`oneMarkdown.toc.title` line. The command and stale-TOC
CodeLens use the same options, so option changes correctly mark a TOC stale.

PDF `<details>` output now accepts a safe summary HTML subset
(`strong/b`, `em/i`, `code`, `br` and attribute-free `span`) converted to
Markdown/Typst styling; unsupported or unbalanced summary HTML fails with
`unsupported-details`. Details content remains expanded in PDF. PDF tables now
use the active theme for header and alternating-row fills. The opt-in
`mde.export.pageNumbers` setting adds page numbers; it defaults off.

A controlled dirty-buffer format-on-save probe also passes on **VS Code
1.147.0** in an isolated profile: the first save formats the table, explicit
Format Document finds no further change, and the save command formats a second
dirty file. A clean first save does not format because there is no dirty buffer;
that earlier probe was not evidence of a product miss. A speculative save hook
was removed and no product save behavior changed. The historical intermittent
miss remains open for other host/coexistence scenarios.

A native Markdown Editor host run on **VS Code 1.147.0** opened
`vscode.markdown.editor`, observed the expected native cursor limitation,
explicit source-range fallback, split-view targeting, picker copy/collision and
no-write selection-change behavior. After explicitly focusing the source editor,
undo removed the reference and redo restored it; both are now asserted. Undo
targets the active source editor, not the native visual editor.

The Chrome theme harness now covers a custom theme fixture in both schemes in
addition to the four named themes and auto: 12 pages pass with computed custom
light/dark heading/accent colors. This is still headless Chrome evidence, not a
physical VS Code Preview window.

A renderer-level native UI run on an isolated **VS Code 1.147.0** window now
verifies native Markdown Editor table-cell editing and save (`| 1 |` -> `| 19 |`),
collapsible `<details>` expand/collapse, live Preview theme switching
(Drake -> Vue) through the real command palette, Preview Copy click with correct
clipboard text, TOC CodeLens click/update/save, and Format Document. Input used
CDP renderer events in the actual workbench, not OS-level physical keyboard/
mouse. Format Selection on an exact table selection did not change the table in the
two-group renderer window; a separate installed-host command test with a real
TextEditor selection passes and formats the table. The physical focus/selection
path remains unverified.

The 0.0.37 installed host suite also passes on **VS Code 1.147.0** and now
includes a real `editor.action.formatSelection` command test with a programmatic
`TextEditor` selection; the table formats to `| A   | B   |`. The pre-reset
0.0.36 installed host suite evidence is retained below.

The pre-reset 0.0.36 installed host suite also passes on **VS Code 1.147.0** in an
isolated profile: 26 commands, quick edits, source lists, table formatting/
editing and footnote navigation, with no missing command. A further editor-API
run found and executed the stale TOC CodeLens (`mde.toc.createOrUpdate`) and
format a table through `vscode.executeFormatRangeProvider`, leaving heading and
trailing prose unchanged; this is API evidence, not physical keys/CodeLens
click. `scripts/verify-writing-host.mjs` is now portable across Windows and
macOS and passed on 1.147 with the same suite. Its activation probe also passed
in three isolated fresh profiles (0.0.36, cold-eligible wall 11.9-14.1 ms, no
failures), with lazy markdownlint-service loading and no commands registered
before activation. The 0.0.17 host run
exposed a stale-selection `lineAt` error after a document shrink; 0.0.18 clamps
the active line and the rerun has zero occurrences. This is extension-host
evidence, not native table/details/Preview UI acceptance.

Type checking and the **346-test root suite** pass on macOS arm64: **343 pass,
3 skipped** for the missing Poppler rasterizer. A 1.147 installed-host check
created a two-theme folder, reloaded it, changed a theme file and observed the
watcher regenerate the collection with the new accent. A real details PDF, a real
page-numbered PDF, the 14-page Chrome theme check and the extracted packaged
runtime (normal document with details, macro document, no `merror`, zero
network API use) pass. The installed host suite is separate from the renderer-level native UI run
above; OS-level physical keyboard/mouse and Format Selection remain open.

Automated release audit `node scripts/verify-release.mjs` checks the single
VSIX/checksum, hash, ZIP signature/size, STATUS version/hash and README install
path; the 0.0.37 run passes.

Package after the 0.0.37 reset: `dist/one-markdown-0.0.37.vsix`, **21,754,887 bytes**
(20.75 MiB), SHA-256
`e8aee4b2fed4db1fcad0af629de65ecd80812b1d422b88d69a358f875ea81bbd`.
All 31 ZIP entries are present, the manifest identifies 0.0.37, and the package
includes `CHANGELOG.md`, the README and every rebuilt runtime bundle. See the
[activation probe](acceptance/activation-0.0.36-review.md),
[host editor API review](acceptance/host-editor-api-1.147-review.md),
[native UI renderer review](acceptance/native-ui-renderer-1.147-review.md),
[native editor host review](acceptance/native-editor-1.147-review.md),
[release readiness](acceptance/release-0.0.36-review.md),
[PDF metadata review](acceptance/pdf-metadata-review.md),
[custom theme review](acceptance/custom-theme-review.md),
[PDF header/footer review](acceptance/pdf-header-footer-review.md),
[theme overrides review](acceptance/theme-overrides-review.md),
[format-on-save probe](acceptance/cold-save-review.md),
[installed 1.147 host review](acceptance/host-1.147-review.md),
[PDF polish review](acceptance/pdf-polish-review.md),
[range formatting review](acceptance/range-formatting-review.md) and
[VS Code 1.147 review](acceptance/vscode-1.147-review.md) for evidence and
limits.

`pnpm package` now keeps **only the current candidate** in `dist/`: after a
successful package it writes `one-markdown-0.0.37.vsix.sha256` and removes older
`one-markdown-*.vsix` and checksum files. Historical package hashes in this
document are provenance records, not retained files. Physical UI, installed-host,
later VS Code releases and other platforms remain separate checks. No
complete-plan claim is made.

## Historical 0.0.35 baseline

The preceding local candidate was **0.0.35**. It added configurable PDF
header/footer vertical offsets. Type checking and **346 root tests** passed on
macOS arm64.

Package identity: `dist/one-markdown-0.0.35.vsix`, **21,879,127 bytes**, SHA-256
`0f622dc777aef1d98e9e311ad635be9180568c6a8a1417a6f4144a4a2aaed369` (file removed
by the 0.0.36 single-package policy).

## Historical 0.0.34 baseline

The preceding local candidate was **0.0.34**. It added watched custom theme
folders. Type checking and **346 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.34.vsix`, **21,878,836 bytes**, SHA-256
`d33b7476dbd29834bdb4e474cea4f3e0b8d6af563e9ae5a01332d8e8dbbfbf40` (file removed
by the 0.0.35 single-package policy).

## Historical 0.0.33 baseline

The preceding local candidate was **0.0.33**. It added an optional TOC title.
Type checking and **346 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.33.vsix`, **21,878,383 bytes**, SHA-256
`65af8c92d16bfd403dc302b06d3d8dd10e2c00863fa008b14ac7f16fdd39682b` (file removed
by the 0.0.34 single-package policy).

## Historical 0.0.32 baseline

The preceding local candidate was **0.0.32**. It added explicit reload of the
imported custom theme folder. Type checking and **345 root tests** passed on
macOS arm64.

Package identity: `dist/one-markdown-0.0.32.vsix`, **21,878,185 bytes**, SHA-256
`c0a2d9299a5b780b879541b829f59e72be29ad9e143baba6e83221e57e30ae0f` (file removed
by the 0.0.33 single-package policy).

## Historical 0.0.31 baseline

The preceding local candidate was **0.0.31**. It allowed multiline PDF
headers/footers. Type checking and **345 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.31.vsix`, **21,877,781 bytes**, SHA-256
`5d2abd6729fdedd2814c940514bd542d03b632a059e5e050b8b23b8346993f64` (file removed
by the 0.0.32 single-package policy).

## Historical 0.0.30 baseline

The preceding local candidate was **0.0.30**. It added Import Markdown Theme
Folder. Type checking and **345 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.30.vsix`, **21,877,596 bytes**, SHA-256
`92a44383057e294de54e6ee3058763e952113925d967ac10db7015299f69f214` (file removed
by the 0.0.31 single-package policy).

## Historical 0.0.29 baseline

The preceding local candidate was **0.0.29**. It added custom theme collections
and `customThemeName` selection. Type checking and **345 root tests** passed on
macOS arm64.

Package identity: `dist/one-markdown-0.0.29.vsix`, **21,876,983 bytes**, SHA-256
`f8a802417e469d564f7cc92d2a510e9fd1c10be6c5f18bf139e7d2bac8d6fede` (file removed
by the 0.0.30 single-package policy).

## Historical 0.0.28 baseline

The preceding local candidate was **0.0.28**. It added configurable PDF
page-number style (`number`, `Page N`, `Page N of M`). Type checking and **344
root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.28.vsix`, **21,876,403 bytes**, SHA-256
`edd1e4d90a233f51d12d79dc28a490338f58155ebb8f55beab194183ce8dc488` (file removed
by the 0.0.29 single-package policy).

## Historical 0.0.27 baseline

The preceding local candidate was **0.0.27**. It added configurable PDF
header/footer alignment and 6-12pt font size. Type checking and **343 root
tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.27.vsix`, **21,876,014 bytes**, SHA-256
`29357da0cbfaa58c2e262976a11091ea70b6bb564e90863244ab815ce05e6e7f` (file removed
by the 0.0.28 single-package policy).

## Historical 0.0.26 baseline

The preceding local candidate was **0.0.26**. It added PDF language/region.
Type checking and **343 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.26.vsix`, **21,875,573 bytes**, SHA-256
`331ae9b7fc83a8847b130b2a28aef60552bfcca7a718e66290aa8fc1b22e7ce9` (file removed
by the 0.0.27 single-package policy).

## Historical 0.0.25 baseline

The preceding local candidate was **0.0.25**. It added configurable PDF outline
depth. Type checking and **343 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.25.vsix`, **21,875,201 bytes**, SHA-256
`423da0efe5b301d4de5dac9c23f3c1bca1fe90dd79bf49e882a196b4e230e9f7` (file removed
by the 0.0.26 single-package policy).

## Historical 0.0.24 baseline

The preceding local candidate was **0.0.24**. It added PDF keywords metadata,
verified title/author/keywords plus heading outline, and recorded the portable
writing-host launcher and three-profile activation probe. Type checking and
**342 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.24.vsix`, **21,874,906 bytes**, SHA-256
`b5ea2e7b3c9d33f1073d46805dd0a8c1590628e6df7593254ff69dfdc65d6e15` (file removed
by the 0.0.25 single-package policy).

## Historical 0.0.23 baseline

The preceding local candidate was **0.0.23**. It added optional PDF
title/author metadata and verified heading outlines. Type checking and **342
root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.23.vsix`, **21,874,684 bytes**, SHA-256
`406394c07cf352d1016f1434276a723f4b780d247618761144ded62a680fada6` (file removed
by the 0.0.24 single-package policy).

## Historical 0.0.22 baseline

The preceding local candidate was **0.0.22**. It added single-file custom theme
import/export and complete palette validation. Type checking and **341 root
tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.22.vsix`, **21,874,362 bytes**, SHA-256
`7a302cc5f276ae9a1a9ae22a5c33f4c9a4d244191610bec6f813621b575ce8b7` (file removed
by the 0.0.23 single-package policy).

## Historical 0.0.21 baseline

The preceding local candidate was **0.0.21**. It added optional PDF page
headers/footers with page-number composition. Type checking and **338 root
tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.21.vsix`, **21,872,296 bytes**, SHA-256
`3834bb7274aff6cb689eaf2b8974b0c982c54c9bce92bf12800c9fb068bc181b` (file removed
by the 0.0.22 single-package policy).

## Historical 0.0.20 baseline

The preceding local candidate was **0.0.20**. It added light/dark theme color
overrides. Type checking and **337 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.20.vsix`, **21,871,756 bytes**, SHA-256
`2822dc0c0a2c9d036f19f4ecd9d9eb5343e614d9d53795013b6be6095b4c0130` (file removed
by the 0.0.21 single-package policy).

## Historical 0.0.19 baseline

The preceding local candidate was **0.0.19**. It added configurable TOC depth
and hierarchical numbering. Type checking and **335 root tests** passed on macOS
arm64.

Package identity: `dist/one-markdown-0.0.19.vsix`, **21,870,899 bytes**, SHA-256
`62daefeb42c40aed8d74d49eead04ee909784e7cffa7136d5b72dfb859b96e2b` (file removed
by the 0.0.20 single-package policy).

## Historical 0.0.18 baseline

The preceding local candidate was **0.0.18**. It fixed the stale list-context
line exposed by the installed VS Code 1.147 host, added the installed host
review and the dirty-buffer first-save probe, and retained the 0.0.17 PDF
polish. Type checking and **333 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.18.vsix`, **21,870,228 bytes**, SHA-256
`579dd78caf6f1a85bbc9e87b1450644884fcc6b5b2636a952605bc9874f54054` (file removed
by the 0.0.19 single-package policy).

## Historical 0.0.17 baseline

The preceding local candidate was **0.0.17**. It added the safe summary HTML
subset, theme table fills and opt-in page numbers. Type checking and **332 root
tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.17.vsix`, **21,869,966 bytes**, SHA-256
`7da0f482906d351036069f3bfe786798360c37e34e29508168e51093ac36165c` (file removed
by the 0.0.18 single-package policy). See the
[PDF polish review](acceptance/pdf-polish-review.md).

## Historical 0.0.16 baseline

The preceding local candidate was **0.0.16**. It added complete-block Markdown
range formatting and the single-current-VSIX packaging policy. Type checking
and **328 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.16.vsix`, **21,868,866 bytes**, SHA-256
`990b71ded3af86d8d3ca5ae6707392d2fb4a97a90ff366027c5aca62374f18c9` (file
removed by the 0.0.17 single-package policy). See the
[range formatting review](acceptance/range-formatting-review.md).

## Historical 0.0.15 baseline

The preceding local candidate was **0.0.15**. It targeted VS Code 1.147 and added
PDF `<details>`/`<summary>` support, native table-editing coexistence notes and
themed details/summary Preview colors. Type checking and **323 root tests**
passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.15.vsix`, **21,866,985 bytes**, SHA-256
`2ee60928ead03d3d5ac498104c4379e2e13363a0e6e9901991f61a0a08b7609b`
(file removed by the current single-package policy).
See the [VS Code 1.147 review](acceptance/vscode-1.147-review.md).

## Historical 0.0.14 baseline

The preceding local candidate was **0.0.14**. It added the shared Preview/PDF
palette layer with `auto`, `drake`, `vue`, `claude` and `gitbook`, light/dark
variants selected from `window.activeColorTheme`, the theme selection command,
themed PDF headings/code/diagrams and a headless Chrome computed-color check.
Type checking and **319 root tests** passed on macOS arm64.

Package identity: `dist/one-markdown-0.0.14.vsix`, **21,864,697 bytes**, SHA-256
`fb943836f67cdb2a09259590cddc043799abc1d9a87f762edc420ab44081c12f` (file no
longer retained by the current single-package policy).
See the [theme review](acceptance/theme-review.md).

## Historical 0.0.13 baseline

The preceding local candidate was **0.0.13**. PDF export applied the built-in
`markdown.math.macros` setting, including argument macros, with bounded
validation and cycle rejection before the worker compiles anything. Image
insertion followed the path style of the document instead of the host OS, and
Poppler-dependent raster tests skip explicitly on hosts without that external
tool. Type checking and **310 root tests** passed on macOS arm64. The packaged
runtime harness exported the normal document and a macro document with no
network use.

Package: `dist/one-markdown-0.0.13.vsix`, **21,858,539 bytes**, SHA-256
`d2c9b3ebb33caa332fb080c5f517cad151e7f764c419cb9a953bc84ee613d69e`.
See the [math macro review](acceptance/math-macros-review.md).

## Historical 0.0.12 baseline

The preceding local candidate was **0.0.12**, correcting overlapping PDF command
dialogs and cancellation ignored between rendering and writing. Type checking,
**299 root tests**, old/new packaged-command probes, installed writing and
footnote diagnostics on **VS Code 1.145.0**, and the network-blocked packaged
PDF smoke check pass.

Package: `dist/one-markdown-0.0.12.vsix`, **21,856,274 bytes**, SHA-256
`dd8eba31d4151f43116d1d1c1c183fcedadc4791a19aa9abc528f919c63604cc`.
See the [0.0.12 delivery report](acceptance/release-0.0.12.md) for evidence and
boundaries.

## Historical 0.0.11 baseline

The preceding local candidate was **0.0.11**, fixing the six confirmed TOC, EOF
footnote, command-feedback and Preview-target findings. Development dependencies
were restored from the frozen lockfile after the checkout move. Type checking,
**290 root tests**, two process-ownership tests, actual installed writing and
footnote diagnostics on VS Code **1.144.1**, and a network-blocked packaged PDF
smoke check pass. These checks do not establish completion of every feature.

Package: `dist/one-markdown-0.0.11.vsix`, **21,855,591 bytes**, SHA-256
`ac94b352a06e2400e94f8bd38d99386f84d7c92ad21e1042c3bd8b99b3962ae5`.
All 26 payload files and the manifest matched the build at that checkpoint.
Previous packages were preserved then; the current 0.0.16 policy retains only the
latest VSIX. See the [0.0.11 delivery review](acceptance/release-0.0.11.md) for
individual fixes, evidence and remaining limits. New picker/notification physical
UI is not verified; source-only and static-Preview capability boundaries remain.

The physical UI follow-up is currently blocked by unavailable Computer Use
tools. The picker/notification cases and remaining-item reconciliation are
recorded in the [UI follow-up](acceptance/ui-0.0.11-follow-up.md); none is marked
passed from preparation or earlier automated evidence.

## Historical 0.0.10 baseline

The previous local candidate for user testing was **0.0.10**, validated on Windows
and VS Code **1.144.1**. It fixes the native footnote-reference false warning by
using bundled MD052 reference checks; native file and heading checks remain on.
Parent checks pass **265/265** plus the two owned-process tests. The installed
package passes real-host diagnostics and writing commands, and the primary UI
profile contains only one-markdown. A normal desktop first Ctrl+S formats the
table and trims whitespace without a formatter prewarm. The early test-host
save dispatch anomaly is still open; no speculative product save hook was added.

Package: `dist/one-markdown-0.0.10.vsix`, **21,854,315 bytes**, SHA-256
`8a82212cf45b66b475a2edd23b1b442d37af3c66df3514bc4c8b1df0e7735919`.
The parent compared all 26 payload files with the current build and verified
the manifest and absence of third-party extension dependencies. See the
[0.0.10 delivery review](acceptance/release-0.0.10.md) for evidence and limits.

The previous fixed 0.0.9 Windows baseline is retained as historical evidence. It is not
published. Version 0.0.9 targets VS Code 1.144 and contains offline PDF worker
lifecycle handling, table editing/cache fixes, source writing tools, source-only
Typst formula conversion, and the long-formula readability guard.

- Package: `dist/one-markdown-0.0.9.vsix`, 21,854,138 bytes, SHA-256
  `a03a2d8542ee6cce3ac2a20225d20751e3c6bd8a39b936de83ede37956300224`.
- `pnpm check` and the rebuilt root suite pass **261/261**.
- The installed 0.0.8 public writing host passes command registration, quick editing,
  source lists, footnotes, table align/undo/insert, and incremental table cache
  updates.
- The packaged worker preserves offline assets, exports normal math, and returns
  typed `math-layout-overflow` or `invalid-math` errors with source lines.
- The actual container width now guards inline formulas, including the gap
  between estimated list width and multi-digit ordered-list layout. The parent
  inspected the normal two-page M01–M10 PDF and the corrected deep-list output.
- The fixed 0.0.5 packaged-host large-document repeat passes 34 checks on 115 pages,
  including full paragraphs, footnotes, table cells, source/hash preservation,
  cancellation, timeout, idle release and recovery. The coordinator confirmed
  0.0.7's export host, export worker, compiler WASM and diagram browser bundles
  are byte-identical to that candidate. The actual 0.0.7 worker also exported
  the normal 13-asset, two-page, 97,158-byte math sample.
- The fixed 0.0.9 package passes the six-profile empty-window compatibility
  matrix. This standard run does not execute the cold-save experiment. A
  separate 0.0.5 first-save probe reproduces a formatting miss even with correct
  Markdown language overrides. Earlier prepared-provider saves also had
  subsequent misses, so those paths are not deterministic passes.
- First-use 0.0.7 source-host acceptance passes default-off, explicit Typst
  conversion/undo and automatic conversion/undo through real metadata events.
  Ordinary Preview API rendering stays lazy; first diagram rendering and lint
  diagnostics pass. No physical input or native visual-editor claim is made.
- Optional diagram/converter/lint chunks reduce the main bundle to 452,018
  bytes. Three independent no-document 0.0.6 activation windows had maximum
  timer gaps of 21.5–25.3 ms. First-document initialization remains a separate,
  broader host measurement.
- Packaged source/build files, manifest identity, commands, settings, renderer
  assets and capabilities have been compared with a fresh build. VSCE renames
  the packaged license entry to `LICENSE.txt`; that mapping is expected.

- Version 0.0.9 adds static GFM task checkboxes to Preview and PDF. The parent
  verified the installed public rendering API and actual packaged-worker PDF,
  including checks inside their boxes, formulas and footnotes. Physical native
  Preview also shows static checkboxes under Dark 2026 and Light 2026, with
  readable register diagrams and formulas.
- A separate fixed 0.0.9 packaged-worker repeat exports 96 task items across
  three task pages in a five-page PDF. Independent Windows verification counts
  each label once, preserves ten complete prose paragraphs, and visually checks
  task-page boundaries, formulas, footnote and literal controls. See the
  [task-list report](acceptance/task-list-review.md).

The 0.0.9 physical formatter picker now passes explicit one-markdown selection,
table formatting and one undo. Explorer file-clipboard paste also passes native
source insertion, copied-byte comparison, visible Preview and one undo. The
coexistence profile exposes only two enabled formatters: All in One is disabled
by Restricted Mode. Its physical keys remain unverified; trust was not changed.
Raw bitmap clipboard and actual drop remain separate checks. See the
[native source UI report](acceptance/native-source-ui-review.md).

## Current confirmed gaps

1. First-save formatter misses remain reproducible. Instrumented experimental
   installed copies show no provider invocation during failing document-save
   and public save-command attempts; a post-save probe invokes it successfully.
   The deeper dispatch cause remains unverified. A fresh 0.0.7 physical Ctrl+S
   run succeeded with a preconfigured formatter, but does not resolve the
   historical intermittent failures.
2. The user unlocked the desktop and 0.0.7 physical source/Preview acceptance
   resumed. Quick-edit keys, list Enter/Tab/Shift+Tab, footnote navigation/rename
   and undo, Preview AI-file refresh and normal toolbar PDF export passed.
   Table alignment exposed a caret jump to another column. Version 0.0.8 fixes
   it; the 0.0.9 physical menu sequence also passes consecutive second-column
   center/right alignment and two undos. Actual file-picker insertion, resource
   reuse, same-name incrementing, image Preview and reference undo pass.
   A direct first right-click can omit the selection-gated table submenu because
   the host snapshots it before the extension receives the selection event.
   Native visual Editor/IME, clipboard/drop and remaining UI checks are open.
3. macOS, Linux and genuinely offline fresh-machine installation are deferred
   by the user. Current 0.0.10 host/UI checks use VS Code 1.144.1; older reports
   retain their original 1.144 baseline.
4. No-document activation improved, but natural first-Markdown initialization
   can still show >100 ms host gaps without isolated attribution. Three active/
   disabled editing pairs showed no consistent >10 ms penalty, but do not
   certify the synchronous p95 or native UI budget.

## Current public API boundaries

- VS Code 1.144 exposes no public native-visual math replacement hook, cursor,
  selection, IME-composition state or formula-completion event. Typst automatic
  conversion and explicit conversion commands are therefore source-editor only.
- `DataTransferFile` instances are editor-created. There is no public command
  that injects a file-backed paste/drop `DataTransfer`, so system clipboard,
  real file drag/drop, relative paths and undo must be exercised in the UI.
- Built-in Markdown validation reports valid footnote references as missing
  ordinary references. Extensions cannot filter another extension's
  diagnostics, and `ignoredLinks` does not apply to that reference branch.
- Public link APIs resolve tested heading anchors, completion, references and
  rename, but did not expose ordinary relative-file definitions or resolved
  document-link targets in the empty-window probe.
- Code-block editor APIs are experimental and validated against VS Code 1.144;
  later stable releases and other platforms are separate compatibility checks.
- `<details>` PDF output is always expanded and requires `<summary>` to precede
  the body. Other raw HTML, HTML inside summaries and non-first summaries remain
  unsupported; the native editor's collapse state is not represented in PDF.
- `oneMarkdown.theme` recolors Preview through a marker element, a generated
  palette payload and packaged CSS. It does not replace the native visual
  Markdown Editor, and `auto` leaves native Preview untouched.
- `markdown.math.macros` is a data setting. PDF export supports the bounded
  expansion subset that MathJax can represent; KaTeX-only constructs may still
  fail explicitly. No cross-renderer macro equivalence is claimed.
- The native Markdown Editor does not render labeled footnotes. Its parser/view
  has no footnote nodes, and Preview MarkdownIt hooks do not extend that editor.
  Source editing plus side Preview is the current rendered-footnote workflow.
  On 2026-11-02 the user excluded native visual-editor body footnote rendering
  from scope. It is not a remaining delivery requirement; no custom body editor
  will be built for it. Source, Preview and PDF footnotes remain in scope.

## Current remaining acceptance

- Isolate the cold-first-save formatter participant interaction.
- Keep no-document activation, first-document initialization and ordinary-edit
  controls separate; native UI performance remains unverified.
- Preserve separate compatibility and first-save evidence; do not accept
  intermittent save misses as green.
- Repeat true UI checks for system clipboard/drop, remaining quick-edit and list
  keys, All in One coexistence, remaining table operations, footnote Palette,
  remaining formatter-provider combinations, PDF cancel/timeout feedback and
  icon hover/narrow layout. The two-provider picker and Explorer file-paste
  subset above are complete; raw bitmap/visual paste and real drop are not.
- Retain the completed 0.0.7 physical subset in the native source report;
  table caret targeting is fixed and verified in the 0.0.8 packaged host and
  the 0.0.9 physical menu sequence. Preserve explicit picker evidence separately
  from untested clipboard/drop paths.
- Verify native visual/IME behavior only to the extent the public API permits,
  and keep source-only fallbacks explicit.
- Exercise VS Code 1.147's native table cell editing and collapsible details in
  an actual Markdown Editor window, including source/visual toggles and undo;
  the current checks cover PDF details and source commands, not native UI.
- Verify theme switching in an actual VS Code Preview window, including live
  light/dark changes and the workspace/user settings target; the Chrome harness
  reproduces the packaged script and CSS, not the native Preview host.
- Compare supported `markdown.math.macros` entries with native Preview output
  and record KaTeX-only rejections; the current checks cover PDF rendering and
  packaged-worker behavior, not physical Preview pixels.
- Verify Preview/visual pixel refresh, scroll/link navigation and external-file
  updates after human/AI handoff.
- Run macOS, Linux, later VS Code stable releases and a genuinely offline fresh
  install.

## Current acceptance evidence

- [Source-file human/AI handoff](acceptance/source-sync-review.md)
- [Native links and anchors](acceptance/link-workflow-review.md)
- [Native source keyboard subset](acceptance/native-source-ui-review.md)
- [Actual-host activation and ordinary edits](acceptance/activation-review.md)
- [Typst metadata-event regression](acceptance/typst-metadata-review.md)
- [Isolated installation and installed PDF worker](acceptance/isolated-install-review.md)
- [Mixed-diagram browser protocol and resource baseline](acceptance/mixed-diagrams-review.md)
- [PDF math content](acceptance/pdf-math.md)
- [PDF content review](acceptance/pdf-content-review.md)
- [Long-formula readability](acceptance/long-math-review.md)
- [Container-math fix and package verification](acceptance/math-container-review.md)
- [115-page mixed-document acceptance](acceptance/large-document-review.md)
- [Source-writing commands](acceptance/writing-review.md)
- [Command icons](acceptance/ui-icons-review.md)
- [Compatibility matrix](COMPATIBILITY.md)
- [Performance evidence](PERFORMANCE.md)

## Historical evidence

The sections below are retained for implementation and package provenance. They
describe earlier candidates and completed checks; they are not current release
status. Version 0.0.5 supersedes 0.0.4 and earlier writing candidates.

| Historical candidate | Retained evidence |
| --- | --- |
| 0.0.3 | 18-column wide table fixed with 144 reconstructed cells, no overlap and readable cell sizing; 180-row pagination; package worker and math probes. Superseded by 0.0.4. |
| 0.0.2 | Source footnote definition/reference/rename providers, atomic rename undo, and the six-profile compatibility baseline. Superseded by 0.0.4. |
| 0.0.1 | Table editing and formatter integration; six-profile addon matrix and formatter save comparison. Superseded by 0.0.4. |
| 0.0.0 | Source list preservation, formatter provider, image command, and ten public source-writing checks. Superseded by 0.0.4. |
| 0.0.42 | Source list/TOC/front-matter writing foundation. Superseded by 0.0.4. |

### Historical implementation chronology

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
- The converter dependencies are pinned from the project root:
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
- Integrated the `convertTypstMath` core into the extension.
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
- Root `pnpm test` passed after rebuilding: **88/88**. This included the
  14 focused converter tests, the integration planner tests, input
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
  The test harness did not choose "Open Anyway".
  Native visual editor behavior and IME composition therefore remain
  unverified and are not claimed as passing.
### Historical performance work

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
- Fixed the externally reviewed PDF nested-list missing glyph. Export now sets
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
  blockquote fences return no candidate. The independent reproduction reports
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
  **113/113**, including the isolated math rendering suite and the legacy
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
  No range formatting provider was registered at that historical checkpoint;
  0.0.16 later added the complete-block provider.
- Real isolated VS Code 1.144 formatting host passed: ordinary Markdown did not
  load `formatting-service.cjs`; the first formatting call loaded it in about
  151 ms; provider edits, explicit command and user-selected format-on-save
  passed. A 58,407-byte document formatted through the host API in 569 ms.
- Corrected source-list preservation: each ordered list keeps its starting
  number, renumbering is scoped to the active ordered-list sibling block, and
  HTML, front matter and multiline inline-code literals are excluded. Non-empty
  Enter selections fall back to VS Code's normal replacement behavior.
- Integrated the source-only GFM table editing core and service. The nine
  `mde.table.*` commands cover insert/delete body row, insert/delete column and
  left/center/right alignment. They are exposed in the editor context submenu
  and Command Palette only while a source table cell has one selection. The
  existing five title-bar actions are unchanged; no table action was added to
  the title bar.
- Table editing uses Markdown token/source maps, preserves CRLF, escapes,
  inline formatting, CJK, quote/list nesting and content outside the target
  table, and applies one explicit-undo edit only after document/selection guards.
  The root suite included 10 core cases, 6 service cases and a host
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
- Integrated the source-only footnote navigation host and two explicit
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

### Historical implementation paths

- `package.json` and `pnpm-lock.yaml`: pinned conversion/validation dependencies
  and added the input-session test to the normal test command.
- `scripts/build.mjs`: builds converter, planner, and input-session tests.
- `scripts/package.mjs`: reads manifest name/version, emits
  `dist/<name>-<version>.vsix`, and enforces the 30 MiB budget.
- `src/integration/typst-formula-edit.ts`: multi-selection/collapsed-insertion
  edit planning against the converter result type.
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

### Historical writing work

- `src/document/list-editing.ts`, `src/extension/list-editing-host.ts`,
  `test/list-editing.test.ts`, `test/list-editing-host.test.ts` and
  `test/support/vscode-list-mock.ts`: source list planning, context gating,
  command fallback and regressions.
- `src/document/frontmatter.ts`, `src/document/toc.ts`,
  `src/extension/toc-code-lens.ts` and `test/navigation.test.ts`: shared
  front-matter boundary, heading exclusion and explicit stale-TOC CodeLens.
- `src/document/markdown-formatter.ts`, `test/markdown-formatter.test.ts` and
  `docs/FORMATTING.md`; `prettier@3.9.10`, root build/test entries and MIT
  notice were added.
- `package.json`, `scripts/build.mjs`, `README.md`, `docs/FEATURE_MATRIX.md`:
  version 0.0.1, source list settings, root test wiring and actual capability
  ledger.
- `src/document/table-editing.ts` and
  `src/extension/table-editing-service.ts`; root manifest
  contributions, `src/extension/table-editing-host.ts`,
  `test/table-editing-host.test.ts`, build/test entries and documentation
  integrated by this thread.
- `src/document/footnote-navigation.ts`,
  `src/extension/footnote-navigation-service.ts`,
  `test/footnote-navigation.test.ts`,
  `test/footnote-navigation-service.test.ts` and `docs/FOOTNOTES.md`; root
  activation, two source-only commands, build/test entries and capability
  documentation were integrated.

### Historical performance paths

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

## Historical candidate handoff

- The converter core is integrated from `src/document/typst-converter.ts`; its
  focused suite reported 14/14 at this checkpoint.
- Root `pnpm check` passed and root `pnpm test` passed after list/TOC/formatter
  integration: **143/143**. The math-rendering and formatter tests were included
  in the root build/test.
- Independent acceptance confirmed 112/112, VSIX SHA-256 `7AFB...`,
  extracted-package worker export, two-page visual review, and packaged
  invalid-fraction/unknown-command rejection with preserved `code`/`line`.
  A later merror-reason refinement produced a new package hash. That old-brand
  package remains historical evidence.
- Prior synchronous package SHA-256:
  `CE2A43F9741627051F8DA195E9C6A505DF75BE9D7489D376DC66F157966C4399`.
- That prior synchronous VSIX contains 24 entries and no test, acceptance, or
  research entries. Isolated installation listed
  `local-development.oen-md@0.4.2` after the rename.
- Warm Node 24 converter benchmark, 2,000 conversions: p50 0.075 ms, p95
  0.207 ms, p99 0.416 ms, max 0.735 ms, RSS 57.5 MiB. This is pure converter
  evidence, not VS Code activation/main-thread overhead.
- Measurements, exact roots, hashes and unverified areas:
  `docs/PERFORMANCE.md`.
- Prior isolated worker VSIX (0.4.2 measurement candidate):
  `.acceptance/performance/package-1793445941196/oen.md-0.4.2.vsix`,
  21,474,277 bytes, SHA-256
  `9BEA5FDD9949A66BF98124625BC85E308CD200449232CF168EC9605844BA4B7F`.
- Prior oen-brand 0.4.3 candidate:
  `dist/oen.md-0.4.3.vsix`, 21,476,046 bytes,
  SHA-256
  `7AFBB2E2D92F023803898250A24C2F6DAD00053444E9F656921BC7F123A9631A`.
- Historical one-markdown 0.4.3 candidate: `dist/one-markdown-0.4.3.vsix`,
  21,476,546 bytes, SHA-256
  `AC80D90434E528C29C3DE919C42C68CBA664B69309574AAB6EA2F0D17217B7F0`.
- Historical icon candidate: `dist/one-markdown-0.4.4.vsix`, 21,476,737 bytes,
  SHA-256
  `10F59E67B038A713E68B7FBA6EBCE6C96AAB3A1DF485539A50DF7ED680E7B018`.
- Historical writing candidate: `dist/one-markdown-0.0.42.vsix`, 21,481,888 bytes,
  SHA-256
  `0A35093DC6EC098E40D82FD962B28F0B05ACDC8D1C44B3ADD3D0762D91F59E38`.
- Historical formatter/list-preservation candidate: `dist/one-markdown-0.0.0.vsix`
  (hash recorded after final repackage).
- Latest independent literal-context reproduction:
  `.acceptance/review-typst-context.cjs`, all four contexts excluded.
- Latest input/planner/service isolated output:
  `.acceptance/performance/typst-services-1793446016606`.
