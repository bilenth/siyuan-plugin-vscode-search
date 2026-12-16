# 开发、测试与发布

以下命令均在仓库根目录执行。插件使用说明见 [README](../README.md)，历史变更见 [更新记录](CHANGELOG.md)。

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

自由拖动回归位于 `tests/browser/position.spec.ts`，覆盖默认模式、设置即时切换、位置记忆与重载、关闭记忆、调宽、键盘微调和拖动中关闭。验证边界时，分别向四角拖动，检查面板与 `.layout` 四边至少相隔 8 个 CSS 像素。改变停靠栏宽度、展开替换框或输入多行文字后，面板仍应留在区域内。演示截图输出到 `artifacts/preview-free.png`。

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

4. 在思源的 **设置 → 集市 → 已下载 → 插件** 中启用 **页内搜索**。若列表尚未刷新，重启思源。更新已有安装后，关闭再启用插件，以加载新的 JavaScript 和 CSS。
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
7. 测试长文档末尾、折叠标题下和折叠列表中的命中，验证数量及跳转。卸载插件后，高亮与悬浮框应全部清除。
8. 尝试只读文档、块引用及跨块替换，确认限制提示及无部分写入。先修改正文再替换，验证旧匹配不会覆盖新文本。
9. 输入非法正则，检查中文提示；重启思源，核对查询历史和设置恢复。
10. 分别在 Windows / Linux / macOS 上验证快捷键与输入法；目前自动浏览器测试不能代替这部分平台验收。
11. 悬停左侧拖动栏，确认蓝色高亮；拖动后右边界应保持不动。按 Escape 或点击关闭按钮，确认向上收起；立即重新打开时应只有一个悬浮框。启用系统“减少动态效果”后，应直接显示和关闭。
12. 首次启用时确认「自由拖动」和「记住上次位置」均已开启。拖动计数右侧和替换按钮右侧的空白，确认面板移动且不会开启序号输入。单击计数右侧仍可跳转。在输入框内拖选文字，面板应保持原位。重启思源后核对位置恢复。关闭记忆后重新打开，确认从右上角开始。分别在固定和自由模式下切换文档，确认加载期间面板位置稳定。缩小窗口、展开替换或输入多行查询，确认面板仍可见且可操作。
13. 关闭所有文档，打开替换框并输入查找词和替换内容。确认显示「无文档」，替换按钮不可用。打开匹配数不同的两篇文档，切换页签和分屏，检查输入保留、计数更新、旧高亮清除。执行全部替换，确认只修改当前文档。关闭最后一篇文档后应恢复「无文档」。
14. 右键点击文档页签，选择「移动到新窗口」。在简洁窗口分别用快捷键打开查找和替换。两个窗口输入不同的查找词，等历史保存后确认两边的输入和计数均未改变。
15. 首次启用及重新启用插件后，在 **设置 → 快捷键** 中搜索「页内搜索」，核对查找和替换的默认键位。修改其中一个快捷键并清除另一个，重新启用后确认两项设置均保留。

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
artifacts/siyuan-plugin-vscode-search-1.0.2.zip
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

1. 使用公开仓库 [bilenth/siyuan-plugin-vscode-search](https://github.com/bilenth/siyuan-plugin-vscode-search)，默认分支使用 `main`。仓库名与 `plugin.json.name` 一致；集市显示名称为「页内搜索」。
2. `plugin.json.url` 已设为 `https://github.com/bilenth/siyuan-plugin-vscode-search`（不带 `.git` 或末尾 `/`）。发布前运行 `npm run package`，使附件里的清单与源码同步。
3. 将源码、清单、README、许可证、图标和预览图提交到仓库。若本地还未初始化 Git，可在创建空的远程仓库后执行下列命令；`.gitignore` 已排除依赖和构建产物，ZIP 通过 Release 上传。

   ```bash
   git init -b main
   git add .
   git commit -m "发布 1.0.2 更新"
   git remote add origin git@github.com:bilenth/siyuan-plugin-vscode-search.git
   git push -u origin main
   ```

4. 在仓库的 **Releases → Draft a new release** 中，以最新的 `main` 提交创建与 `plugin.json.version` 一致的标签，标题可填写「页内搜索 1.0.2」。上传 `artifacts/package.zip`，发布为正式的 **Latest Release**；不要勾选预发布，也不要停留在草稿。附件文件名必须是 `package.zip`，不能使用 GitHub 自动生成的源码 ZIP 代替。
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

## 参考资料

- [VS Code 功能与快捷键核对清单](research/vscode-find-replace-checklist-2026-12-08.md)记录了原生悬浮框的行为和默认键位。
- [思源 API 调用参考](research/vscode-find-replace-checklist-2026-12-08.md#思源-api-调用参考)列出了「[搜 easy](https://github.com/famotime/siyuan-sou-easy)」使用的接口和编辑器事务示例。
- [第三方来源与许可证](../THIRD_PARTY_NOTICES.md)列出了参考项目和随包分发的 Microsoft Codicons 资源。
