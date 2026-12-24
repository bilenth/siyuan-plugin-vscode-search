import { Plugin, Setting, showMessage } from 'siyuan';
import type { IProtyle, Protyle } from 'siyuan';
import { FindController } from './controller';
import { activeEditor, SiyuanHost } from './siyuan-host';
import { restoreState, storedState } from './state';
import type { Settings } from './types';
import { FindWidget, isMac } from './widget';
import { createPositionSettings } from './position-settings';

export default class VSCodeSearchPlugin extends Plugin {
  private state = restoreState(null);
  private controller?: FindController;
  private listeners: (() => void)[] = [];
  private saveTimer?: ReturnType<typeof setTimeout>;
  private saves: Promise<unknown> = Promise.resolve();
  private followFrame?: number;
  private unloaded = false;

  async onload() {
    this.unloaded = false;
    this.state = restoreState(await this.loadData('settings.json').catch(() => null));
    if (this.unloaded) return;
    // 图标只描边，透出顶栏及按钮悬停时的背景。
    this.addIcons(`<symbol id="iconVSCodeFind" viewBox="0 0 32 32">
      <g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
        <path d="M7 2h12l9 9v16a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z"/>
        <circle cx="14.5" cy="14.5" r="5.5"/>
        <path d="m18.5 18.5 4.5 4.5"/>
      </g>
    </symbol>`);
    this.addTopBar({ icon: 'iconVSCodeFind', title: '页内搜索', position: 'right', callback: () => this.launch(false, activeEditor()) });
    for (const replace of [false, true]) {
      const langKey = replace ? 'openReplace' : 'openFind';
      const hotkey = replace ? (isMac() ? '⌥⌘F' : '⌘H') : '⌘F';
      const previous = this.keymap(replace);
      // 旧版注册了空默认值。addCommand 会保留已有 custom，只迁移旧版的空记录。
      if (previous?.default === '' && previous.custom === '' && !previous.bindings) previous.custom = hotkey;
      this.addCommand({
        langKey, langText: replace ? '页内搜索：替换' : '页内搜索：查找', hotkey,
        // editorCallback 会把快捷键限定在编辑器内，普通 callback 同时支持空窗口和命令面板。
        callback: context => this.launch(replace, activeEditor(context?.protyle)),
        when: context => context.source !== 'shortcut' || this.canOpenFrom(document.activeElement),
      });
    }
    this.addCommand({ langKey: 'goToMatch', langText: '页内搜索：跳转到匹配', hotkey: '', callback: () => { void this.controller?.action('goTo'); } });
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || !(event.target instanceof Element)) return;
      const target = event.target;
      const mod = isMac() ? event.metaKey : event.ctrlKey;
      const extra = isMac() ? event.ctrlKey : event.metaKey;
      const key = event.key.toLowerCase();
      const find = mod && !extra && !event.altKey && !event.shiftKey && key === 'f';
      const replace = mod && !extra && !event.shiftKey && (isMac() ? event.altKey && (key === 'f' || event.code === 'KeyF') : !event.altKey && key === 'h');
      if (find || replace) {
        if (!this.state.settings.interceptShortcuts || !this.canOpenFrom(target) || !this.usesDefault(replace)) return;
        event.preventDefault(); event.stopImmediatePropagation();
        this.launch(replace, activeEditor());
        return;
      }
      if (this.controller?.handleKey(event)) return;
      if (!this.state.settings.interceptShortcuts || !target.closest('.protyle-wysiwyg') || target.closest('.b3-dialog')) return;
      const navigate = !event.altKey && !extra && (key === 'f3' || (isMac() && mod && key === 'g'));
      const selections = mod && !event.altKey && !extra && ((key === 'd' && !event.shiftKey) || (key === 'l' && event.shiftKey) || key === 'f2' || (isMac() && key === 'e'));
      if (!navigate && !selections) return;
      const editor = activeEditor();
      if (!editor) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const selectionNavigate = navigate && key === 'f3' && mod;
      this.launch(false, editor, navigate && !selectionNavigate ? (event.shiftKey ? -1 : 1) : 0, selections || selectionNavigate ? event : undefined);
    };
    window.addEventListener('keydown', keydown, true); this.listeners.push(() => window.removeEventListener('keydown', keydown, true));
    this.followEditors();
    this.configureSettings();
  }
  private keymap(replace: boolean) {
    return window.siyuan?.config?.keymap?.plugin?.[this.name]?.[replace ? 'openReplace' : 'openFind'];
  }
  private usesDefault(replace: boolean) {
    const item = this.keymap(replace);
    if (!item) return true;
    if (item.bindings) return !!item.default && Array.isArray(item.bindings.keys) && item.bindings.keys.includes(item.default);
    return item.custom === undefined || item.custom === item.default;
  }
  private canOpenFrom(target: Element | null) {
    if (!target || target.closest('.b3-dialog, .b3-menu, .block__popover, .body--settings')) return false;
    if (target.closest('.vsf-widget, .vsf-multi-input, .protyle-wysiwyg')) return true;
    return !target.closest('input, textarea, select, [contenteditable=true], [role=textbox], .layout__dock, .sy__search');
  }
  private followEditors() {
    const follow = (editor: Protyle | undefined) => {
      if (this.controller) this.launch(this.controller.view.expanded, editor, 0, undefined, true);
    };
    const schedule = () => {
      if (!this.controller || this.followFrame !== undefined) return;
      this.followFrame = requestAnimationFrame(() => {
        this.followFrame = undefined;
        if (this.controller) follow(activeEditor());
      });
    };
    for (const name of ['switch-protyle', 'click-editorcontent'] as const) {
      const listener = (event: CustomEvent<{ protyle: IProtyle }>) => {
        if (this.controller) follow(activeEditor(event.detail.protyle));
      };
      this.eventBus.on(name, listener); this.listeners.push(() => this.eventBus.off(name, listener));
    }
    // 静态加载事件也会来自后台页签，等布局完成后只跟随当前显示的文档。
    this.eventBus.on('loaded-protyle-static', schedule);
    this.listeners.push(() => this.eventBus.off('loaded-protyle-static', schedule));
    const destroy = (event: CustomEvent<{ protyle: IProtyle }>) => {
      const closed = event.detail.protyle;
      if (closed.element === this.controller?.host?.element) {
        follow(activeEditor(undefined, closed));
        schedule();
      }
    };
    this.eventBus.on('destroy-protyle', destroy); this.listeners.push(() => this.eventBus.off('destroy-protyle', destroy));
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest('.protyle-wysiwyg')) schedule();
    };
    document.addEventListener('focusin', focus);
    this.listeners.push(() => document.removeEventListener('focusin', focus));
  }
  private launch(replace: boolean, editor: Protyle | undefined, direction = 0, replay?: KeyboardEvent, follow = false) {
    const previous = this.controller;
    const host = previous?.host;
    if (previous && host?.element === editor?.protyle.element && host?.rootId === editor?.protyle.block.rootID &&
        host?.content === editor?.protyle.wysiwyg?.element) {
      if (!follow) previous.refocus(replace);
      return;
    }
    const controller = new FindController(editor ? new SiyuanHost(editor) : undefined, this.state, `/plugins/${this.name}/search-worker.js`,
      () => this.scheduleSave(), () => { if (this.controller === controller) this.controller = undefined; }, previous?.detach());
    this.controller = controller;
    controller.view.onHostHidden = () => {
      if (this.controller === controller) this.launch(controller.view.expanded, activeEditor(), 0, undefined, true);
    };
    void controller.open(replace, !follow && (!direction || !this.state.query), !follow && !direction && !replay).then(async () => {
      if (this.controller !== controller) return;
      if (direction) await controller.navigate(direction);
      if (replay && editor) { editor.focus(); controller.handleKey(replay); }
    }).catch(error => {
      if (this.controller === controller) showMessage(error instanceof Error ? error.message : '无法打开查找框。', 5000, 'error');
    });
  }
  private scheduleSave() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.save(), 400); }
  private save() {
    this.saveTimer = undefined;
    const snapshot = structuredClone(storedState(this.state));
    this.saves = this.saves.catch(() => undefined).then(() => this.saveData('settings.json', snapshot)).catch(() => {
      if (!this.unloaded) showMessage('查找设置保存失败，请检查工作空间是否可写。', 4000, 'error');
    });
  }
  // 思源默认会在其他窗口保存数据后重载插件。同步历史和设置，保留本窗口正在编辑的查询。
  async onDataChanged() {
    const data = await this.loadData('settings.json').catch(() => null);
    if (this.unloaded || !data || typeof data !== 'object' || this.saveTimer !== undefined) return;
    const shared = restoreState(data);
    const previous = this.state.settings;
    const view = this.controller?.view;
    if (view) {
      this.state.queries = shared.queries;
      this.state.replacements = shared.replacements;
      this.state.settings = shared.settings;
      this.state.position = shared.position;
    } else Object.assign(this.state, shared);
    if (JSON.stringify(previous) === JSON.stringify(shared.settings)) return;
    this.configureSettings();
    view?.setTheme(shared.settings.theme);
    if (previous.positionMode !== shared.settings.positionMode || previous.rememberPosition !== shared.settings.rememberPosition) {
      view?.setPositionSettings(shared.settings, shared.position);
    } else view?.layout();
  }
  private configureSettings() {
    this.setting = new Setting({ width: '620px' });
    for (const item of createPositionSettings(this.state, () => {
      this.controller?.view.setPositionSettings(this.state.settings, this.state.position); this.scheduleSave();
    })) this.setting.addItem(item);
    const booleans: [keyof Settings, string, string][] = [
      ['interceptShortcuts', '使用 VS Code 默认快捷键', '优先响应查找、替换等默认键位。关闭后由思源分派快捷键，可在思源快捷键设置中修改或清除绑定。'],
      ['findOnType', '输入时搜索', '关闭后按 Enter 执行搜索。'],
      ['cursorMoveOnType', '输入时定位匹配', '搜索更新时滚动到当前匹配。'],
      ['loop', '首尾循环', '到最后一个匹配后返回第一个。'],
      ['closeOnResult', '导航后关闭查找框', '在 Find 中显式跳转后返回正文。'],
      ['history', '保存查询历史', '在当前思源工作空间保存，最多 100 条。'],
      ['replaceHistory', '保存替换历史', '独立保存替换内容，最多 100 条。'],
      ['overview', '显示结果概览', '在编辑器右边缘标记匹配位置。'],
    ];
    for (const [key, title, description] of booleans) {
      const input = document.createElement('input'); input.type = 'checkbox'; input.className = 'b3-switch'; input.checked = Boolean(this.state.settings[key]);
      input.onchange = () => {
        Object.assign(this.state.settings, { [key]: input.checked });
        if (key === 'history' && !input.checked) this.state.queries = [];
        if (key === 'replaceHistory' && !input.checked) this.state.replacements = [];
        this.scheduleSave(); this.controller?.view.layout();
      };
      this.setting.addItem({ title, description, actionElement: input });
    }
    for (const [key, title, options] of [
      ['theme', '悬浮框主题', [['auto', '跟随思源'], ['dark', 'VS Code 深色'], ['light', 'VS Code 浅色']]],
      ['seed', '自动带入查询', [['always', '选区或光标处单词'], ['selection', '仅非空选区'], ['never', '不自动带入']]],
      ['autoSelection', '自动在选区中搜索', [['never', '不自动启用'], ['always', '有选区时启用'], ['multiline', '多行选区时启用']]],
    ] as const) {
      const select = document.createElement('select'); select.className = 'b3-select';
      for (const [value, label] of options) { const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option); }
      select.value = this.state.settings[key];
      select.onchange = () => { Object.assign(this.state.settings, { [key]: select.value }); this.scheduleSave(); this.controller?.view.setTheme(this.state.settings.theme); };
      this.setting.addItem({ title, actionElement: select });
    }
    const clear = document.createElement('button'); clear.className = 'b3-button'; clear.textContent = '清空查询与替换历史';
    clear.onclick = () => { this.state.queries = []; this.state.replacements = []; this.state.query = ''; this.state.replacement = ''; this.scheduleSave(); };
    this.setting.addItem({ title: '历史记录', actionElement: clear });
  }
  onunload() {
    this.unloaded = true;
    if (this.followFrame !== undefined) cancelAnimationFrame(this.followFrame);
    this.followFrame = undefined;
    FindWidget.clearClosing();
    this.controller?.destroy(); this.controller = undefined; this.listeners.forEach(listener => listener()); this.listeners = [];
    if (this.saveTimer !== undefined) { clearTimeout(this.saveTimer); this.save(); }
    return this.saves.then(() => undefined);
  }
}
