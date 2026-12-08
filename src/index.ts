import { Plugin, Setting, showMessage } from 'siyuan';
import type { IProtyle } from 'siyuan';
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
  private opening = 0;
  private unloaded = false;

  async onload() {
    this.state = restoreState(await this.loadData('settings.json').catch(() => null));
    if (this.unloaded) return;
    this.addIcons('<symbol id="iconVSCodeFind" viewBox="0 0 24 24"><path d="M10 3a7 7 0 1 0 4.9 12l5 5 1.4-1.4-5-5A7 7 0 0 0 10 3Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z"/></symbol>');
    this.addTopBar({ icon: 'iconVSCodeFind', title: 'VS Code 风格查找替换', position: 'right', callback: () => this.launch(false) });
    for (const replace of [false, true]) this.addCommand({
      langKey: replace ? 'openReplace' : 'openFind', langText: replace ? 'VS Code：替换' : 'VS Code：查找', hotkey: '',
      callback: () => this.launch(replace), editorCallback: protyle => this.launch(replace, protyle),
    });
    this.addCommand({ langKey: 'goToMatch', langText: 'VS Code：跳转到匹配', hotkey: '', callback: () => { void this.controller?.action('goTo'); } });
    const keydown = (event: KeyboardEvent) => {
      if (this.controller?.handleKey(event)) return;
      if (!this.state.settings.interceptShortcuts || event.isComposing || event.keyCode === 229) return;
      const target = event.target as HTMLElement;
      if (!target.closest('.protyle-wysiwyg') || target.closest('.b3-dialog')) return;
      const mod = isMac() ? event.metaKey : event.ctrlKey;
      const extra = isMac() ? event.ctrlKey : event.metaKey;
      const key = event.key.toLowerCase();
      const find = mod && !extra && !event.altKey && !event.shiftKey && key === 'f';
      const replace = mod && !extra && !event.shiftKey && (isMac() ? event.altKey && key === 'f' : !event.altKey && key === 'h');
      const navigate = !event.altKey && !extra && (key === 'f3' || (isMac() && mod && key === 'g'));
      const selections = mod && !event.altKey && !extra && ((key === 'd' && !event.shiftKey) || (key === 'l' && event.shiftKey) || key === 'f2' || (isMac() && key === 'e'));
      if (!find && !replace && !navigate && !selections) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const selectionNavigate = navigate && key === 'f3' && mod;
      this.launch(replace, undefined, navigate && !selectionNavigate ? (event.shiftKey ? -1 : 1) : 0, selections || selectionNavigate ? event : undefined);
    };
    window.addEventListener('keydown', keydown, true); this.listeners.push(() => window.removeEventListener('keydown', keydown, true));
    for (const name of ['switch-protyle', 'click-editorcontent'] as const) {
      const listener = (event: CustomEvent<{ protyle: IProtyle }>) => {
        if (!this.controller) return;
        const editor = activeEditor(event.detail.protyle);
        if (editor && editor.protyle.element !== this.controller.host.element) this.launch(this.controller.view.expanded, editor.protyle, 0, undefined, false);
      };
      this.eventBus.on(name, listener); this.listeners.push(() => this.eventBus.off(name, listener));
    }
    const destroy = (event: CustomEvent<{ protyle: IProtyle }>) => {
      if (event.detail.protyle.element === this.controller?.host.element) { this.controller.destroy(); this.controller = undefined; }
    };
    this.eventBus.on('destroy-protyle', destroy); this.listeners.push(() => this.eventBus.off('destroy-protyle', destroy));
    this.configureSettings();
  }
  private launch(replace: boolean, hint?: IProtyle, direction = 0, replay?: KeyboardEvent, seed = true) {
    void this.open(replace, hint, direction, replay, seed).catch(error => showMessage(error instanceof Error ? error.message : '无法打开查找框。', 5000, 'error'));
  }
  private async open(replace: boolean, hint?: IProtyle, direction = 0, replay?: KeyboardEvent, seed = true) {
    const editor = activeEditor(hint);
    if (!editor) { showMessage('请先打开一篇文档并将焦点放在正文中。'); return; }
    if (this.controller?.host.element === editor.protyle.element && this.controller.host.rootId === editor.protyle.block.rootID) {
      this.controller.refocus(replace); return;
    }
    this.controller?.destroy();
    const opening = ++this.opening;
    const controller = new FindController(new SiyuanHost(editor), this.state, `/plugins/${this.name}/search-worker.js`,
      () => this.scheduleSave(), () => { if (this.controller === controller) this.controller = undefined; });
    this.controller = controller;
    await controller.open(replace, direction ? !this.state.query : seed, !direction && !replay && seed);
    if (this.unloaded || opening !== this.opening) return;
    if (direction) await controller.navigate(direction);
    if (replay) { editor.focus(); controller.handleKey(replay); }
  }
  private scheduleSave() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.save(), 400); }
  private save() {
    const snapshot = structuredClone(storedState(this.state));
    this.saves = this.saves.catch(() => undefined).then(() => this.saveData('settings.json', snapshot)).catch(() => {
      if (!this.unloaded) showMessage('查找设置保存失败，请检查工作空间是否可写。', 4000, 'error');
    });
  }
  private configureSettings() {
    this.setting = new Setting({ width: '620px' });
    for (const item of createPositionSettings(this.state, () => {
      this.controller?.view.setPositionSettings(this.state.settings, this.state.position); this.scheduleSave();
    })) this.setting.addItem(item);
    const booleans: [keyof Settings, string, string][] = [
      ['interceptShortcuts', '使用 VS Code 默认快捷键', '在文档正文中接管 Ctrl/Cmd+F 等键位。关闭后可通过顶栏和命令面板打开，并在思源快捷键设置中为插件命令分配按键。'],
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
    this.unloaded = true; this.opening++; clearTimeout(this.saveTimer);
    FindWidget.clearClosing();
    this.controller?.destroy(); this.controller = undefined; this.listeners.forEach(listener => listener()); this.listeners = []; this.save();
  }
}
