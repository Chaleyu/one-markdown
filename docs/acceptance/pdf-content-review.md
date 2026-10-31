# 0.0.1 PDF 内容完整性审查

本次固定包的审查**未全部通过**：长表分页和中文混合内容通过已测样本；18 列宽表虽然成功导出且可提取所有文字，页面中却出现严重的单元格字形覆盖。长 LaTeX 公式未观察到首尾截断，但存在明显缩小及行内公式前文字过度两端对齐的问题，不能作为排版通过样本。

## 固定输入与验收边界

- 包：`dist/one-markdown-0.0.1.vsix`。
- SHA-256：`4D779E53638638A51A6B0518EF14902FEAD64AC0269F3D98B867078FABDF76CD`，导出前后均核对一致。
- 解包目录：`.acceptance/pdf-content-052-review/package/extension`。实际调用该包的 `out/export-host.cjs`、`out/export-worker.cjs`、WASM 与字体，未从当前源码重新构建产品。
- 沿用父代理 `.acceptance/verify-packaged-pdf.cjs` 的公开 host 调用方式：只替代 VS Code 的文档/URI/文件读取接口，真正的 worker、数学 SVG 与 PDF 编译均使用包内实现。因此这是包级 PDF 验收，不是 VS Code 桌面导出按钮或窗口交互验收。
- 父代理 `docs/acceptance/pdf-math.md` 原文不改，作为单独对照样本和混合样本中的数学部分。
- 只新增本报告和独立 `.acceptance` 证据。没有修改产品源码、其他 worker 文件、根构建、根包、锁文件、原验收脚本或固定 VSIX，也没有执行 Git 操作。

## 实测结果

五份 PDF 共 **12 页**，均用 Poppler 110 DPI 渲染并逐页查看；另检查长公式首尾的 600 DPI 局部及中文标点的 300 DPI 局部。PDF.js 提取正文和文字坐标；pypdf 读取长公式的实际 PDF 裁剪区域。不是仅凭 `%PDF-`、文件大小或文本搜索宣布通过。

| 样本 | 真实输出 | 文本／资产证据 | 像素结论 |
| --- | --- | --- | --- |
| `long-table`：180 行、3 列 | 170,101 字节，5 页 | 540 个单元格标记各出现一次；总计 545 个预期标记无缺失；每页三列表头都重复 | 5 页均查看，行序连续、无覆盖，末段完整；此样本通过 |
| `wide-table`：18 列、8 行 | 50,502 字节，1 页 | 164 个标记均可提取，却有 136 对相邻单元格文字框实质重叠 | **未通过**：字形相互覆盖，最后一列越入右页边距 |
| `long-math`：24 个分式的块公式、16 个根式的行内公式 | 65,995 字节，1 页，2 SVG | 9 个正文标记齐全；SVG 中恰有 24 个 `mfrac`、16 个 `msqrt`；无 `merror`；尾标记所需字形齐全 | 放大可见首项及 `Ω_TAIL = 997`、`Γ_INLINEEND = 991`；未见首尾截断，但尺寸和行内段落排版未通过 |
| `mixed-cn`：50 段中英混排、BOM/CRLF/frontmatter、原数学样本 | 112,533 字节，3 页，13 SVG | 50 段完整句子逐段匹配；54 个标记无缺失；metadata 未出现在正文；无 NUL/替代字符 | 3 页均查看，中文、标点及数学未见缺字、覆盖或尾段丢失；此样本通过 |
| `parent-math`：父代理原数学样本 | 96,443 字节，2 页，13 SVG | 11 个正文标记齐全；13 个 SVG 均无 `merror` | 两页均查看，正常分式、矩阵、cases、aligned、中文条件与最终正文保留；此样本通过 |

长表的实际分页行范围：`1–39`、`40–79`、`80–119`、`120–159`、`160–180`。页 5 包含 `L180A/B/C`、`LONGTABLEEND` 和“中文末段保留。”。

## 已确认缺陷：宽表成功导出却覆盖内容

重现文件：`.acceptance/pdf-content-052-review/wide-table/source.md`。18 个列头为 `H01…H18`，8 行使用短单元格 `W01C01…W08C18`，不依赖图片、HTML、复杂 Markdown 或异常长单词。

证据：

- 页面：`.acceptance/pdf-content-052-review/wide-table/page-1.png`；PDF：同目录 `output.pdf`。
- PDF 文字坐标：同目录 `page-1-text.json`；原始与审核汇总：`evidence.json`、上级 `audited-evidence.json`。
- 第一行 `W01C01` 从 `x=56.02362pt` 开始，宽 **39.228pt**；`W01C02` 从 `x=83.42519pt` 开始。相邻列起点仅隔 **27.40157pt**，文字横向重叠 **11.82643pt**。8 行各有 17 对相邻覆盖，共 **136 对**，PNG 中也直接可见字形交叠。
- 最后一列文字右端为 **561.0784pt**，正文／表格预期右边界约 **544.25198pt**，侵入右页边距约 **16.82642pt**。它仍在 A4 纸面宽度 595.2756pt 内，所以单纯检查“文字有没有出纸面”也会漏报。
- 实际生成的 `output.typ` 将 18 列全部分配为 `1fr`，单元格 inset 为 5pt。结合上述坐标，可将问题定位为等分列宽容不下未断开的单元格文本，当前输出未解决或拒绝该溢出；这不是 Markdown 源文单元格丢失。

结论：**导出成功及文本完整不代表可读内容完整**。后续修复需要明确宽表的换行、列宽、页面方向或拒绝策略，并以“无字形覆盖”作为回归断言。本批没有选定或实现产品修复，需父代理分配写集后再处理。

## 长公式：内容证据与排版问题分开

两份公式 SVG 的实际结构：

| 资产 | SVG 尺寸与 viewBox | 内容核对 | 实际 PDF 图形区域 |
| --- | --- | --- | --- |
| `asset-1.svg` | `281.843ex × 5.646ex`，`0 -1604.5 124574.5 2495.5` | 24 个分式、310 个带 `data-c` 的字形实例，含终端 Ω/TAIL/997 所需字形 | 约 **493.230 × 9.881pt** |
| `asset-2.svg` | `215.24ex × 3.086ex`，`0 -947 95136 1364` | 16 个根式、140 个带 `data-c` 的字形实例，含终端 Γ/INLINEEND/991 所需字形 | 约 **493.230 × 7.072pt** |

实际 Typst 源将两图宽度都约束为 `493.23pt`。块公式总高不到正文 10.5pt 字号，包含上下分式与下标，正常页面比例下很小；行内长公式占一整行时，前一行的“中文行内公式前”被两端对齐拉开。均有 `long-math/page-1.png` 证据。

600 DPI 的 `starts-600dpi.png`、`tails-600dpi.png` 可见首项、最后分式／根式及完整方框尾标记，正文前后标记也全部保留。此证据支持“本样本未观察到首尾截断”，不能扩大为每一个数学字形都已做逐像素等价验证，也不能宣称任意 LaTeX 通过。数学 SVG 轮廓不会作为普通 PDF 文本被提取，本报告未用正文文本搜索来替代数学内容检查。

## 排除的一项几何误报

`mixed-cn` 中检测到的 100 对文字运行边界框重叠，均发生在中文标点附近。例如“混排，标点‘引号’”与后面的顿号／括号运行，文字框约重叠半个全角字符的宽度。这不能直接判为字形覆盖：300 DPI 的 `mixed-cn/punctuation-300dpi.png` 和三张整页图中标点与正文清晰，50 段全文也逐段匹配。此处按标点挤压的边界框重叠处理；它与宽表字形真正互相覆盖的像素证据不同。

## 可重跑证据

本地审查工具与原始输入保存在 `.acceptance/pdf-content-052-review/`：

- `review.cjs`：先核对固定 VSIX 哈希，从已解包的固定包执行五组 export，保存 Markdown、Typst、SVG、PDF、文本坐标、PNG 和 `summary.json`。
- `audit-evidence.py`：对现有输出复核长表单元格出现次数、分页、完整中文段落、宽表几何和 PDF 公式区域，写入 `audited-evidence.json`；依赖当前验收环境已有 Pillow、pypdf。
- 每组子目录都有 `source.md`、`output.pdf`、`output.typ`、`text.txt`、`page-*-text.json`、`page-*.png`、`evidence.json`。数学样本另保留所有 SVG。

在仓库根目录重跑（不构建根 `out`、不覆盖 VSIX）：

```powershell
Get-FileHash dist/one-markdown-0.0.1.vsix -Algorithm SHA256
node .acceptance/pdf-content-052-review/review.cjs
```

该脚本要求解包内容仍位于上述 `package/extension`，且命令行可找到 Poppler `pdftoppm`；复核 JSON 及 PDF.js 使用既有本地开发依赖。工具产物目录未纳入产品包，也不是桌面宿主自动测试。没有运行 root build/package 或产品修复测试；本批结论仅针对上述固定包、输入和实测输出。

## 0.0.3 宽表修复复验

后续修复通过 Typst 实际字体测量列宽，对普通文本和代码按 grapheme 换行，
保持正文字号；富文本原子内容放不下时明确拒绝。嵌套表按实际容器宽度复核，
表格溢出和 emoji 缺字预检都返回具体错误码及零起始 Markdown 源行。

父代理独立执行 `pnpm check` 和重建后的 **231/231** 全套测试，确认：

- 18 列宽表 144 个单元格分片全部重建、0 重叠、最小字号 10.5pt，末段保留。
- 180 行长表仍为 5 页，每页重复表头，540 个单元格各出现一次。
- 已测中文、代码、短富文本、链接、组合音标、嵌套表和表内公式保留。
- 容器或富文本超宽返回 `table-layout-overflow`，缺字预检返回
  `table-glyph-unsupported`；原 Markdown 与 source hash 不变。
- 父代理查看宽表修复 PNG，未见旧版相邻列字形覆盖。

候选 `one-markdown-0.0.3.vsix` 为 21,711,165 字节，SHA-256：
`277b5202abb17141ddc6cc7251160784928d6f4af48e51ac1a27a6e3ce7d0fa9`。
其 15 个运行时/资源文件均与父代理新构建逐字节一致。父代理还从该包实际
worker 导出正常数学样本和表内脚注；不是仅检查文件头或编译成功。

证据：`.acceptance/parent-pdf-layout-root-tests.log`、
`.acceptance/table-layout-fix/wide-fixed-evidence.json`、
`.acceptance/table-layout-fix/typed-error-evidence.json` 及
`.acceptance/parent-package-054/`。

本节修复宽表问题，不撤销前文的 0.0.1 历史结果，也不把极长公式的过度缩小、
原生导出按钮或跨平台交互计为通过。宽富文本和 emoji 的完整排版仍不支持。
