# one-markdown 功能完成度

Updated: 2026-11-01 (Asia/Shanghai)

当前候选为 Windows x64、VS Code 1.144 上的 `one-markdown 0.0.8`。下表区分
已提交的实现、自动化/扩展宿主验收、真实 UI 交互和公共 API 边界；未执行项不
因命令存在或单元测试通过而记为完成。

| 能力 | 当前已验证 | 仍未完成或不可宣称 |
| --- | --- | --- |
| 标准 `.md` 与人／AI 轮流编辑 | 干净文档随外部写入刷新；dirty 人类内存与 AI 磁盘内容同时保留、无静默保存覆盖；两方独立快照可比较 | 比较界面、Preview/visual 外部更新像素与滚动，以及真实交互没有完整验收 |
| Mermaid／WaveDrom | Editor/Preview 适配、20 图 synthetic 热更新、资源基线和主题像素测试通过；0.0.4 的相关静态资源与已测试包逐字节一致 | 原生 VS Code visual iframe 池、可见视图内存、原生 Preview 局部刷新和真实 UI 延迟未验 |
| 表格格式化 | 语义保真、幂等、CRLF、转义管道及代码上下文回归通过 | 专用命令的真实 UI 点击和各主题视觉没有完整回归 |
| 源码列表编辑 | Enter、空项结束、task 重置、Tab/Shift+Tab、有序续号通过；真实 source UI 已验证 bullet/task/ordered/Tab/Shift+Tab | fenced-code 完整物理键盘序列、All in One 共存下的物理按键仍待测 |
| 表格编辑 | 9 个 source-only 命令及守卫/缓存通过；0.0.7 实际右键居中/undo；0.0.8 修复光标跳列，真实包后宿主连续第二列居中→右对齐及双次 undo 通过 | 0.0.8 物理菜单复验待做；首次从表外直接右键受宿主菜单快照时序限制，可先单击表格；native visual 控件不被替换 |
| 脚注维护与导航 | source-only definition/reference/rename、单次 undo、literal 保真和 host providers 通过；0.0.7 物理 F12、Shift+F12 单引用导航、F2 双处重命名与单次 undo 通过 | 多引用面板与 Command Palette 真实交互未验；内置 validation 对 footnote reference 的误报无法由插件精确过滤 |
| 常用 Markdown 编辑 | bold/italic/strikethrough/code/heading/link/task、多选原子编辑和 literal 保护通过；0.0.7 物理 bold/italic/删除线及 undo、heading 升降级与 task 快捷键通过 | code/link 物理入口及与 All in One 的键盘组合未验；部分操作只有 Command Palette |
| 整篇格式化 | 离线 Prettier core、document provider、显式命令、取消/version guard 通过；0.0.7 预配置 profile 首次物理 Ctrl+S 成功 | 真正 formatter picker 点击未验；0.0.5 首保存即使 Markdown 语言配置正确仍可漏格式化，预热样本也有后续失败；不作为稳定通过 |
| 链接与锚点 | 固定包 public host 验证同文件名/跨文件 anchor definition、completion、references 和 heading rename 跨文件更新 | 普通相对文件 definition、resolved document-link target 和断链诊断基线未由公共 API 暴露；真实点击与 completion UI 未验 |
| TOC 与 front matter | 闭合前置 YAML front matter 从目录和 PDF 正文排除；过期 TOC CodeLens 显式点击更新；正文、CRLF、BOM 和中文回归通过 | All in One 共存和 CodeLens 物理交互组合未验；任意 YAML 语义不是产品目标 |
| 图片插入 | 显式 `mde.insertImage` 实现相对 `assets`、中文路径、同名增量、取消安全和撤销后资源保留；命令存在于 0.0.4 包 | 系统剪贴板图片与真实文件拖放无法用公共 API 注入 `DataTransferFile`；复制、冲突、相对路径和 undo 必须真实 UI 验收 |
| 预览联动 | 原生 Preview 协议/资源及外部文件 `TextDocument` 刷新通过；0.0.7 实际 Preview 看见 AI 更新 Mermaid 节点、深色 WaveDrom 可读、缩放/重置、脚注往返跳转与数学通过 | 源码同步滚动、点击定位、主题切换、visual 外部更新和长文档交互未验 |
| Typst 输入转 LaTeX | 0.0.7 修复空 metadata 事件打断输入；父真实源码宿主验证默认 off、首次显式转换、自动闭合转换和单次 undo；literal 与版本/选区守卫保留 | 原生 visual Editor 没有可靠的 cursor/selection/IME/completion 公共接口，因此 visual 自动转换与命令入口不宣称支持 |
| PDF 正文与表格 | 0.0.5 真实 worker 115 页综合文档 34 项检查通过；完整中文段落、图片、列表、96 脚注、180 行长表与重复表头保真；旧宽表回归保留 | 宽富文本或不可渲染 emoji 会明确拒绝；任意 GFM/HTML/LaTeX 不保证支持 |
| PDF 数学 | 0.0.5 实际容器守卫与多位列表回归通过；父检查 M01–M10、深层可读公式和不可读拒绝；0.0.7 实际工具栏导出的一页公式/图表 PDF 已视觉检查 | 任意宏不保证，跨平台仍待验收 |
| PDF 生命周期 | 公开 Node Host API 实测 cancel、timeout、fresh-worker retry、30 s idle release；错误保留 code/line；0.0.7 实际工具栏导出和 progress 已见 | 导出先于 Cancel 点击结束，不算取消通过；timeout、idle 后重载的物理 UI 未验 |
| 图标工具栏 | 九个 Codicon ID 本机有效；真实 VS Code Dark/Light 默认宽度截图通过，五图标顺序正确 | hover tooltip、窄窗口和全部命令图标 UI 未验 |
| 兼容与资源 | 0.0.7 六 profile empty 矩阵、26 包文件/manifest 核验、source host 和普通 PDF 通过；VSIX 20.84 MiB；重型引擎按需加载，无文档激活实测 gap 21.5–25.3 ms | 矩阵不含 cold-first-save；首次打开文档与无文档激活不能混同；物理 UI、长期资源与其他平台未验 |

## 当前优先级

1. 桌面已解锁，0.0.7 source/Preview 子集已验；0.0.8 修复表格光标跳列并通过真实宿主，待物理菜单复验。原生 visual 等待用户处理宿主信任提示。
2. 隔离 formatter cold-first-save 的 activation/save-participant 竞态。
3. 115 页 packaged-host 验收已完成；继续区分真实 UI 的资源与交互测量。
4. 使用新的可恢复真实 UI 会话补物理按键、菜单、Palette、formatter picker、
   PDF progress、剪贴板/拖放、hover 和窄窗口。
5. 补 Preview/visual 像素刷新、滚动与链接交互，以及人／AI 文件交接后的双入口
   表现。
6. 在 macOS、Linux 和后续 VS Code stable 上单列兼容性门禁。

公共 API 限制不等同于产品已支持：visual math hook、文件 `DataTransfer` 注入、
其他扩展 diagnostic 过滤和实验性 code-block editor API 均在相应验收报告中
明确记录。固定 0.0.7 已通过 253 项、source host、普通 PDF、六 profile empty；
115 页检查来自 0.0.5，相关 PDF runtime 字节未变。保存路径的不稳定结果不以标准矩阵覆盖。
