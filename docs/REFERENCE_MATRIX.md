# MDE 参考实现矩阵

基线：2026-10-31；VS Code 1.144；本地 MDE 0.0.39。核对了各仓库 README、package 清单、许可证及下列关键源码。用户已授权完整当前精简方案，包括 Typst/PDF；最新参考仓库属于增补方向。只借鉴机制，不复制整项目，不引入云账号、遥测或外链字体。实施顺序为 Stage A/B 与目录、脚注先行，Stage C 的 Typst/PDF 仍须后续实现；是否增加双渲染器由主代理按真实收益在现有范围内判断。

## 可执行矩阵

| 参考（版本） | 目标行为 | 具体源码 URL | 可复用机制 | 当前 MDE 差距 | 体积/启动成本 | 许可证与署名 | Preview/原生 Editor 限制 | 优先级 |
|---|---|---|---|---|---|---|---|---|
| Mermaid Chart 2.8.3 | 图表编辑、预览、错误保留、主题、缩放和平移、SVG/PNG | [README](https://github.com/Mermaid-Chart/vscode-mermaid-chart/blob/main/README.md)、[package](https://github.com/Mermaid-Chart/vscode-mermaid-chart/blob/main/package.json)、[预览渲染](https://github.com/Mermaid-Chart/vscode-mermaid-chart/blob/main/src/previewmarkdown/shared-mermaid/index.ts)、[离屏宿主](https://github.com/Mermaid-Chart/vscode-mermaid-chart/blob/main/src/previewmarkdown/shared-mermaid/renderHost.ts)、[Panzoom](https://github.com/Mermaid-Chart/vscode-mermaid-chart/blob/main/webview/src/App.svelte) | 源码解析与渲染分离；源文+主题缓存；唯一 SVG ID；失败时保留上次成功图；离屏渲染防闪烁；增量更新顺序；复用 Panzoom 实例 | 无预览脚本缩放/平移；当前渲染同步占用主线程；无显式防旧结果覆盖的版本令牌；SVG 导出缺失 | 高：依赖 SDK、Puppeteer、图标包、AI/云同步；激活由 Mermaid 语言触发。只借鉴交互和缓存，不搬云能力 | MIT，版权 2023 Mermaid Chart；复制实质代码须保留通知 | `markdownItPlugins` 与 `previewScripts` 只进内置 Preview；图表块编辑器是另一条接口；均不能扩展现有原生正文 Editor 的任意段落 | P0：缩放、请求序号、缓存与错误保留 |
| Markdown Preview Enhanced 0.8.30 | 完整预览、滚动同步、TOC、脚注、图表、HTML/PDF/eBook 导出 | [README](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/blob/master/README.md)、[package](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/blob/master/package.json)、[预览与消息白名单](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/blob/master/src/preview-provider.ts)、[扩展入口](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/blob/master/src/extension-common.ts) | 每次渲染用递增序号丢弃迟到结果；webview→host 命令白名单；文档/视图清理；导出走快照；定位、预览锁定和滚动同步 | 当前块编辑器每次变更立即同步重绘；无 SVG/HTML/PDF 导出；`previewScripts` 未注册；未建立统一渲染快照 | 很高：`onStartupFinished`、`crossnote`、自定义 webview、多种外部导出工具；不适合作为首版架构 | NCSA，版权 2017 Yiyi Wang 及贡献者；若复用代码，源码/二进制分发都要附说明 | 自建 Preview 有权注入脚本和导出；内置 Preview 只能通过贡献点参与。自定义 webview 不能直接操作原生正文 Editor | P1：取渲染序号、消息白名单、导出快照；拒绝整套导出工具链 |
| Markdown All in One 3.6.3 | 列表 Enter/Tab/Backspace、有序列表重编、表格、TOC、HTML 打印 | [README](https://github.com/yzhang-gh/vscode-markdown/blob/master/README.md)、[package](https://github.com/yzhang-gh/vscode-markdown/blob/master/package.json)、[列表编辑](https://github.com/yzhang-gh/vscode-markdown/blob/master/src/listEditing.ts)、[TOC](https://github.com/yzhang-gh/vscode-markdown/blob/master/src/toc.ts)、[表格](https://github.com/yzhang-gh/vscode-markdown/blob/master/src/tableFormatter.ts)、[HTML 导出](https://github.com/yzhang-gh/vscode-markdown/blob/master/src/print.ts) | `when` 上下文仅在有焦点、非只读、位于列表且非代码块时接管按键；最小编辑；标题 token→链接文本→稳定 slug→重复 slug 计数；相似候选列表更新；导出复用同一 Markdown 渲染器 | 无 TOC；不注册列表键位是刻意策略；表格已有更保守的块级实现；无 HTML/SVG/PDF 导出 | 中：语言激活、markdown-it/KaTeX/highlight 等；没有 `onStartupFinished` | MIT，版权 2017 张宇 | 列表键位只作用于普通 text editor；不能假定自定义可视 Editor 接收同一个 keybinding 或 `activeTextEditor`。TOC 必须经 TextDocument/WorkspaceEdit，入口放命令与标题菜单 | P0：TOC；P1：导出参考。列表键位先用原生实测，有缺口再补 |
| Markdown Mermaid 1.32.1 | 内置 Preview 中 Mermaid、主题、缩放/平移、高度调整 | [README](https://github.com/mjbvz/vscode-markdown-mermaid/blob/master/README.md)、[package](https://github.com/mjbvz/vscode-markdown-mermaid/blob/master/package.json)、[渲染刷新](https://github.com/mjbvz/vscode-markdown-mermaid/blob/master/src/shared-mermaid/index.ts)、[缩放管理器](https://github.com/mjbvz/vscode-markdown-mermaid/blob/master/src/shared-mermaid/diagramManager.ts) | 内容 hash 生成实例 ID；每次重绘取消旧任务；清理不再存在的状态；缩放/平移/高度状态按 ID 保存；限制 `maxTextSize` 和 CSS 长度 | 当前仅横向滚动和自适应宽度；无按钮、滚轮/捏合、平移、重置、高度记忆；无 abort 协议 | 中高：无显式普通编辑激活事件，但打开 Preview 会载入 Mermaid、两套额外布局和图标包；VSIX 大小未实测 | MIT，版权 Microsoft | `previewScripts` 只在内置 Preview webview 运行，不会装饰原生正文；代码块 provider 的 iframe 需自己的交互实现 | P0：直接作为图表交互回归样本 |
| markdownlint 0.62.1 | 即时诊断、单条 Quick Fix、同规则 Fix All、配置和保存修复 | [README](https://github.com/DavidAnson/vscode-markdownlint/blob/main/README.md)、[package](https://github.com/DavidAnson/vscode-markdownlint/blob/main/package.json)、[扩展实现](https://github.com/DavidAnson/vscode-markdownlint/blob/main/extension.mjs) | `fixInfo`→CodeAction；单条修复；`SourceFixAll`；诊断 code 指向规则说明；按 generation 丢弃旧诊断；onType/onSave | 当前仅 15 个保守安全规则、一个整篇安全修复动作；没有逐诊断修复或按规则修复全部 | 中：`markdownlint-cli2` 0.23.2；语言激活 | MIT，版权 David Anson | Code Action 是否由自定义 Editor 转发不能假设；保留标题按钮/命令与 Problems 入口，从 URI 打开 TextDocument 后编辑 | P0：逐诊断安全修复；P1：规则级 Fix All |
| Markdown Footnotes 0.1.1 | Preview 支持 `[^label]` 与定义段 | [README](https://github.com/mjbvz/vscode-markdown-footnotes/blob/master/README.md)、[package](https://github.com/mjbvz/vscode-markdown-footnotes/blob/master/package.json)、[唯一源码](https://github.com/mjbvz/vscode-markdown-footnotes/blob/master/src/extension.js) | 直接调用 `extendMarkdownIt(md).use(markdownItFootnote)`；不自研解析器 | 无脚注渲染；无插入/编号辅助 | 极小：`markdown-it-footnote` 0.4.0 解包 46,798 B、无运行时依赖 | 扩展 MIT，版权 Microsoft；依赖 MIT | 该插件只影响内置 Preview。原生 Editor 是否显示脚注样式由 VS Code 决定；插入和跳转必须走源码编辑/命令，不能说插件“作用于原生 Editor” | P0：采用依赖并补操作与测试 |
| beautiful-mermaid 1.1.3 | 6 类图的优雅 SVG、主题切换、ASCII/Unicode 文本 | [README](https://github.com/lukilabs/beautiful-mermaid/blob/main/README.md)、[package](https://github.com/lukilabs/beautiful-mermaid/blob/main/package.json)、[渲染入口](https://github.com/lukilabs/beautiful-mermaid/blob/main/src/index.ts)、[SVG 渲染](https://github.com/lukilabs/beautiful-mermaid/blob/main/src/renderer.ts)、[主题](https://github.com/lukilabs/beautiful-mermaid/blob/main/src/theme.ts)、[文本导出](https://github.com/lukilabs/beautiful-mermaid/blob/main/src/ascii/index.ts) | 两色 `color-mix()` 派生完整主题；主题变量可免重绘切换；Shiki 编辑器色映射；语义 `data-*`；同步字符串输出 | Pele 已覆盖全部 Mermaid 12.1 内置图；MDE 无文本导出，但不构成默认换引擎理由 | 主入口 335,537 B；包解包 2,098,676 B、tarball 461,051 B；依赖 `elkjs`、`entities`。同步渲染仍是主线程 CPU 成本 | MIT，版权 2026 Craft Docs；同时保留 `mermaid-ascii` 来源说明 | 无 DOM 依赖可用于 extension host，但同步布局阻塞 UI；SVG 的固定 marker ID 和 Google Fonts `@import` 必须去除并使用本地字体；不涉及 Editor 接口 | P2：作为可选实验/文本导出样本，不默认双打包 |

以上体积取自 npm 发布清单/tarball 的解包结果；本地 MDE 0.0.39 VSIX 当前为 1,054,325 B。新增引擎的 VSIX 增量必须另行打包实测，不能把现有值当最终预算。Pele 的覆盖、零依赖与安全声明证据见其 [README](https://github.com/obsidianmd/pele/blob/main/README.md) 和 [package](https://github.com/obsidianmd/pele/blob/main/package.json)。

## 图表引擎选择

| 对比项 | Pele 1.13.0 | beautiful-mermaid 1.1.3 | MDE 决策 |
|---|---|---|---|
| 语法覆盖 | README 声明覆盖 Mermaid 12.1.0 全部内置图，并与 Mermaid parser specs/差分模糊测试对齐 | README/入口明确支持 flowchart/state、sequence、class、ER、XY chart 6 类 | Pele 是默认；未知语法先报错并保留源码，不静默切换另一引擎造成外观忽然变化 |
| 布局 | 自有布局、按容器宽度 `mount()`；全类型入口或按图类型注册/懒加载 | ELK.js 同步布局，另有 sequence/class/ER/XY 专用布局；方向和间距可调 | 吸取 Pele 按需注册；不把双布局合并到同一次渲染 |
| 主题 | CSS 变量、主题切换免重绘、可随容器字体 | CSS 变量、两色派生、15 套主题、Shiki 映射 | 现有 `preview.css` 的 Pele 变量继续用；只借 beautiful 的角色 token 和本地字体策略 |
| 输出 | SVG | SVG 与 ASCII/Unicode | 首版 PDF 使用 SVG 资产；文本输出可另做内部诊断，不进入 Markdown 正文 |
| 包/复杂度 | 主入口 729,332 B；包解包 2,402,502 B、tarball 893,630 B；零 runtime dependency | 主入口 335,537 B；包解包 2,098,676 B、tarball 461,051 B；ELK/entities 依赖 | 双引擎会同时增加包体、缓存键、主题映射、错误语义和视觉回归；不默认双打包 |
| 许可 | MIT | MIT | 两者都合规；仍需在交付清单保留对应版权和必要通知 |

结论：当前证据不支持默认双渲染器；主代理仍可按语法缺口、视觉收益及其与包体/性能成本的比较，在现有范围内决定是否增加可选引擎。若增加，使用同一 `RendererAdapter`、明确 UI 标识、固定版本和 lazy load，并保证不会把同一源码分别发送给云端。

## 关键集成设计与缺口

**图表缩放、刷新、安全（P0）。**

- 将 `renderDiagram` 的缓存键改为“源文 + 引擎/版本 + 主题/字体 + 安全限制”，缓存原始 SVG；实例前缀在写出时再由复制/序列化添加。现实现把 `idPrefix` 和序号放进缓存键，同一源码在不同块中无法复用。
- 给每次渲染带 `requestId` 或文档版本；旧任务完成后不得覆盖新结果。Preview 若改为异步脚本，使用官方扩展的 abort 模式；未来重布局进入可取消 worker，普通小图仍可同步走成熟路径。
- 错误时显示块级可定位错误并保留源码；保留最后成功 SVG 时标明“过期”。计时器停止输入后重绘，避免在每个按键周期重复回调。
- 采用 Mermaid Mermaid Preview 的缩放状态结构：每个图保存 scale、translate、customHeight；内容 hash 变化时清空交互状态，布局变化保留可见区域比例。控制按钮需有 title/aria-label，页面上仅 Alt/捏合或容器内滚轮缩放。
- 当前 SVG 防护是正则删除 `script`/事件属性/`javascript:`；这只能作纵深防护。增加结构化 allowlist：禁止 `script`、`foreignObject`、外部 `href`/`image`/`use` 和事件属性，并验证输出尺寸/节点数。块编辑器 CSP 收紧到 `script-src 'self'`、`style-src 'self' 'unsafe-inline'`、`img-src data: blob:`、`font-src data:`、`connect-src 'none'`，删除不必要的外网来源。
- 不引入 Mermaid Chart 的登录、遥测、账号信用、云同步，也不复制其 CDN 字体抓取。渲染代码中的远程字体导入必须替换为本地系统字体或随包字体。

**列表、表格、目录（P0/P1）。**

- 列表 Enter/Tab/Backspace 先继续使用原生 Editor。只有目标 VS Code 的验收证明存在缺口时，才借鉴 All in One：带精确 `when` 条件的命令、非只读且位于列表、代码块内放行、全部编辑可撤销。不在全局抢占按键，不改变多扩展冲突规则。
- 保留现表格实现。它已覆盖 GFM table token 范围、转义管道、代码 span、CJK/emoji grapheme 宽度、CRLF 和幂等性，优于直接移植 All in One 的正则扫描。后续只需处理验收发现的特殊表格。
- TOC 新增 `mde.toc.create`/`mde.toc.update`，使用 markdown-it heading token，排除 front matter 与 fenced code；链接文本从行内 token 安全重建；slug 按 GFM 小写、标点、空白及同名后缀规则；仅替换检测到的旧 TOC 列表，不整篇重排。初始只提供显式命令和保存后 CodeLens“out of date”提示；不默认自动保存改写。

**脚注（P0）。**

- 直接增加固定版本 `markdown-it-footnote` 到 Preview 的 `extendMarkdownIt`，不复制其解析与回链代码。它是常见 Markdown 扩展，不是 GFM 标准语法。
- 增加“插入脚注”命令：在当前选择或光标处置入 `[^unique-label]`，文档末定义 `[^unique-label]: `；标签以 ASCII 稳定生成并检查全文件唯一，已有手工标签保持不变。
- Preview 验证多段定义、多次引用、回链、中文、转义、重复标签和与 Mermaid/WaveDrom 混排。导出阶段必须把脚注变成正文中的目标文本，不能依赖浏览器 DOM。

**lint 修复（P0/P1）。**

- 现状是整篇“安全修复”命令，规则白名单值得保留；新增按单条诊断的 Quick Fix，再提供按规则的 Fix All。空修复和删除整行继续走独立范围与文档版本检查。
- 可逐步纳入上游有 `fixInfo` 且歧义低的规则，但不取消白名单。链接语义、标题内容、复杂列表缩进等不自动改；项目 JavaScript 配置与自定义规则继续不执行。
- 自动模式发现官方 markdownlint 已启用时继续让出诊断，避免重复；MDE 的修复仍可显式调用，但提示来源和规则集合。

**导出（图表 SVG 先行；Typst/PDF 按 Stage C）。**

- 先实现当前图块的“导出 SVG”：从规范源码调用同一 renderer，克隆 SVG 后内联本地字体/样式、隔离全部 ID、不抓取网页 DOM；输出前检查错误、空图和源码版本。撤销 Markdown 引用不删除导出文件。
- HTML 导出可借鉴 All in One：复用 Markdown 渲染结果，把本地图像转 data URI，将 `.md` 链接改 `.html`，并明确缺失资源。不得依赖 Preview 当前 DOM 作为内容真源。
- Typst/PDF 是后续 Stage C 的必做交付；按既定方案随包提供离线 Typst 运行时、字体和 PDF 模板，不因竞品有 Pandoc、Prince、Chrome 或 LaTeX 路径就引入额外外部工具。导出成功状态与文档版本绑定，失败保留源码并定位。

## 接口边界

| 接口 | 能做什么 | 不能据此宣称 |
|---|---|---|
| `markdown.markdownItPlugins` | 给 VS Code 内置 Markdown Preview 增加解析/渲染规则，适合图表占位和脚注 | 不作用于现有原生可视 Editor 的正文，不代表图表块在 Editor 中可交互 |
| `markdown.previewStyles` / `markdown.previewScripts` | Preview webview 的样式和交互，适合缩放/平移/DOM 后处理 | 不是 Editor 装饰 API；不能操作自定义 Editor iframe 以外的正文 |
| `markdown.codeBlockEditorProviders` | 在受信任工作区为 `mermaid`/`wavedrom` 等围栏提供块编辑器 | 只替换代码块区域，不是整篇可视编辑器插件；不能承载 TOC 或脚注段落级 UI |
| `TextDocument` + `WorkspaceEdit` | 从源码 URI 创建/更新 TOC、插入脚注、修复、导出快照；对源码和经 tab URI 解析的可视 Editor 都可用 | 不能从 `activeTextEditor` 推断可视 Editor 焦点，也不能假设自定义 Editor 会把所有 Code Action 转发过来 |
| CodeAction / Problems | 普通源码 Editor 中的 Quick Fix，Problems 可定位诊断 | 自定义 Editor 的 Code Action 转发需实测；始终保留命令和标题菜单入口 |

## 给主代理/开发代理的结论

1. 用户已授权完整精简方案。主代理先验收 Stage A/B 与目录、脚注，C 阶段的 Typst/PDF 仍须继续实现并纳入最终交付；A/B 里程碑不能代替最终验收。Pele 初始接入及完整方案均保持离线、无账号、无遥测。
2. 开发代理先改图表适配层：缓存与实例 ID 分离、渲染序号、错误保留、Preview 缩放/平移、严格 CSP 和 SVG allowlist；再实现 TOC 与脚注。不要在初始阶段改写列表键位或替换现有表格器。
3. lint 增加单条/规则级安全修复仍受白名单和 `fixInfo` 约束；不改默认格式化器，不与官方 markdownlint 重复发布诊断。
4. 增加图表 SVG 导出作为 Stage A/B 可验收切片；HTML 与 Typst/PDF 按后续阶段实现，其中 Typst/PDF 是 Stage C 必做项。不得将 Preview 插件能力表述成原生 Editor 扩展，也不得从可见 Preview 抓取内容代替源码转换。
5. beautiful-mermaid 当前不默认加入；主代理可根据真实收益在现有范围内决定是否增加。若增加，再 lazy-load 可选引擎，移除远程字体、隔离 marker/defs，并补 MIT 署名，无需另设审批门槛。
6. 任何实际复用的代码/依赖都要更新 `THIRD_PARTY_NOTICES.md`；本条只说明要求，本次代理只写本矩阵文件。
