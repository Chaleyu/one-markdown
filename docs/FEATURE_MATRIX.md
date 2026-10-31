# one-markdown 功能完成度

2026-10-31。目标是一款安装后能完成日常 Markdown 写作、查看和导出的 all-in-one 插件；图表与几个命令的集合不等于最终目标完成。

| 能力 | 当前状态 | 仍需完成 |
| --- | --- | --- |
| 标准 `.md` 与人／AI 轮流编辑 | 复用 TextDocument，无私有正文格式 | 未保存冲突、外部更新与两种编辑入口的完整实机回归 |
| Mermaid／WaveDrom | Editor/Preview 适配已实现，寄存器深浅主题已修复 | 长文档混合图、热更新与后续宿主版本回归 |
| 表格格式化 | 已实现，语义保真和幂等已测试；整篇 formatter 与专用表格 formatter 分开保留，避免隐式选择 Prettier | 与真实 Prettier 扩展的组合选择验收 |
| lint 与安全修复 | 已实现，配置读取与重复诊断处理有回归 | 更多真实项目配置及交互验收 |
| TOC／脚注 | TOC 已排除前置 YAML front matter；已有 TOC 过期时提供 CodeLens 提示，点击才更新；真实窗口中已确认 front matter 保留、`Two` 被加入且保存不自动改写；脚注生成与 Preview 已实现 | 可视 Editor 的脚注呈现受宿主限制；All in One 共存下的 TOC UI 仍待组合验收 |
| 源码列表补全 | 已实现 Enter 续项、空项结束、task 新项重置、Tab／Shift+Tab、有序续号与重编号；代码上下文、visual tab、All in One 共存走 service 回归 | 真实 VS Code 中 bullet/task/ordered/Tab/Shift+Tab 已通过；代码 fence 的完整键盘序列与 All in One 共存仍待父代理 trusted host 验收 |
| 图片插入 | VS Code 1.144 内置 source Editor 提供文件/图片 paste 与 drop；one-markdown 另有显式文件选择命令，复制到相对 `assets`、处理中文路径、同名增量与撤销保留资源。已修复取消后 broken-link、大量 stat、异步目标变化与 visual 无游标问题；host 证据显示 cancel 只保留已复制资源且不改正文 | 系统剪贴板图片、真实拖放相对路径及最终新包内命令仍需重验；不能宣称已完整通过 |
| 常用 Markdown 编辑操作 | 已集成 Ampere 的 source-only core：bold、italic、strikethrough、inline code、code block、heading up/down、link、task；多选原子编辑，literal/frontmatter/inline HTML 保守拒绝 | 6 个默认键位和 9 个命令需真实 trusted host 验收；CodeSpan/CodeBlock/Link 仅命令面板，不预设冲突键 |
| 整篇格式化 | Prettier 3.9.10 core、lazy document provider、显式 Format Document、取消/version guard 已实现；用户选择 one-markdown 后 format-on-save 已在真实 host 通过 | 未注册 range formatter；与真实 Prettier 扩展的选择竞争仍应组合验收。58,407 字节文档 host 格式化为 569 ms |
| 链接与锚点工作流 | VS Code 1.144 内置 package 声明 source completion、find references、rename、workspace 图片命令及链接校验；one-markdown 通过 `configurationDefaults` 默认开启 `markdown.validate.enabled`，不写用户设置，用户显式 `false` 优先 | 正在/仍需做实机断链诊断与显式 `false` 回归；文件 move 更新保持默认 `never`，仅评估提示而非静默改写；不另写重复 link parser |
| 目录维护 | 手动创建／更新；标题变化后的过期 CodeLens 已实现；front matter 不再误收 | 真实 CodeLens 截图和 Click 更新验收；标题编号作为后续增强，不默认保存改写 |
| 表格编辑 | 已接入 source-only core：插入／删除正文行、插入／删除列、左中右对齐；基于 Markdown token/源码映射、单次 undo、version/selection guard，排除 literal/frontmatter 假表；9 个 `mde.table.*` 命令进入编辑器和命令面板 | 当前实测为 core/service/host API，真实 trusted source UI 与右键子菜单仍待父代理独立验收；native visual 宿主表格控件不被替换 |
| 脚注维护与导航 | 已集成 source-only definition/reference/rename providers 和显式 check 命令；支持引用到定义、定义反查全部引用、唯一定义跨引用原子重命名、missing/duplicate 显式提示，CRLF/多段 body/literal/frontmatter 保真；不创建后台诊断集合 | F12/Shift+F12/F2 的 provider 服务与真实 host 已由脚注实现方验收；最终 0.0.2 包内组合仍需父代理独立验收。VS Code 1.144 内置 Validation 对有效脚注误报的问题继续记录，普通 reference 校验保持开启 |
| Front matter 兼容 | 目录和 TOC 过期判断排除首个闭合 YAML front matter 块；PDF 解析前复用共享边界清空元数据，6 项根回归与真实 PDF 文本/像素对照已通过；本机 Preview 默认以 metadata 表显示，不进入 PDF 正文 | 任意 YAML 语义、Preview 与 PDF 完全等形及宏配置一致性未实现；宏兼容只完成可行性调查 |
| 预览联动 | 主要复用原生 Preview | 核对同步滚动、点击定位、图片／图表热更新、主题切换和长文档交互；未测不算通过 |
| Typst 输入转 LaTeX | 源码模式、粘贴和选区已实现 | 原生可视 Editor 选择与 IME 状态没有可靠公共接口；不得把源码成功算作两入口完成 |
| PDF | 离线 worker、取消、超时、释放、有效公式与错式拒绝已实现并包后验证 | 最终新功能包实机命令回归、不同平台验证 |
| 图标工具栏 | 0.4.4 已实现，深浅主题截图已核对 | 实际悬浮与窄窗口未实测 |
| 兼容与资源 | 有隔离 harness、部分真实组合与性能证据 | 对齐最新候选版本，补物理按键／像素交互及跨平台实测 |

## 下一阶段优先级

1. 验证与真实 Prettier 扩展共存时的 formatter picker/default selector，不写全局设置。
2. 验证图片粘贴和拖放的真实相对路径，再根据缺口实现资源目录、冲突和撤销策略。
3. 在 trusted source host 完成 6 个默认快捷编辑键、9 个命令、All in One 共存与 literal 边界回归。
4. 在 trusted source/visual host 完成列表键位、TOC CodeLens、图片与格式化组合回归。
3. 两种编辑入口的体验整合、AI 外部编辑回归与完整验收。

补充核对：链接／锚点、目录维护、front matter 和预览联动均纳入缺口台账。HTML 导出、复制富文本、更多主题模板可作为后续增强，不把它们混同为最初已承诺功能，也不以新增可选项拖延核心写作交付。

原 front matter 复现已修复：`---\ntitle: Demo\n---\n\n# Real heading\n` 现在只收集 `Real heading`，不会把 `title: Demo` 当二级标题。共享边界接口是 `findFrontMatterRange()`：只识别首个闭合的 `---` 块并返回行/偏移范围，不解析 YAML 值。

VS Code 1.144 内置 source Editor 实测缺口：输入 `- one` 后 Enter 原本得到无 marker 的下一行；输入 `1. first` 后 Enter 原本得到无序号下一行。新增 source list host 已在隔离真实窗口中观察到：

- bullet：`- item\n- done`
- task：`- [x] done\n- [ ] next`
- ordered：`1. first\n2. second\n3. third`
- Tab：`- parent\n  - child`
- Shift+Tab：`- parent\n- child`

证据：`.acceptance/ui-writing-050/list-key-results.json`。代码 fence 完整键盘序列因该窗口后续失焦未计为通过；代码上下文由 core/service 测试覆盖，仍应补真实 trusted host。

TOC CodeLens 在隔离窗口 `ui-toc-final-050`（id `71496`）中实际显示。点击前文件包含 front matter 和缺少 `Two` 的旧目录；点击后 CodeLens 消失，保存结果为：

- front matter 原样保留；
- `# One` 与 `## Two` 都进入目录；
- 只发生显式点击触发的一次文档编辑；
- 没有保存时自动改写。

截图证据：

- `.acceptance/ui-toc-final-050/toc-outdated-codelens.png`
- `.acceptance/ui-toc-final-050/toc-updated.png`

集成方负责列表与宿主集成、根包／构建；格式化模块负责纯整篇格式化核心与兼容 harness。父代理独立验收，两个实现写集不得冲突。原生能力只有实测足够才计为满足，未测试不能算完成。此表中的新工作未实现，不因已存在候选 VSIX 而标记完成。
