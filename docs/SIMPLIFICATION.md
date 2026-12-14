# One Markdown 精简版迁移说明

适用于 0.9.5 之后的开发分支。升级不会主动清理历史数据。**跨会话草稿在升级后无法直接恢复**，请先在旧版打开相关表格，将需要保留的修改应用到源码并保存。需要保留的自定义 PDF 方案也请先记录参数。

## 设置迁移

| 原设置或操作 | 现在的用法 |
|---|---|
| `oneMarkdown.writingStatus` | 执行「查看写作统计」，统计选区或整篇文档的汉字、单词、标题、表格、代码块和任务完成数。已取消阅读时间估计和后台统计。 |
| `mde.table.persistDrafts` | 同一打开文档内可以恢复未提交的表格修改。关闭文档、重载窗口或重启 VS Code 前请应用并保存。 |
| `oneMarkdown.customThemeFolder` | 使用「导入 Markdown 主题」选择一个 JSON 文件。旧版生成的主题集合文件仍可读取，可用 `oneMarkdown.customThemeName` 选择其中一个主题。源文件夹不再自动合并或监听。 |
| 工作区 PDF 排版方案 | 在 VS Code 设置中选择 `mde.export.preset` 的 `report`、`compact` 或 `custom`，其余参数使用 `mde.export.*`。检查字体已移到「检测和选择 PDF 编译器」。 |
| 中文写作建议 | `oneMarkdown.chineseHints` 独立控制标点、间距、单位及用户术语提示。仅打开技术诊断不会启动中文写作提示。 |

已删除的设置可从设置文件中手动移除。图片转换仍保留原图、按比例缩小、格式转换、批内去重和当次结果。需要裁剪请使用外部图片工具。旧转换记录及其回收站操作已移除，插件不会替你删除转换副本。

## 操作入口

- 资源管理器聚焦文档结构、章节、文档链接和反向链接。任务、图片和模板从 One Markdown 操作面板访问。
- 表格保留可视化编辑、排序、填充、转置、编号、CSV 和 TSV。数值汇总交给电子表格工具。
- 技术文档保留接口规范、验证报告两个起始模板。寄存器仍可用 WaveDrom 模板、寄存器工具和 SVD 工作流。书稿工具移除了 Git 短标识插入。
- 已移除的命令为 `mde.table.summary`、`mde.exportProfiles`、`mde.theme.export`、`mde.theme.importFolder` 和 `mde.theme.reloadFolder`。之前开发分支中的 `mde.theme.files` 已收敛为 `mde.theme.import`。请更新自定义快捷键和置顶项。

## Before upgrading

Apply table drafts in the old version and save the Markdown file. Record any saved PDF layout values you need, then set them under `mde.export`. Old profiles and conversion history are no longer read. Import a single JSON theme file with `mde.theme.import`. Existing collection files are supported. Edit source JSON directly to share a theme. Writing statistics run on demand. The extension leaves existing files and previously stored data in place.
