VS Code Find/Replace 悬浮框功能与快捷键核对清单

整理日期：2026-12-08。状态：用户已要求开始实现；本文件保留 VS Code 原有行为的对照清单，插件当前支持范围、思源适配差异及测试方法见项目根目录 README.md。

本清单针对桌面 VS Code 编辑器右上角的 Find/Replace，搜索范围为当前编辑器文档。工作区 Search、Search Editor、终端搜索另有界面和命令。依据官方文档及 `microsoft/vscode` 的 `a0a27bd31de88356f7d2987455c630a646d66462` 提交整理；这是本次核对的 `main` 快照，不表示用户安装版本的行为已经实测。

快捷键均为默认键位。`Cmd` 表示 macOS Command，`Option` 表示 macOS Alt，`Ctrl` 在 macOS 上仍指 Control。自定义键位、键盘布局、系统占用和扩展可能改变实际触发结果。下表中“编辑器上下文”包括正文及其 Find/Replace 控件，不表示应用中任意位置都生效。

外观的结构示意如下，文字按钮仅用来标识位置，实际使用 VS Code 图标：

```text
▾  [ Find                         Aa  ab  .* ]  3 of 12  ↑  ↓  [选区]  ×
   [ Replace                             AB ]  [替换] [全部替换]
```

Find 的功能清单：

| 编号 | 功能 | 应核对的行为 |
| --- | --- | --- |
| F01 | 当前文档查找 | 在当前编辑器的整份文本模型中搜索，包括当前视口外的文本。 |
| F02 | 边输入边查找 | 默认实时更新结果；可以配置为按 Enter 才执行。 |
| F03 | 普通文本查找 | 正则关闭时按字面量处理输入。 |
| F04 | Match Case | `Aa` 开关控制大小写敏感。 |
| F05 | Match Whole Word | `ab` 开关控制完整词匹配；边界与 `editor.wordSeparators` 等文本模型规则有关，不能简单等同于中文分词。 |
| F06 | Use Regular Expression | `.*` 开关支持正则；编辑器内采用 JavaScript RegExp 相关语义，含分组、字符类、量词、锚点等。 |
| F07 | 正则校验 | 非法表达式显示输入校验错误，不执行有效替换。 |
| F08 | 全部命中与当前命中高亮 | 当前项和其他项使用不同装饰；跳转时选择并显示当前命中。 |
| F09 | 数量与序号 | 显示当前项/总数；无匹配时显示本地化的 No results；当前索引未知时可能显示 `?`。 |
| F10 | 上一个/下一个 | 按文档顺序导航；默认到边界后循环，可以关闭循环。 |
| F11 | Find in Selection | 只搜索选区并显示范围装饰；源码支持多个选区。替换也受同一范围限制。 |
| F12 | 自动带入查询 | 默认打开 Find 时带入非空单行选区，或无选区时带入光标处单词；支持关闭或仅从非空选区带入。多行选区与专门的 Find with Selection 命令应区分。 |
| F13 | 多行查找 | 粘贴多行文本或在输入框内插入换行；输入框随内容增高。 |
| F14 | 查找历史 | 独立保存查询历史，可以向前/向后浏览；默认按工作区持久化。 |
| F15 | 内容变化后更新 | 文档编辑、替换后重新计算命中及装饰。 |
| F16 | Go to Match... | 命令允许输入序号直接跳到某项，无默认快捷键；源码还接受负数倒数索引。 |
| F17 | Select All Occurrences of Find Match | 将当前查询的匹配转换为编辑器多选区；需要多光标编辑能力。 |
| F18 | 结果概览 | overview ruler 和 minimap 同步显示命中位置，属于编辑器联动效果。 |
| F19 | 大量命中处理 | 本次源码的 `MATCHES_LIMIT` 为 19999；计数可显示 `19999+`，高亮有上限，不能把它直接解释为全文查询/替换仅处理这些项。 |

来源：[官方功能说明](https://code.visualstudio.com/docs/editing/codebasics#find-and-replace)、[查询与导航](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findController.ts)、[匹配模型](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findModel.ts)、[匹配装饰](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findDecorations.ts)、[文本搜索语义](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/common/model/textModelSearch.ts)。

Replace 的功能清单：

| 编号 | 功能 | 应核对的行为 |
| --- | --- | --- |
| R01 | 展开/收起 Replace | 左侧箭头切换第二行；Replace 命令可以直接展开。 |
| R02 | 替换当前项 | 当前选择确为匹配项时执行替换，再更新匹配；选择未落在匹配上时会先定位匹配。 |
| R03 | 跳过当前项 | 使用“下一个”导航继续，没有单独的 Skip 按钮。 |
| R04 | 全部替换 | 对当前查询和范围内的命中统一执行；编辑器内路径直接执行，没有逐项确认流程。 |
| R05 | 空字符串替换 | Replace 留空可删除匹配文本；Find 为空则不构成有效查询。 |
| R06 | Preserve Case | `AB` 开关按匹配项调整替换文本大小写，例如 `foo / Foo / FOO` 配合 `bar` 得到 `bar / Bar / BAR`。 |
| R07 | 正则捕获组替换 | 支持 `$1`～`$99`；`$0`、`$&` 表示整个匹配；`$$` 表示字面量 `$`。 |
| R08 | 正则替换转义 | `\n`、`\t`、`\\` 分别表示换行、制表符、反斜杠；这些特殊替换语法由正则模式启用。 |
| R09 | 捕获组大小写转换 | `\u$1`、`\l$1` 转换捕获组首字符；`\U$1`、`\L$1` 转换后续捕获组字符。 |
| R10 | 多行替换 | 支持实际多行文本粘贴及输入框内插入换行。 |
| R11 | 替换历史 | 与查询历史独立保存、浏览和配置。 |
| R12 | 撤销/重做 | 通过编辑器撤销栈处理；一次 Replace All 作为一次编辑命令，两侧设置 undo stop。 |
| R13 | 只读状态 | 只读编辑器仍可查找，Replace 入口受到限制。 |

补充边界：Preserve Case 不等于任意命名风格转换；源码对 `-`、`_` 分段且段数相等的情况另有处理。正则替换解析器只明确处理上表列出的形式，不应把 JavaScript `String.replace` 的所有替换语法直接作为兼容承诺，例如 `$<name>` 不能从 JavaScript 的支持情况推导为本控件支持。

来源：[替换模型与撤销边界](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findModel.ts)、[替换语法解析器](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/replacePattern.ts)、[Preserve Case 实现](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/base/common/search.ts)。

直接操作 Find/Replace 的默认快捷键：

| 编号 | 操作 | Windows / Linux | macOS | 生效条件或说明 |
| --- | --- | --- | --- | --- |
| K01 | 打开/聚焦 Find | `Ctrl+F` | `Cmd+F` | 可用编辑器。 |
| K02 | 打开 Replace | `Ctrl+H` | `Cmd+Option+F` | 可编辑文档；焦点位置还取决于原先焦点及选区。 |
| K03 | 关闭悬浮框并返回正文 | `Esc`，也支持 `Shift+Esc` | 相同 | 悬浮框显示且处于编辑器上下文。 |
| K04 | 下一个匹配 | `F3` | `Cmd+G`，也支持 `F3` | 编辑器上下文。 |
| K05 | 上一个匹配 | `Shift+F3` | `Cmd+Shift+G`，也支持 `Shift+F3` | 编辑器上下文。 |
| K06 | 下一个匹配 | `Enter` | `Enter` | Find 输入框有焦点。 |
| K07 | 上一个匹配 | `Shift+Enter` | `Shift+Enter` | Find 输入框有焦点。 |
| K08 | 切换 Match Case | `Alt+C` | `Cmd+Option+C` | 编辑器上下文。 |
| K09 | 切换 Match Whole Word | `Alt+W` | `Cmd+Option+W` | 编辑器上下文。 |
| K10 | 切换 Use Regular Expression | `Alt+R` | `Cmd+Option+R` | 编辑器上下文。 |
| K11 | 切换 Find in Selection | `Alt+L` | `Cmd+Option+L` | 开启时需要有效选区。 |
| K12 | 切换 Preserve Case | `Alt+P` | `Cmd+Option+P` | 编辑器上下文。 |
| K13 | 替换当前项 | `Ctrl+Shift+1` | `Cmd+Shift+1` | 悬浮框显示，编辑器上下文。 |
| K14 | 替换当前项 | `Enter` | `Enter` | Replace 输入框有焦点。 |
| K15 | 全部替换 | `Ctrl+Alt+Enter` | `Cmd+Option+Enter` | 悬浮框显示，编辑器上下文。 |
| K16 | 全部替换的 macOS 附加键位 | 无 | `Cmd+Enter` | 仅 Replace 输入框有焦点。 |
| K17 | 选择当前查询的所有匹配 | `Alt+Enter` | `Option+Enter` | 悬浮框显示，编辑器上下文；生成多选区。 |
| K18 | 输入实际换行 | `Ctrl+Enter` | `Ctrl+Enter` | Find/Replace 输入框有焦点；macOS 是 Control，不是 Command。 |
| K19 | 上一条/下一条历史 | `↑` / `↓`；亦支持 `Alt+↑` / `Alt+↓` | `↑` / `↓`；亦支持 `Option+↑` / `Option+↓` | 输入框有焦点；多行内容中普通方向键优先移动光标，向上需到开头、向下需到结尾才交给历史导航。 |
| K20 | 下一个/上一个控件 | `Tab` / `Shift+Tab` | 相同 | Replace 展开时 Find 中的 Tab 直接进入 Replace，Replace 中 Shift+Tab 返回 Find。 |
| K21 | 保留悬浮框并返回正文 | `Ctrl+↓` | `Cmd+↓` | Find/Replace 输入框有焦点。 |
| K22 | 触发已聚焦的按钮 | `Space` / `Enter` | 相同 | 按钮有焦点；开关组还支持方向键导航。 |
| K23 | 以当前选区/词查找下一个 | `Ctrl+F3` | `Cmd+F3` | 编辑器上下文。 |
| K24 | 以当前选区/词查找上一个 | `Ctrl+Shift+F3` | `Cmd+Shift+F3` | 编辑器上下文。 |
| K25 | Find with Selection | 无默认键位 | `Cmd+E` | 使用选区作为查询，包括多行；不主动将焦点移到 Find 输入框。 |
| K26 | Go to Match... | 无默认键位 | 无默认键位 | 通过命令执行，要求悬浮框显示。 |

源码没有为左侧展开/收起箭头配置独立的默认快捷键。`Ctrl+H` / `Cmd+Option+F` 是打开 Replace 命令，不能据此写成重复按键会收起 Replace。

来源：[Find 命令和快捷键注册](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findController.ts)、[选项快捷键定义](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findModel.ts)、[控件焦点和按键处理](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findWidget.ts)、[历史导航键位](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/platform/history/browser/contextScopedHistoryWidget.ts)。

与查找关联、但依赖正文编辑能力的命令：

| 编号 | 操作 | Windows / Linux | macOS |
| --- | --- | --- | --- |
| E01 | 增加下一个相同文本的选区 | `Ctrl+D` | `Cmd+D` |
| E02 | 将最后一个选区移到下一处匹配 | 先 `Ctrl+K`，再 `Ctrl+D` | 先 `Cmd+K`，再 `Cmd+D` |
| E03 | 选择当前选中文本的全部出现位置 | `Ctrl+Shift+L` | `Cmd+Shift+L` |
| E04 | 选择当前单词的全部出现位置 | `Ctrl+F2` | `Cmd+F2` |
| E05 | 撤销正文替换 | `Ctrl+Z` | `Cmd+Z` |
| E06 | 重做正文替换 | `Ctrl+Y` | `Cmd+Shift+Z` |

`Alt+Enter` 根据当前 Find 查询及其选项选择匹配；`Ctrl+Shift+L` 根据正文选择内容操作，两者不应当合并成一个命令。输入框中的撤销编辑和正文替换的撤销还要区分焦点。

来源：[多光标命令](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/multicursor/browser/multicursor.ts)、[默认快捷键参考](https://code.visualstudio.com/docs/reference/default-keybindings)。

“像素级复刻”需要核对的外观和状态：

| 编号 | 项目 | 核对内容 |
| --- | --- | --- |
| U01 | 定位与结构 | 当前编辑器右上角、两行结构、箭头/输入框/计数/按钮的位置和间距。 |
| U02 | 图标 | 展开/收起、上下箭头、选区、关闭、Replace、Replace All 及四个选项图标。 |
| U03 | 基础样式 | 字体、字号、行高、内边距、边框、阴影、圆角和主题颜色。 |
| U04 | 控件状态 | 默认、hover、focus、active、disabled；输入校验提示与无匹配样式。 |
| U05 | 尺寸变化 | 拖动左侧边界调宽；双击边界在默认宽度与最大可用宽度间切换；多行自动增高；窄编辑器缩减布局。 |
| U06 | 状态转换 | 打开/关闭动画、减少动画设置、展开/收起 Replace、文档切换、关闭后的焦点。 |
| U07 | 提示与可访问性 | Tooltip 显示功能及当前快捷键；键盘操作、焦点框、屏幕阅读器标签及结果播报。 |
| U08 | 内容联动 | 当前/其他命中颜色、选区范围装饰、滚动定位、overview ruler/minimap 标记。 |

本次源码的初始宽度常量是 419 CSS px，样式基础高度是 34 CSS px，Find 输入字号是 13 px；运行时高度会根据输入内容重算。最终像素验收需要固定 VS Code 版本、主题、操作系统、缩放比例和显示语言，不能把这些基础常量当作所有环境的最终尺寸。

空查询会使相关操作禁用；无匹配时导航按钮禁用。当前源码中，非空查询即使无匹配，Replace 按钮也未必置灰，但替换模型不执行内容修改。只读状态另有入口限制。

VS Code 原生悬浮框固定在编辑器右上区域，提供左边界调宽；自由拖动整个面板、额外 Skip 按钮、文件过滤器、全库搜索列表和全局替换 diff 预览不属于该悬浮框的原样结构。

来源：[悬浮框实现](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findWidget.ts)、[悬浮框样式](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findWidget.css)、[官方调宽说明](https://code.visualstudio.com/docs/editing/codebasics#multiline-support-and-find-control-resizing)。

可配置行为也属于完整复刻的候选范围：

| 配置 | 本次源码默认值 | 行为 |
| --- | --- | --- |
| `editor.find.findOnType` | `true` | 输入即搜索；关闭后按 Enter 搜索。 |
| `editor.find.cursorMoveOnType` | `true` | 输入时正文光标跟随匹配。 |
| `editor.find.seedSearchStringFromSelection` | `always` | 选区或光标处单词带入查询；另有 `selection`、`never`。 |
| `editor.find.autoFindInSelection` | `never` | 是否自动启用选区查找；另有 `always`、`multiline`。 |
| `editor.find.loop` | `true` | 到边界后循环。 |
| `editor.find.closeOnResult` | `false` | 显式导航成功后自动关闭；源码还有焦点和是否实际移动等条件。 |
| `editor.find.addExtraSpaceOnTop` | `true` | 显示悬浮框时允许在正文顶部留出额外滚动空间。 |
| `editor.find.history` | `workspace` | 查询历史按工作区保存；可设 `never`。 |
| `editor.find.replaceHistory` | `workspace` | 替换历史按工作区保存；可设 `never`。 |
| `editor.find.globalFindClipboard` | `false` | macOS 共享查找剪贴板集成。 |

Match Case、Whole Word、Regex、Preserve Case 选项也有工作区状态保存；范围状态则会在关闭等操作中清除。来源：[配置定义](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/common/config/editorOptions.ts)、[状态保存与恢复](https://github.com/microsoft/vscode/blob/a0a27bd31de88356f7d2987455c630a646d66462/src/vs/editor/contrib/find/browser/findController.ts)。

参考插件 `famotime/siyuan-sou-easy` 已核对到 `ee1d3d87df4c6dcad4aff2b54b4f28fea05b0a4f`，可作为后续调用思源 API 的入口：

| 用途 | 当前参考代码 |
| --- | --- |
| 请求封装 | `fetchSyncPost`，检查返回 `code`、`msg`、`data`。 |
| 读取文档 | `/api/filetree/getDoc`。 |
| 获取指定块 DOM | `/api/block/getBlockDOMs`。 |
| 检查/展开折叠块 | `/api/block/checkBlockFold`、`/api/block/unfoldBlock`。 |
| 写回块 DOM | `/api/block/updateBlock`，`dataType: 'dom'`。 |
| 编辑器事务 | `protyleInstance.transaction(doOperations, undoOperations)`，当前替换实现已使用此路径。 |

来源：[kernel.ts](https://github.com/famotime/siyuan-sou-easy/blob/ee1d3d87df4c6dcad4aff2b54b4f28fea05b0a4f/src/features/search-replace/kernel.ts)、[store/replacement.ts](https://github.com/famotime/siyuan-sou-easy/blob/ee1d3d87df4c6dcad4aff2b54b4f28fea05b0a4f/src/features/search-replace/store/replacement.ts)。

当前只完成静态源码研究，没有在思源实例中调用写接口，也未验证事务、撤销和编辑器刷新。参考仓库 README 的“无法编辑回退”说明与当前已有事务路径并不完全一致，不能单凭 README 判定当前所有替换路径的撤销能力。其 DOM 替换函数还按单个文本节点定位，不能直接视为支持 VS Code 所有跨格式、跨块和正则捕获组替换语义。来源：[README](https://github.com/famotime/siyuan-sou-easy/blob/ee1d3d87df4c6dcad4aff2b54b4f28fea05b0a4f/README_zh_CN.md)、[editor/replacement.ts](https://github.com/famotime/siyuan-sou-easy/blob/ee1d3d87df4c6dcad4aff2b54b4f28fea05b0a4f/src/features/search-replace/editor/replacement.ts)。

用户审查时还需确定思源中的映射边界：主要操作系统和目标版本/主题；搜索渲染文本还是 Markdown 源码；多块/跨格式匹配、折叠与未加载内容、代码块、表格、引用、嵌入块、数据库的搜索和替换范围；多光标能力；与思源现有快捷键的冲突处理。以上是待决定项，本清单未替用户作出选择。
