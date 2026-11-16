# Markdown PDF 数学验收

本文记录 LaTeX 数学公式进入 Markdown/Typst PDF 导出的错误边界、宏隔离规则、可重跑测试和验收证据。范围限于现有 MathJax SVG + Typst PDF 管线，不引入新的公式渲染器、CDN 或 TeX CLI。

## 根因与修复边界

原实现同时启用 MathJax 的 `noerrors` 和 `noundefined`，并在转换后只确认结果中存在 `<svg>`。因此：

- `\frac{1}` 会被包装成 `data-mml-node="merror"` 的 SVG；
- `\oenUnknown{1}` 会绕过无定义命令错误；
- PDF 层把该 SVG 当作正常公式资产并返回成功。

现在的行为是：

- `src/export/mathjax.ts` 从 `AllPackages` 中排除 `noerrors` 和 `noundefined`；
- `src/export/math-diagnostics.ts` 在 SVG 进入资产注册前拒绝 `merror`、零尺寸和不可测量结果；
- 若错误 SVG 含 `data-mjx-error`，错误消息保留清洗后的纯文本原因，例如 `Missing argument for \frac`、`Undefined control sequence \oenUnknown` 和 `Missing close brace`；
- 错误统一以 `MarkdownExportError` 的 `invalid-math` 代码失败，Typst 不会拿到公式错误后的成功 PDF；
- 每次公式转换创建独立的 MathJax TeX/document 状态。同一公式内的 `\newcommand`、`\def` 及立即使用仍合法，用户宏不会泄漏给下一条公式或下一次文档导出。

## 当前数学范围

已自动回归并通过的 LaTeX 家族：

- 分式：`\frac`
- 根式：`\sqrt`、`\sqrt[3]`
- 求和与极限：`\sum`、`\lim`
- 积分：`\int`
- 矩阵：`pmatrix`、`bmatrix`
- 分段函数：`cases`
- 多行对齐：`aligned`
- 希腊字母、上下标、行内公式与多公式资产
- 数学文本：`\text`
- 中文正文与公式混排

这项验收不声明支持任意 LaTeX、任意第三方宏包或任意 HTML/MathJax 扩展。合法但未列入回归的输入仍需单独验证。TeX 和 Typst 代码块继续按原文处理，系统只把 `$...$` 和 `$$...$$` 中的内容视为 LaTeX。

## 错误与宏隔离保证

以下输入必须失败，且不得调用 Typst 生成 PDF：

- `\frac{1}`：缺少分式参数；
- `\oenUnknown{1}`：未知控制序列；
- `\frac{1}{2`：分组未闭合。

用户宏只在该公式的解析生命周期内有效：

```latex
\newcommand{\myop}[1]{#1^2}\myop{3}
```

下一条独立公式中的 `\myop{4}` 必须失败。`\def` 使用相同规则。若未来需要为多个独立公式共享用户宏，应设计显式、受控的导出级宏环境；当前导出顺序不会隐式提供该能力。

## 全局数学宏（2026-11-16）

PDF 导出现在读取 VS Code 内置的 `markdown.math.macros`，因此 Preview 中依赖配置宏的公式不再在 PDF 中报未定义命令。支持无参数与 `#1`–`#9` 参数宏，键可写为 `\RR` 或 `RR`。

实现与边界：

- `src/export/math-macros.ts` 负责 KaTeX 形状到 MathJax `configmacros` 的转换和校验；最多 256 项、名称 64 字符、单条展开 2,000 字符、总展开 64 KiB。
- 非对象、非字符串、空展开、控制字符、非法 `#` 引用、重复规范化名称和直接/间接循环在 Markdown 解析与 Typst 编译前以 `invalid-math-macros` 拒绝，不产生 PDF。
- 每个公式仍使用独立 TeX 实例；配置宏是该实例的显式输入，同公式 `\newcommand`/`\def` 不跨公式泄漏。
- 未定义命令和非法 TeX 仍返回 `invalid-math`，由导出包装层附加源行。
- MathJax 不支持的 KaTeX 宏会明确失败，不静默替换；全部宏均为 TeX 展开，不读取文件或网络。

回归：`test/math-macros.test.ts` 覆盖转换、参数、转义 `#`、控制符号、循环和边界错误；`test/export-math-rendering.test.ts` 覆盖真实 MathJax + Typst PDF 和资产；`test/export-host.test.ts` 覆盖 host 到真实 worker 的传递。macOS 上完整根套件为 310 项（307 通过，3 项 Poppler 栅格用例因外部工具缺失显式跳过）。实际产物 `.acceptance/math/math-macros.pdf`（9,849 字节）和 `math-macros.png` 由本机渲染检查，页面显示配置宏展开的 `ℝ`；不宣称原生 Preview 像素与 PDF 完全一致。

## Markdown 源位置协调接口

`renderTexToSvg` 只接收 TeX 片段，无法自行推断它在 Markdown 中的行号。`renderMarkdownMathSvg` 现支持可选参数：

```ts
interface MarkdownMathSvgOptions {
  readonly display: boolean;
  readonly line?: number;
}
```

该包装层仍会明确抛出 `MarkdownExportError`；若错误还没有行号且 `line` 是有效的非负整数，会把同一个 `code` 和 `message` 连同 `line` 重新抛出。行号沿用 `MarkdownExportError` 现有的 0-based 约定。

Markdown/Typst wrapper 接入点建议：

- display math：使用当前 `math_block`/`math_display` token 的 `token.map?.[0]`；
- inline math：math token 自身没有可靠 map 时，使用其外层 paragraph token 的 `token.map?.[0]`；若有嵌套容器，继续沿用生成该 inline token 的源段落首行；
- 调用改为 `renderMarkdownMathSvg(source, { display, line })`；
- 不根据 TeX 内容猜测行号，也不把行号塞进错误文本代替 `MarkdownExportError.line`；
- worker 协议序列化和反序列化必须保留 `name`、`code`、`line`，序列化问题由集成方同时修复。

本次没有修改 `src/export/markdown-to-typst.ts`、PDF worker 或导出宿主，避免与集成方的生命周期和取消改动冲突。因此当前正式 Markdown 导出尚未端到端填充行号；`renderMarkdownMathSvg` 的行号接口及回归已就绪，待 wrapper 调用和 worker 序列化接入后再增加导出的 block/inline 位置验收。没有新增位置 UI。

## 可重跑验证

在项目根目录执行：

```powershell
pnpm check

pnpm exec esbuild test/export-math-rendering.test.ts --bundle --platform=node --format=cjs --target=es2022 --sourcemap --outfile=.acceptance/math/out/export-math-rendering.test.cjs
pnpm exec esbuild test/export-math-engine.test.ts --bundle --platform=node --format=cjs --target=es2022 --sourcemap --outfile=.acceptance/math/out/export-math-engine.test.cjs
pnpm exec esbuild test/export-pdf.test.ts --bundle --platform=node --format=cjs --target=es2022 --sourcemap --outfile=.acceptance/math/out/export-pdf.test.cjs

node --test .acceptance/math/out/export-math-rendering.test.cjs .acceptance/math/out/export-math-engine.test.cjs .acceptance/math/out/export-pdf.test.cjs
```

`export-math-rendering.test.ts` 包括：

- 九种真实 MathJax + Typst PDF 公式家族；
- 每公式独立、自包含的 SVG 资产；
- 行内高度、自然尺寸和长式页面宽度约束；
- 三类非法 TeX 在 PDF 编译前失败；
- 包装层提供的 display/inline Markdown 行号随 `invalid-math` 保留；
- `\newcommand`/`\def` 同公式可用、跨公式和跨文档不泄漏；
- 原样读取 `docs/acceptance/pdf-math.md` 的 0.4.2 成功样本并重新生成 PDF。

## SVG 与 PDF 证据

证据位于 `.acceptance/math/`。主要文件：

| 文件 | 内容 |
| --- | --- |
| `valid-math.pdf` | 1 页 A4，10 个自动生成公式资产 |
| `rendering-evidence.json` | 每个 SVG 的尺寸、viewBox、MathML 节点、字形编码、SHA-256 和约束状态 |
| `parent-pdf-math-regression.pdf` | 由未修改的 `docs/acceptance/pdf-math.md` 生成的 2 页 A4 |
| `parent-pdf-math-evidence.json` | 13 个公式资产路径、PDF 大小和 SHA-256 |
| `macro-isolation-evidence.json` | 同公式宏成功及跨公式拒绝记录 |
| `cross-document-macro-evidence.json` | 首次导出成功、第二次导出拒绝且 Typst 只调用一次 |
| `source-line-evidence.json` | display/inline 错误保留 `invalid-math`、0-based 行号和消息 |
| `pages/page-1.png` | 自动公式 PDF 的 144 DPI 页图 |
| `parent-pages/page-1.png`、`parent-pages/page-2.png` | 父代理成功样本的独立重渲染页图 |

自动样本的关键尺寸：

| 公式 | SVG `width` x `height` | 自然尺寸 pt | 结构证据 |
| --- | --- | --- | --- |
| `x_i^2` | `2.282ex x 2.548ex` | `11.98 x 13.38` | `msubsup`, `mi`, `mn` |
| `\frac{1}{2}` | `2.127ex x 4.588ex` | `11.17 x 24.09` | `mfrac`, `mn` |
| `\sqrt{x^2+y^2}` | `9.451ex x 2.851ex` | `49.62 x 14.97` | `msqrt`, `msup` |
| `\sum` | `4.823ex x 6.399ex` | `25.32 x 33.59` | `munderover` |
| `\int` | `8.788ex x 5.590ex` | `46.14 x 29.35` | `msubsup`, `mspace` |
| `pmatrix` | `7.966ex x 5.430ex` | `41.82 x 28.51` | `mtable`, `mtr`, `mtd` |
| `cases` | `13.085ex x 5.428ex` | `68.70 x 28.50` | `mtable`, `mtr`, `mtd` |
| `aligned` | `9.278ex x 5.204ex` | `48.71 x 27.32` | `mtable`, `mtr`, `mtd` |
| 希腊字母 | `14.073ex x 2.034ex` | `73.88 x 10.68` | `mi`, `mo` |
| 长式 | `150.761ex x 5.230ex` | 自然宽 `791.50`，页面宽约束 `true` | `mfrac`, `msup` |

PDF 页图由 Poppler 以 144 DPI 渲染。独立重渲染的 `docs/acceptance/pdf-math.md` 显示行内公式与正文垂直对齐、中文正文与公式无遮挡、矩阵/分段/对齐公式完整，长式在内容宽度内缩放。最终 baseline、字号和长式视觉取舍仍由父代理确认。

## 构建入口与独立包后复验

根 `package.json` 和 `scripts/build.mjs` 已接入以下测试入口：

- `scripts/build.mjs`：把 `test/export-math-rendering.test.ts` 编译为 `out/test/export-math-rendering.test.cjs`；
- `package.json` 的 `scripts.test`：追加 `out/test/export-math-rendering.test.cjs`。

也可使用本文的 `.acceptance/math/out` 独立命令重跑，不触碰根 `out`。

2026-10-31，父代理从固定 `one-markdown-0.0.1.vsix` 解压后，在独立目录调用随包导出运行时，重新导出未经修改的 `docs/acceptance/pdf-math.md`：

- PDF 为 96,443 字节、两页，包含 13 个数学资产；此次导出约 1,000 ms，非性能统计。
- 使用 Poppler 重渲染并逐页查看，M01–M10 的分式、根式、求和、积分、矩阵、分段、多行对齐及中文公式均可见；正文和最终标记未被公式遮挡。
- 缺少第二个参数的 `\frac{1}` 被拒绝，返回 `invalid-math`、零起始行号 2 及 `Missing argument for \frac`，未把错误公式伪装成成功 PDF。
- 运行时外部加载仅见 Node 内置模块 `node:worker_threads` 与 `stream`，不依赖项目源码或 `node_modules`。

固定候选 SHA-256：`4d779e53638638a51a6b0518ef14902fead64ac0269f3d98b867078fabdf76cd`。
本地证据保存在 `.acceptance/parent-package-052/` 的 `math-verified.pdf`、`math-page-1.png` 和 `math-page-2.png`。
此结果不代表任意 LaTeX 宏、任意宽度公式或后续版本均已通过。

2026-11-01 的后续源码增加了[长公式可读性策略](acceptance/long-math-review.md)：
默认基准字号不得缩至 8.4pt 以下。可读但超宽的行内公式在 PDF 中独立成块；
无法可读容纳的公式带源行拒绝，并提示作者使用标准 LaTeX `aligned` 分行或
更大纸张。旧测量表中的超宽结果是历史尺寸记录，不代表新策略下仍应成功导出。
父代理独立重建 **238/238** 根测试并检查新 PDF 页面通过；最终新包另行验收。

随后固定 0.0.4 包后复验通过：正常样本保持 13 资产、两页、96,443 字节；
实际 worker 返回不可读公式 `math-layout-overflow / line=4`、真实容器不足
`math-layout-overflow / line=5` 与缺参数 `invalid-math / line=2`。
包 SHA-256 为 `2f83d54815b8d20014bc165549cc98ac8ccce447829b7d5aa0da5c4f205aa04d`，
本地实际 PDF 位于 `.acceptance/parent-package-055/normal-math.pdf`。
