# 混合图浏览器协议与热更新验收

验收日期：2026-10-31。本批验证固定 `one-markdown@0.0.2` VSIX 的静态
webview 资产、公开 WebEditorHost 协议、20 次事件驱动热更新、synthetic
iframe 持久性和三场景 fresh-root 资源基线。它不是原生 VS Code UI 验收。

## 固定候选与身份契约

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

报告分别记录固定版本 `fixedVersion`、固定哈希 `fixedSha256`、调用方覆盖项、
实际 manifest 身份，以及 `identityMatchesFixedVersion` 和
`sha256MatchesExpected`。显式覆盖不会改变固定身份要求：候选仍必须是
`local-development.one-markdown@0.0.2`。

脚本先核对 VSIX hash，再把候选解压到独立 evidence 目录。每个 iframe 的
HTML、CSS 和 `out/block-editor.js` 只从解压后的 VSIX `extension/`
读取；没有读取或代替 `out/` 当前构建。宿主只通过
`WebEditorHost`、`WindowMessageTransport` 和 webview 的公开
`WebEditorClient` postMessage 协议交换内容。它不访问 VS Code 私有 DOM，
不操作现有 VS Code 窗口，也不执行工作区 JavaScript。

## Preview 与 visual 刷新分析

现有原生 Preview 路径通过扩展的 `extendMarkdownIt()` 在 MarkdownIt 渲染时
调用 `renderDiagram()`，每张图直接成为 Preview HTML。`src/webview/preview.ts`
只用 MutationObserver 为新增图绑定控件；手动刷新执行整个
`window.location.reload()`。产品代码没有针对单个 Preview 图的增量更新层，
本次也没有把一次原生 Preview 刷新计作热更新通过。

visual 代码块使用 VS Code 1.144 的静态
`markdown.codeBlockEditorProviders`。只读检查本机 1.144 bundled
Markdown editor 后确认宿主按 provider/runtime 描述维护 iframe 池；
兼容 editor 重新绑定时调用 host 的 `setText()`，而不是重建页面。当前
Mermaid 与 WaveDrom 使用不同 provider ID 和 runtime key。

本 harness 的 iframe 由自己创建，因此只证明 synthetic 页面在热更新中保持
同一 WindowProxy、Document 和 `performance.timeOrigin`。原生 VS Code
iframe 池的实际 UI 生命周期仍须单独验收。

## 覆盖与热更新结果

永久 fixture 包含 20 个唯一块：12 个 Pele Mermaid、4 个 WaveDrom
`signal`、4 个 WaveDrom `reg`。20 张图各有独立有效热更新源码和 marker；
原始 `docs/acceptance/mixed-diagrams.md` 保持不变。

最新完整运行：

```text
.acceptance/mixed-diagrams/2026-10-31T14-53-23Z/report.json
.acceptance/mixed-diagrams/2026-10-31T14-53-23Z/mixed-diagrams.png
```

报告状态为 `passed`，20 项 browser checks 全部为真。除原有的加载、局部
隔离、错误恢复和 signal/reg 主题检查外，新增结果如下：

- 20/20 次 `host.setText()` 都等到目标 marker 出现在正确的 SVG DOM 后结束。
- 测量从调用 `setText()` 的同步起点开始，以 MutationObserver 捕获正确 SVG
  commit 结束；没有使用 `waitFor()` 的 75 ms 轮询，也没有固定 `sleep()`。
- 20 次 iframe 的 WindowProxy、Document、`performance.timeOrigin` 全部未变。
- 20 次热更新 p50 为 `5.7 ms`，nearest-rank p95 为 `65.3 ms`，最小值
  `2.3 ms`，最大值 `69.9 ms`，低于 200 ms 预算。

前一轮独立完整运行得到 p50 `12.7 ms`、p95 `49.4 ms`、max `61 ms`；
带特殊字符路径的显式参数运行得到 p50 `6.5 ms`、p95 `50.5 ms`。
样本量仅为 20，报告不把 p95 当作置信区间或更慢长文档的保证。

旧的单图 `local-update` 阶段约为 351–365 ms，不能视为产品延迟：旧实现
在条件轮询后还固定等待 250 ms，且轮询间隔最多 75 ms；该阶段还包含
20 图 hash snapshot。新测量没有这段等待。最新单图事件时间线为
host call 返回 `0.2 ms`，首次可观察 DOM mutation 和正确 SVG commit
均为 `9.6 ms`。

## 路径与 shell 安全

实际使用复制到以下字面路径的相同候选重跑，并通过：

```text
.acceptance/mixed-diagrams/path safety 2026-10-31 $() 'quoted'/
```

同时通过环境变量设置包含 `$()`、空格和单引号的输出目录，并显式传入
`--candidate=...` 与 `--expected-sha256=...`。报告确认：

- candidate override 和 SHA override 均为 `true`；
- `fixedVersion`、manifest name/displayName/publisher/version 一致；
- `identityMatchesFixedVersion` 与 `sha256MatchesExpected` 均为 `true`。

候选、tar 解压目录、Chrome profile、`CHROME_PATH` 和输出目录都由 Node
`spawn()`/文件 API 作为独立参数或路径值传递，没有启用 shell。PowerShell
只用于读取 Chrome 进程树，脚本插值内容仅限经过正整数校验的 numeric PID；
候选路径和输出路径不进入 PowerShell 命令文本。

## 热更新运行资源

最新完整运行墙钟 `12,474 ms`。浏览器 harness 内部 `3,040 ms`；20 次热更新
阶段总计 `370.9 ms`，其中 20 个正确 SVG commit 的采样总和为 `347.8 ms`。
其余主要阶段为初始加载 `1,693.1 ms`、单图隔离更新 `16.5 ms`、错误与恢复
`614.6 ms`、主题批测 `230.2 ms`。

在热更新结束后、截图前后各采样一次 Chrome 浏览器进程树，共发现 12 个
descendant processes。峰值 aggregate working set 为
`1,025,011,712 bytes`，aggregate private bytes 为 `588,890,112 bytes`。
这是只从本次 spawn 的 Chrome root PID 向下遍历得到的进程集合，不包含用户
其他 Chrome 实例。逐进程求和会重复计算共享页，不能当作 VS Code 内存增量。
Node.js RSS 峰值为 `67,190,784 bytes`。

候选五个 webview 相关资产合计 1,708,652 bytes，其中
`out/block-editor.js` 为 1,700,920 bytes。截图尺寸 1,485 × 3,019，
223,605 bytes。Synthetic DOM 延迟不等于原生 webview 绘制完成时间。

## 三场景 synthetic 资源基线

资源模式只提供一个开发入口：

```powershell
node scripts/verify-mixed-diagrams.mjs --devmode=resource-baseline
```

父进程顺序启动三份现有 harness 子进程，没有在同一个 Chrome 中先测 full
再删除 frame。每份子进程都有独立的候选解压目录、Chrome profile 和浏览器
root PID；三份使用相同的 Chrome 参数，规范化后仅
`--user-data-dir=<fresh-profile>` 的值不同。场景为：

1. `blank`：20 个 iframe，各加载简单空白文档，不启动打包 runtime。
2. `runtime-empty`：20 个 iframe 加载 VSIX 的 HTML、CSS 和
   `block-editor.js`，通过 WebEditorHost 发送空 source。
3. `diagrams`：20 个同样的打包 iframe 加载正常 Mermaid/WaveDrom 图。

每个场景达到 ready 后使用同一个固定 `2,000 ms` settle，再取一次
`after-browser-harness` process-tree sample。没有调用 GC，没有通过 Chrome
JS flag 强制回收，也没有扫描用户已有的 Chrome。

执行了三轮独立 fresh-root 对照。每轮都是 3 个不同 Chrome PID、共 3 个
场景，父报告中的 `freshChromeRoots` 和 `sameChromeLaunchArguments` 均为
`true`，所有子场景都通过。三轮中位数如下：

| 场景 | aggregate private bytes | aggregate working set |
| --- | ---: | ---: |
| 20 blank iframes | 357,769,216 | 783,048,704 |
| 20 runtime + empty source | 515,141,632 | 954,175,488 |
| 20 rendered diagrams | 573,624,320 | 1,017,581,568 |

对应的中位 synthetic 总量差：

| 对照 | private delta | working-set delta |
| --- | ---: | ---: |
| runtime-empty minus blank | 157,372,416 | 171,126,784 |
| diagrams minus blank | 215,855,104 | 234,532,864 |
| diagrams minus runtime-empty | 58,482,688 | 63,406,080 |

三轮数值并不完全相同，例如 blank private 的范围是
`355,778,560–360,988,672 bytes`，diagrams private 的范围是
`559,714,304–578,293,760 bytes`。因此上表是 exploratory 中位数，不是稳定
回归阈值。最新原始父报告：

```text
.acceptance/mixed-diagrams/2026-10-31T15-21-21Z/resource-baseline.json
```

另两轮为
`.acceptance/mixed-diagrams/2026-10-31T15-20-06Z/resource-baseline.json`
和
`.acceptance/mixed-diagrams/2026-10-31T15-20-38Z/resource-baseline.json`。
每轮运行结束后三个 Chrome root 均已退出。

每类都有 12 个 Chrome descendant processes。aggregate working set 是把
各进程的 working set 相加，共享页可能被重复计算；aggregate private 也是
本轮 Chrome 进程集合的 synthetic 总量。两者都包含 headless Chrome、
DevTools、合成 host 和 20 个 iframe 的基础开销，不能解释为 one-markdown
插件在原生 VS Code 中的 idle 增量。原生宿主会按可见 visual editor 和
runtime pool 租用或回收 iframe，本 synthetic 结果不能替代那一项测量。

## 复跑

```powershell
node --test test/mixed-diagrams/fixtures.test.mjs
node scripts/verify-mixed-diagrams.mjs
node scripts/verify-mixed-diagrams.mjs --devmode=resource-baseline
```

可使用 `--candidate=...` 和 `--expected-sha256=...` 指定候选副本，但 manifest
仍须匹配固定版本和身份。脚本不运行 root build/package，不写 `out/` 或
`dist/`；每次运行创建新的 `.acceptance/mixed-diagrams/<timestamp>/`，不覆盖
历史证据。

## 未测与边界

- 未在原生 VS Code visual editor 中获取像素、滚动同步、信任提示或原生
  iframe 池生命周期证据。
- 主题切换通过打包 CSS 消费的公开 CSS 变量完成，不等于已触发一次 VS Code
  原生主题事件。
- 未测完整 Markdown Preview 的 20 图增量刷新、PDF、导出命令或多窗口行为。
- 未测原生 VS Code 的 visible-view iframe pooling、插件 activate/idle
  baseline 或回收后的进程增量；不能把 synthetic 三场景总量当作用户内存增量。
- 本次未发现候选包内的 Mermaid、WaveDrom 或 WebEditorHost 缺陷；没有修改
  渲染器、root package、`out/` 或 `dist/`。

## 父代理独立复验

父代理已独立重跑前一批 20 图 browser harness：17/17 功能检查、fixture
2/2 和 root check 通过，并提交为 `3c58a45`。该批证据保留在
`.acceptance/mixed-diagrams/2026-10-31T14-45-01Z/report.json`。

父代理又独立重跑本批事件驱动测量：3/3 fixture 与 20/20 browser checks
通过，20 个 hot-update 样本 p50 为 1.3 ms、p95 为 26.9 ms、最大 27.0 ms。
这是 `setText()` 到正确 SVG DOM commit 的 synthetic browser 延迟，
不包含原生 VS Code 调度或物理绘制。证据：
`.acceptance/mixed-diagrams/2026-10-31T15-11-29Z/report.json`。
该批已提交为 `6f2d97b`。此前的 Chrome 进程树 aggregate private 峰值
592,830,464 bytes 没有空页面基线对照，因此不称为插件新增内存。本轮新增的
三场景结果仍是 synthetic evidence，也不据此宣称已满足原生轻量资源目标。

父代理独立重跑资源基线模式，三个 fresh Chrome roots、相同启动参数与
ready 后 settle 检查通过，原始报告：
`.acceptance/mixed-diagrams/2026-10-31T16-10-31Z/resource-baseline.json`。
此轮 private 差值为 runtime-empty 减 blank 156,278,784 bytes、diagrams
减 blank 208,596,992 bytes、diagrams 减 runtime-empty 52,318,208 bytes。
这些是独立 synthetic 场景的观察值，不能代替原生可见视图池、普通编辑 idle
增量或工作区长时间资源回收验收。
