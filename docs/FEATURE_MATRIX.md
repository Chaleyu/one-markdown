# one-markdown 功能完成度

Updated: 2026-12-13 (Asia/Shanghai)

0.7.4 寄存器地址映射、地址冲突检查、已知复位掩码和 C、SystemVerilog、Rust 输出。

0.7.3 支持 VCD 标量采样、成组移位、飞秒时间轴和分区波形图。

0.7.2 表格新增宽度设置、自适应列宽、选区统计及批量行列增删，支持撤销。

0.7.1 修复筛选错位、枚举越界、全书编号误报、重复公式定位和单位检查定位。

0.7.0 统一书稿与设置入口、可见行多列排序、限制搜索缓存，完成第七版集成。

0.6.10 表格虚拟滚动与增量脏单元格跟踪，网格上限 5 万单元格，索引上限 5000 文件，保留字节限制。

0.6.9 文档与书稿检查整合术语、单位、重复锚点、跨章引用和连续题注检查。

0.6.8 侧栏章节树支持确认后拖动排序，新增跨章图表及公式连续编号与差异预览。

0.6.7 可选 PNG 压缩粘贴、居中裁剪及大小对比，支持预览并合并重复图片引用，保留原文件。

0.6.6 PDF 支持搜索高亮、每页计数、混合尺寸动态布局及编译器字体告警。

0.6.5 识别光标下的公式、复用 Markdown 数学宏、支持自定义矩阵尺寸和独立公式换行。

0.6.4 补齐 8 至 64 位寄存器保留位、编辑枚举，生成 C 头文件或 SystemVerilog 常量。

0.6.3 支持 Shift 拖动二值边沿、配置时钟高电平与相位，提供 SPI、I2C、UART、AXI、APB 示例。

0.6.2 网格增加多列组合筛选、冻结表头和首列、方向键与 Tab 导航、单格增量撤销。

0.6.1 修复筛选粘贴、工具栏撤销、重复网格草稿、公式空白和寄存器总位宽。

0.6.0 操作菜单整合书稿、图片、公式和波形工具，可离线导出 Typst 源码与资源，无需编译器。

0.5.10 波形网格按 24 行和 64 周期分区，大模型跳过整图实时渲染，索引扩至 1000 文件并保留字节上限。

0.5.9 书稿工具可保存章节顺序、插入全书编号目录与跨章引用，并逐章检查和跳转。

0.5.8 批量缩放静态图并转换格式，合并相同输出，不覆盖原图。

0.5.7 新增离线公式编辑器，支持选区编辑、行内或独立公式、符号和矩阵模板。

0.5.6 寄存器支持访问属性和复位值校验，可在新文档中双向转换位域表。

0.5.5 添加时钟和总线生成器，跨信号测量按周期和相位换算，支持时间单位。

0.5.4 表格支持筛选、拖动填充、复制矩形区域、单格增量同步和可选加密草稿恢复。

0.5.3 PDF 增加按页查找、连续滚动、刷新后保留页码与缩放，支持可选保存刷新。

0.5.2 支持检测编译器版本、指定后端、探测失败自动回退和选择 PDF 字体族。

0.5.1 修正跨行代码定位、草稿恢复、波形首周期、失效图表 ID 和混排单位。

0.5.0 操作面板整合常用入口与工作区最近操作。PDF 预览及导出需要受信任的工作区和 Tinymist 或 Typst CLI。

0.4.10 按唯一标题在源码与 PDF 书签间双向定位，支持无页眉页脚封面及重新起算页码。

0.4.9 统一编号图表和公式，交叉引用支持公式，文档检查报告可跳转至问题行。

0.4.8 混排段落中检查可定位的正文和物理单位，保留链接、行内代码及数学，支持多选批量修复。

0.4.7 图片管理显示体积、支持复核后批量移入回收站，整理图片可指定目标目录并保留原图。

0.4.6 表格网格新增按列排序、填充序号、转置、选区批量替换。

0.4.5 波形编辑器新增时间起点、双游标周期差、信号查找和 AXI 写模板。

0.4.4 波形框选模式下单击和 Shift 点击确定范围，支持跨行复制粘贴和周期增删，保护节点标注。

0.4.3 索引按文件身份及纳秒时间复用磁盘内容，优先读取编辑缓冲区并取消过期刷新。

0.4.2 表格支持独立撤销、重做、同一会话草稿恢复。图片改名失败时检查快照再恢复链接。

0.4.1 修复孤立题注、波形注释错位和文档自身链接。PDF 改用外部编译器。

0.4.0 集成验证中文快速修复和撤销、网格与波形编辑、PDF 离线渲染、工作区导航及安装包资源。

0.3.10 跨文件更名支持逐文件只读差异预览，工作区排版方案保存切换，改进无障碍标签和构建资源预算。

0.3.9 在内存中离线预览 PDF，支持图表目录、分章图表编号与显式分页。

0.3.8 中文写作检查默认关闭，支持混排、标点、单位和术语提示及单项快速修复。

0.3.7 网格编辑表格，支持矩形选区、TSV 粘贴、行列拖动和一次性写回。

0.3.6 信号分组与解除分组、边沿列表、总线值编辑。可在工作区保存及删除自定义 WaveDrom 模板。

0.3.5 波形时间轴支持拖动填充、缩放、翻页和面板内撤销重做。

0.3.4 资源管理器显示工作区图片引用和小型位图缩略图，支持确认后更名并同步已索引 Markdown 链接。

0.3.3 资源管理器新增 One Markdown 视图，列出文档、标题、反向链接和未完成任务，展开时自动刷新。

0.3.2 工作区解析转入后台，按内容复用标题、链接和任务索引，限制缓存占用。

0.3.1 信号行移动时携带前置注释，歧义修改转入确认。修正多空行导致的重复图题，跳过未闭合图表。

0.3.0 整合工作区、写作、表格、图片、图表及导出功能。验收命令注册、后台任务复用、中文操作面板和离线浏览器交互。

0.2.10 源码右键菜单新增统一操作面板，支持分类搜索、置顶常用命令、设置分组入口和更多中文错误提示。

0.2.9 PDF 支持封面副标题、章节编号、文字水印和页眉页脚变量。多文件导出可确认使用工作区配置中的章节顺序。

0.2.8 章节编号导航、插入章节和图表引用、图表自动编号与引用刷新、自定义术语检查。

0.2.7 按需索引本地工作区标题与反向链接。跨文件标题改名先列出受影响文件，确认后一次提交工作区编辑。

0.2.6 编辑单元格、批量填充当前列空白单元格、多列混合升降序，单步撤销。

0.2.5 点击波形格切换电平，拖动相邻寄存器位域边界保持总宽度，显示偏移并检查位宽溢出。

0.2.4 波形标量编辑保留 JSON5 注释，结构性改写需确认。支持分组信号、总线数据、节点和 AHB、CAN、DDR 时序示意模板。

0.2.3 图片操作面板、文档名与日期前缀、可选 PNG 无损压缩，仅处理整理时生成的副本。

0.2.2 复用短时后台线程，按源码缓存最近一次章节索引。大文档章节查询与重命名规划可取消。

0.2.1 图片写入前检查冲突，失败时仅清理未变动的新副本。状态栏保留上次结果，大文档手动统计转入后台。

0.2.0 整合章节、表格、图片、公式、波形和导出功能。增加安装包宿主回归、离线 HTML 主题切换和运行时文件检查。

0.1.22 大文档检查支持后台执行和取消。状态栏复用解析结果，单个复选框变动增量更新，结构变化重新解析。

0.1.21 可选写作状态栏显示汉字、词数、阅读时间及任务进度，点击查看选区统计。默认关闭，超过 512 Ki 字符暂停自动统计。

0.1.20 PDF 支持报告、紧凑预设、封面、目录、一级标题分页和工作区章节顺序记忆。HTML 支持离线明暗切换。

0.1.19 WaveDrom 可视化表单、波形预览、寄存器字段、周期相位、语法定位及 UART、SPI 模板。写回 JSON 会移除注释。

0.1.18 公式导航和编号检查，定位未编号、重复、失效和过期引用。通过独立公式编号命令手动刷新。

0.1.17 图片按前缀批量命名，同格式相同内容合并引用，确认前检查总大小和目标路径。保留原件。

0.1.16 表格转置、序号列、数值统计和 CSV/TSV 文件导入导出。转置重置对齐，导出须选择新文件。

0.1.15 选择当前章节、查找引用、重命名纯文本标题并同步文内锚点。目录显示文字需刷新。

0.1.14 修复跨行代码与链接标题后的定位，排除公式中的图片、脚注误报，检查重复锚点，加速脚注索引。

0.1.5 至 0.1.13 新增 15 条中英文源码命令。打开 Markdown 源文件，通过命令面板搜索 One Markdown。

| 版本 | 功能 | 范围 |
| --- | --- | --- |
| 0.1.5 | 查看写作统计 | 全文或主选区。选区作为独立 Markdown 片段解析，阅读时间为估算值。 |
| 0.1.6 | 跳转到任务、从列表切换任务状态 | 当前文档的任务列表，支持搜索。 |
| 0.1.7 | 插入标题链接、复制标题链接 | 文内锚点和单行选区，遵循目录的重名编号。 |
| 0.1.8 | 上移、下移当前章节 | 同级相邻章节，包含子章节。完成后可手动刷新目录。 |
| 0.1.9 | 按当前列升序、降序排列 | 在可编辑 GFM 表格的单元格内使用，保留表头，空值置后。 |
| 0.1.10 | 导出前检查 | 检查当前源码的标题层级、Markdown 图片空替代文本、未完成任务、生成目录和脚注。不会访问网络或阻止导出。 |
| 0.1.11 | 跳转到下一个未完成任务、完成选中的任务、重新打开选中的任务 | 到达末尾后回到第一个未完成任务。批量修改按选中的行生效，忽略空光标及只选到行首的末行，支持一次撤销。 |
| 0.1.12 | 跳转到下一处待检查行 | 按行循环跳转，导出前检查文内链接。识别标题、公式、HTML id 和具名锚点，跨文件链接使用本地链接检查命令。 |
| 0.1.13 | 修复失效的文内链接 | 在源码编辑器选择新目标，确认后仅更新链接地址。共享定义显示受影响的链接数。图片和普通链接共用定义时需手动修改。 |

0.1.4 的命令、设置、WaveDrom 模板及常用提示支持简体中文和英文。GitHub Actions 覆盖 Windows、macOS 和 Linux，另在 Linux 校验 VSIX 及语言资源。

0.1.3 修正同段重复图片遗漏，批量定位图片和公式引用。图片审查覆盖 Markdown
中的 HTML 图片和 YAML 元数据。WaveDrom 补全按文档版本缓存，合并 PDF
支持选中章节之间的相对路径、标题和公式跳转。

[0.1.0 验收记录](acceptance/release-0.1.0.md)包含 Linux 断网宿主、macOS 激活与撤销测试边界。

0.1.0 完成本地版本，PDF 本地图片按真实路径限制在文档或工作区范围，PDF 与 HTML 导出拒绝覆盖硬链接或符号链接。

0.0.43 增加多文件排序合并 PDF，按章解析脚注、图片和公式，减少 worker 回传开销。

0.0.42 支持 CSV、Excel TSV 与 GFM 表格互转，公式编号、交叉引用和导出链接。

0.0.41 增加七种 WaveDrom 模板，源码空行可直接插入，围栏内可触发属性补全。

0.0.40 增加独立 HTML 离线导出，包含图片、公式、图表、语法高亮、目录和可折叠章节。

0.0.39 增加本地链接与标题检查、行内地址修复、图片整理与重复及疑似未引用资源检查。

0.0.38 修复（2026-12-12）：源码“格式化选区”保留含空行的 `$$` 公式块，
整体跳过含块级公式或 HTML 块的列表和引用。macOS arm64 上 348 项根测试
全部通过。隔离安装 VSIX 后，VS Code 1.150.0 宿主命令验证同一选区内公式
保持原样、相邻表格正常格式化。此项未覆盖原生可视编辑器。

当前版本为 `one-markdown 0.7.4`（2026-12-02 重置；下列 0.0.36 及更早编号为重置前证据），目标 VS Code 1.147（`engines.vscode:
^1.147.0`；类型定义保守使用 `@types/vscode` 1.146.0）。0.0.38 通过 349 项测试和 1.150 安装宿主套件。以下为重置前历史记录。macOS arm64
开发机上 346 项根测试为 343 通过、3 项因缺少 Poppler 显式跳过；类型检查、
30 项 VSIX、Chrome 主题计算样式、`<details>`/页码真实 PDF、范围格式化测试、
安装宿主 1.147 套件和断网打包运行时检查通过。这些结果不等同于全部功能、
原生 UI 或物理 VS Code UI 完成。

0.0.36 增加 Preview 代码复制按钮；0.0.35 支持 PDF 页眉/页脚垂直偏移；0.0.34 支持主题文件夹文件监听；0.0.33 支持 TOC 标题；0.0.32 支持主题文件夹重新加载；0.0.31 支持 PDF 页眉/页脚多行；0.0.30 增加主题文件夹导入/合并；0.0.29 支持自定义主题文件中的多主题集合；0.0.28 增加 PDF 页码样式；0.0.27 增加 PDF 页眉/页脚对齐与字号；0.0.26 增加 PDF language/region；0.0.25 增加 PDF outline 深度配置；0.0.24 增加 PDF keywords 元数据。

0.0.23 支持 PDF title/author 元数据，并验证 Typst 标题 outline。

0.0.22 支持单文件自定义主题导入/导出，完整明暗 Palette 校验，文件只读不执行。

0.0.21 支持可选 PDF 页眉/页脚文本，页脚可组合页码。

0.0.20 支持命名主题的明暗 Palette 颜色覆盖，Preview/PDF 共用；非法/未知颜色忽略。

0.0.19 增加 TOC 深度与层级编号设置；命令与 stale CodeLens 使用同一选项。

0.0.18 修复安装宿主 1.147 暴露的列表上下文 `lineAt` 过期行错误；isolated
宿主套件通过 26 个命令、快速编辑、源码列表、表格和脚注检查。受控 dirty-buffer
首次保存 probe 也通过；clean save 不触发格式化是正常 no-op，历史间歇性
first-save 缺口仍需其他宿主/共存场景复现，未加入推测性保存 hook。

0.0.17 支持 `<details>` 摘要的安全内联 HTML 子集（strong/b、em/i、code、
br、无属性 span），表格使用主题表头和隔行底色，并增加可选的
`mde.export.pageNumbers` 页码设置。

0.0.16 增加 Markdown 范围格式化：只处理选择完全覆盖的顶层 block，半截选择
不变，raw HTML/math 跳过，保留 CRLF/LF 和 EOF 换行；每个 block 独立使用
离线 Prettier core，并保留取消与文档版本守卫。`dist` 打包策略改为只保留
当前 VSIX 和 checksum。

0.0.15 支持 PDF 中的 `<details>`/`<summary>`：内容始终展开，摘要使用主题
强调色，正文放在带边框的 surface 区块内；支持 Markdown 正文、紧凑 HTML、
嵌套、表格、列表和摘要内 Markdown。未闭合/格式错误以
`unsupported-details` 拒绝，其他 raw HTML 仍不支持。`<details>` 真实 PDF
和包后 worker 已检查。

0.0.14 增加共享 Palette 主题：`auto`/`drake`/`vue`/`claude`/`gitbook`，
每个命名主题有明暗变体，Preview 与 PDF 共用；命令可切换并写入工作区或用户
设置。Chrome 已逐页验证 10 组计算颜色，实际深色 PDF 已渲染查看。详见
[主题验收](acceptance/theme-review.md)。

0.0.13 让 PDF 导出读取内置 `markdown.math.macros`，支持参数宏、边界校验和
循环拒绝；坏设置以 `invalid-math-macros` 在编译前失败。详见
[数学宏验收](acceptance/math-macros-review.md)。图片插入改为按文档路径风格
选择 win32/POSIX 规则，属于开发和测试宿主修正，不是跨平台 UI 通过。

0.0.12 修复 PDF 重叠导出对话框和写入前取消失效，旧/新包命令探针已验证。
这不是物理 Cancel 点击通过；详见 [0.0.12 交付报告](acceptance/release-0.0.12.md)。

0.0.11 的六项确认缺陷已修复：目录误改 literal、锚点碰撞、无标题后残留目录、文末
脚注位置、拒绝操作无提示、Preview 命令无法明确选择目标。文档选择器与提示
通知已有 API 层回归，物理选择/像素尚未验收。详见
[0.0.11 交付报告](acceptance/release-0.0.11.md)。下表保留各历史实测版本与未验边界。

| 能力 | 当前已验证 | 仍未完成或不可宣称 |
| --- | --- | --- |
| 标准 `.md` 与人／AI 轮流编辑 | 干净文档随外部写入刷新；dirty 人类内存与 AI 磁盘内容同时保留、无静默保存覆盖；两方独立快照可比较 | 比较界面、Preview/visual 外部更新像素与滚动，以及真实交互没有完整验收 |
| Mermaid／WaveDrom | 原生编辑器使用内置 Mermaid 和插件 WaveDrom。支持 `insertActions` 的构建可从空行 + 菜单插入波形模板（1.150 尚无该入口）。Preview 和独立 SVG 导出保留两种渲染器，PDF 仅渲染 WaveDrom，Mermaid 保留源码 | 原生 VS Code visual iframe 池、可见视图内存、原生 Preview 局部刷新和真实 UI 延迟未验 |
| 表格格式化 | 语义保真、幂等、CRLF、转义管道及代码上下文回归通过 | 专用命令的真实 UI 点击和各主题视觉没有完整回归 |
| 源码列表编辑 | Enter、空项结束、task 重置、Tab/Shift+Tab、有序续号通过；真实 source UI 已验证 bullet/task/ordered/Tab/Shift+Tab | fenced-code 完整物理键盘序列、All in One 共存下的物理按键仍待测 |
| 任务列表渲染 | 0.0.9 共享解析、261 根测试、实际包 public API 与 PDF 通过；父独立五页 PDF 验证 96 项跨页完整、公式脚注与 literal 保真；物理 Dark/Light 2026 Preview 显示空/勾选/大写/嵌套项 | checkbox 为静态显示，不替换原生 visual 控件；任意主题和 live theme event 未全验 |
| 表格编辑 | 9 个 source-only 命令及守卫/缓存通过；0.0.8 修复光标跳列；0.0.9 物理菜单连续第二列居中→右对齐及双次 undo 通过；0.0.36 renderer 在原生 Markdown Editor 点击 `| 1 |` 单元格、输入 `9` 并保存，文件变为 `| 19 |` | 其他物理行列操作待补；首次从表外直接右键受宿主快照时序限制，可先单击表格；native visual 控件不被替换；OS 级物理输入未验 |
| 脚注维护与导航 | source-only definition/reference/rename、literal 保真和 host providers 通过；0.0.7 源码物理 F12/Shift+F12/F2 与 undo、Preview 跳转及 PDF 脚注通过 | 原生可视 Editor 正文脚注渲染按用户 2026-11-02 决定不做，不作为交付门禁，也不为此自研正文编辑器；0.0.10 已由内置 MD052 替代原生 reference-only 检查，合法脚注无误报、缺失脚注/普通引用及原生文件/锚点检查通过；多引用面板仍未验 |
| 常用 Markdown 编辑 | bold/italic/strikethrough/code/heading/link/task、多选原子编辑和 literal 保护通过；0.0.7 物理 bold/italic/删除线及 undo、heading 升降级与 task 快捷键通过 | code/link 物理入口及与 All in One 的键盘组合未验；部分操作只有 Command Palette |
| 范围格式化 | 0.0.16 注册 Markdown range provider；仅格式化选择完全覆盖的顶层 block（段落、列表、表格、引用、围栏/缩进代码、分隔线）；半截 block 不变；raw HTML/math 跳过；CRLF/LF 与 EOF 换行保留；取消/版本守卫通过；1.147 host `executeFormatRangeProvider` 验证表格 8 个 edits、标题/尾文不变 | 1.147 renderer Format Document 已验；installed-host `editor.action.formatSelection` 以真实 TextEditor selection 格式化表格通过；renderer 双组焦点/物理选择、Prettier 共存和大型文档性能未验 |
| 整篇格式化 | 离线 Prettier core、document provider、显式命令、取消/version guard 通过；0.0.7 预配置 profile 首次物理 Ctrl+S 成功；0.0.9 真实 picker 选择 one-markdown 后表格格式化及单次 undo 通过；0.0.18 isolated 1.147 dirty-buffer 首次打开+保存、显式格式化和保存命令均通过 | picker 实见 Prettier/one-markdown 两项；All in One 因 Restricted Mode 禁用，共存仍未验；0.0.5 首保存即使 Markdown 语言配置正确仍可漏格式化，预热样本也有后续失败；历史间歇性缺口未被本次受控 probe 复现，不作已修复宣称 |
| 链接与锚点 | 固定包 public host 验证同文件名/跨文件 anchor definition、completion、references 和 heading rename 跨文件更新 | 普通相对文件 definition、resolved document-link target 和断链诊断基线未由公共 API 暴露；真实点击与 completion UI 未验 |
| TOC 与 front matter | 闭合前置 YAML front matter 从目录和 PDF 正文排除；0.0.19 支持 `toc.maxDepth`（1-6）和 `toc.numbered` 层级编号；0.0.33 支持 `toc.title`，命令/CodeLens 共用选项，选项变化会标记过期；1.147 host API 找到并执行 stale CodeLens；正文、CRLF、BOM 和中文回归通过 | All in One 共存未验；1.147 renderer 点击 CodeLens 已验；任意 YAML 语义不是产品目标；编号样式/位置未配置 |
| 图片插入 | 相对 assets、中文路径、同名增量、取消安全和资源保留已实现；0.0.23/0.0.24 原生 Markdown Editor 1.147 host 验证 picker 复制/同名递增/选择变化无写入/显式 source range/undo+redo 断言，原生 cursor 按预期不可用；Explorer 文件剪贴板路径此前通过 | undo 需要源码编辑器聚焦；位图剪贴板、visual 粘贴和真实拖放仍未验 |
| 预览联动 | 原生 Preview 协议/资源及外部文件 `TextDocument` 刷新通过；0.0.7 实际 Preview 看见 AI 更新 Mermaid 节点、深色 WaveDrom 可读、缩放/重置、脚注往返跳转与数学通过；0.0.36 renderer 在真实 Preview 用命令选择 Vue，主题/链接色实时更新，Copy 点击后 label=Copied 且剪贴板为 `const value = 1;\n`；Chrome 14 页通过 | 源码同步滚动、点击定位、visual 外部更新和长文档交互未验；OS 级物理焦点/键鼠未验 |
| Typst 输入转 LaTeX | 0.0.7 修复空 metadata 事件打断输入；父真实源码宿主验证默认 off、首次显式转换、自动闭合转换和单次 undo；literal 与版本/选区守卫保留 | 原生 visual Editor 没有可靠的 cursor/selection/IME/completion 公共接口，因此 visual 自动转换与命令入口不宣称支持 |
| PDF 正文与表格 | 0.0.5 真实 worker 115 页综合文档 34 项检查通过；完整中文段落、图片、列表、96 脚注、180 行长表与重复表头保真；旧宽表回归保留 | 宽富文本或不可渲染 emoji 会明确拒绝；任意 GFM/HTML/LaTeX 不保证支持 |
| `<details>` 折叠区块 | 0.0.17 PDF 展开导出、摘要安全 HTML 子集、紧凑/嵌套/Markdown 摘要、表格和真实 PDF 通过；主题表头/隔行底色；损坏结构有专属错误；包后 worker 文本提取包含隐藏正文；0.0.36 renderer 在原生 1.147 编辑器展开/折叠 `.md-details-toggle` 并验证正文可见性 | PDF 无折叠状态；`<summary>` 必须在正文前，其他 HTML/摘要内嵌套 code HTML 仍不支持；OS 级物理键鼠未验 |
| 主题与配色 | 0.0.22 `auto` 保留原生 VS Code Preview；0.0.36 renderer 在真实 Preview 通过命令 palette 从 Drake 切换到 Vue 并实时生效；4 个命名主题的明暗变体同时驱动 Preview 与 PDF；`themeOverrides` 支持按明暗覆盖已知 Palette 颜色；自定义主题文件支持单主题或 `themes` 集合，Import 选择并记录 `customThemeName`，Import Folder 合并目录内 JSON，Reload Folder 重新扫描，Import/Reload 后监听 `.json` 变更，完整 Palette 校验、只读数据、路径/mtime/name 缓存；Chrome 检查 4 内置+auto+custom+override 共 14 页计算色，Drake 深色真实 PDF 已视觉检查 | 主题是配色层，不是 Typora CSS/排版完整移植；1.147 renderer 已验证实时主题切换/命令选择/Preview 计算色与 Copy；OS 级物理像素/键鼠未验；原生 visual Editor 正文仍由 VS Code 控制；集合不含字体/布局 |
| PDF 输出选项 | 0.0.28 主题表头/隔行底色、页码/页眉/页脚、header/footer 对齐与 6-12pt 字号、页码样式、title/author/keywords/language 元数据和标题 outline/outlineDepth 通过真实 PDF 检查；默认全关，不改变既有输出 | outline 标签/展开状态不可配置；不支持 XMP |
| PDF 数学 | 0.0.5 实际容器守卫与多位列表回归通过；父检查 M01–M10、深层可读公式和不可读拒绝；0.0.7 实际工具栏导出的一页公式/图表 PDF 已视觉检查 | 任意 LaTeX 家族不保证，跨平台 UI 仍待验收 |
| `markdown.math.macros` | 0.0.13 无参数/参数宏、真实 MathJax + Typst PDF、host→真实 worker 传递和包后运行时通过；坏名称、非字符串、超长、非法 `#`、重复和循环在编译前拒绝；实际 PDF 页面已在本机渲染查看 `ℝ` | 只覆盖 MathJax 可表达的展开子集；KaTeX 独有语法会明确失败；未与原生 Preview 做像素级等价验收，也未安装到实际 VS Code 验证设置读取 |
| PDF 生命周期 | 公开 Node Host API 实测 cancel、timeout、fresh-worker retry、30 s idle release；错误保留 code/line；0.0.7 实际工具栏导出和 progress 已见 | 导出先于 Cancel 点击结束，不算取消通过；timeout、idle 后重载的物理 UI 未验 |
| 图标工具栏 | 九个 Codicon ID 本机有效；真实 VS Code Dark/Light 默认宽度截图通过，五图标顺序正确 | hover tooltip、窄窗口和全部命令图标 UI 未验 |
| 兼容与资源 | 0.0.9 六 profile empty、task public host/PDF 与已列物理 UI 通过；0.0.36 release audit（单包/校验和/STATUS/README）通过；0.0.36 的 30 项 VSIX、21,879,783 字节、包后宏/详情导出、Chrome 主题、范围格式化测试和 isolated VS Code 1.147 宿主套件通过；`verify-writing-host` 已支持 macOS/Windows，0.0.36 activation probe 三 fresh profiles 通过（cold-eligible 11.9-14.1 ms）；VSIX 20.86 MiB；引擎按需加载；`dist` 只保留当前 VSIX | 0.0.36 根测试/Chrome/宿主套件在 macOS 运行，原生 1.147 表格单元格编辑/详情折叠/Preview 主题与 Copy/TOC CodeLens/Format Document 已用 CDP renderer 输入验证；Format Selection 物理选择、OS 级键鼠和跨平台 UI 未验；`@types/vscode` 1.146 是最新已发布类型；矩阵不含 cold-first-save；长期资源和其他平台未验 |

## 当前优先级

1. 0.0.9 物理表格连续对齐/undo、双主题 task Preview 和图片 picker 已验。继续剩余 UI；原生 visual 正文脚注渲染已按用户决定排除，不再推进。
2. 隔离 formatter cold-first-save 的 activation/save-participant 竞态。
3. 115 页 packaged-host 验收已完成；继续区分真实 UI 的资源与交互测量。
4. 使用新的可恢复真实 UI 会话补物理按键、菜单、Palette、formatter picker、
   PDF progress、剪贴板/拖放、hover 和窄窗口。
5. 补 Preview/visual 像素刷新、滚动与链接交互，以及人／AI 文件交接后的双入口
   表现。
6. 跨平台和全新离线机器安装按用户决定暂缓；当前交付 Windows 实机测试包。

公共 API 限制不等同于产品已支持：visual math hook、文件 `DataTransfer` 注入、
其他扩展 diagnostic 过滤和实验性 code-block editor API 均在相应验收报告中
明确记录。固定 0.0.7 已通过 253 项、source host、普通 PDF、六 profile empty；
115 页检查来自 0.0.5，相关 PDF runtime 字节未变。保存路径的不稳定结果不以标准矩阵覆盖。
