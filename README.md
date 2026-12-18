# NeonMark

霓虹电玩风格的 Markdown 查看 / 编辑器（macOS · Electron）。

三种模式随时切换——实时编辑、分栏对照、源码；实时模式下直接在渲染内容上改（语法标记隐藏，像 Typora 那样），`⌘V` 直接贴图，图片自动存进文档同目录的 `imgs/`；快捷键与 Typora 保持一致。

![实时模式](docs/screenshots/live.png)

## 截图

| 分栏模式 | 源码模式 |
| --- | --- |
| ![分栏模式](docs/screenshots/split.png) | ![源码模式](docs/screenshots/source.png) |

### 直接编辑

点一下渲染出来的段落、标题、列表或表格就能直接改，语法标记不显示；光标落在表格单元格里时会浮出工具条，可以增删行列、改对齐、删除整张表。

![直接编辑](docs/screenshots/editing.png)

| 贴图 | 快捷键速查 |
| --- | --- |
| ![贴图](docs/screenshots/paste.png) | ![快捷键速查](docs/screenshots/shortcuts.png) |

### 主题

| 极光玻璃 | 纸感杂志 | 深空夜航 |
| --- | --- | --- |
| ![极光玻璃](docs/screenshots/theme-aurora.png) | ![纸感杂志](docs/screenshots/theme-paper.png) | ![深空夜航](docs/screenshots/theme-midnight.png) |

### 字体

| 楷体 | 娃娃体 |
| --- | --- |
| ![楷体](docs/screenshots/font-kaiti.png) | ![娃娃体](docs/screenshots/font-wawati.png) |

## 功能

- **三种模式**：实时编辑（直接在渲染结果上修改，语法标记隐藏）、分栏（源码与预览同步滚动）、源码（CodeMirror 语法高亮）。
- **直接编辑**：回车拆块、块首退格并回上一段、块尾 `Delete` 并入下一段；`Esc` 撤销本次修改、`⌘↵` 结束编辑；公式、HTML、分割线这类没法直接改的块，以及 `⌥`+点击，仍然打开源码卡片。
- **表格**：单元格里直接改，`Tab` / `Shift+Tab` 移动单元格，末格 `Tab` 或 `Enter` 自动加行；工具条可在上方/下方插行、左侧/右侧插列、删行、删列、左中右对齐、删除表格。
- **贴图**：`⌘V` 贴剪贴板截图、拖放图片、工具栏选图；图片存到文档同目录的 `imgs/`，正文插入相对路径。
- **Typora 快捷键**：`⌘1–⌘6` 标题、`⌘B` 加粗等，全部由菜单 accelerator 驱动。
- **外观**：4 套主题、16 种正文字体、5 种等宽字体、字号可调。
- **排版**：彩色表头表格（左中右对齐）、代码高亮、KaTeX 公式、可勾选的任务清单、引用、分割线。
- **导航**：左侧大纲跳转、图片灯箱、专注模式。
- **安全**：`contextIsolation` + `sandbox`，渲染输出经 DOMPurify 净化。
- **无音效**：界面不带任何声音。

## 快捷键

| 功能 | 快捷键 |
| --- | --- |
| 实时 / 分栏 / 源码 | `⌘⌥1` / `⌘⌥2` / `⌘⌥3` |
| 源码 ↔ 实时 | `⌘/` |
| 撤销本次编辑 / 结束编辑（实时模式） | `Esc` / `⌘↵` |
| 标题 1–6 / 正文 | `⌘1`–`⌘6` / `⌘0` |
| 加粗 / 斜体 / 下划线 / 删除线 | `⌘B` / `⌘I` / `⌘U` / `⌘⇧X` |
| 行内代码 / 代码块 | `⌘E` / `⌘⇧K` |
| 链接 / 图片 / 表格 | `⌘K` / `⌘⇧I` / `⌘⇧T` |
| 引用 / 分割线 | `⌘⇧Q` / `⌘⇧H` |
| 无序 / 有序 / 任务列表 | `⌘⇧U` / `⌘⇧O` / `⌘⇧L` |
| 增加 / 减少缩进 | `⌘]` / `⌘[` |
| 下一个主题 / 下一个字体 | `⌘⌥T` / `⌘⌥F` |
| 字号增大 / 减小 | `⌘=` / `⌘-` |
| 大纲 / 专注 / 查找 | `⌘⌥O` / `⌘⇧F` / `⌘F` |
| 快捷键速查 | `⌘⇧/` |

应用内按 `⌘⇧/` 可随时调出完整速查表。

## 运行与构建

```bash
npm install          # 安装依赖
npm start            # 开发运行
npm test             # 冒烟自测（真实 Electron，产物在 tests/out/）
npm run shots        # 重新生成 docs/screenshots/
npm run package      # 打包 dist/NeonMark.app 与 dist/NeonMark.zip
```

Electron 二进制下载慢或失败时，改用镜像：

```bash
ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/ npm install
```

## 目录结构

```
src/main.js            主进程：窗口、菜单、文件读写、图片落盘
src/preload.js         受控 API（contextBridge）
src/shared/options.js  主题 / 字体 / 字号
src/renderer/          渲染层：index.html、css/、js/、vendor/
build/vendor.js        生成 src/renderer/vendor
build/make-icon.sh     assets/icon.svg → icon.icns
build/package.sh       打包 .app / .zip
tests/smoke.js         冒烟自测
tests/shots.js         生成 README 截图
sample/demo.md         演示文档
docs/screenshots/      README 用图
```

## 技术栈

Electron 45 · marked · DOMPurify · KaTeX · highlight.js · CodeMirror 5

## 说明

- 仓库只包含源码与构建脚本；`node_modules/`、`dist/`、`tests/out/` 不入库。
- 第三方前端库已随源码放在 `src/renderer/vendor/`，运行时不需要 `node_modules`。
- 打包产物是 ad-hoc 签名的 `.app`；从别处下载的 zip 首次打开可能需要右键 → 打开。
