# 混合图浏览器协议验收

验收日期：2026-10-31。本批只验证固定 `one-markdown@0.0.2` VSIX 中的静态
webview 资产和公开 WebEditorHost 协议，不等同于原生 VS Code UI 验收。

## 固定候选

| 项目 | 实测值 |
| --- | --- |
| extension ID | `local-development.one-markdown` |
| manifest name / displayName | `one-markdown` / `one-markdown` |
| version | `0.0.2` |
| VSIX | `dist/one-markdown-0.0.2.vsix` |
| bytes | 21,708,313 |
| SHA-256 | `943E5F68DA6ACF0F4B3B8E06421330104772B38F7CA3A1168B7B701427EF6B7D` |
| Pele | 1.13.0 |
| WaveDrom | 3.5.0 |

运行环境为 Windows x64、Node.js `v24.22.1`、headless Google Chrome
`156.0.8078.74`。协议宿主使用 `@vscode/web-editors` `0.0.2-121`
和 `@vscode/hubrpc` `0.0.2-54`，两者均为 MIT license。

脚本先核对 VSIX hash，再把候选解压到独立 evidence 目录。每个 iframe 的
HTML、CSS 和 `out/block-editor.js` 只从解压后的 VSIX `extension/`
读取；没有读取或代替 `out/` 当前构建。宿主只通过
`WebEditorHost`、`WindowMessageTransport` 和 webview 的公开
`WebEditorClient` postMessage 协议交换内容。它不访问 VS Code 私有 DOM，
不操作现有 VS Code 窗口，也不执行工作区 JavaScript。

## 覆盖与结果

永久 fixture 包含 20 个唯一块：12 个 Pele Mermaid、4 个 WaveDrom
`signal`、4 个 WaveDrom `reg`。原始
`docs/acceptance/mixed-diagrams.md` 保持不变。

最近一次真实运行：

```text
.acceptance/mixed-diagrams/2026-10-31T14-35-07Z/report.json
.acceptance/mixed-diagrams/2026-10-31T14-35-07Z/mixed-diagrams.png
```

报告状态为 `passed`，17 项 browser checks 全部为真：

- 20 个 iframe 全部连接，20 个 SVG 可见，20 个 source hash 和 20 个
  SVG hash 均唯一；每张图的验证 marker 都出现在自己的 SVG 中。
- 通过目标 host 的 `setText()` 更新 `mermaid-07`。目标 source 和 SVG hash
  改变，其他 19 张图的 source 与 SVG hash 均未改变。截图中目标文字变为
  “Updated target”。
- 将 `wavedrom-14` 改成不完整 JSON5。只有该图进入
  `status--error` 且隐藏 SVG；其他 19 张图保持可见。恢复有效源码后，
  只有目标图回到原 SVG，其他图未变化。
- 批量把全部 iframe 的公开 VS Code CSS 变量从
  `#f5f7fa / #102a43` 切到 `#141b26 / #f2f4f7`。20 个 body、
  4 个 signal 图和 4 个 reg 图的 WaveDrom 背景计算样式均随之改变。

这次运行完整墙钟耗时 5,689 ms（含截图与隔离 Chrome 清理），浏览器
harness 内部耗时 3,668.7 ms。分段实测：

| 阶段 | 实测耗时 |
| --- | ---: |
| Chrome DevTools 可用 | 448 ms |
| 创建 20 个 host / iframe | 133.4 ms |
| 20 个初始 SVG 就绪 | 2,303.1 ms |
| 单图局部更新 | 351.3 ms |
| 单图错误与恢复 | 602.6 ms |
| 批量主题切换 | 277.7 ms |

资源峰值为 Chrome 主进程 working set 176,492,544 bytes、private
68,653,056 bytes，Node.js RSS 74,555,392 bytes。Chrome 数值来自 5 次
采样并只覆盖 spawn 的浏览器主进程，不把 helper 进程相加。候选五个 webview
相关资产合计 1,708,652 bytes，其中 `out/block-editor.js` 为 1,700,920
bytes。截图尺寸 1,485 × 3,019，234,570 bytes。

## 复跑

```powershell
node --test test/mixed-diagrams/fixtures.test.mjs
node scripts/verify-mixed-diagrams.mjs
```

脚本不运行 root build/package，不写 `out/` 或 `dist/`。每次运行创建新的
`.acceptance/mixed-diagrams/<timestamp>/`，不覆盖历史证据。`CHROME_PATH`
可指定本机 headless Chrome；`--candidate=...` 只用于显式切换候选，
默认仍锁定上述 0.0.2 路径和 SHA-256。

## 未测与边界

- 未在原生 VS Code visual Markdown editor 中打开这些图，因此不声称
  原生 webview 像素、编辑器布局、信任提示或用户主题事件通过。
- 主题切换通过同一打包 CSS 所消费的公开 CSS 变量完成。它证明样式和
  渲染会批量重新计算，不等于已驱动一次 VS Code 原生主题事件。
- 未验证完整 Markdown Preview、PDF、导出命令或多个 VS Code 窗口之间的
  行为；这些属于其他验收批次。
- 本次未发现候选包内的 Mermaid、WaveDrom 或 WebEditorHost 缺陷，未修改
  渲染器源码。浏览器 helper 只用于构造独立 host，不冒充 VS Code 宿主。

## 父代理独立复验

父代理检查脚本及 fixture 后，重跑 2 项 fixture 测试和真实 headless
browser harness，17 项功能检查全部通过。固定候选哈希保持不变。
证据：`.acceptance/mixed-diagrams/2026-10-31T14-45-01Z/report.json`。
这次完整运行约 5,988 ms，Chrome 主进程峰值 working set 为
168,873,984 bytes，Node RSS 峰值为 70,369,280 bytes；不含 Chrome
子进程总和，不能当作 VS Code 内存增量。单次局部更新测量也不是 p95
统计，不据此宣称已经达到 200 ms 热更新预算。
