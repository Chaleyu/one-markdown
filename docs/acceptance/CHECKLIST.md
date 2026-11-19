# 独立验收清单

验收以实际命令输出和可见界面为依据。未执行的检查标为未验证，不以开发代理的完成声明替代结果。

## 首次构建

- 类型与构建检查通过，渲染测试确实输出非空 SVG。
- `mermaid` 和 `wavedrom` 两种围栏均有原生 Preview 适配和原生 Editor 适配。
- 渲染所需脚本随包提供，无 CDN 或在线渲染依赖。
- VSIX 包含扩展入口、代码块 HTML／脚本及必需资源，排除 node_modules 测试和研究资料。
- 不修改全局默认编辑器、用户键位或默认格式化器。

## 图表行为

- 使用 mixed-diagrams.md 检查流程图、时序图、两张波形图和寄存器图。
- 多张 SVG 的 ID 与引用不相互污染。
- 修改某个代码块后刷新，普通代码块不被处理。
- 错误输入只产生块级错误，不执行输入中的 HTML／JavaScript。
- 明暗主题切换、离线加载和可视 Editor 资源加载经过验证。
- 寄存器图必须单独检查：暗色背景浅色位线、位号与字段文字；浅色主题深色文字，不能用普通 signal 图的通过结果代替。
- 扩展测试需覆盖可视 Editor 协议，只有 Preview 渲染成功不算两入口均通过。

## 完整首版

- markdownlint 检查、安全修复和表格格式化有正确结果及幂等验证。
- 图片和列表能力复用原生或补齐明确缺口，避免重复触发。
- 公式使用现有 LaTeX 语法。按用户最新决定移除 Typst 用户语法支持，不提供 Typst 公式开关或专用围栏渲染；已有 typst 围栏按普通代码完整保留。
- PDF 内部排版器可以使用 Typst，但不得将此称作支持用户编写 Typst 公式或文档。
- 待开发：显式 Typst 公式输入模式在结束分隔符完成后自动转为 LaTeX 源码；配套粘贴与选区转换。分别验收源码／可视 Editor，覆盖输入法组词、失败保留、异步版本检查、单次撤销及防循环；默认 LaTeX、货币和代码块不受影响。
- PDF 内容包含正文、数学、表格、Mermaid 和 WaveDrom，没有静默遗漏。
- PDF 公式单独验收分式、根式、求和、积分、矩阵、分段、多行对齐、中文混排；缺参数或未定义命令必须阻止导出，保留具体原因及来源行，不能把错误 SVG 当成功。用户宏不得跨公式或跨文档泄漏。
- `markdown.math.macros` 的 PDF 入口单独验收无参数/参数宏、坏设置编译前拒绝和包后 worker；不得把 KaTeX 独有语法当成已兼容，也不以 PDF 成功代替原生 Preview 像素验收。
- Markdown 范围格式化必须验证：选择完整顶层 block 才生效、半截 block 不变、raw HTML/math 跳过、CRLF/EOF 换行保留、取消和版本变化不写入；真实 Format Selection 键位与大型文档性能另列 UI/性能验收。
- 打包后 `dist/` 只保留当前 `<name>-<version>.vsix` 和 `.sha256`；失败打包不得删除旧包。历史报告中的哈希只作 provenance，不代表旧文件仍存在。
- PDF title/author 元数据和标题 outline 需验证实际 PDF metadata/outline；页眉页脚字号/位置、自定义 outline 层级和文档关键词仍不在范围。
- 自定义主题导入/导出需验证完整明暗 Palette、非法/缺失键拒绝、只读不执行、相对/绝对路径、文件变更缓存失效、缺失文件时 Preview 回退和 PDF 明确失败；物理命令 UI 另列验收。
- PDF 页眉/页脚需验证单行转义、8pt muted 样式、页脚+页码组合、默认空值不改变输出；多行、字号/位置配置和 PDF 书签/元数据仍不在范围。
- `oneMarkdown.themeOverrides` 需验证明暗已知 Palette 键覆盖、非法/未知值忽略、Preview marker 和 PDF 双入口；自定义主题文件导入/导出仍不在范围。
- TOC 的 `maxDepth`/`numbered` 必须同时验证命令、stale CodeLens 和选项变化后的过期检测；All in One 共存与物理 CodeLens 交互仍另列 UI 验收。
- `<details>` 摘要安全 HTML 子集（strong/b、em/i、code、br、span）需验证格式转换和非法/未闭合标记拒绝；其他 body HTML 仍不支持。
- PDF 表头/隔行底色和 `mde.export.pageNumbers` 需分别验证主题色、默认关闭和真实 PDF；页眉页脚/书签/元数据仍为可选 backlog。
- `<details>`/`<summary>` 的 PDF 展开导出需单独验收紧凑/嵌套/Markdown 摘要、表格、脚注和损坏结构；PDF 无折叠状态，其他 raw HTML 仍不支持，不以源码测试代替原生 1.147 折叠交互验收。
- `oneMarkdown.theme` 的 `auto`/`drake`/`vue`/`claude`/`gitbook` 明暗变体需分别检查 Preview 和 PDF；命名主题只算配色层，不以 Chrome 计算色代替真实 VS Code Preview 的物理像素、实时深浅切换和命令交互。
- 编辑器标题栏用内置图标替代长文字按钮；悬浮提示、命令面板与键盘／无障碍名称仍能识别各操作，明暗主题和窄窗口不产生额外溢出。
- 安装体积、运行时加载和实际支持范围写入交付说明。
- 交付可安装的 VSIX；未执行跨平台检查时如实注明。
