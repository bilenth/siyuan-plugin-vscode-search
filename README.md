# VS Code 风格查找替换 · 思源笔记插件

在当前文档右上角显示 VS Code 风格的 Find/Replace 悬浮框，支持普通文本、正则、选区搜索、多行输入、查询历史和可撤销替换。界面以 VS Code 的 419 CSS px 初始宽度、13 px 输入字号及 Codicons 图标为基准，提供 Dark Modern / Light Modern 配色，以及根据思源深浅模式自动切换。

![本地演示截图](preview.png)

## 当前功能

- `Aa` 区分大小写、`ab` 全字匹配、`.*` 正则、`AB` 保留大小写。
- 当前项与其他命中高亮，当前匹配所在视觉行增加低对比度背景；匹配数量、上下导航、首尾循环、按序号跳转、右侧结果概览。
- 从选区或光标处单词带入查询；选区内搜索和替换。
- 多行查询与替换，支持跨加粗、斜体、链接等行内格式的文本匹配。
- 替换当前项、全部替换、空内容删除；一次全部替换作为一笔思源事务，包含逆操作。
- 正则替换支持 `$1`～`$99`、`$0`、`$&`、`$$`、`\n`、`\t`、`\\`，以及 `\u`、`\l`、`\U`、`\L` 捕获组大小写转换。
- 查询和替换历史独立保存，可关闭保存或清空历史。
- 左边界拖动调宽、双击切换最大宽度、多行自动增高、键盘焦点导航及中文读屏提示。
- 悬浮框默认固定在右上角；可在设置中开启自由拖动，并单独选择是否记住上次的位置。
- `Alt+Enter` 多选匹配，支持同步文本输入、中文输入法、粘贴、退格和删除；`Ctrl+D` 增加下一处匹配。
- 正则在独立 Worker 中执行，超时 2 秒停止，避免复杂表达式冻结思源界面。

## 1.0.0 正式版

- 首个正式版，已完成用户本地测试；保留此前版本的查找、替换、快捷键、自由拖动和第一行序号输入功能。
- 清单和 npm 版本统一为 `1.0.0`；打包时同时生成带版本号的本地安装包和集市使用的 `package.zip`。

## 0.1.4 更新

- 插件显示名改为「VS Code 风格查找替换」。
- 点击第一行 `n / m` 或计数区域后面的空白，在原位置显示 `[n] / m`；序号输入框高 25 CSS px，与单行查找／替换框一致，宽度容纳两位数字，不再增加第三行。
- 输入序号后按 Enter 跳转；按 Esc 或移开焦点取消。支持负数从末尾定位（如 `-1`），也可输入三位及以上的序号；输入框保持紧凑宽度。无效序号在框内提示，不增加面板高度。

更新时，将最新 `dist/` 内的全部文件覆盖到原插件目录，随后在思源中**关闭再启用插件**。本次须同时更新 `plugin.json`、`index.js` 和 `index.css`；若仍显示旧名称或旧界面，重启思源或刷新浏览器页面。

## 0.1.3 更新

- 增加“悬浮框位置”设置，提供“固定在右上角”和“自由拖动”，默认固定；旧版配置升级后保持固定模式。
- 增加“记住上次位置”开关，默认关闭，仅自由模式可用。开启后跨关闭和重启恢复位置；关闭后每次打开从右上角开始。
- 自由模式显示顶部拖动条，可在窗口内移动；输入框、功能按钮和左侧调宽栏各自保持原有作用。窗口缩小、输入多行查询或展开替换时会限制位置，避免面板超出可见范围。

## 悬浮框位置设置

打开思源的 **设置 → 集市 → 已下载 → 插件 → VS Code 风格查找替换的设置**：

| 设置 | 默认值 | 行为 |
| --- | --- | --- |
| 悬浮框位置 | 固定在右上角 | 固定模式沿用原有布局；切换为自由拖动后，顶部出现拖动条 |
| 记住上次位置 | 关闭 | 仅自由模式可用；开启后在当前工作空间保存最后位置，关闭时清除已保存坐标 |

设置修改立即应用于已打开的悬浮框。自由模式下，按住顶部的小拖动条移动；拖动条获得键盘焦点后，可用方向键移动 1 CSS px，按住 Shift 时每次移动 10 CSS px。左边缘仍用于调宽。

不开启位置记忆时，位置只在本次悬浮框打开期间保留；关闭后重新打开、切换文档或重启插件会从右上角开始。开启记忆后，所有文档共用最后保存的位置；切回固定模式会暂时忽略该位置，再切回自由模式时恢复。窗口尺寸或显示缩放变化后，恢复位置会自动限制在当前可见范围内。

## 0.1.2 更新

- 对照提供的 VS Code 截图调整展开箭头位置，结果计数和“无结果”改为左对齐。
- 左侧拖动栏增加可见色条，悬停和拖动时呈蓝色高亮；保留 4 CSS px 的鼠标命中范围，拖动时固定右边界。
- 打开和关闭采用 200 毫秒上下滑入／收起动画，并裁剪超出编辑器顶部的部分。关闭时立即停止交互和搜索，动画结束后移除外壳；快速重新打开不会遗留重影。遵循系统“减少动态效果”设置。
- 校正单行模式 34 CSS px、展开模式 62 CSS px 的高度，输入框 25 CSS px 高度、两行间距、选项按钮间距、输入文字左边距、关闭图标尺寸，以及面板／输入框圆角。
- 深浅配色依据 VS Code [Dark Modern](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/extensions/theme-defaults/themes/dark_modern.json) / [Light Modern](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/extensions/theme-defaults/themes/light_modern.json) 调整；文字、提示和无障碍标签保留中文。

## 0.1.1 更新

- 修复思源中所有按钮图标缺失：图标字体现在内嵌在 `index.css` 中。[思源的插件加载器](https://github.com/siyuan-note/siyuan/blob/master/app/src/plugin/loader.ts) 使用内联 `style` 加载样式，旧版的相对字体路径会错误地指向应用页面目录。
- 当前匹配所在行增加很淡的背景，适配深浅主题；上下导航、滚动和窗口调整时同步定位。软换行按实际视觉行绘制，多行匹配覆盖涉及的各行；表格背景限定在对应单元格。背景不拦截点击，关闭查找时清除，不写入正文。
- 修复修改正文后立即输入查询时可能继续使用旧搜索快照的问题。

## 支持范围和与 VS Code 的差异

目标是思源桌面端与桌面浏览器端。`plugin.json` 声明最低思源版本为 **3.5.7**；发布前仍需在实际使用版本中完成下面的实机验收。本仓库的浏览器演示不包含思源内核。

搜索对象是当前文档的**正文渲染文本**，包括普通段落、标题、列表／引用内部段落、代码块及表格单元格。通过根块 DOM 获取全文，包含尚未滚动加载的块；导航到未显示的块时请求展开并定位。Markdown 标记、文档名称、块属性、数据库字段、嵌入查询结果、PDF 内容及公式源代码不在当前搜索范围中。

| 项目 | 当前处理 |
| --- | --- |
| 跨行内格式替换 | 支持；新文本继承起始文本节点所在的格式，其余结构保留 |
| 跨段落／块匹配 | 可搜索；替换会拒绝整个批次，不自动合并或删除块 |
| 表格 | 支持单元格内部替换；跨单元格分隔边界的替换会拒绝整个批次 |
| 块引用、行内公式等受保护内容 | 不通过普通文本替换改写引用关系或公式结构 |
| 批量替换 | 先检查所有目标，再提交一笔事务；存在不支持的目标时不会先改一部分 |
| 撤销／重做 | 使用思源编辑器事务和原有撤销栈；在正文获得焦点时操作 |
| 多选编辑 | 插件维护多个逻辑选区；支持文本编辑，方向键、正文点击或 Escape 退出。未实现 VS Code 的完整多光标移动、列选择及多选富文本格式命令 |
| 概览 | 提供右侧命中标记；没有重建完整 VS Code minimap |
| 查询量限制 | 最多返回 200000 项，超出后提示缩小范围，不返回可能造成部分替换的截断结果；高亮最多 19999 项 |
| macOS 共享查找剪贴板 | 当前未接入系统共享 Find Pasteboard |
| 像素验收 | 已按提供的约 150% 比例截图校正并检查主要几何尺寸，生成同倍率对照图；系统字体、缩放、中文／英文文案及主题仍会影响像素，尚未确认真实思源与参考图全图逐像素一致 |

写入前会重新读取目标块，核对搜索快照与本地未保存文本，并使用最新 DOM 保留其他格式修改。该校验不是服务端条件更新；跨设备同时编辑同一块仍需实机验证。事务失败时不回退到无法进入编辑器撤销栈的 `/api/block/updateBlock`。提交后会读回检查；若提示尚未确认完成，请先检查文档及撤销记录，再决定是否重试。

## 本地开发与浏览器测试

需要 Node.js **22 或更高版本**。仓库使用 npm，依赖版本由 `package-lock.json` 固定。

```bash
npm ci
npm run typecheck
npm test
npm run preview
```

打开 **http://127.0.0.1:5173**。页面提供可编辑样例、深浅主题切换、查找和替换按钮，左侧可切换悬浮框位置与位置记忆。它使用与插件相同的搜索引擎、界面、位置设置控件和快捷键控制器，在内存中模拟文档事务与撤销，不会连接或修改思源工作空间。

预览会监听源码变化；修改后刷新浏览器。可通过 `PREVIEW_PORT` 环境变量修改端口。关闭终端中的预览服务使用 `Ctrl+C`。

运行浏览器自动测试：

```bash
npx playwright install chromium
npm run test:e2e
```

在缺少浏览器系统库的 Linux 环境中，可执行 `npx playwright install --with-deps chromium`。如果已有 Chromium，可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定可执行文件路径；通常不需要设置。

测试覆盖查询与替换语义、DOM 格式保留、事务预检查，以及浏览器中的焦点、快捷键、多行输入、选区、多选编辑和撤销；另有思源内联 CSS 加载方式下的字体回归，以及当前行背景、软换行、表格和滚动裁剪检查。测试失败时，`test-results/` 中保留 Playwright trace；主题截图输出到 `artifacts/preview-dark.png` 和 `artifacts/preview-light.png`。

外观与交互回归位于 `tests/browser/appearance.spec.ts`，覆盖参考尺寸、计数左对齐、拖动高亮、关闭动画、快速重新打开和减少动态效果；同倍率局部对照图输出到 `artifacts/widget-alignment-dark-150.png` 和 `artifacts/widget-alignment-light-150.png`。

自由拖动回归位于 `tests/browser/position.spec.ts`，覆盖默认模式、设置即时切换、位置记忆与重载、关闭记忆、调宽、键盘微调、窗口边界和拖动中关闭。演示截图输出到 `artifacts/preview-free.png`。

序号跳转回归位于 `tests/browser/match-number.spec.ts`，检查第一行内编辑、输入框尺寸、空白区点击、Enter 跳转、Esc／失焦取消及无效输入。也可在预览中搜索 `hello`，点击 `1 / 7` 或其后空白，输入 `5` 后按 Enter，确认跳到 `5 / 7` 且面板没有增加第三行。

## 安装到本地思源测试

这里的“工作空间”指**包含 `data/` 的目录**，不要传入思源程序安装目录，也不要直接传入 `data/plugins/`。

1. 在思源中查看当前工作空间路径，并启用插件功能。
2. 构建插件：

   ```bash
   npm run build
   ```

3. 将构建产物安装到指定工作空间。Linux / macOS 示例：

   ```bash
   npm run install:local -- --workspace "/path/to/SiYuan-workspace"
   ```

   Windows PowerShell 示例：

   ```powershell
   npm run install:local -- --workspace "D:\SiYuanWorkspace"
   ```

4. 在思源的 **设置 → 集市 → 已下载 → 插件** 中启用 **VS Code 风格查找替换**。若列表尚未刷新，重启思源。更新已有安装后，关闭再启用插件，以加载新的 JavaScript 和 CSS。
5. 打开一篇测试文档，将焦点放到正文，按 `Ctrl+F` / `Cmd+F`，或点击顶栏的搜索图标。

安装脚本只复制插件运行文件到：

```text
<工作空间>/data/plugins/siyuan-plugin-vscode-search/
```

脚本会校验工作空间和目标插件名称，不删除其他插件或用户配置。查询历史与设置通过思源 `loadData` / `saveData` 保存，通常位于 `data/storage/petal/siyuan-plugin-vscode-search/`。

开发时可以持续构建并同步到测试工作空间：

```bash
npm run dev -- --workspace "/path/to/SiYuan-workspace"
```

只监听构建、不复制到思源：

```bash
npm run dev
```

监听模式不会自动重载思源插件。看到“插件构建完成”后，在思源中关闭再启用插件。

## 实机验收步骤

建议在专门的测试文档中准备下列内容；验收时保留思源开发者工具控制台，确认没有插件异常。

```text
Hello hello HELLO hello_world
apple apple apple
item_01 item_02
第一行
第二行
```

1. 展开替换框，确认所有按钮图标正常显示。搜索 `hello`，分别切换大小写和全字匹配，检查数量、高亮及上下导航；当前项所在行应有轻微背景色，切换匹配后随之移动。检查深浅主题、软换行、代码块、表格和滚动时的背景位置。
2. 为一段文字设置加粗和链接，搜索跨格式词并替换，确认其他文字与格式不变。
3. 开启正则，查找 `item_(\d+)`，替换为 `field_$1`；执行全部替换，回到正文一次撤销，再重做。
4. 选中某一段的 `apple apple apple`，打开查找并按 `Alt+L`，验证只替换选区；其他段的 `apple` 保持不变。
5. 使用 `Ctrl+Enter` 输入多行查询和替换文本；注意 macOS 这里也是 **Control**。
6. 查找 `apple` 后按 `Alt+Enter`，输入新文本、粘贴和使用中文输入法，确认所有选区同步修改；Escape 返回正文。
7. 测试长文档末尾、折叠标题下和折叠列表中的命中，验证数量及跳转。测试分屏、切换文档、关闭标签页和卸载插件，高亮与浮框应正确清理。
8. 尝试只读文档、块引用及跨块替换，确认限制提示及无部分写入。先修改正文再替换，验证旧匹配不会覆盖新文本。
9. 输入非法正则，检查中文提示；重启思源，核对查询历史和设置恢复。
10. 分别在 Windows / Linux / macOS 上验证快捷键与输入法；目前自动浏览器测试不能代替这部分平台验收。
11. 悬停左侧拖动栏，确认蓝色高亮；拖动后右边界应保持不动。按 Escape 或点击关闭按钮，确认向上收起；立即重新打开时应只有一个悬浮框。启用系统“减少动态效果”后，应直接显示和关闭。
12. 在插件设置中切换自由拖动，移动面板后关闭再打开，分别验证位置记忆开启／关闭的行为。开启记忆后重启思源，核对位置恢复；再缩小窗口、展开替换或输入多行查询，确认面板仍可见且可操作。

## 快捷键

以下操作要求焦点位于当前正文或查找悬浮框。开启插件的“使用 VS Code 默认快捷键”时，会接管正文内对应键位；其他面板不受影响。若其他插件也接管相同键位，请关闭其中一方的接管，或关闭本插件接管后在思源快捷键设置中为插件命令重新分配按键。

| 操作 | Windows / Linux | macOS |
| --- | --- | --- |
| 查找 | `Ctrl+F` | `Cmd+F` |
| 替换 | `Ctrl+H` | `Cmd+Option+F` |
| 上一个／下一个 | `Shift+F3` / `F3` | `Cmd+Shift+G` / `Cmd+G`，也支持 F3 |
| Find 输入框中的上一个／下一个 | `Shift+Enter` / `Enter` | 相同 |
| 切换大小写／全字／正则 | `Alt+C` / `Alt+W` / `Alt+R` | `Cmd+Option+C/W/R` |
| 切换选区搜索 | `Alt+L` | `Cmd+Option+L` |
| 切换保留大小写 | `Alt+P` | `Cmd+Option+P` |
| 替换当前项 | `Ctrl+Shift+1`；Replace 中 `Enter` | `Cmd+Shift+1`；Replace 中 `Enter` |
| 全部替换 | `Ctrl+Alt+Enter` | `Cmd+Option+Enter`；Replace 中也支持 `Cmd+Enter` |
| 输入换行 | `Ctrl+Enter` | `Ctrl+Enter` |
| 上一条／下一条历史 | `↑` / `↓`，也支持 `Alt+↑/↓` | `↑` / `↓`，也支持 `Option+↑/↓` |
| 保留浮框并返回正文 | `Ctrl+↓` | `Cmd+↓` |
| 选择当前查询全部匹配 | `Alt+Enter` | `Option+Enter` |
| 增加下一处匹配选区 | `Ctrl+D` | `Cmd+D` |
| 将最后一个选区移到下一处 | 先 `Ctrl+K`，再 `Ctrl+D` | 先 `Cmd+K`，再 `Cmd+D` |
| 根据正文选区选择全部匹配 | `Ctrl+Shift+L` / `Ctrl+F2` | `Cmd+Shift+L` / `Cmd+F2` |
| 根据选区／单词查找下一处／上一处 | `Ctrl+F3` / `Ctrl+Shift+F3` | `Cmd+F3` / `Cmd+Shift+F3` |
| 使用选区查询 | 命令入口／打开 Find | `Cmd+E` |
| 关闭 | `Esc` / `Shift+Esc` | 相同 |

多行输入框中，普通上下方向键优先移动光标，到首尾才切换历史。跳转到指定匹配可以点击 `n / m` 及其后计数区内的空白，或在思源命令面板执行“VS Code：跳转到匹配”。第一行变为 `[n] / m` 后，输入序号并按 Enter 跳转；此时 Esc 仅取消序号编辑，保留查找框，移开焦点也会取消。

## 构建和部署安装包

```bash
npm ci
npm run typecheck
npm test
npm run test:e2e
npm run package
```

`npm run package` 会重新构建，并生成：

```text
artifacts/siyuan-plugin-vscode-search-1.0.0.zip
artifacts/package.zip
```

ZIP 根目录直接包含运行文件，没有额外的 `dist/` 层级：

```text
index.js
index.css
search-worker.js
codicon.ttf
plugin.json
icon.png
preview.png
README.md
LICENSE
LICENSE.codicons
THIRD_PARTY_NOTICES.md
docs/research/vscode-find-replace-checklist-2026-12-08.md
```

在另一台机器上部署时，把 ZIP 解压到该机器工作空间的 `data/plugins/siyuan-plugin-vscode-search/`，然后在思源中启用或重新加载插件。不要复制 `node_modules/` 或源码目录。浏览器端连接服务器时，应把运行文件放到**服务器实际使用的工作空间**中，再在浏览器设置中启用插件。

两个 ZIP 内容相同：带版本号的文件用于本地留档，`package.zip` 用作 GitHub Release 附件。

## 发布到思源集市

以下流程依据[思源官方插件模板](https://github.com/siyuan-note/plugin-sample/blob/main/README.zh-CN.md#上架集市)和[社区集市提交说明](https://github.com/siyuan-note/bazaar/blob/main/README.zh-CN.md#提交集市包)。

1. 使用公开仓库 [bilenth/siyuan-plugin-vscode-search](https://github.com/bilenth/siyuan-plugin-vscode-search)，默认分支使用 `main`。仓库名与 `plugin.json.name` 一致；集市显示名称仍为「VS Code 风格查找替换」。
2. `plugin.json.url` 已设为 `https://github.com/bilenth/siyuan-plugin-vscode-search`（不带 `.git` 或末尾 `/`）。发布前运行 `npm run package`，使附件里的清单与源码同步。
3. 将源码、清单、README、许可证、图标和预览图提交到仓库。若本地还未初始化 Git，可在创建空的远程仓库后执行下列命令；`.gitignore` 已排除依赖和构建产物，ZIP 通过 Release 上传。

   ```bash
   git init -b main
   git add .
   git commit -m "发布 1.0.0 正式版"
   git remote add origin git@github.com:bilenth/siyuan-plugin-vscode-search.git
   git push -u origin main
   ```

4. 在仓库的 **Releases → Draft a new release** 中，以最新的 `main` 提交创建标签 `1.0.0`，标题可填写「VS Code 风格查找替换 1.0.0」。上传 `artifacts/package.zip`，发布为正式的 **Latest Release**；不要勾选预发布，也不要停留在草稿。附件文件名必须是 `package.zip`，不能使用 GitHub 自动生成的源码 ZIP 代替。
5. 首次上架时 Fork [siyuan-note/bazaar](https://github.com/siyuan-note/bazaar)，在根目录 `plugins.txt` 中新增一行 `bilenth/siyuan-plugin-vscode-search`，向该仓库 `main` 分支提交 Pull Request（合并请求），按其模板填写说明。待检查、审核和合并后，集市索引会更新；必要时重启思源刷新列表。

提交上架 PR 的账号须为作者或获得作者授权；项目使用的许可证及随包资源应允许集市再分发。首次上架需要审核。检查失败时根据原 PR 的反馈修正，不要重复创建 PR。

后续更新只需同步提升 `plugin.json` 和 `package.json`／`package-lock.json` 的版本，重新打包并发布带 `package.zip` 的正式 Release，无需再提交上架 PR。集市通常每小时拉取更新，进度见 [Stage 工作流](https://github.com/siyuan-note/bazaar/actions/workflows/stage.yml)。

上述 Git 命令使用 SSH 地址，需要已配置 GitHub SSH 密钥；也可使用 HTTPS 地址 `https://github.com/bilenth/siyuan-plugin-vscode-search.git`。已有本地仓库时跳过 `git init`，已有 `origin` 时先检查其地址。本地生成安装包不代表已发布 GitHub Release 或已上架集市。

## 代码结构

```text
src/index.ts             插件生命周期、思源命令、设置和默认快捷键入口
src/siyuan-host.ts       思源文档读取、事务写入、读回校验和导航
src/document.ts          DOM 文本位置映射及保留格式的替换计划
src/search.ts            查询匹配、捕获组替换和大小写处理
src/search-worker.ts     独立搜索线程
src/controller.ts        搜索状态、焦点、历史、快捷键和多选编辑
src/widget.ts            悬浮框界面
src/position-settings.ts  固定／自由拖动与位置记忆设置控件
src/styles.css           样式和主题
demo/                    无思源依赖的浏览器演示
tests/                   语义、事务及浏览器行为验证
scripts/                 构建、预览、本地安装和 ZIP 打包
```

功能依据见 [VS Code 核对清单](docs/research/vscode-find-replace-checklist-2026-12-08.md)。思源接入方式参考 [`famotime/siyuan-sou-easy`](https://github.com/famotime/siyuan-sou-easy)，图标来自 Microsoft Codicons。第三方来源与许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
