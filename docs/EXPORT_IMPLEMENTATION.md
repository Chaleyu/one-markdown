# Stage C 导出核心实现说明

状态：PDF 导出核心已实现。Typst 仅作为内部 PDF 排版引擎保留，不是用户可编辑或 Markdown 可调用的 Typst 功能。原生 Editor 没有数学渲染前 hook，因此公开 Typst 数学和 `typst` 围栏渲染已暂停；集成方负责清理 provider/UI/Preview 接线。核心全程使用 Node 扩展进程内的 WebAssembly 与本地资源，不调用 Typst CLI、Pandoc、Chrome 或云端服务。

## 合并 PDF 与传输开销

`mde.exportBook` 按选定顺序把每份文档的文本、URI 与版本传入同一个 worker。
章节独立解析并使用独立的脚注表、公式 ID 前缀与图片缓存，共用总大小和资源数量限制。
写文件的单文档和多文档命令均使用 `pdfOnly`，无需把 Typst 源和图片传回宿主。
测试和诊断调用仍可取得完整中间结果。

## 已实现 API

- `src/typst/runtime.ts`：`TypstRuntime` 惰性初始化官方 web compiler，串行编译 PDF，限制输入/输出大小，使用虚拟资产和本地字体；不加载 SVG renderer。
- `src/export/markdown-to-typst.ts`：先把 Markdown 解析成 token，再生成保留语义的 Typst 源与虚拟资产。支持标题、段落、强调、代码、链接、列表、引用、GFM 表格、图片、脚注、标准 LaTeX 数学和 WaveDrom。`mermaid`、`typst` 围栏作为普通代码保留。Mermaid 可单独导出 SVG 后作为图片引用。
- `src/export/pdf-exporter.ts`：执行 Markdown → Typst → PDF；返回 PDF 字节、Typst 源、资源清单、源文 hash 和文档版本。
- `src/export/paper.ts`：独立纸面主题。PDF 不继承 Preview 主题，允许纸张、颜色、字号和分页不同。
- `src/export/svg-assets.ts`：把图表/SVG 改成独立纸面色并拒绝脚本、事件属性、外部资源和不受支持的 `foreignObject`。
- `src/export/mathjax.ts`：只在遇到 TeX 时惰性加载 MathJax，输出带本地字形路径的自包含 SVG。

入口分别为 `src/typst/index.ts` 和 `src/export/index.ts`。集成模块应只依赖这两个 barrel，不直接复制内部状态。

## Markdown 数学约定（LaTeX only）

Markdown 中的行内和独立公式继续只使用 `$...$` 与 `$$...$$`。两者中的内容固定按 LaTeX 解释并交给 MathJax TeX → SVG：

- 不公开 `mathEngine`，不存在 `typst` 数学模式，也不根据内容猜测语法。
- `typst` 围栏不再渲染，完整内容按普通代码块导出。
- 不增加自定义 Markdown 公式分隔符。

Preview 与导出应复用 `src/export/markdown-math.ts` 的同一组入口：

```ts
const markdown = new MarkdownIt().use(installMarkdownMathPlugin);

const svg = await renderMarkdownMathSvg(source, {
  display
});
```

PDF 侧还接受 `MarkdownToTypstOptions.mathMacros`，其形状对应 VS Code 内置
`markdown.math.macros`。核心先经 `normalizeMathMacros` 校验并转换为 MathJax
`configmacros`，再把同一份定义传给每个公式：

```ts
const svg = await renderMarkdownMathSvg(source, {
  display,
  macros: { "\\RR": "\\mathbb{R}", "\\vect": "\\mathbf{#1}" }
});
```

坏设置返回 `invalid-math-macros` 并在 Typst 编译前停止；每个公式仍使用独立
TeX 实例。详见[数学宏验收](acceptance/math-macros-review.md)。

## 配色主题

`oneMarkdown.theme` 的 `auto`/`drake`/`vue`/`claude`/`gitbook` 由
`src/theme/markdown-themes.ts` 统一定义；`auto` 根据
`vscode.window.activeColorTheme.kind` 选择中性明暗 Palette，命名主题直接取
对应明暗变体。扩展在导出前把 `themePaper()` 的结果并入 `paper`，无需修改
worker 协议。

`ExportPaperTheme` 在原有 `background`/`foreground`/`muted`/`accent`/
`surface`/`codeBackground`/`diagramBackground` 之外增加 `heading`、
`codeForeground` 和 `inlineCode`；标题、链接、行内/块级代码和图表资产使用
这些颜色。深色代码背景会省略 Typst `lang`，避免 Typst 0.7 固定高亮主题把
代码渲染成深色不可读。详见[主题验收](acceptance/theme-review.md)。

`installMarkdownMathPlugin()` 生成 `math_inline`/`math_block` token；`readMarkdownMathToken()` 是统一读取入口。占位 HTML 使用单个平衡 `<span>`，带 `data-math-engine="latex"`、`data-math-display` 和转义后的 `data-math-source`，供 Preview 脚本异步替换。货币、转义 `$`、代码、未闭合公式与非法块尾随内容都有回归测试。

这些 Markdown-it 贡献只作用于内置 Preview 与导出核心。原生 Editor 缺少数学渲染前 hook；集成方不应把该插件宣称为已经装饰原生正文。

## `<details>` 展开导出

0.0.15 只为 `<details>`/`<summary>` 两个容器解释 raw HTML；其他 HTML 仍按
`unsupported-markdown` 拒绝。支持独立开闭标签、紧凑单块、嵌套以及 Markdown
正文/摘要。PDF 没有折叠状态，内容始终展开：

- 摘要以主题 `accent` 色加粗；
- 正文放在 `surface` 填充、左侧 `accent` 描边、可跨页的 `block` 中；
- 内部布局扣除左右 inset，表格和公式使用缩小后的可用宽度；
- details 正文内发现的脚注定义会合并到本次导出；
- 未闭合或格式错误使用 `unsupported-details` 并保留源行。

`<summary>` 必须出现在正文之前；摘要内的 raw HTML 和其他 HTML 容器仍不支持。
详见 [VS Code 1.147 跟进](acceptance/vscode-1.147-review.md)。

## Typst → LaTeX 转码可行性（未集成）

隔离验证使用 `tex2typst@0.6.2`（Apache-2.0；0.3.15 起由 GPL 改为 Apache-2.0），没有修改根依赖。该包同时导出：

```ts
typst2tex(source: string, options?: { blockMathMode?: boolean }): string
tex2typst(source: string, options?: Partial<Tex2TypstOptions>): string
```

它是无运行时依赖、无 DOM、无网络的纯转换库。npm 解包 455,540 B，tarball 109,537 B；只把 `typst2tex` 引成 esbuild Node/minified/tree-shaken 入口后为 58,323 B。隔离环境 10,000 次混合转换耗时 252.8 ms，约 25 µs/次。这些是转码开销，不包含 KaTeX 或 MathJax 校验。

实测输出：

| Typst 输入 | 生成 LaTeX | KaTeX 0.19.1 `throwOnError` |
|---|---|---|
| `frac(1, 2)` | `\frac{1}{2}` | 通过 |
| `sqrt(x)` | `\sqrt{x}` | 通过 |
| `sum_(k=1)^n k` | `\sum_{k = 1}^n k` | 通过 |
| `mat(1, 2; 3, 4)` | `\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}` | 通过 |

LaTeX `\frac{1}{2} + \sqrt{x} + \sum_{k=1}^{n} k` 经 `tex2typst` 得到 `frac(1, 2) + sqrt(x) + sum_(k = 1)^n k`，再转回 LaTeX 后 KaTeX 仍可渲染。输出是裸数学源码，不自动补 Markdown 的 `$`/`$$`。

失败行为需要额外包装：

- `sqrt(x` 由库直接抛出 `Unmatched brackets or parentheses`。
- 未知函数 `foo_bar(baz)` **不会**让库失败，而会生成 `\foo_\bar{\baz}`；KaTeX 随后以 `Undefined control sequence: \foo` 明确拒绝。
- Typst 代码 `#let x = 1; x` 会被转成字面文本 `\#let x = 1; x`；这不是数学转换。显式命令应先拒绝 `#` 代码入口和越界长度。

可行方案是只增加显式命令“粘贴为 LaTeX”和“转换选中 Typst 公式”：转换选中文本 → 用 KaTeX/MathJax `throwOnError` 验证 → 经最小 `WorkspaceEdit` 替换选中的纯数学内容，或由粘贴提供者插入 `$...$`。不做粘贴自动猜测、不扫描/改写现有公式、不接入默认 formatter。若不做输出验证，“unsupported 输入明确失败”这一要求无法满足。

## 精确依赖清单

以下版本已验证；根 `package.json` 当前已包含这些精确版本，集成时应保持锁定：

| 包 | 精确版本 | 用途 | 许可 |
|---|---|---|---|
| `@myriaddreamin/typst.ts` | `0.7.0` | 内部 PDF compiler wrapper | Apache-2.0 |
| `@myriaddreamin/typst-ts-web-compiler` | `0.7.0` | Typst 编译器 WASM 与 JS wrapper | Apache-2.0 |
| `markdown-it` | `14.1.0` | 已是当前项目依赖；导出转换复用 | MIT |
| `markdown-it-footnote` | `4.0.0` | 脚注 token | MIT |
| `mathjax-full` | `3.2.2` | TeX → 自包含 SVG | Apache-2.0 |
| `parse5` | `8.0.1`（test only） | 解析 MarkdownIt 输出的真实 HTML DOM | MIT |
| `pdfjs-dist` | `6.4.299`（test only） | 从真实 PDF 提取文本，验证 suffix 未被丢弃 | Apache-2.0 |

`typst.ts@0.7.0` 的运行时依赖 `idb` 由包管理器解析。`src/export/vendor.d.ts` 提供 `markdown-it-footnote` 的最小类型声明。MathJax 仅在首次 LaTeX 公式转换时动态加载。`@myriaddreamin/typst-ts-renderer`、SVG renderer WASM 与专用 block 脚本已从依赖、源码和打包清单删除；仅剩物理 `assets/typst/typst-renderer.wasm` 等待集成方最终清理。

## 随包资源

| 路径 | 字节 | SHA-256 | 来源/许可 |
|---|---:|---|---|
| `assets/typst/typst-compiler.wasm` | 28,325,178 | `1FC968438A672366DFEC39C96C842C26ED29CAFF4EB1BCAAB19A6C60867DE5FD` | `typst-ts-web-compiler@0.7.0`，Apache-2.0 |
| `assets/fonts/NotoSansSC-Regular.otf` | 8,331,336 | `FAA6C9DF652116DDE789D351359F3D7E5D2285A2B2A1F04A2D7244DF706D5EA9` | Noto CJK SubsetOTF SC，SIL OFL 1.1 |
| `assets/fonts/NotoSansMath-Regular.ttf` | 1,015,396 | `3F495FE933C06786E4D5F6D86B8EE70B6753A68EE3B9D87528726DE0F6E2C47D` | Noto Sans Math，SIL OFL 1.1 |
| `assets/fonts/JetBrainsMono-Regular.ttf` | 270,224 | `E6FD0D7E91550B3ED2B735D4312474362C4716EDC4FC0577A0F61ED782D5AED1` | JetBrains Mono，SIL OFL 1.1 |

许可原文位于 `assets/fonts/OFL-*.txt`、`assets/typst/LICENSE-typst.ts.txt` 与 `assets/licenses/MathJax-LICENSE.txt`。去除 renderer 后，资源原始总量约 37.97 MB；编译器 WASM 单独 gzip 约 10.95 MB，中文字体 gzip 约 7.23 MB。最终 VSIX 压缩体积以 `pnpm package` 实测为准。

`assets/typst/sample.png` 与 `assets/typst/sample.svg` 是真实图片 fixture。仓库原先没有可复用的 PNG/SVG 样本，因此新增了本地样本供 PDF 集成测试使用。

## 集成模块接线

1. 在扩展激活时只创建轻量配置，不初始化 Typst：

```ts
import * as vscode from "vscode";
import { createTypstRuntime } from "./typst";

let typstRuntime: ReturnType<typeof createTypstRuntime> | undefined;

export function getTypstRuntime(context: vscode.ExtensionContext) {
  typstRuntime ??= createTypstRuntime({
    readAsset: path => vscode.workspace.fs.readFile(
      vscode.Uri.joinPath(context.extensionUri, path)
    )
  });
  return typstRuntime;
}
```

2. 导出命令先用现有 tab URI resolver 取得 `TextDocument`，记录 `document.version`，然后调用：

```ts
const result = await markdownToPdf({
  source: {
    markdown: document.getText(),
    documentUri: document.uri.toString(),
    documentVersion: document.version,
    getCurrentVersion: async () =>
      vscode.workspace.textDocuments
        .find(item => item.uri.toString() === document.uri.toString())
        ?.version
  },
  resources: imageProvider,
  typst: getTypstRuntime(context),
  paper: settingsToPaperTheme()
});
```

3. `imageProvider.readImage()` 必须只解析 Markdown 明确引用的图片。相对路径以当前文档 URI 为基准；限制协议为文档允许的本地 scheme，并验证解析后的文件仍在明确允许的工作区或文档目录内。不要遍历目录，不要把任意请求路径直接传给 `fs`。

4. 保存 PDF 使用 `Show Save Dialog` + `vscode.workspace.fs.writeFile`。捕获 `ExportDocumentChangedError`，提示用户重新导出；捕获 `UnsupportedMarkdownStructureError` 时使用 `line` 定位源码。不要静默删除失败结构。

5. Preview 的 LaTeX 数学由 VS Code 内置能力处理。扩展不覆盖原生数学 token，也不新增异步数学 bridge。所有 `typst` 围栏恢复普通代码显示与源码保留。

6. 集成方需要把全部五项 Stage C 测试加入构建/测试脚本，并把编译器/字体资源加入 VSIX allowlist。扩展入口应只在 PDF 导出命令首次使用时取得 runtime；编辑器普通打开不得触发 WASM。

7. 扩展停用时可调用 `await typstRuntime?.dispose()`。WASM 初始化不可强行取消；UI 应显示初始化状态并禁用重复导出。

### 当前接线检查点

- `ExportHost.exportPdf()` 不再需要 `mathEngine` 参数；现有接口保持 LaTeX-only。
- 不增加 `mde.math.engine`，也不增加任何 Typst 数学配置或选择器。
- `extendMarkdownIt()` 需安装无参数的 `installMarkdownMathPlugin()`，不得维护第二套 `$`/`$$` 解析器。
- PDF 核心可使用 LaTeX-only 占位解析器，但该解析器不接入原生 Preview 或原生 Editor。
- Typst CodeBlock provider、块编辑器页面、runtimeKey、Preview bridge 和 UI 菜单已从当前主实现移除。任何 `typst` 围栏继续由普通 Markdown 代码块路径处理。
- root `package.json`、锁文件及打包清单已移除 `@myriaddreamin/typst-ts-renderer`；内部 PDF compiler 仍需要 `typst.ts` 与 web compiler。
- `scripts/build.mjs` 与 `package.json` test 命令已接入全部 Stage C 测试，包括数学分隔边界和 SVG 引用验证。
- `.vscodeignore` 已放行编译器、三套字体和许可原文，满足真实离线导出。
- 原生 Editor 无数学渲染前 hook，因此 Typst 用户语法不是产品能力，也不得宣称编辑区支持 Typst 公式或片段渲染。

## 转换和安全规则

- 正文中的 CommonMark/GFM 结构逐 token 转换；未识别的块级或行内 token 直接抛错，不把原始内容当正文猜测。
- 原始 HTML 块和行内 HTML 明确报 `unsupported-markdown`，不会删除后继续成功导出。
- 图片仅接受 PNG、JPEG 和自包含 SVG。SVG 中每个非空 `href`/`xlink:href` 与 CSS `url()` 必须指向同一 SVG 内实际存在的 `#id`；相对、绝对、协议相对、`file:`、`data:` 引用、缺失 fragment、`@import`、`foreignObject`、脚本和事件处理属性都会使导出明确失败。
- 链接保留为 PDF 链接；`javascript:`、`vbscript:` 和 `data:` 目标被拒绝。
- 普通代码栏保留代码与语言；`typst` 和其它未知语言一样作为普通代码块存在，不会被丢弃或当作可执行模板。
- 脚注使用 `markdown-it-footnote` token，并在正文位置生成 Typst `footnote`，定义内容不会另起无关联章节。
- 同一 footnote 被多次引用时会生成多个含相同内容的 Typst 脚注；语义内容完整，但回链合并仍可优化。
- 标准 Markdown 数学仅按 LaTeX 解释并用 MathJax SVG 嵌入。PDF 的正文、表格、代码和链接文本可选择；公式和图表作为自包含视觉资产，不保证可选中其符号。
- 长表中的表头使用 `table.header(repeat: true)`，跨页时重复；单元格使用 `1fr` 列，超长正文会换行，不裁切。
- WaveDrom 使用 `renderWaveDrom(..., { theme: "light" })`，再由 `materializeDiagramSvg()` 映射到当前纸面主题。B 后续新增主题能力时，应保持该工厂与纸面色映射接口。
- PDF 编译器只看到主 Typst 源和显式加入的 `/assets/*` shadow files；不开放系统文件系统、包注册表或网络。

## 测试与实测结果

已新增：

- `test/typst-runtime.test.ts`：验证内部 PDF compiler 惰性初始化、真实 `%PDF-` 输出，并断言不加载 SVG renderer WASM。
- `test/export-markdown.test.ts`：验证长表、脚注、链接、代码、PNG/SVG 资源和显式错误。
- `test/export-math-engine.test.ts`：验证 LaTeX-only 分隔规则、货币/转义/代码边界、HTML 标签配对、`typst` 围栏代码保留和标准 LaTeX PDF。
- `test/export-svg-assets.test.ts`：验证仅允许有效内部 SVG fragment，并覆盖相对、绝对、协议相对、数据引用、缺失 fragment 与 `@import` 失败。
- `test/export-pdf.test.ts`：真实生成 PDF，检查 `%PDF-`、体积、Typst 源内容和自包含资产。

公式显示尺寸按 MathJax SVG 的自然 `width`/`height` 与正文 `fontSizePt` 换算为 pt；`ex` 按 `0.5em` 估算。宽度最多为当前纸张扣除左右边距后的内容宽度，超出时仅按比例缩窄。实测小分式自然宽约 63.86 pt，没有铺满 A4；80 项长公式仅被压到 A4 内容宽度。

历史验证（移除 PDF 内 Mermaid 渲染前）：隔离环境实测使用真实 PNG/SVG 样本、Mermaid、WaveDrom、标准 LaTeX、作为普通代码保留的 `typst` 围栏、28 行长表和中文脚注，输出 54,885 字节、2 页 PDF 1.7。另用 PDF.js 从成品提取正文，确认 `MDE PDF export core`、`中文完整正文`、`TABLE_CONTENT_27`、`CODE_CONTENT`、`FOOTNOTE_CONTENT` 及两个非法 `$$` 尾随哨兵均存在；长表表头跨页重复，链接注解保留 `https://openai.com/`。公式与图表以 SVG 图形存在，不在文本抽取结果中。

根 `package.json`、锁文件、build/test 和打包 allowlist 已完成集成；`pnpm check`、`pnpm test` 与真实 VSIX 验证结果以最终交付报告为准。
