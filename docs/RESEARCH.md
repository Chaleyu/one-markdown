# Markdown 编辑插件调研

调研日期：2026-10-31。状态：方案建议，尚未实现或做交互原型验证。

## 结论

技术上可行。需求为标准 Markdown 源文件、可视编辑、公式与表格排版、Mermaid/Pele、WaveDrom，以及内容完整、排版清楚的 PDF。用户已取消预览与导出严格一致的要求，字体、换行和分页允许不同。

建议保留 `.md` 为唯一正文源文件，复用 VS Code 1.144 内置 Editor 和 Preview，通过扩展接口补齐渲染、规范检查和修复。Typst 用于公式／表格代码块及 PDF 导出，不接管日常正文编辑。人和 AI 轮流修改文件，不引入实时协同服务。

取消页面级一致性后，不再自研分页编辑器、文字命中层和排版坐标映射。主要风险转为 Editor／Preview 两种接口的适配、插件间的能力冲突、Typst 运行成本及 PDF 内容覆盖。保留可视编辑体验，不承诺编辑画面就是最终 PDF 页面。

## 已确认需求

| 要求 | 实现边界 |
| --- | --- |
| 文件通用 | 普通 UTF-8 Markdown，CommonMark＋GFM，不保存私有正文格式 |
| 人编辑 | 像 Typora 一样直接操作可视内容，并可切回源码 |
| AI 编辑查看 | AI 读写同一份 `.md`，人和 AI 轮流编辑，更新后刷新 |
| 写作功能 | 列表续写与缩进、表格格式化、图片插入、规范检查、安全的一键修复 |
| 公式与表格 | 复用原生数学显示和 GFM 表格；补充 Typst 公式／表格代码块，不做完整 Typst IDE |
| 图表 | 标准 `mermaid` 和 `wavedrom` 围栏代码块，本地渲染 |
| PDF | 当前文档内容完整、排版清楚；字体、换行和分页可与预览不同 |
| 安装 | 无需 TeX Live、Typst CLI、Docker、账号或 API Key，基础能力离线可用 |
| 资源 | 限制安装体积、启动开销、内存和长文档重排开销 |

AI 读取源码不等于 AI 自动看到了渲染图。需要视觉核对时，另提供页面 PNG 或图表 SVG 导出，由支持图片输入的 agent 读取；不宣称所有 AI 插件都能读取自定义编辑界面。

## Markdown 兼容性

CommonMark 没有规定表格和数学公式。GFM 增加了表格、任务列表等语法；`$...$`、`$$...$$` 是广泛使用的数学扩展约定，不属于 CommonMark 或 GFM 核心规范。实现和文档必须明确这一点。[CommonMark](https://spec.commonmark.org/0.31.2/)、[GFM](https://github.github.com/gfm/)

默认写法：普通 Markdown 列表、GFM 管道表格、标准图片链接、LaTeX 数学扩展、`mermaid` 与 `wavedrom` 代码块。需要 Typst 写法时使用标准 `typst` 围栏代码块，仅提供公式和表格片段渲染；不发明私有分隔符，也不强制转换普通管道表格。

标准 GFM 表格没有合并单元格。首版不将用户表格悄悄转换成 HTML、Typst 或隐藏数据来支持合并。未知结构保留原文；不支持的排版结构应提示，不能在保存或导出时静默丢弃。其他 Markdown 阅读器不支持图表时，仍然能显示围栏内源码。

## 现有产品与可借鉴机制

| 对象 | 已确认能力或机制 | 对本项目的价值 |
| --- | --- | --- |
| VS Code 1.144 | 内置 Preview 和可视 Editor；代码块编辑器扩展入口 | 直接复用正文编辑、源码切换和预览，作为主入口 |
| Markdown All in One | 列表、快捷键、表格格式化；源码将这些能力分模块注册 | 参考编辑行为；避免重复注册全局按键和格式化器 |
| Markdown Preview Enhanced | 数学、图表、预览和导出等成熟能力 | 建立复杂文档回归样本，不能把“功能多”作为唯一差异 |
| markdownlint | 诊断和可修复规则 | 使用成熟规则，不重新发明规范体系 |
| MEO | CodeMirror 可视编辑、表格、图片；源码有自定义文档与外部更新处理 | 学习交互和兼容成本，避免直接照搬独立文档模型 |
| Markdown Inline Editor | 解析缓存、光标相关显示状态、渲染调度、文档版本检查 | 学习局部更新；原生装饰路线仍需评估复杂页面布局 |
| Overleaf | Visual/Code 切换、编译输出、源码与 PDF 定位 | 借鉴交互和输出一致性，保留本项目的 Markdown 源文件 |

以上为官方文档、README 和选定实现文件的调查，不是逐个安装后的体验评分，也不能据此断言所有竞品都存在某项缺陷。

来源：[VS Code 1.144](https://code.visualstudio.com/updates/v1_144)、[All in One](https://github.com/yzhang-gh/vscode-markdown)、[MPE](https://github.com/shd101wyy/vscode-markdown-preview-enhanced)、[markdownlint](https://github.com/DavidAnson/vscode-markdownlint)、[MEO](https://github.com/vadimmelnicuk/meo)、[Inline Editor](https://github.com/SeardnaSchmid/markdown-inline-editor-vscode)。

## VS Code 内置 Editor 能复用到哪里

官方文档提供 `markdown.codeBlockEditorProviders` 和 `@vscode/web-editors`。代码块正文与 iframe 编辑器同步，并有 iframe 池化机制；已核对 1.144.0 标签下的 schema 和 provider 实现。接口仍标为实验性，并且代码块编辑器只在受信任工作区加载。[接口文档](https://code.visualstudio.com/api/extension-guides/markdown-extension#add-code-block-editors-experimental)

Preview 使用的 markdown-it 插件、样式和脚本，不等于 Editor 的扩展接口。同一插件需要两种适配器。代码块扩展不能据此推导为“能够替换整个 Editor 的字体、正文分页和布局”。

当前选择原生增强路线。正文输入、光标、中文输入法和撤销交给内置 Editor；插件通过代码块 provider 增加 Pele、WaveDrom 和 Typst 显示，通过文档接口执行规范修复和表格格式化。接口不足以实现的交互应明确列出，不修改原生私有 DOM 或依赖内部模块绕过。

## Overleaf 可以参考什么

Overleaf 是 LaTeX 编辑和协作平台，Typst 是排版语言及编译器，两者不是同一层次的替代品。Overleaf 同时提供 Code Editor、Visual Editor 和独立的编译后 PDF 窗格。其 Visual Editor 本身不能作为“编辑界面就是最终 PDF 页面”的证据。[使用说明](https://docs.overleaf.com/getting-started/how-do-i-use-overleaf)、[界面说明](https://docs.overleaf.com/getting-started/how-do-i-use-overleaf/redesigned-overleaf-editor)

值得借鉴：点击输出定位源码；修改后自动编译；错误定位到对应源区间；保留上一次成功结果并明确标注过期；导出对应当前成功编译版本。SyncTeX 提供的是 TeX 源码和输出位置的映射机制，Markdown 转成 Typst 后，需要自己的位置映射，不能直接套用 SyncTeX。[编译说明](https://docs.overleaf.com/getting-started/recompiling-your-project)、[SyncTeX 说明](https://www.overleaf.com/learn/latex/MLTeX_EncTeX_and_SyncTeX_TeX_extensions)

不建议把 Overleaf 服务端嵌入插件。其自部署路线涉及 Docker 和服务器管理；这不符合无需额外环境的目标。参考交互并不需要采用其服务端架构，也不需要复制其代码。[部署说明](https://docs.overleaf.com/on-premises/getting-started/what-is-the-overleaf-toolkit)

## 三类图表和数学

Pele 输入仍是 Mermaid 源码，输出 SVG，支持按需加载并使用自己的布局和主题。不能承诺与 Mermaid.js 像素一致或支持外部 Mermaid 插件。首版固定 Pele 版本，不同时打包另一套 Mermaid 渲染器；未支持的输入保留源码并说明原因。[Pele API](https://pele.run/api)、[兼容范围](https://pele.run/compatibility)

用户提供的 WaveDrom 插件使用 `JSON5.parse → wavedrom.renderAny → onml.s`，通过 markdown-it 接入 Preview。此路径可复用为渲染适配机制。它没有注册内置 Editor 的代码块 provider；实现中固定传入索引 0，并将错误直接插入 HTML。新实现应增加多图 SVG ID 隔离、错误转义、缓存、输入限制和导出测试。固定索引是否在具体样本中导致冲突需要验证，不能直接报告为已经复现的缺陷。[参考实现](https://github.com/bmpenuelas/markdown-preview-wavedrom/blob/main/src/extension.ts)

WaveDrom 的标准输入为 WaveJSON，实际常用 JSON5 写法；本地解析后渲染，不执行代码块中的 JavaScript。验证时序波形、分组、连线、寄存器图和多图组合。[WaveDrom](https://github.com/wavedrom/wavedrom)、[教程](https://wavedrom.com/tutorial.html)

LaTeX 限定为数学，不支持完整文档、宏包和 TikZ。日常预览复用原生数学能力。PDF 导出可按需加载 MathJax 的 TeX→SVG 适配器，将公式作为 Typst 图片资产；共同支持的语法和宏须覆盖回归测试，不支持的公式明确报错，不要求两种引擎的字形完全相同。[MathJax SVG](https://docs.mathjax.org/en/latest/output/svg.html)

## 渲染、导出与资源成本

编辑和预览采用原生 HTML 显示。PDF 导出时将 Markdown 转换为 Typst 文档，复用生成的图表 SVG，普通管道表格转换为 Typst 表格。两条路径共享输入内容和支持范围，允许不同字体、行宽和分页。验收检查内容、语义及可读性，不进行页面几何一致性比较。[Typst SVG](https://typst.app/docs/reference/svg/)、[表格](https://typst.app/docs/reference/model/table)

`typst.ts` 提供浏览器环境编译和输出能力，项目示例展示了 SVG 与 PDF 输出。默认示例可能从网络取字体，不能直接照抄成离线产品，必须自行捆绑所需资源。[项目](https://github.com/Myriad-Dreamin/typst.ts)、[输出示例](https://github.com/Myriad-Dreamin/typst.ts/blob/main/github-pages/preview.html)

本次检查了官方 npm 包 `@myriaddreamin/typst-ts-web-compiler@0.7.0`：解包总量 28,404,270 字节，WASM 28,325,178 字节，WASM gzip 后 10,859,138 字节。方法为下载发布 tarball、检查条目大小并压缩 WASM，没有执行包代码。这不是 VSIX 体积，也不包含字体或运行内存。[npm 元数据](https://registry.npmjs.org/@myriaddreamin/typst-ts-web-compiler/0.7.0)

只开放公式和表格能缩小产品范围，但不会自动把现成 WASM 裁成微型编译器。中文导出字体还会增加体积。运行时随包提供，首次出现 Typst 内容或导出 PDF 才初始化；普通 Markdown 编辑不启动 Typst。预览复用原生字体，PDF 使用随包字体；不能用首次联网下载掩盖安装成本。

## 可行性边界

已确认：所需渲染与本地编译接口存在；普通文本文件能接入 VS Code 标准文档模型；内置代码块扩展存在。

尚未验证：最终插件体积、冷启动和内存；内置 Editor 中各代码块 provider 的实际行为；规范修复命令在可视编辑器中的入口；Markdown 转 PDF 的语义覆盖。不能把方案调查写成这些问题已经解决。

最脆弱的假设是实验性代码块接口在目标版本上能稳定承载所需渲染。失效时保持源码可编辑，并提供标准 Preview 的渲染路径；可视 Editor 中缺失的能力应明确提示。首版固定支持 VS Code 1.144 并建立兼容测试，不把回退路径宣称为完整替代。

## 资料归档

主要官方文档和参考源码快照保存在 `research/2026-10-31/sources/`。首批 18 份快照的来源、大小和 SHA-256 在 `sources/index.json`；后补的 1.144 provider、schema 与 WaveDrom 源码列于本报告的链接中。GitHub 匿名 API 曾限流，改用公开 raw 文件完成读取；未安装这些扩展，未运行产品性能或交互测试。
