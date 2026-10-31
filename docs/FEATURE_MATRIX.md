# one-markdown 功能完成度

Updated: 2026-11-01 (Asia/Shanghai)

当前候选为 Windows x64、VS Code 1.144 上的 `one-markdown 0.0.4`。下表区分
已提交的实现、自动化/扩展宿主验收、真实 UI 交互和公共 API 边界；未执行项不
因命令存在或单元测试通过而记为完成。

| 能力 | 当前已验证 | 仍未完成或不可宣称 |
| --- | --- | --- |
| 标准 `.md` 与人／AI 轮流编辑 | 干净文档随外部写入刷新；dirty 人类内存与 AI 磁盘内容同时保留、无静默保存覆盖；两方独立快照可比较 | 比较界面、Preview/visual 外部更新像素与滚动，以及真实交互没有完整验收 |
| Mermaid／WaveDrom | Editor/Preview 适配、20 图 synthetic 热更新、资源基线和主题像素测试通过；0.0.4 的相关静态资源与已测试包逐字节一致 | 原生 VS Code visual iframe 池、可见视图内存、原生 Preview 局部刷新和真实 UI 延迟未验 |
| 表格格式化 | 语义保真、幂等、CRLF、转义管道及代码上下文回归通过 | 专用命令的真实 UI 点击和各主题视觉没有完整回归 |
| 源码列表编辑 | Enter、空项结束、task 重置、Tab/Shift+Tab、有序续号通过；真实 source UI 已验证 bullet/task/ordered/Tab/Shift+Tab | fenced-code 完整物理键盘序列、All in One 共存下的物理按键仍待测 |
| 表格编辑 | 9 个 source-only 命令、token/source map、单次 undo、版本/选区守卫、缓存和 metadata 空事件保留通过；0.0.4 writing host 验证 insert/align/undo | 真实右键子菜单和物理菜单操作未验；native visual 表格控件不被替换 |
| 脚注维护与导航 | source-only definition/reference/rename、单次 undo、literal 保真和 0.0.4 host providers 通过 | F12/Shift+F12/F2 物理键和 Command Palette 真实交互未验；内置 validation 对 footnote reference 的误报无法由插件精确过滤 |
| 常用 Markdown 编辑 | bold/italic/strikethrough/code/heading/link/task、多选原子编辑和 literal 保护通过；真实 source UI 已验证 Ctrl+B 与单次 undo | Ctrl+I、删除线、heading/task 等剩余物理快捷键及与 All in One 的键盘组合未验；部分操作只有 Command Palette |
| 整篇格式化 | 离线 Prettier core、document provider、显式命令、取消/version guard 通过；0.0.4 provider-ready 双 profile 真实保存通过，无二次编辑 | 真正 formatter picker 点击未验；fresh profile 不预热的首次保存可复现尾随空格未格式化，原因仍在调查 |
| 链接与锚点 | 固定包 public host 验证同文件名/跨文件 anchor definition、completion、references 和 heading rename 跨文件更新 | 普通相对文件 definition、resolved document-link target 和断链诊断基线未由公共 API 暴露；真实点击与 completion UI 未验 |
| TOC 与 front matter | 闭合前置 YAML front matter 从目录和 PDF 正文排除；过期 TOC CodeLens 显式点击更新；正文、CRLF、BOM 和中文回归通过 | All in One 共存和 CodeLens 物理交互组合未验；任意 YAML 语义不是产品目标 |
| 图片插入 | 显式 `mde.insertImage` 实现相对 `assets`、中文路径、同名增量、取消安全和撤销后资源保留；命令存在于 0.0.4 包 | 系统剪贴板图片与真实文件拖放无法用公共 API 注入 `DataTransferFile`；复制、冲突、相对路径和 undo 必须真实 UI 验收 |
| 预览联动 | 原生 Preview webview、图表协议和静态资源通过；外部文件写入后的 `TextDocument` 刷新通过 | 同步滚动、点击定位、像素刷新、主题事件、图表局部更新和长文档交互未验 |
| Typst 输入转 LaTeX | 源码自动模式、选区转换、粘贴转换、literal 上下文、异步源码/选区守卫和 undo 已实现；默认关闭 | 原生 visual Editor 没有可靠的 cursor/selection/IME/completion 公共接口，因此 visual 自动转换与命令入口不宣称支持 |
| PDF 正文与表格 | 0.0.4 真实 worker 正常导出；中文、图片、列表、脚注、18 列宽表和 180 行长表已验；NUL/FFFD 和越界检查通过 | 宽富文本或不可渲染 emoji 会明确拒绝；任意 GFM/HTML/LaTeX 不保证支持 |
| PDF 数学 | 8.4 pt 可读门槛、3.96/5.18 pt 拒绝、可读 inline 提升、aligned/更大纸张和 typed container panic 回归通过 | 固定 0.0.4 已确认 6/7-root inline 在深层 quote/list 中会被裁切，修复中；100 页综合文档尚未完成并提交独立验收；任意宏不保证 |
| PDF 生命周期 | 公开 Node Host API 实测 cancel、timeout、fresh-worker retry、30 s idle release；错误保留 code/line | 原生 PDF 按钮、progress 取消、timeout 提示、idle 后重载的物理 UI 未验 |
| 图标工具栏 | 九个 Codicon ID 本机有效；真实 VS Code Dark/Light 默认宽度截图通过，五图标顺序正确 | hover tooltip、窄窗口和全部命令图标 UI 未验 |
| 兼容与资源 | 0.0.4 六 profile 矩阵、manifest/commands/settings/package 字节核验、source host 和普通 PDF 通过；VSIX 20.71 MiB | cold-first-save、物理按键/菜单组合、原生 visual、完整长时资源、macOS/Linux 和后续 VS Code stable 未验 |

## 当前优先级

1. 修复并验证深层容器中 6/7-root inline 数学裁切，同时保持页面级溢出防护和
   M01–M10 正常公式。
2. 隔离 formatter cold-first-save 的 activation/save-participant 竞态。
3. 完成并提交 100 页综合 packaged-host 验收；未提交前不标记通过。
4. 使用新的可恢复真实 UI 会话补物理按键、菜单、Palette、formatter picker、
   PDF progress、剪贴板/拖放、hover 和窄窗口。
5. 补 Preview/visual 像素刷新、滚动与链接交互，以及人／AI 文件交接后的双入口
   表现。
6. 在 macOS、Linux 和后续 VS Code stable 上单列兼容性门禁。

公共 API 限制不等同于产品已支持：visual math hook、文件 `DataTransfer` 注入、
其他扩展 diagnostic 过滤和实验性 code-block editor API 均在相应验收报告中
明确记录。固定 0.0.4 已通过的 238 项、source host、普通 PDF 和兼容矩阵不再
列为剩余项。
