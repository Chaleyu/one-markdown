# 长公式可读性与行内中文间距修复

本批只处理现有 MathJax SVG → Typst PDF 管线中的极端缩小和超宽行内公式排版，不修改 Markdown/LaTeX 原文，不换引擎，也不扩展宏系统。前批固定包的内容审查记录仍见 `pdf-content-review.md`；本文件记录后续修复。

## 红例与门槛

旧实现只把公式宽度压到页面正文宽度，未限制压缩后的实际数学字号：

| 旧样本 | PDF 中的实际基准字号 | 旧行为 | 新行为 |
| --- | --- | --- | --- |
| 24 个分式 + 方框 Ω/TAIL/997 | 约 3.96pt | 成功，整个分式区域约 9.88pt 高 | 拒绝：`math-layout-overflow` |
| 16 个根式 + 方框 Γ/INLINEEND/991 | 约 5.18pt | 成功，图形区域约 7.07pt 高 | 拒绝：`math-layout-overflow` |

门槛为：

```text
minimumBaseFontPt = min(bodyFontPt, max(8pt, 0.8 × bodyFontPt))
```

默认 10.5pt 正文对应 **8.4pt**。正文若由用户显式设为 6pt，公式不会被另外要求达到 8pt，而是至少保持 6pt 基准字号。此门槛是本产品可测试的导出策略，不是通用印刷标准。

测量使用实际 SVG 宽度、缩放比和 viewBox。对当前 MathJax 的 1000 单位基准 em，输出基准字号为 `1000 × 输出宽度pt / viewBox宽度`。没有 viewBox 时使用 `正文pt × 缩放比` 的保守估计。这里检查基准字号，不把正常上下标的小字当作正文强行放大，也不宣称检测了作者显式 `\tiny` 等命令下的每一个内部字形。

`measureMarkdownMathSvg` 继续是测量 API，返回尺寸与新增的 `effectiveBaseFontPt`、`minimumBaseFontPt`、`heightPt`，供诊断使用；正式导出在 `renderMathSvg` 中实施拒绝。错误包含计算结果、`math-layout-overflow` 和原始 Markdown 零基行号，并提示使用标准 LaTeX `aligned` 放在 `$$...$$` 中拆行，或选择更大的纸张。

两类极端输入在 BOM/CRLF/frontmatter 后实际返回 `line: 4`，PDF 编译调用数为 **0**。不会产生一个成功但微小不可读的 PDF。

## 可读宽行内公式的布局

9 项根式样本的自然宽度约 644.77pt，在 A4 正文宽度内缩放后，实际基准字号约 **9.09pt**，仍高于 8.4pt 门槛。

旧实现把它作为一个整行宽的行内 box 放进段落，导致前一行的“中文行内公式前”参与非末行两端对齐。同一份 Markdown、同一条 LaTeX 的 PDF 对照结果：

| 项目 | 修复前 | 修复后 |
| --- | --- | --- |
| 前缀行文字跨度 | 493.2283pt | **143.4615pt** |
| 公式基准字号 | 约 9.09pt | 约 9.09pt |
| Markdown source hash | 与修复后相同 | 与修复前相同 |
| 全局段落两端对齐 | 开启 | 继续开启 |

现在只把达到门槛的 constrained inline 公式提升为 PDF 独立块，保留原先传给 MathJax 的 `display: false`，不偷偷把 LaTeX 改写为 display 数学，也不插入新的 LaTeX 换行。前后正文成为正常的段落末行，未用全局关闭 justify 掩盖问题。

普通短行内公式保留原来的高度尺寸 box。标题、表格单元格等不能安全放入提升块的位置，若出现 constrained inline，会明确拒绝。加粗和链接包裹的段落已另行验证：提升前后的文字、样式和链接仍在。

所有独立数学块还通过 Typst `layout` 检查实际容器宽度：页面宽度只是预判，深层 quote/list 的实际宽度不足时不能越界成功。此时用内部标记 `MDE_MATH_LAYOUT_OVERFLOW(line=n)` 触发失败，纯 helper `readMathLayoutError` 将其转换为相同的 typed error；集成方在 `pdf-exporter.ts` 的现有 catch 中接入。深层 quote/list 的真实编译回归返回 `math-layout-overflow`、`line: 5` 和拆行建议，而非笼统 compiler error。

本批不自动重排 TeX，不尝试跨页拆分一个 SVG，也不声明任意超高 `aligned`、任意宏或任意容器都已覆盖。

## 标准输入的可用解法

测试中由作者显式提供 4 行、每行 6 个分式的标准 LaTeX `aligned`，24 个分式和最终 Ω 方框完整进入 1 页 PDF；产品没有自动改写原式。

另一个边界样本（10 项根式）在 A4 会缩到约 8.20pt，因此明确拒绝；同一原式在 A3 保持自然尺寸并成功导出。该对照验证了“更大纸张”的提示确有作用，不代表任意长度公式都能靠换纸解决。

## 回归与像素证据

永久测试：

- 新增 `test/export-math-readability.test.ts`：6 项，包含极端拒绝、字号测量、中文前缀间距、显式 aligned/更大纸张、样式与链接、实际容器 typed error。
- 既有 `test/export-math-engine.test.ts`：5 项，保留标准 LaTeX、字面代码/货币边界等检查。
- 既有 `test/export-math-rendering.test.ts`：7 项，继续验证正确 SVG、非法 TeX/未知宏拒绝、同公式宏可用、跨公式/跨文档宏隔离及 M01–M10 原样导出。

数学隔离测试合计 **18/18 通过**。新拒绝测试还通过 esbuild 别名接入修改前保存的 bundle 实际跑过红例：旧实现失败于 `Missing expected rejection`；同测试在修复后通过，没有回退或改写共享源码。

原有渲染综合样本中的“长式成功”fixture 从 10 个分式改为 8 个：10 项在新门槛下基准字号约 7.40pt，本就应拒绝；8 项约 9.58pt，仍验证可读的受限宽度成功路径。过度缩小的失败路径由新测试专门覆盖。

输出都在 `.acceptance/long-math-fix/`：

| 证据 | 内容 |
| --- | --- |
| `red-sizing.json` | 修改前宽度、viewBox 与实际字号核算 |
| `rejected-extreme.json` | 旧成功的极端分式/根式现返回 typed error、源行和具体字号 |
| `rejected-container.json` | 实际嵌套容器不足的 typed error 和源行 |
| `inline-before-after.json` | 同源码前后文字跨度、source hash 相等及有效字号 |
| `readable-inline-before.pdf/.png` | 同一 9 项公式的旧中文拉开布局 |
| `readable-inline.pdf/.png`、`inline-layout-evidence.json` | 修复后的完整正文、公式和前缀坐标 |
| `explicit-aligned.pdf/.png` | 作者显式分行的 24 个分式及尾标记 |
| `styled-inline.pdf/.png` | 加粗、链接中的可读长式与前后正文 |
| `larger-paper.pdf/.png` | A3 保持自然尺寸的同一边界原式 |
| `normal/parent-pdf-math-regression.pdf`、`parent-math-1.png`、`parent-math-2.png` | 未修改 M01–M10 样本，**13 资产、2 页、96,443 字节** |

上述新旧行内、aligned、样式、A3 与 M01–M10 页面均已查看像素。公式内容以 SVG 结构/资产和 PDF 像素共同检查；PDF 文本提取用于正文，未把轮廓数学当作可搜索文本。正常样本的分式、矩阵、cases、aligned、中文条件和最终标记均保留。

隔离重跑（不构建根 `out`）：

```powershell
pnpm check
pnpm exec esbuild test/export-math-readability.test.ts --bundle --platform=node --format=cjs --target=es2022 --outfile=.acceptance/long-math-fix/export-math-readability.test.cjs
pnpm exec esbuild test/export-math-engine.test.ts --bundle --platform=node --format=cjs --target=es2022 --outfile=.acceptance/long-math-fix/export-math-engine.test.cjs
pnpm exec esbuild test/export-math-rendering.test.ts --bundle --platform=node --format=cjs --target=es2022 --outfile=.acceptance/long-math-fix/export-math-rendering.test.cjs
$env:MDE_MATH_ACCEPTANCE_DIR = '.acceptance/long-math-fix/normal'
node --test .acceptance/long-math-fix/export-math-readability.test.cjs .acceptance/long-math-fix/export-math-engine.test.cjs .acceptance/long-math-fix/export-math-rendering.test.cjs
```

本批 worker 修改仅限 `markdown-math.ts`、`markdown-to-typst.ts`、上述新测试、渲染 fixture 和本报告。PDF catch、根测试入口由集成方协调接入；根构建、manifest、STATUS/MATRIX、`out`、`dist`、既有已提交报告和固定 VSIX 未由本批 worker 修改。Git 由父代理唯一负责。

## 父代理复验（2026-11-01）

父代理检查布局、阈值与错误转换实现后，独立执行 `pnpm check`，重建全部
**238/238** 根测试通过。使用 Poppler 从本次测试生成的 PDF 重新渲染
`parent-readable-inline-1.png` 与 `parent-aligned-1.png` 并查看：中文前后文
间距自然，9 项根式仍可读；作者显式分行的 24 个分式及尾标记完整。
普通 M01–M10、错式拒绝、宏隔离与源行回归仍通过。

证据：`.acceptance/parent-math-readability-root-tests.log`、
`.acceptance/long-math-fix/parent-readable-inline-1.png`、
`.acceptance/long-math-fix/parent-aligned-1.png`。
本次为源码与真实 PDF 复验，最终安装包需要另行重建；固定 0.0.3 包不含本修复。
