# One Markdown 0.1.0 本地验收

2026-12-12 · 仅本地打包，未发布。

## 更改发布者后的安装包

`dist/one-markdown-0.1.0.vsix` 共 21,082,158 字节，SHA-256 为
`e7444a71b91277a3e26722e771f277a750dc6f42e66ff1a1c48ee1a3ee023815`。macOS 的三个 VS Code 1.150.0
隔离配置都读到了显示名称 `One Markdown` 和扩展 ID `chale.one-markdown`。
内部名称仍为 `one-markdown`。若已安装旧包，请先禁用或卸载旧 ID，
并将指向旧 ID 的 `editor.defaultFormatter` 设置更新为 `chale.one-markdown`。

新包通过 369 项项目测试、10 项兼容性测试、Linux 断网安装宿主套件
（1.147.0 与 1.150.0）和 115 页 PDF 回归检查。

## 原始安装包记录

原 `local-development.one-markdown` 包共 21,082,090 字节。SHA-256 为
`bb6eb4df76bbe04c70037aa15d7881f58bce02e5fa212cdd0f2026c425da02cc`。
以下安装测试使用同一份 VSIX。

## 已验证

| 范围 | 结果 |
| --- | --- |
| 构建 | `pnpm check`、369 项测试全部通过，无跳过。另有 2 项大文档夹具测试通过。包体预算、解压完整性、清单和校验文件通过 |
| API | 通过 1.147.0、1.150.0、main 469102559f10 的 vscode.d.ts 编译检查 |
| Debian 12 arm64 | Docker 断网、Xvfb 虚拟显示，分别在全新 VS Code 1.147.0 和 1.150.0 配置中安装并通过宿主套件。37 项命令可用，覆盖源码编辑、WaveDrom 插入及补全和单次撤销、TSV、公式、表格、脚注、链接、粘贴与拖放配置独立性等 |
| macOS arm64 | 1.150.0 三组全新配置激活检查通过。安装宿主检查通过公式、TSV、WaveDrom 插入和补全后，在撤销处失败，详见下文 |
| Windows 路径 | 使用 Node 的 win32 路径实现验证盘符、UNC、目录边界、中文文件名、转义和相对地址往返 |
| 浏览器 | 从 VSIX 提取 HTML worker，离线打开导出结果，验证图片、两种图表、MathML、导航与折叠。另通过 WaveDrom 编辑器启动、明暗和高对比度像素、主题与命令图标检查 |
| Markdown Editor | 1.150 内置 Mermaid 与插件 WaveDrom 提供者选择无冲突。用 main 的贡献解析器与独立编辑器组件 0.0.2-198 验证七个插入菜单项。PDF worker 和编辑器脚本均未打入 Pele |
| PDF | 真实 worker 覆盖合并章节的相对图片、重名脚注、公式引用与关闭文档。大文档另用打包后的 ExportHost 和模拟 VS Code 文件接口测试，115 页全部渲染，缺失标记、段落、脚注与字形均为零 |

同一次大文档测试中，冷启动 948 ms，复用 worker 662 ms，只回传 PDF 660 ms。
只回传 PDF 时附带资源数由 22 降为 0。连续多次渲染的进程峰值 RSS 为
819 MiB。空闲 30 秒后重启、取消和超时均通过。耗时是本机单次观测，
不能据此推断其他机器的性能。

## 验证边界

macOS 锁屏时宿主记录编辑窗口未聚焦，调用一次 undo 后模板仍保留。
测试仍要求一次撤销精确恢复原文。两个 Linux 宿主在窗口聚焦时均通过该项。
macOS 解锁后的完整宿主回归仍待复验。未运行 Windows 桌面，也未验证实体
键鼠、系统剪贴板粘贴、Excel 应用交互或完整 Insiders 菜单。1.150 及更早
版本请使用源码命令 **Insert WaveDrom Template**。表格交换支持 CSV 和
Excel 兼容的 TSV 文本，不解析 xlsx 工作簿。PDF 中 Mermaid 保留源码，
需要图形时先导出 SVG 并在 Markdown 中引用。

## 当前包复验

在项目根目录准备好依赖和本地 VSIX。构建测试镜像时需要获取系统依赖，
验收容器在断网状态下只读挂载已解压的 Linux VS Code 和测试输入。
使用与镜像架构一致的 VS Code 目录。每次运行产生独立的
`.acceptance/linux-*/result.json` 和日志。

```sh
pnpm check
pnpm test
node scripts/verify-release.mjs
node scripts/verify-windows-links.mjs
docker build -t om-vscode-check:local scripts/linux
CODE_LINUX_ROOT=/absolute/path/to/VSCode-linux-arm64 bash scripts/linux/verify.sh
node scripts/verify-writing-host.mjs
node scripts/verify-large-document.mjs --expected-version 0.1.0 \
  --vsix dist/one-markdown-0.1.0.vsix \
  --sha256 e7444a71b91277a3e26722e771f277a750dc6f42e66ff1a1c48ee1a3ee023815
```
