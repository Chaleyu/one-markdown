# Frontmatter 与 PDF 导出

## 本次修复

`markdownToTypst` 原先直接解析 `source.markdown`，文首 YAML 因而被当作分隔线、Setext 标题或正文输出。现在解析前复用 `src/document/frontmatter.ts` 的 `blankFrontMatterLines`，不另建 YAML 解析器。源码字节限制与 `sourceHash` 仍依据完整原文计算。

边界规则沿用共享 helper：第一行（允许 BOM）为 `---`，后续独占一行的 `---` 或 `...` 结束 metadata；比较分隔符时允许行首尾空白。闭合区域替换为空白，保留原始行数。BOM、LF、CRLF、中文均有回归。helper 将闭合区域所在文档的换行统一为 LF，Markdown token 的行号不变；并不承诺保留预处理字符串的字符偏移。

只处理文首闭合区域。文中的 thematic break、代码块内的 YAML、前置空行后的分隔线、未闭合输入继续按普通 Markdown 解析。此处只识别边界，不验证 YAML 值；不要把它理解为任意 YAML 语义支持。正常 metadata 不进入 PDF 正文，不作为标题、作者或页眉，也不把值拼入 Typst 源。不执行 YAML tag、脚本或 metadata 中的 Markdown 图片/公式/HTML。

公式错误继续使用原文的零基行号：回归中原始第 7 行的行内/块级非法公式均返回 `invalid-math`、`line: 6`，保留具体 MathJax 原因，Typst 编译调用次数为 0。多行段落内的行内公式仍使用所属段落的起始行，未新增公式字符位置计算。

## Preview 的实际边界

核对本机安装的 VS Code **1.144.0**，而非假定 Preview 会自动隐藏 metadata：

- 内置 `markdown-language-features/package.json` 声明 `markdown.preview.frontMatter`，可选 `hide`、`codeBlock`、`table`，默认 **`table`**。
- 同扩展 `dist/extension.js` 的 `front_matter` 规则识别文首闭合 `---` 区域；renderer 根据上述设置返回表格、YAML 代码块或空字符串。该版本原生规则仅接受 `---` 结束，PDF 共享 helper 另接受 `...`，两者不能宣称完全等价。
- one-markdown 的 `src/extension.ts` 中 `extendMarkdownIt` 只安装图表插件；没有覆盖此原生配置。本次未改变 Preview 或用户设置。

检查记录保存在 `.acceptance/frontmatter-export/native-source-evidence.json`，包含版本、配置声明和本地实现摘录。这里确认的是该安装版本的实现与配置默认值，没有把它表述为在用户当前窗口完成了 Preview UI 验收。

## `markdown.math.macros` 的 PDF 兼容

本机内置 `markdown-math` 的 `activate().extendMarkdownIt()` 从 `markdown` 配置读取 `math.macros`，交给 KaTeX，并在每次解析前重置宏配置。通过该实际插件 API（配置由测试替身提供）验证 `\RR → \mathbb{R}` 与 `\vect → \mathbf{#1}` 能正常渲染，没有 KaTeX 错误；证据在 `native-macro-api-evidence.json`。

2026-11-16 已实现 PDF 侧支持。`src/extension.ts` 从文档 URI 对应的资源作用域读取
`markdown.math.macros`，经 `PdfExportRunOptions.mathMacros`、worker 请求参数和
`MarkdownToTypstOptions.mathMacros` 传给每个公式。`src/export/math-macros.ts`
把 KaTeX 形状的键值转换为 MathJax `configmacros` 的裸命令名与
`[expansion, argumentCount]` 结构；无参数展开保持字符串，`#1`–`#9` 取最大
参数序号。转换不原样套用配置对象，也不保证所有 KaTeX 宏与 MathJax 等价。

转换前先做边界校验：最多 256 项、名称最多 64 个 ASCII 字母（可带一个前导
反斜杠）、单条展开最多 2,000 字符、总展开最多 64 KiB，拒绝非字符串、控制
字符、非法 `#` 引用、重复的规范化名称，以及配置宏之间的直接或间接循环。
失败统一为 `invalid-math-macros`，在 Markdown 解析和 Typst 编译前抛出，因此
不会写出错误 PDF。未定义命令、非法 TeX 等仍走 `invalid-math`，并保留源行号。

宏在每个公式独立创建的 MathJax TeX 实例中安装，所以同公式显式
`\newcommand`/`\def` 的既有隔离行为不变，不同公式和不同导出之间不会隐式
泄漏。固定包后的实际 worker 已用 `\RR` 与 `\vect{x}` 生成 10,468 字节 PDF，
两个资产均无 `merror`，网络钩子为 0；测试细节和限制见
[数学宏验收](acceptance/math-macros-review.md)。

## 验证与父代理接入

新增 `test/export-frontmatter.test.ts`：6 项测试覆盖文首 metadata、BOM/CRLF/中文、token map、中间分隔线与未闭合输入、值不执行、数学行号和真实 PDF。先在未修复入口执行第一项，实际失败并显示额外 metadata 标题；修复后 6/6 通过。另独立运行既有 `export-markdown` 与 `export-pdf`，5/5 通过；`pnpm check` 通过。

真实 Typst PDF 输出 `body-only.pdf` 与 `with-frontmatter.pdf`，各 1 页，提取文本完全一致；正文标题、首尾段落、加粗、列表、表格、中文、分隔线与分式保留。Poppler 渲染的两张 PNG 已逐张查看，无 metadata、遮挡或正文缺失，两张 PNG 的 SHA-256 相同：`4602E04D4D648D21C9F5C60C58F667DACB632B0DCB8F2B974D4E88C905187978`。所有输出位于 `.acceptance/frontmatter-export/`，未构建根 `out`。

重跑：

```powershell
pnpm check
pnpm exec esbuild test/export-frontmatter.test.ts --bundle --platform=node --format=cjs --target=es2022 --outfile=.acceptance/frontmatter-export/out/export-frontmatter.test.cjs
node --test .acceptance/frontmatter-export/out/export-frontmatter.test.cjs
pdftoppm -scale-to 1250 -png -singlefile .acceptance/frontmatter-export/with-frontmatter.pdf .acceptance/frontmatter-export/with-frontmatter
pdftoppm -scale-to 1250 -png -singlefile .acceptance/frontmatter-export/body-only.pdf .acceptance/frontmatter-export/body-only
```

集成方需把 `test/export-frontmatter.test.ts` 加入 `scripts/build.mjs` 的测试 bundle 入口，并把对应 `out/test/export-frontmatter.test.cjs` 加入根 `scripts.test`。**不需要新增依赖**，沿用既有 esbuild、Typst、MathJax、pdfjs-dist；本次没有修改根 package/build、共享 frontmatter helper、source 列表或 formatter host。导出目录中唯一 Markdown block 解析入口已检查并修复；TOC/list 使用共享 helper，未改动。

当前目录没有 Git 工作树，未创建提交。本记录只声明本次 frontmatter 导出兼容修复通过，不代表整个项目已经完成验收。
