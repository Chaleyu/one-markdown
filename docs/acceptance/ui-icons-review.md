# one-markdown 0.4.4 图标验收

父代理独立检查，2026-10-31。

- 对照源码和本机 VS Code 1.144 Codicon CSS 核验全部九个命令图标，均存在；没有新增字体包或复制第三方品牌素材。
- 标题栏仍是原有五个操作，顺序未变，完整命令名称保留。
- 独立查看 `.acceptance/ui-044/dark-default.png` 与 `light-default.png`：实际 VS Code 中五个操作以紧凑图标显示，长名称不再占据标题栏；深浅主题的颜色跟随宿主。
- 命令标题及无障碍名称已由宿主 accessibility tree 检查。实际鼠标悬浮事件和窄窗口未完成实测，不把它们记为通过。
- `node scripts/verify-command-icons.mjs` 成功，本机 Codicon 校验为 true。
- 独立检查候选 `dist/one-markdown-0.4.4.vsix`：包名 one-markdown，九项命令含图标，五项标题栏入口。
- 检查时安装包 21,476,737 字节，SHA-256 `10f59e67b038a713e68b7fba6ebce6c96aab3a1df485539a50df7ed680e7b018`。以后若重新打包，需重新记录哈希。

本次只改图标呈现，PDF 数学功能沿用0.4.3已核验路径；不把图标检查当作原生可视 Editor、输入法或跨平台验收。尚未发布到市场。
