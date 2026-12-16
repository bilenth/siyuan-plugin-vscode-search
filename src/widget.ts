import type { EditorHost, PersistedState, SearchOptions, Settings, WidgetPosition } from './types';

export type Action = 'close' | 'toggleReplace' | 'previous' | 'next' | 'selection' | 'replace' | 'replaceAll' | keyof SearchOptions | 'goTo';
export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);
export const modLabel = () => isMac() ? 'Cmd' : 'Ctrl';
const optionKey = (key: string) => isMac() ? `Cmd+Option+${key}` : `Alt+${key}`;

export class FindWidget {
  private static closing?: FindWidget;
  static clearClosing() { FindWidget.closing?.remove(); }
  readonly element = document.createElement('div');
  private viewport = document.createElement('div');
  readonly find = document.createElement('textarea');
  readonly replacement = document.createElement('textarea');
  readonly counter = document.createElement('button');
  private counterLabel = document.createElement('span');
  private draggedFromCounter = false;
  readonly matchNumber = document.createElement('input');
  private counterArea = document.createElement('div');
  private counterEditor = document.createElement('div');
  private counterTotal = document.createElement('span');
  private editingMatchNumber = false;
  private matchIndex = -1;
  private matchTotal = 0;
  readonly message = document.createElement('div');
  readonly announce = document.createElement('div');
  readonly overview = document.createElement('div');
  readonly multiInput = document.createElement('textarea');
  readonly buttons = new Map<Action, HTMLButtonElement>();
  private replaceRow = document.createElement('div');
  private replaceOpen = false;
  private cleanups: (() => void)[] = [];
  private observer: ResizeObserver;
  private layoutRoot: HTMLElement | null = null;
  private width: number;
  private position?: WidgetPosition;
  private lastEditorArea?: { rect: DOMRectReadOnly; top: number };
  private positionMode: Settings['positionMode'];
  private rememberPosition: boolean;
  private stopDrag?: () => void;
  private closeTimer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  onAction: (action: Action) => void = () => {};
  onInput: (replace: boolean) => void = () => {};
  onLayout: () => void = () => {};
  onHostHidden: () => void = () => {};
  onWidth: (width: number) => void = () => {};
  onPosition: (position: WidgetPosition) => void = () => {};
  onMatchNumber: (value: string) => void = () => {};
  get expanded() { return this.replaceOpen; }

  constructor(private host: EditorHost | undefined, state: PersistedState) {
    FindWidget.clearClosing();
    this.width = state.width || 419;
    this.positionMode = state.settings.positionMode; this.rememberPosition = state.settings.rememberPosition;
    if (this.positionMode === 'free' && this.rememberPosition && state.position) this.position = { ...state.position };
    this.element.className = 'vsf-widget';
    this.updateMoveMode();
    this.element.setAttribute('role', 'dialog'); this.element.setAttribute('aria-label', '查找和替换');
    const toggle = this.button('toggleReplace', null, '展开替换');
    toggle.classList.add('vsf-expand');
    toggle.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 3 11.5 8 7 13"/></svg>';
    const close = this.button('close', 'close', '关闭（Esc）'); close.classList.add('vsf-close');
    const row = document.createElement('div'); row.className = 'vsf-row vsf-find-row';
    const input = this.field(this.find, '查找', false);
    const findControls = this.controls(input);
    findControls.append(this.button('matchCase', 'case-sensitive', `区分大小写（${optionKey('C')}）`));
    findControls.append(this.button('wholeWord', 'whole-word', `全字匹配（${optionKey('W')}）`));
    findControls.append(this.button('regex', 'regex', `使用正则表达式（${optionKey('R')}）`));
    this.counter.className = 'vsf-count'; this.counter.type = 'button';
    this.counter.title = '跳转到指定匹配'; this.counter.setAttribute('aria-label', '跳转到指定匹配');
    this.counter.append(this.counterLabel);
    this.counter.onclick = event => {
      // 计数右侧的留白既能点击跳转，也能拖动。键盘触发的点击始终保留。
      if (!this.draggedFromCounter || event.detail === 0) this.onAction('goTo');
    };
    this.counterArea.className = 'vsf-count-area';
    this.counterEditor.className = 'vsf-count-editor'; this.counterEditor.hidden = true;
    this.matchNumber.className = 'vsf-match-number'; this.matchNumber.type = 'text'; this.matchNumber.inputMode = 'numeric';
    this.matchNumber.size = 2; this.matchNumber.autocomplete = 'off'; this.matchNumber.spellcheck = false;
    this.matchNumber.setAttribute('aria-label', '匹配序号');
    this.counterTotal.className = 'vsf-count-total';
    this.counterEditor.append(this.matchNumber, this.counterTotal); this.counterArea.append(this.counter, this.counterEditor);
    this.counterArea.addEventListener('pointerdown', event => {
      if (this.editingMatchNumber && event.target !== this.matchNumber) { event.preventDefault(); this.matchNumber.focus({ preventScroll: true }); }
    });
    this.matchNumber.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); this.endMatchNumber(true); }
      if (event.key === 'Enter') { event.preventDefault(); this.onMatchNumber(this.matchNumber.value); }
    });
    this.matchNumber.addEventListener('input', () => this.setMatchNumberError(''));
    this.matchNumber.addEventListener('blur', () => this.endMatchNumber());
    row.append(input, this.counterArea,
      this.button('previous', 'arrow-up', `上一个匹配（Shift+Enter / ${isMac() ? 'Cmd+Shift+G' : 'Shift+F3'}）`),
      this.button('next', 'arrow-down', `下一个匹配（Enter / ${isMac() ? 'Cmd+G' : 'F3'}）`),
      this.button('selection', 'selection', `在选区中查找（${optionKey('L')}）`));
    this.replaceRow.className = 'vsf-row vsf-replace-row';
    const replace = this.field(this.replacement, '替换', true);
    this.controls(replace).append(this.button('preserveCase', 'preserve-case', `保留大小写（${optionKey('P')}）`));
    this.replaceRow.append(replace,
      this.button('replace', 'replace', `替换（${modLabel()}+Shift+1）`),
      this.button('replaceAll', 'replace-all', `全部替换（${isMac() ? 'Cmd+Option' : 'Ctrl+Alt'}+Enter）`));
    this.message.className = 'vsf-message'; this.message.setAttribute('role', 'status'); this.message.hidden = true;
    this.announce.className = 'vsf-sr-only'; this.announce.setAttribute('aria-live', 'polite'); this.announce.setAttribute('aria-atomic', 'true');
    const sash = document.createElement('div'); sash.className = 'vsf-sash';
    sash.title = '拖动调整宽度，双击切换最大宽度';
    this.element.append(sash, toggle, row, this.replaceRow, close, this.message, this.announce);
    this.overview.className = 'vsf-overview'; this.overview.setAttribute('aria-label', '搜索结果概览');
    this.multiInput.className = 'vsf-multi-input'; this.multiInput.setAttribute('aria-label', '多选编辑');
    this.multiInput.spellcheck = false;
    this.viewport.className = 'vsf-widget-viewport'; this.viewport.append(this.element);
    document.body.append(this.viewport, this.overview, this.multiInput);
    this.find.value = state.query; this.replacement.value = state.replacement;
    this.setExpanded(false); this.setOptions(state.options, false); this.setTheme(state.settings.theme);
    this.overview.hidden = !state.settings.overview;
    this.listen(sash, 'pointerdown', event => {
      const pointer = event as PointerEvent;
      if (pointer.button !== 0 || !pointer.isPrimary) return;
      pointer.preventDefault(); this.finishEntrance();
      const initial = this.element.getBoundingClientRect();
      const limit = this.resizeLimit(initial.right);
      sash.classList.add('vsf-dragging');
      this.trackDrag(sash, pointer, event => {
        this.width = Math.min(limit, Math.max(Math.min(419, limit), initial.width + pointer.clientX - event.clientX));
        if (this.positionMode === 'free') this.position = { x: initial.right - this.width, y: initial.top };
        this.layout();
      }, () => { sash.classList.remove('vsf-dragging'); this.onWidth(this.width); this.savePosition(); });
    });
    this.listen(sash, 'dblclick', () => {
      this.finishEntrance(); const initial = this.element.getBoundingClientRect();
      this.width = this.width > 419 ? Math.min(419, this.maxWidth()) : this.resizeLimit(initial.right);
      if (this.positionMode === 'free') this.position = { x: initial.right - this.width, y: initial.top };
      this.layout(); this.onWidth(this.width); this.savePosition();
    });
    this.listen(this.element, 'pointerdown', event => this.startMove(event as PointerEvent));
    this.listen(this.element, 'keydown', event => {
      if (event.target !== this.element) return;
      const key = event as KeyboardEvent;
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key.key];
      if (!delta || this.positionMode !== 'free' || !this.position) return;
      key.preventDefault(); key.stopPropagation();
      const step = key.shiftKey ? 10 : 1;
      this.position = { x: this.position.x + delta[0] * step, y: this.position.y + delta[1] * step };
      this.layout(); this.savePosition();
    });
    this.observer = new ResizeObserver(() => {
      // 进入非文档页签时，思源可能只隐藏编辑器，不发送切换或销毁事件。
      if (this.host && !this.host.element.getClientRects().length) this.onHostHidden();
      else this.layout();
    });
    this.setHost(host);
    this.listen(window, 'resize', () => this.layout());
    this.listen(window, 'scroll', () => this.layout(), true);
    this.layout();
  }
  setHost(host?: EditorHost) {
    this.observer.disconnect();
    this.host = host;
    this.layoutRoot = document.getElementById('layouts') ?? document.querySelector<HTMLElement>('.layout');
    if (this.layoutRoot) this.observer.observe(this.layoutRoot);
    this.observer.observe(this.anchor);
    if (host) this.observer.observe(host.content);
    this.overview.replaceChildren();
    this.overview.hidden = true;
    this.endMatchNumber();
    this.find.readOnly = this.replacement.readOnly = false;
    this.buttons.get('selection')!.disabled = !host;
  }
  private get anchor() {
    return this.host?.element ?? document.querySelector<HTMLElement>('.layout__center') ?? document.documentElement;
  }
  private panelArea() {
    const rect = this.anchor.getBoundingClientRect();
    const visibleEditor = this.host && rect.width > 0 && rect.height > 0;
    // 页签切换时，旧编辑器可能已隐藏，新编辑器尚未挂载。仅保留布局，不持有旧文档。
    if (!visibleEditor && this.lastEditorArea) return this.lastEditorArea;
    const header = this.host ? this.host.element.querySelector('.protyle-breadcrumb') : document.getElementById('toolbar');
    const area = { rect, top: Math.max(4, rect.top, header?.getBoundingClientRect().bottom ?? 0) + 4 };
    if (visibleEditor) this.lastEditorArea = area;
    return area;
  }
  private listen(target: EventTarget, name: string, fn: EventListener, capture = false) {
    target.addEventListener(name, fn, capture); this.cleanups.push(() => target.removeEventListener(name, fn, capture));
  }
  private button(action: Action, icon: string | null, title: string): HTMLButtonElement {
    const button = document.createElement('button'); button.type = 'button';
    button.className = 'vsf-button'; button.title = title;
    if (icon) button.classList.add('codicon', `codicon-${icon}`);
    button.dataset.action = action; button.setAttribute('aria-label', title.split('（')[0]);
    button.onclick = () => this.onAction(action); this.buttons.set(action, button);
    button.addEventListener('pointerdown', event => event.preventDefault());
    return button;
  }
  private field(input: HTMLTextAreaElement, label: string, replace: boolean) {
    const wrapper = document.createElement('div'); wrapper.className = 'vsf-field';
    input.rows = 1; input.wrap = 'soft'; input.placeholder = label; input.setAttribute('aria-label', label);
    input.autocomplete = 'off'; input.spellcheck = false;
    let composing = false;
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; this.onInput(replace); });
    input.addEventListener('input', () => { this.layout(); if (!composing) this.onInput(replace); });
    wrapper.append(input); return wrapper;
  }
  private controls(field: HTMLElement) {
    const controls = document.createElement('div'); controls.className = 'vsf-controls'; field.append(controls); return controls;
  }
  private dragBounds() {
    // .layout 位于四边停靠栏之间。取它和可见窗口的交集，兼容没有该容器的宿主。
    const rect = this.layoutRoot?.getClientRects()[0];
    const left = Math.max(0, Math.ceil(rect?.left ?? 0));
    const top = Math.max(0, Math.ceil(rect?.top ?? 0));
    const right = Math.min(innerWidth, Math.floor(rect?.right ?? innerWidth));
    const bottom = Math.min(innerHeight, Math.floor(rect?.bottom ?? innerHeight));
    const inset = 8;
    return {
      left: left + inset, top: top + inset,
      width: Math.max(1, right - left - 2 * inset),
      height: Math.max(1, bottom - top - 2 * inset),
    };
  }
  private maxWidth(available = this.panelArea().rect.width, bounds = this.dragBounds()) {
    return this.positionMode === 'free' ? bounds.width : Math.max(250, Math.min(available, innerWidth) - 40);
  }
  private resizeLimit(right: number) {
    if (this.positionMode === 'fixed') return this.maxWidth();
    const bounds = this.dragBounds();
    return Math.max(1, Math.min(bounds.width, right - bounds.left));
  }
  private finishEntrance() { this.element.getAnimations().forEach(animation => animation.finish()); }
  private savePosition() {
    if (this.positionMode === 'free' && this.rememberPosition && this.position) this.onPosition({ ...this.position });
  }
  private updateMoveMode() {
    const free = this.positionMode === 'free';
    this.element.classList.toggle('vsf-free', free);
    if (free) {
      this.element.tabIndex = 0;
      this.element.setAttribute('aria-description', '拖动空白处或用方向键移动，按住 Shift 加速。');
    } else {
      this.element.removeAttribute('tabindex');
      this.element.removeAttribute('aria-description');
    }
  }
  setPositionSettings(settings: Pick<Settings, 'positionMode' | 'rememberPosition'>, saved?: WidgetPosition) {
    if (this.disposed) return;
    this.stopDrag?.(); this.savePosition();
    if (settings.positionMode !== this.positionMode) this.position = settings.positionMode === 'free' && settings.rememberPosition && saved ? { ...saved } : undefined;
    this.positionMode = settings.positionMode; this.rememberPosition = settings.rememberPosition;
    this.updateMoveMode();
    this.layout(); this.savePosition();
  }
  private startMove(pointer: PointerEvent) {
    this.draggedFromCounter = false;
    if (this.positionMode !== 'free' || pointer.button !== 0 || !pointer.isPrimary) return;
    const target = pointer.target;
    // 只从面板、行间留白和计数按钮的空白开始，控件及其子元素保留原生交互。
    if (target !== this.element && target !== this.counter && !(target instanceof Element && target.classList.contains('vsf-row'))) return;
    pointer.preventDefault(); this.finishEntrance();
    const initial = this.element.getBoundingClientRect();
    let moved = false;
    this.trackDrag(target === this.counter ? this.counter : this.element, pointer, event => {
      const dx = event.clientX - pointer.clientX, dy = event.clientY - pointer.clientY;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      this.draggedFromCounter = target === this.counter;
      this.element.classList.add('vsf-moving');
      this.position = { x: initial.left + dx, y: initial.top + dy };
      this.layout();
    }, () => {
      this.element.classList.remove('vsf-moving');
      if (moved) this.savePosition();
    });
  }
  private trackDrag(target: HTMLElement, pointer: PointerEvent, move: (event: PointerEvent) => void, finish: () => void) {
    this.stopDrag?.();
    const onMove = (event: PointerEvent) => { if (event.pointerId === pointer.pointerId) move(event); };
    const onEnd = (event: PointerEvent) => { if (event.pointerId === pointer.pointerId) stop(); };
    const stop = () => {
      target.removeEventListener('pointermove', onMove);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) target.removeEventListener(type, onEnd);
      this.stopDrag = undefined;
      if (target.hasPointerCapture(pointer.pointerId)) target.releasePointerCapture(pointer.pointerId);
      finish();
    };
    target.setPointerCapture(pointer.pointerId); this.stopDrag = stop;
    target.addEventListener('pointermove', onMove);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) target.addEventListener(type, onEnd);
  }
  setExpanded(open: boolean) {
    this.replaceOpen = open && !this.host?.readonly; this.replaceRow.hidden = !this.replaceOpen;
    const button = this.buttons.get('toggleReplace')!;
    button.setAttribute('aria-expanded', String(this.replaceOpen)); button.disabled = !!this.host?.readonly;
    button.title = this.replaceOpen ? '收起替换' : '展开替换'; button.setAttribute('aria-label', button.title); this.layout();
  }
  setTheme(theme: string) {
    this.element.dataset.theme = theme;
    this.overview.dataset.theme = theme;
  }
  setOptions(options: SearchOptions, scoped: boolean) {
    for (const name of ['matchCase', 'wholeWord', 'regex', 'preserveCase'] as const) this.buttons.get(name)!.setAttribute('aria-pressed', String(options[name]));
    this.buttons.get('selection')!.setAttribute('aria-pressed', String(scoped));
  }
  openMatchNumber(index: number, total: number) {
    if (this.disposed || !total) return;
    if (!this.editingMatchNumber) {
      this.editingMatchNumber = true; this.element.classList.add('vsf-editing-count');
      // 固定计数区宽度，避免切换输入状态时挤动查找框和导航按钮。
      this.counterArea.style.width = `${Math.max(69, this.counterArea.getBoundingClientRect().width)}px`;
      this.counter.hidden = true; this.counterEditor.hidden = false;
      this.matchNumber.value = index >= 0 ? String(index + 1) : '';
      this.counterTotal.textContent = `/ ${total}`;
      // 总数较长时留足宽度，防止 / m 覆盖右侧导航按钮。
      this.counterArea.style.width = `${Math.max(this.counterArea.getBoundingClientRect().width, this.counterEditor.scrollWidth)}px`;
      this.setMatchNumberError(''); this.layout();
    }
    this.matchNumber.focus({ preventScroll: true }); this.matchNumber.select();
  }
  endMatchNumber(focusFind = false) {
    if (!this.editingMatchNumber) return;
    this.editingMatchNumber = false; this.counterEditor.hidden = true; this.counter.hidden = false;
    this.counterArea.style.width = ''; this.element.classList.remove('vsf-editing-count');
    this.setMatchNumberError(''); this.layout();
    if (focusFind && !this.disposed) this.focusFind(false);
  }
  setMatchNumberError(message: string) {
    this.matchNumber.setCustomValidity(message); this.matchNumber.setAttribute('aria-invalid', String(!!message));
    this.matchNumber.title = message || `输入匹配序号（1–${this.matchTotal}），Enter 跳转，Esc 取消`;
    if (message) this.announce.textContent = message;
  }
  update(index: number, total: number, busy: boolean, loop: boolean, error = '') {
    if (this.editingMatchNumber && (busy || index !== this.matchIndex || total !== this.matchTotal)) this.endMatchNumber(document.activeElement === this.matchNumber);
    this.matchIndex = index; this.matchTotal = total;
    this.counterLabel.textContent = !this.host ? '无文档' : busy ? '搜索中…' : total ? `${index < 0 ? '?' : index + 1} / ${total}` : '无结果';
    this.counter.disabled = !total || busy;
    this.buttons.get('previous')!.disabled = busy || !total || (!loop && index <= 0);
    this.buttons.get('next')!.disabled = busy || !total || (!loop && index >= total - 1);
    for (const action of ['replace', 'replaceAll'] as const) this.buttons.get(action)!.disabled = !this.host || busy || !this.find.value || this.host.readonly || !!error;
    this.element.classList.toggle('vsf-no-results', !!this.host && !!this.find.value && !total && !busy);
    this.find.setAttribute('aria-invalid', String(!!error));
    this.setMessage(error);
    if (!busy) this.announce.textContent = !this.host ? '打开文档后自动搜索。' : error || (total ? `共 ${total} 个匹配，当前第 ${index + 1} 个。` : '没有找到匹配。');
  }
  setMessage(message: string) { this.message.textContent = message; this.message.hidden = !message; this.layout(); }
  focusFind(select = true) { this.find.focus({ preventScroll: true }); if (select) this.find.select(); }
  focusReplace() { this.replacement.focus({ preventScroll: true }); this.replacement.select(); }
  private fit(input: HTMLTextAreaElement) {
    input.style.height = '19px'; input.style.height = `${Math.min(118, Math.max(19, input.scrollHeight))}px`;
  }
  layout() {
    if (this.disposed) return;
    const { rect, top } = this.panelArea();
    const bounds = this.dragBounds();
    const limit = this.maxWidth(rect.width, bounds);
    const width = Math.min(this.width, limit);
    this.element.style.setProperty('--vsf-height-limit', `${bounds.height}px`);
    this.element.style.width = `${width}px`; this.viewport.style.width = `${width + 24}px`;
    this.element.classList.toggle('vsf-narrow', limit < 390);
    const findWidth = this.find.parentElement!.getBoundingClientRect().width;
    const replaceField = this.replacement.parentElement!;
    replaceField.style.flex = `0 0 ${findWidth}px`;
    this.fit(this.find); if (this.replaceOpen) this.fit(this.replacement);
    const right = Math.max(12, innerWidth - rect.right + 18);
    if (this.positionMode === 'free') {
      const desired = this.position ?? { x: innerWidth - right - width, y: top };
      const height = this.element.getBoundingClientRect().height;
      this.position = {
        x: Math.max(bounds.left, Math.min(desired.x, bounds.left + bounds.width - width)),
        y: Math.max(bounds.top, Math.min(desired.y, bounds.top + bounds.height - height)),
      };
      this.viewport.style.left = `${this.position.x - 12}px`; this.viewport.style.top = `${this.position.y - 4}px`; this.viewport.style.right = 'auto';
    } else {
      const visibleTop = Math.max(8, Math.min(top, innerHeight - this.element.offsetHeight - 8));
      this.viewport.style.left = 'auto'; this.viewport.style.top = `${visibleTop - 4}px`; this.viewport.style.right = `${right - 12}px`;
    }
    this.overview.style.top = `${Math.max(0, rect.top)}px`; this.overview.style.height = `${Math.max(0, rect.height)}px`;
    this.overview.style.left = `${rect.right - 10}px`;
    this.onLayout();
  }
  destroy(animate = false) {
    if (this.disposed) { if (!animate) this.remove(); return; }
    this.stopDrag?.(); this.savePosition();
    this.disposed = true;
    this.observer.disconnect(); this.cleanups.forEach(fn => fn()); this.cleanups = [];
    this.overview.remove(); this.multiInput.remove();
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.remove(); return; }
    // 交互和搜索资源先清理；仅保留被裁剪的视觉外壳播放收起动画。
    FindWidget.closing = this;
    this.element.inert = true; this.element.setAttribute('aria-hidden', 'true');
    this.element.classList.add('vsf-closing');
    this.element.addEventListener('animationend', this.onClosed);
    this.closeTimer = setTimeout(() => this.remove(), 250);
  }
  private onClosed = (event: AnimationEvent) => { if (event.target === this.element && event.animationName === 'vsf-hide') this.remove(); };
  private remove() {
    clearTimeout(this.closeTimer); this.element.removeEventListener('animationend', this.onClosed);
    this.viewport.remove();
    if (FindWidget.closing === this) FindWidget.closing = undefined;
  }
}
