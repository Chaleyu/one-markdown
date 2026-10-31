# one-markdown 性能、资源与包后运行证据

测量日期：2026-10-31（Asia/Shanghai）

## 结论

- 普通 Markdown 的插件激活和编辑没有初始化 PDF 编译器。400 次
  change/save 回调的同步 listener p95 为 0.023 ms，PDF 资源读取为 0。
- 原同步 PDF 路径已确认明显阻塞扩展宿主事件循环。47,586 字节、38 页的
  长文档首次导出期间出现约 1.923 s 的 timer gap；后续热导出几乎整段
  2.0–3.6 s 都阻塞同一 JS 线程。
- PDF 执行现已放入 Node worker。同一长文档首次导出约 3.525 s，热导出
  p50 约 2.662 s；事件循环 p95 约 11.1 ms，5 个热导出各自的最大 gap
  为 11.5–30.4 ms，均没有超过 50 ms。worker 隔离减少的是宿主阻塞，
  不是 PDF 总编译时间。
- 当前源码生成的隔离 VSIX 为 20.48 MiB，包含独立
  `out/export-worker.cjs`。从解压目录运行后，WASM/字体读取全部来自
  解压包，源码树读取为 0；小文档首次 721 ms，热导出 25.6 ms。
- `0.4.3` host 将 worker 身份绑定到所有 error/exit/message/resource
  callback，旧 worker 的迟到事件不会终止或污染替代实例。取消和 120 s
  默认超时会立即终止 worker；最后一次成功导出后 idle 30 s 自动终止。
  出错后下一次导出会创建新 worker。
- 嵌套列表 marker 已固定为内置字体验证可覆盖的 `•`。包后 PDF 文本提取
  中缺字字符为 0，三个层级 marker 均为 `•`，`LIST_NESTED` 完整；渲染页
  也通过了目视检查。

## 环境与方法

- Windows，Node 24.22.0，V8 13.6，pnpm 11.25.0。
- 长文档 fixture：47,586 字节，120 个 section，实际生成 38 页。
- `sample.png`、38 页 PDF、长文档和完整 JSON 均保存在
  `.acceptance/performance/`。
- 事件循环使用同进程 5 ms timer sampler。Windows timer 常见约 10 ms
  基线；比较重点是超过基线的长 gap，而不是绝对 5 ms。
- 当前源码和测试通过 esbuild 构建到
  `.acceptance/performance/**/out`，未读取或覆盖根 `out/`。
- `rssMiB` 是 Node 进程聚合值，worker 内存在测量期间计入该进程。
- PDF 文本使用 `pdfjs-dist` 提取；最终列表页另用 Poppler 渲染 PNG。

## 普通 Markdown 与激活

当前源码隔离构建：

| 项目 | 结果 |
| --- | ---: |
| 扩展 bundle 加载 | 237.650 ms |
| `activate()` 同步调用 | 0.486 ms |
| activation sampler p95 / max | 10.022 / 10.022 ms |
| 400 次 change/save 同步总耗时 | 8.471 ms |
| listener p95 / max | 0.023 / 0.627 ms |
| Markdown 编辑期间 PDF 资源读取 | 0 |
| activation 后 RSS | 71.570 MiB |
| 400 次编辑后 RSS | 72.113 MiB |

这是隔离 Node 扩展宿主 harness 数据，不是真实 VS Code UI frame 数据。
它证明 bundle 边界和 lazy load 行为，不能替代真实窗口验收。

证据：

- [worker metrics](../.acceptance/performance/export-1793445812631/metrics.json)
- [long-document fixture](../.acceptance/performance/export-1793445812631/long-document.md)

## 同步 PDF 基线

在 worker 实现前，对同一类长文档运行：

| 项目 | 结果 |
| --- | ---: |
| 首次 PDF | 2,675 ms |
| 首次最大 timer gap | 1,923 ms |
| 热导出数量 | 5 |
| 热导出 p50 / p95 | 2,506 / 3,620 ms |
| 热导出 p95 timer gap | 1,947–3,615 ms |
| 热导出 RSS | 525.824 MiB |
| dispose 后未强制 GC RSS | 525.824 MiB |
| GC 后 RSS | 459.223 MiB |

热导出期间 sampler 的 p95 几乎等于整个导出的 wall time，说明 Typst WASM
及相关转换持续占用扩展宿主线程。于是实际改为 worker 隔离。

证据：

- [synchronous baseline metrics](../.acceptance/performance/export-1793445628186/metrics.json)
- [baseline PDF](../.acceptance/performance/export-1793445628186/first-export.pdf)

## Worker PDF：首次、热与释放

同一 47,586 字节、38 页 fixture：

| 项目 | 结果 |
| --- | ---: |
| 首次 PDF wall time | 3,524.968 ms |
| 首次 PDF 大小 | 1,065,710 字节 |
| 首次 event loop p95 / max | 11.081 / 13.059 ms |
| 首次 gap > 50 ms | 0 |
| 热导出数量 | 5 |
| 热导出 wall p50 / p95 | 2,662 / 3,081 ms |
| 热导出 event p95 | 11.01–11.28 ms |
| 热导出最大 gap | 30.435 ms |
| 热导出 gap > 50 ms | 0 |
| 首次导出后 RSS | 375.203 MiB |
| 热导出后 RSS | 492.168 MiB |
| `dispose()` 后 RSS | 144.934 MiB |
| 强制 GC 后 RSS | 138.340 MiB |
| dispose 后再次导出 | 明确拒绝 |

首次耗时比同步基线略长，包含 worker 启动、消息桥和资源传递；热导出总耗时
仍在同一数量级。worker 在多次导出间复用同一个 Typst runtime，只在
`ExportHost.dispose()` 时终止。

隔离构建的 `export-host.cjs` 从 4.2 MiB 降到约 1.4 MiB；
`export-worker.cjs` 约 4.2 MiB，承载 PDF/MathJax/Typst 代码。

证据：

- [worker metrics](../.acceptance/performance/export-1793445812631/metrics.json)
- [worker PDF](../.acceptance/performance/export-1793445812631/first-export.pdf)

## Worker 生命周期与取消

永久回归包含一个 mock worker 竞态测试和四个真实 worker 测试：

| 场景 | 结果 |
| --- | --- |
| 旧 worker 迟到 error | 已忽略 |
| 旧 worker 迟到 exit | 已忽略 |
| 旧 worker 迟到 result | 已忽略 |
| 旧异步资源读取完成后响应 | 不发送给替代 worker |
| 用户取消同步 PDF | 立即拒绝并终止 worker |
| 取消后再次导出 | 新 worker 成功 |
| 120 ms 测试超时 | 有界拒绝并终止 worker |
| 超时后再次导出 | 新 worker 成功 |
| idle 80 ms 测试阈值 | worker 退出 |
| idle 后再次导出 | 新 worker 成功 |
| 导出中 dispose | pending 拒绝，worker 退出 |

生产默认值：

- 单次导出超时：120,000 ms，可由 `PdfExportRunOptions.timeoutMs` 覆盖；
- worker 空闲释放：30,000 ms，可由 `ExportHostRuntimeOptions.idleTimeoutMs`
  覆盖测试或嵌入场景；
- VS Code PDF progress：`cancellable: true`，取消 token 直接传入
  `ExportHost.exportPdf()`。

证据：

- [lifecycle/PDF isolated tests](../.acceptance/performance/export-tests-1793446396836)
- 根 `pnpm test`：112/112 通过，包含
  `export-math-rendering` 数学隔离测试。

## 结构化错误与来源行

- worker 错误协议保留 `name/message/stack/code/line`；`line` 只接受非负安全
  整数。
- block math 使用 `token.map[0]`，inline math 使用所在 paragraph/table
  cell 的已知起始行。若没有可靠 token 行，保留原错误且不生成位置。
- 数学渲染器已经提供合法行号时不覆盖；plain rendering error 使用
  `math-render-failed` 并补上已知 Markdown 行。
- extension 用 `line + 1` 显示用户行号，并继续显示 “Show Source”；没有
  行号时不显示来源行链接。
- 包后真实 worker 的 raw HTML 错误验证返回
  `code=unsupported-markdown, line=2`，消息显示 `line 3`。

## Markdown literal 上下文解析

为避免自动 Typst 输入改写缩进代码、HTML literal、跨行 inline code 和
引用 fence，session 在候选闭合时用 markdown-it token 范围判定 literal，
不再在每次按键时扫描整篇正文。

对 47,586 字节 fixture 连续闭合 30 次：

| 指标 | 结果 |
| --- | ---: |
| p50 | 6.947 ms |
| p95 | 18.765 ms |
| p99 / max | 38.201 / 38.201 ms |
| mean | 8.609 ms |

该测试包含三次 session 插入和最终闭合解析。更大文档、真实 VS Code
change-event 分发和 IME 路径仍需单独验收。

父代理四个样例现均不再返回候选：

```text
prefix                     convertsLiteralCode
"    "                     false
"<pre>\n"                 false
"`literal\n"               false
"> ```text\n> "            false
```

永久回归在 `test/typst-input-session.test.ts`，使用带闭合 suffix 的真实
Markdown 结构。

## 输入 host 与粘贴回归

服务级 mock 覆盖了此前两个 host 问题：

- 非空选区 `REPLACE!` + clipboard `frac(1, 2)` 现在同时保留
  `originalSelectedText` 与 `conversionInput`，写前核对文档原文，不再拿
  clipboard 与选区文本比较。
- clipboard 异步读取前后检查文档 version、活动 source editor 对象和
  selection；文档或选区变化时不写。
- 活动 native visual tab 时，即使同 URI source split 仍 visible，也不使用
  旧光标。
- 活动 `TabInputText` 的 `activeTextEditor` 与目标文档不一致时拒绝写入。
- 自动 input host 也改为只读取 `activeTextEditor`，不再从任意 visible
  split 猜光标。

隔离 builder 最终结果：21/21 通过。

证据：

- [input/planner/service test output](../.acceptance/performance/typst-services-1793446016606)

## 包后运行

当前源码在隔离 staging 中构建并生成真正 VSIX，再解压到独立目录运行：

| 项目 | 结果 |
| --- | ---: |
| VSIX | 21,474,277 字节（20.48 MiB） |
| VSIX 文件数 | 25 |
| `export-worker.cjs` | 已包含 |
| `node_modules` | 未包含 |
| export host bundle load | 71.008 ms |
| 首次 PDF | 720.904 ms |
| 热 PDF | 25.607 ms |
| 首次 event p95 / max | 11.606 / 12.741 ms |
| 热导出 event p95 / max | 10.287 / 10.287 ms |
| event gap > 50 ms | 0 |
| WASM/字体读取 | 4，全部来自解压包 |
| 源码树资源读取 | 0 |
| 图片读取 | 1 次，来自运行文档目录 |
| 观察到的 fetch/http/https JS API 调用 | 0 |
| 列表缺字字符 | 0 |
| `•` marker | 3 |

“离线”证据范围是运行时 JavaScript `fetch/http/https` hooks 和本地资源
路径；没有使用 OS 级防火墙，因此不把它表述为系统级断网证明。

VSIX SHA-256：

```text
9BEA5FDD9949A66BF98124625BC85E308CD200449232CF168EC9605844BA4B7F
```

证据：

- [isolated package evidence](../.acceptance/performance/package-1793445941196/evidence.json)
- [VSIX](../.acceptance/performance/package-1793445941196/oen.md-0.4.2.vsix)
- [extracted package runtime metrics](../.acceptance/performance/packaged-1793445944734/metrics.json)
- [packaged PDF](../.acceptance/performance/packaged-1793445944734/packaged-export.pdf)
- [rendered page](<../.acceptance/performance/package-1793445941196/packaged-page-1.png>)

PDF SHA-256：

```text
3DF97287159D9FCE980A4A0F6F7CE1DA12188487743A190C01D7374AC3085E0B
```

### 历史：oen 品牌 0.4.3 最终 merror 细化前候选

生命周期和取消接线完成后，正式 VSIX 已从根构建生成并再次解压运行：

| 项目 | 结果 |
| --- | ---: |
| 文件 | `dist/oen.md-0.4.3.vsix` |
| 大小 | 21,476,046 字节（20.48 MiB） |
| 首次 PDF | 565.666 ms |
| 热 PDF | 18.871 ms |
| 首次 event p95 / max | 11.455 / 13.409 ms |
| 热导出 event max | 10.656 ms |
| event gap > 50 ms | 0 |
| WASM/字体读取 | 4，全部来自解压包 |
| 源码树资源读取 | 0 |
| 列表缺字字符 | 0 |

SHA-256：

```text
7AFBB2E2D92F023803898250A24C2F6DAD00053444E9F656921BC7F123A9631A
```

证据：

- [0.4.3 packaged metrics](../.acceptance/performance/packaged-1793446812063/metrics.json)
- [0.4.3 packaged PDF](../.acceptance/performance/packaged-1793446812063/packaged-export.pdf)
- [0.4.3 rendered page](<../.acceptance/performance/root-043-runtime-diagnostics/packaged-page-1.png>)

父代理独立复核了这一候选的 112/112 tests、两页 PDF 视觉结果，以及包后
invalid-fraction/unknown-command 的 `code`/`line`。随后增加了最终
merror 原因细化及一项测试；父代理将继续重跑预期 113 项并重打同版本新
哈希。本节数值和上述 SHA-256 仅适用于细化前的候选，不应把旧哈希当作
最终发布包。

### one-markdown 0.4.3 当前候选

正式品牌迁移后重新构建并解压运行：

| 项目 | 结果 |
| --- | ---: |
| 文件 | `dist/one-markdown-0.4.3.vsix` |
| manifest name / displayName | `one-markdown` / `one-markdown` |
| 大小 | 21,476,546 字节（20.48 MiB） |
| 首次 PDF | 493.194 ms |
| 热 PDF | 20.912 ms |
| 首次 event p95 / max | 11.063 / 11.154 ms |
| 热导出 event max | 9.192 ms |
| event gap > 50 ms | 0 |
| WASM/字体读取 | 4，全部来自解压包 |
| 源码树资源读取 | 0 |
| structured diagnostic | `unsupported-markdown` / line 2 |
| 列表缺字字符 | 0 |

SHA-256：

```text
AC80D90434E528C29C3DE919C42C68CBA664B69309574AAB6EA2F0D17217B7F0
```

证据：

- [one-markdown packaged metrics](../.acceptance/performance/packaged-1793447370229/metrics.json)
- [one-markdown packaged PDF](../.acceptance/performance/packaged-1793447370229/packaged-export.pdf)
- [one-markdown extracted package](<../.acceptance/performance/one-markdown-043-runtime/extension>)
- [one-markdown rendered page](<../.acceptance/performance/one-markdown-043-runtime/packaged-page-1.png>)

## 嵌套列表缺字修复

父代理 0.4.2 包后 PDF 的 pypdf 文本显示一级 marker 为 `\u2022`，二级为
`\u0000`，对应页面上的方框叉。原始证据：

- `.acceptance/parent-package-042/page-1.png`

导出模板现在固定：

```typst
#set list(marker: [•])
```

没有增加字体。真实 PDF 回归断言：

- 提取文本不含 `\u0000` 或 `\uFFFD`；
- 至少三个 `•` marker；
- 嵌套列表文本 `LIST_NESTED` 完整存在。

隔离 PDF 回归通过；包后 PDF 文本与 Poppler 渲染也通过。

证据：

- [isolated PDF test output](../.acceptance/performance/export-tests-1793446019656)
- [new rendered package page](../.acceptance/performance/package-1793445941196/packaged-page-1.png)

## 限制与下一步

- 尚未在本轮新 worker 包上重新做真实 VS Code 1.144 UI 的 PDF 命令验收；
  当前包后证据是解压目录、mock VS Code API 和真实 worker/WASM/资源路径。
- 取消依赖终止 worker；没有实现保留同一 WASM 实例的细粒度中断。
- 真实 VS Code UI 中点击 progress 取消、超时提示和 idle 后重新加载仍待
  宿主验收。
- 没有运行 macOS、Linux 或其它 VS Code 版本。
- 根 `out/` 已按授权在 lifecycle 和品牌迁移完成后重建；
  `dist/one-markdown-0.4.3.vsix` 是当前候选。本文较早段落中的 oen 品牌
  包和 0.4.2
  isolated 路径保留为历史测量证据。
- 根 `pnpm test` 已通过 113/113，包含
  `test/export-math-rendering.test.ts`。真实公式视觉与孤立 badcase 仍由
  父代理独立验收。
- 后续应加真实 VS Code 长文档热导出、关闭扩展进程后的内存/句柄观察，
  以及 20 图混合文档的 worker 资源读取与错误路径回归。
