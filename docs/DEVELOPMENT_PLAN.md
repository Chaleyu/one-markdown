# one-markdown 开发计划

## 0.1.5

写作统计支持全文或主选区，统计汉字、其他词、标题、表格和围栏代码块，估算阅读时间。

## 0.1.6

可搜索当前文档的任务、查看进度、跳转和切换完成状态。仅修改复选框中的一个字符。

## 0.1.0 路线（2026-12-12）

已完成本地打包。[验收记录](acceptance/release-0.1.0.md)列出实测环境、性能与尚未覆盖的桌面操作。

| 本地版本 | 交付内容 |
| --- | --- |
| 0.0.38 | 原生 Mermaid 去冲突、WaveDrom 插入、图片配置、选区公式保护 |
| 0.0.39 | 本地图片资源管理、失效文件和标题链接检查与修复 |
| 0.0.40 | 内嵌资源的独立离线 HTML 导出 |
| 0.0.41 | WaveDrom 模板库和源码补全 |
| 0.0.42 | CSV、TSV 和表格互转，公式编号与引用 |
| 0.0.43 | 多文件合并导出与性能验证 |
| 0.1.0 | 集成回归、跨平台兼容性和本地 VSIX 验收 |

每阶段以实际测试和安装包为据。发布到市场、远程推送与建立 Git 标签不属于本地版本交付。

## 历史基线

基线：2026-12-02；当时版本为 `one-markdown 0.0.37`（2026-12-02 重置；重置前 0.0.36 本地候选的能力即当前基线），目标 VS Code 1.147，
开发机为 macOS arm64。核心写作、图表、Typst 源码输入转换、离线 PDF、共享
配色主题、`<details>` 展开导出和完整顶层 block 的范围格式化已实现；实际
容器数学、115 页包后检查、PDF 数学宏、主题计算色、详情 PDF 和范围格式化
测试已通过。真实安装 UI、首次保存、物理主题切换、Format Selection 键位、
1.147 原生表格/折叠交互与跨平台界面仍按 `docs/STATUS.md` 继续；预览与 PDF
不要求严格一致。

## 产品范围

普通 `.md` 是唯一正文源文件，语法采用 CommonMark＋GFM 和 VS Code 支持的 LaTeX 数学扩展。Mermaid、WaveDrom 使用围栏代码块。Typst 不作为用户 Markdown 语法；未知 `typst` 围栏保持普通代码块。

复用 VS Code 内置 Editor 和 Preview。人类在原生可视 Editor 中写作，AI 读写同一份 Markdown，双方轮流工作。保留列表补全、表格格式化、规范检查、一键安全修复、图片插入、Pele Mermaid、WaveDrom，并提供内容完整的离线 PDF 导出。

不自研正文编辑器、分页编辑器、公式装饰器或页面坐标映射，不建设协同服务、AI 聊天窗或完整 LaTeX IDE。PDF 的字体、换行和分页允许与预览不同；标准 GFM 不支持的合并单元格不进入首版。

2026-11-02 范围决定：原生可视 Markdown Editor 正文中的脚注渲染忽略不做，不作为完成门禁，也不为此自研正文编辑器。源码脚注维护、Preview 和 PDF 脚注保留。用户要求继续推进 formatter picker、All in One Enter／Tab 共存、系统剪贴板／拖放、剩余菜单、hover／窄窗口、PDF 取消／超时界面、跨平台和全新离线机器安装验收；未具备实际环境的项目继续如实列为未验。

2026-11-04 执行范围：跨平台和全新离线机器安装暂缓；先推进单扩展 UI 和首次保存排查。脚注误报修复后交付离线 VSIX 供用户实机测试；用户休息期间，需其配合的步骤跳过并记录。当前真实桌面首次保存已通过，早启动宿主异常仍保留，不作为已修复宣称。

2026-11-04 代码核对修复：六项已确认缺陷已在 0.0.11 修复并完成根测试、实际安装命令和诊断、包内容及离线 PDF 引擎检查。保留源码专属功能、静态 Preview 和原生委托能力的边界；选择器/通知物理 UI 未验，不把测试通过当作完整计划完成。详见 [0.0.11 交付报告](acceptance/release-0.0.11.md)。

2026-11-04 后续：界面工具未恢复，物理选择器/通知等仍待验；后台核对复现并修复 PDF 导出对话框互斥与写入前取消边界，0.0.12 已通过包后受控调用及实际安装写作/诊断检查。该修复不关闭物理 PDF Cancel/timeout 验收。

2026-11-16 执行：实现 PDF 侧 `markdown.math.macros`，覆盖无参数/参数宏、
边界校验、循环拒绝、worker 传递和包后运行时；同时修正图片插入的路径风格
选择，并让缺少 Poppler 的栅格测试显式跳过。0.0.13 的根测试、构建、VSIX
内容和断网打包运行时已通过；未执行安装宿主和物理 UI 验收。

2026-11-19 执行：增加 `oneMarkdown.theme` 与“选择 Markdown 主题”命令，
内嵌 Drake、Vue、Claude-like、GitBook 的明暗配色，Preview 与 PDF 共用；
新增 Chrome 计算样式验收、深色 PDF 视觉检查和包后运行时检查。0.0.14 的
319 项根测试、30 项 VSIX 与主题截图已通过；真实 VS Code Preview、实时
深浅切换和命令交互仍是独立 UI 验收项。

2026-11-19 PDF 收口：`<details>` 摘要支持安全内联 HTML 子集；PDF 表格表头
和隔行底色使用主题 Palette；新增可选 `mde.export.pageNumbers` 页码并完成
真实 PDF 检查。0.0.17 的 332 项根测试通过；页眉页脚/书签/元数据仍为可选
backlog。0.0.18 又通过 isolated VS Code 1.147 扩展宿主套件，并修复宿主暴露的
列表上下文过期行错误。0.0.19 增加 TOC 深度/层级编号设置，命令与 stale
CodeLens 共用选项。0.0.20 增加命名主题的明暗颜色覆盖 `themeOverrides`，
Preview/PDF 共用，非法值忽略。0.0.21 增加可选 PDF 页眉/页脚，页脚可与页码
组合。0.0.22 增加单文件自定义主题导入/导出，完整 Palette 校验。0.0.23 增加 PDF
title/author 元数据，并验证标题 outline。0.0.24 增加 PDF keywords 元数据。0.0.25 增加 PDF outlineDepth。0.0.26 增加 PDF language/region。0.0.27 增加 PDF 页眉/页脚对齐与字号。0.0.28 增加 PDF 页码样式。0.0.29 支持自定义主题集合/选择。0.0.30 支持主题文件夹导入/合并。0.0.31 支持 PDF 页眉/页脚多行。0.0.32 支持主题文件夹重新加载。0.0.33 支持 TOC 标题。0.0.34 支持主题文件夹文件监听。0.0.35 支持 PDF 页眉/页脚垂直偏移。0.0.36 增加 Preview 代码复制按钮。

2026-11-22 原生 UI renderer 验收：在隔离 VS Code 1.147 窗口通过 CDP renderer
输入验证原生 Markdown Editor 表格单元格编辑/保存、`<details>` 展开/折叠、真实
命令 palette 实时切换 Preview 主题、Preview Copy 点击/剪贴板、TOC CodeLens
点击/保存和 Format Document；Format Selection、OS 级物理键鼠、Linux/离线机器
仍明确未验。

2026-11-19 范围格式化：注册 Markdown range provider，只格式化选择完全覆盖的
顶层 block；半截 block 不变，raw HTML/math 跳过，保留 CRLF/LF、EOF 换行和
取消/版本守卫。0.0.16 的 328 项根测试与包后检查通过；真实 Format Selection
物理键位和大型文档性能仍待 UI 验收。打包脚本改为只保留当前 VSIX 和 checksum。

2026-11-19 1.147 跟进：`engines.vscode` 提升到 `^1.147.0`，`@types/vscode`
使用最新发布的 1.146.0（暂无 1.147 类型）。补全 PDF `<details>` 展开导出、
嵌套/紧凑形式和专属 `unsupported-details` 错误；原生 1.147 表格逐单元格
编辑与折叠交互不拦截，源码表格命令边界保持。0.0.15 的 323 项根测试、
详情 PDF、Chrome 主题和包后运行时已通过；真实 1.147 安装宿主 UI 未验。

## 架构

```text
人类原生 Editor／源码编辑 <──> VS Code TextDocument <──> AI 修改源码
                                     |
                  +------------------+------------------+
                  v                  v                  v
           Editor 代码块适配    Preview 渲染适配     文档诊断与修复
                  |                  |
                  +--------+---------+
                           v
                  Pele／WaveDrom
                           |
当前 Markdown ──> 导出转换＋SVG 资产 ──> 内部类型系统 ──> PDF
```

一个 TypeScript 扩展项目。Editor 使用 `markdown.codeBlockEditorProviders` 与 `@vscode/web-editors`，Preview 使用 markdown-it 及预览脚本。渲染逻辑共用，界面适配分开。接口仍为实验性，需要固定版本和回归测试；限制工作区内不绕过原生信任限制加载代码块编辑器。

原生 Editor 负责正文、光标、中文输入法、撤销和可视／源码切换。已有列表与图片能力先复用，确认具体缺口后再补充。插件修改文档使用最小 `WorkspaceEdit`，不把整篇 Markdown 从 DOM 或 AST 重新序列化，不访问原生 Editor 私有 DOM 或内部模块。

## 编辑、规范与兼容

- 保留原文换行、列表标记、引用链接及未编辑区域；内部缓存和状态不写入 Markdown 正文。
- 表格格式化处理 GFM 管道表格，保留单元格语义，覆盖转义管道、中文宽度和代码内容；格式化幂等。
- 使用 markdownlint 诊断和安全修复，读取支持的现有 JSON／YAML 配置；不自动执行项目内自定义 JavaScript 规则。不安全或含义不明的错误只报告，不自动改写正文。
- 修复和格式化命令从当前文档 URI 工作，不假设可视 Editor 焦点下存在 `activeTextEditor`。编辑器标题和 Problems 面板提供入口；原生未转发的 Code Action 用显式命令补齐。
- 不抢占全局 Enter／Tab／Backspace，不修改默认格式化器，不自动禁用其他扩展。检测 All in One、markdownlint、Prettier 等重叠能力，优先复用已启用的能力并避免重复注册；无法判断时提供清晰的冲突提示。
- 工具栏采用 VS Code 内置 Codicons 显示操作，不堆叠完整功能名称；完整命令名保留为悬浮提示和命令面板文案，沿用宿主主题、键盘焦点与无障碍名称。参考已有 Markdown 插件的图标语义，不复制第三方品牌图标或新增整套图标字体。
- 图片粘贴、拖放和路径规则先复用原生支持。插件额外插入的图片使用相对路径，同名不覆盖；撤销正文引用不自动删除可能被其他文档复用的图片。
- 人保存后交给文件型 AI 工具。磁盘变化且文档无未保存修改时刷新；有未保存内容时走原生比较与冲突流程。不增加 CRDT、区域锁和自动语义合并。

## 渲染

LaTeX 数学预览复用原生能力。PDF 导出按需加载 MathJax 的 TeX→SVG 适配器，共同支持的公式语法和宏建立回归样本；不支持的公式明确报错，不静默转为错误文本。无需完整 TeX 环境。

Pele 使用固定版本，保留 `mermaid` 源码，按图表类型加载。首版不另行打包 Mermaid.js；超出 Pele 支持范围时保留代码并显示原因。

WaveDrom 借鉴用户给出的插件：JSON5 数据解析、`renderAny`、SVG 序列化。补齐每图 SVG ID 和引用隔离、错误文本转义、缓存，以及时序图／寄存器图测试。不执行代码块中的 JavaScript。

VS Code 1.144 的原生 Markdown Editor 不提供公开的数学渲染前替换钩子；`extendMarkdownIt` 只影响 Preview。项目因此不注入私有数学包、不包装内置编辑器，也不把 Typst 公式伪装成 LaTeX。Typst 渲染 WASM、代码块 provider、Preview bridge 和数学引擎设置均已删除。

## 已实现（源代码入口）：Typst 公式输入转 LaTeX

状态：已实现并进入 0.0.4，源码 Editor 行为已验收；native visual Editor 受公开
API 限制，不作为已支持入口。Typst 仅作为公式输入方式；转换后将真正的 LaTeX
源码写回原有 Markdown 数学分隔符，交由原生 Editor、Preview 和 PDF 的现有公式
路径处理。不恢复 Typst 专用渲染器或完整文档支持。

- 提供显式启用的“Typst 公式输入模式”，普通 LaTeX 输入保持原行为，不自动猜测两种语法。
- 在该模式下，完成行内公式的结束 `$` 或独立公式的结束 `$$` 后自动转换；输入尚未完成时不转换。仅转换本次输入的公式，不扫描改写其他公式或代码块。
- 源码 Editor 使用闭合分隔符和 token 上下文判断本次输入，排除 fenced、
  indented、HTML、inline-code 等 literal。VS Code 1.144 不公开 native visual
  Editor 的 IME composition、selection 和 completion 事件；因此 automatic
  conversion 与选择/粘贴命令明确为 source-only，不以源码成功冒充 visual 支持。
- 配套提供“粘贴 Typst 为 LaTeX”和“转换选中的 Typst 公式”命令。格式化时仅在用户明确指定 Typst 输入范围后转换，不修改普通格式化或默认粘贴行为。
- 使用随包离线转换库，先验证常见分式、根式、求和、上下标及矩阵的转换和现有 LaTeX 渲染器兼容性；完整 Typst 文档、程序和表格不属于此功能。
- 转换及 LaTeX 校验成功后才作最小范围替换；失败、语法不支持或源内容已变化时保留原文并说明原因。异步结果不得覆盖后续输入。
- 每次自动转换支持一次撤销恢复原始 Typst 输入，保留公式外正文、光标和换行。忽略插件自身写回产生的文档事件，避免循环转换。

验收样例：输入 `$frac(1, 2)$` 后保存为 `$\frac{1}{2}$`；独立公式保留 `$$`
分隔符。源码入口已覆盖撤销/重做、多光标、粘贴、不支持语法、转换期间文档或
选区变化，以及普通 LaTeX、转义美元、货币文本和 literal 代码不受影响。真实
visual 和 IME 交互继续列为未验的接口边界。

## 渲染资源与缓存

缓存键包含源码、引擎版本、字体和主题；资源变更时失效。重型渲染在可取消 worker 中执行，旧版本结果不覆盖新内容。语法错误保留源文件，显示块级错误；上次成功图片若保留，明确标注过期。

## PDF 导出

导出当前文档快照。CommonMark＋GFM 正文转换为内部 PDF 类型系统文档，普通管道表格转换为对应表格；图片、Pele、WaveDrom 和 `$` LaTeX 公式使用自包含资产。PDF 使用一个内置模板和随包中文字体，用户无需安装命令行工具、字体或浏览器驱动。

PDF 编译器自身使用 Typst WASM，但这是实现细节，不扩大用户语法范围。`typst` 围栏在 PDF 中按普通代码块保留；普通 Markdown 打开和编辑不会初始化编译器。首次导出按需加载编译器、字体和所需 MathJax，在同一扩展进程中复用运行时。

保证正文、列表、公式、表格、图片和图表内容完整，链接有效、字体可读，宽内容有明确处理。允许预览与 PDF 在字体、配色、换行、列宽及分页上有差异。导出不更改 `.md`，未知且不支持的结构定位报错，不静默删除。导出期间继续编辑时提示 PDF 对应的文档版本。

PDF 数学按实际 MathJax 基准字号检查可读性。默认 10.5 pt 正文的可读下限为
8.4 pt；继续缩小才能放下的公式返回 `math-layout-overflow` 和 Markdown 源行，
并提示使用标准 LaTeX `aligned` 或更大纸张。仍可读的 constrained inline 公式
可提升为独立 block，但不改写原 LaTeX。页面预判通过后仍检查实际 quote/list
容器；0.0.5 已修复 0.0.4 中深层列表行内数学裁切，含多位编号导致实际宽度
小于估算宽度的边界回归。适配仍可读的公式，不可读时明确拒绝。

借鉴 Overleaf 的错误定位和编译状态反馈，不引入其服务器和部署体系。PDF 预览可作为导出检查入口，不承担正文直接编辑，也不要求每次按键重新生成整篇 PDF。

## 资源预算

以下是发布目标和当前证据边界；具体测量、机器、候选包与未覆盖项记录在
`docs/PERFORMANCE.md`。目标机器仍为 16 GB 内存的普通笔记本，需要记录 CPU、
系统和 VS Code 版本并比较启用插件前后的增量。

| 项目 | 首轮目标 |
| --- | --- |
| 压缩 VSIX，含离线运行时及 PDF 字体 | 不超过 30 MiB，实测后优化资源 |
| 无 Markdown 打开 | 无渲染 worker、无全工作区扫描 |
| 普通 Markdown 打开或编辑 | 不初始化 PDF 编译运行时 |
| 插件激活同步工作 | p95 不超过 50 ms |
| 普通编辑的额外主线程开销 | p95 不超过 10 ms |
| 小型图表热更新 | 停止输入后 p95 不超过 200 ms |
| PDF 首次初始化 | 记录实际耗时；本地功能测试约 1–2 s，实机首次可能需数秒 |
| 关闭最后一个相关视图／结束导出 | 释放重型 worker 和文档资源 |

已调查的 Typst WASM gzip 后约 10.9 MB，字体还需另算。取消严格一致性省去自研编辑层和持续整篇重排，但不会自动缩小 WASM。依赖及默认字体随包提供，不使用首次强制下载转移体积成本。日常预览复用原生字体，导出字体独立选择，无需两边强制统一。

## 开发阶段

| 阶段 | 当前状态 | 剩余验收重点 |
| --- | --- | --- |
| A：原生增强与工程图 | Editor/Preview 适配、错误隔离、20 图 synthetic 热更新和主题像素已实现 | 原生 visual iframe 池、真实 Preview 刷新、UI 延迟和长时内存 |
| B：统一写作能力 | 列表、表格、脚注、TOC、格式化、快捷编辑和 Typst 源码转换已实现 | 物理按键/菜单组合、formatter cold-first-save、系统剪贴板/拖放、native visual/IME 边界 |
| C：PDF | 离线 worker、取消/超时/释放、正常数学、宽表、实际容器守卫和 115 页综合验收通过 | 原生导出 UI 与跨平台 |
| D：兼容与发布 | 0.0.7 六 profile；0.0.8 source host、包字节和 255 项回归通过 | 剩余真实 UI、长时资源、macOS/Linux、后续 VS Code stable |

阶段 A 本身就是可用的原生图表增强插件。完整验收包含 PDF，但不包含 Typst 用户语法。原生 Editor 不提供数学渲染前替换钩子，因此 Preview 与 PDF 仅使用标准 LaTeX 分隔符；原生 Editor 的公式显示由 VS Code 决定。

## 验收

文档保真：打开保存不改变未编辑内容；LF／CRLF、引用链接、嵌套列表、中文、emoji、转义管道、公式和代码块均覆盖。标准语法之外的内容保留源文，导出不支持时给出诊断。

原生可视编辑：中文输入、选区、撤销／重做、列表 Enter／Tab／Backspace、表格显示、图片粘贴与源码切换不受插件破坏。原生功能是否足够，以目标版本实际行为验收，不能仅根据接口存在作结论。

AI 轮流编辑：人修改保存→AI 写源码→Editor 与 Preview 更新；人未保存时外部写入→比较入口可用，双方内容可恢复。AI 读取 `.md` 可获得正文和图表源文；图表 SVG 导出可供支持图片输入的 agent 核对，不宣称所有 agent 都能读取可视界面。

渲染：同文档 20 张混合图的 browser protocol 与资源基线已覆盖；局部修改、
错误输入、缓存失效、主题 CSS、限制工作区和接口失效分别验证。原生 VS Code
visual iframe 生命周期、Preview 像素局部刷新和真实 UI 延迟仍需单独验收。
`typst` 围栏必须保持普通代码块。

PDF：检查正文、公式、表格和图表无缺失，中文可读，宽图与长表格不被静默裁掉，链接与图片有效，正文可选择复制。长公式、跨页表格、缺图及转换错误有明确处理；不比较预览与 PDF 的相同行宽、页数或几何位置。

兼容：VS Code 1.144 上已通过单扩展、All in One、markdownlint、Prettier、
MPE 和 all-four 六 profile，并完成 provider-ready 的真实保存对照。仍需处理
cold-first-save 可复现差异，验收真正 picker、物理按键/菜单和长时交互；不改
全局默认设置。

性能：115 页包后综合文档已通过；真正断网新机器安装仍未验。普通文件不初始化 PDF
运行时的边界、PDF 超时/取消/idle 释放和图表 synthetic 资源基线已有证据。
仍需记录真实 UI 下的日常预览、长时运行和导出内存/耗时。

## 实现组织与交付

当前实现是一个扩展项目，无外部服务。主要目录为 `src/extension/`、`src/document/`、`src/renderers/`、`src/integration/`、`src/export/`、`src/typst/`、`src/webview/`、`media/`、`assets/` 与 `test/`。不增加正文编辑器、分页编辑器、私有公式渲染层或页面命中模块。

新增主命令为表格格式化、安全修复、PDF 导出和图表 SVG 导出；打开 Editor／Preview 和切换源码复用原生入口。默认即可使用，纸张与字号等为可选设置，无账号和 API Key。

当前使用 `pnpm check`、`pnpm test`、`pnpm verify:editor-browser`、
`pnpm verify:visual`、`pnpm verify:themes` 与 `pnpm package`。0.0.23 的根
套件为 342 项（339 通过、3 项 Poppler 跳过），并已完成真实详情 PDF、
Chrome 主题计算色、范围格式化测试和包后运行时检查；真实 VS Code 1.147
安装宿主与物理 UI 仍待单独验收。浏览器脚本覆盖 Editor 跨 origin 资源、WaveDrom 主题像素和
Preview 主题计算色；它不等同原生 visual Editor 或 Preview 像素验收。

交付 VSIX、版本兼容说明、离线安装验证、依赖与字体授权清单。市场发布账号和凭据仅发布时需要，不是用户运行条件。插件停用后 Markdown 和图片正常可读；升级不迁移正文格式，缓存可重建。计划描述不代替运行证据，实际完成和未完成事项记录在 `docs/STATUS.md`；当前未发布到市场。
