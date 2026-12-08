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
  private moveHandle = document.createElement('button');
  readonly find = document.createElement('textarea');
  readonly replacement = document.createElement('textarea');
  readonly counter = document.createElement('button');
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
  private width: number;
  private position?: WidgetPosition;
  private positionMode: Settings['positionMode'];
  private rememberPosition: boolean;
  private stopDrag?: () => void;
  private closeTimer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  onAction: (action: Action) => void = () => {};
  onInput: (replace: boolean) => void = () => {};
  onLayout: () => void = () => {};
  onWidth: (width: number) => void = () => {};
  onPosition: (position: WidgetPosition) => void = () => {};
  onMatchNumber: (value: string) => void = () => {};
  get expanded() { return this.replaceOpen; }

  constructor(readonly host: EditorHost, state: PersistedState) {
    FindWidget.clearClosing();
    this.width = state.width || 419;
    this.positionMode = state.settings.positionMode; this.rememberPosition = state.settings.rememberPosition;
    if (this.positionMode === 'free' && this.rememberPosition && state.position) this.position = { ...state.position };
    this.element.className = 'vsf-widget';
    this.element.classList.toggle('vsf-free', this.positionMode === 'free');
    this.element.setAttribute('role', 'dialog'); this.element.setAttribute('aria-label', '查找和替换');
    const toggle = this.button('toggleReplace', 'chevron-right', '展开替换'); toggle.classList.add('vsf-expand');
    const close = this.button('close', 'close', '关闭（Esc）'); close.classList.add('vsf-close');
    const row = document.createElement('div'); row.className = 'vsf-row vsf-find-row';
    const input = this.field(this.find, '查找', false);
    const findControls = this.controls(input);
    findControls.append(this.button('matchCase', 'case-sensitive', `区分大小写（${optionKey('C')}）`));
    findControls.append(this.button('wholeWord', 'whole-word', `全字匹配（${optionKey('W')}）`));
    findControls.append(this.button('regex', 'regex', `使用正则表达式（${optionKey('R')}）`));
    this.counter.className = 'vsf-count'; this.counter.type = 'button';
    this.counter.title = '跳转到指定匹配'; this.counter.setAttribute('aria-label', '跳转到指定匹配');
    this.counter.onclick = () => this.onAction('goTo');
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
    this.moveHandle.type = 'button'; this.moveHandle.className = 'vsf-move-handle'; this.moveHandle.hidden = this.positionMode !== 'free';
    this.moveHandle.title = '拖动移动查找框；方向键微调，Shift 加速'; this.moveHandle.setAttribute('aria-label', '移动查找框');
    this.element.append(this.moveHandle, sash, toggle, row, this.replaceRow, close, this.message, this.announce);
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
    this.listen(this.moveHandle, 'pointerdown', event => this.startMove(event as PointerEvent));
    this.listen(this.moveHandle, 'keydown', event => {
      const key = event as KeyboardEvent;
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key.key];
      if (!delta || this.positionMode !== 'free' || !this.position) return;
      key.preventDefault(); key.stopPropagation();
      const step = key.shiftKey ? 10 : 1;
      this.position = { x: this.position.x + delta[0] * step, y: this.position.y + delta[1] * step };
      this.layout(); this.savePosition();
    });
    this.observer = new ResizeObserver(() => this.layout()); this.observer.observe(host.element); this.observer.observe(host.content);
    this.listen(window, 'resize', () => this.layout());
    this.listen(window, 'scroll', () => this.layout(), true);
    this.layout();
  }
  private listen(target: EventTarget, name: string, fn: EventListener, capture = false) {
    target.addEventListener(name, fn, capture); this.cleanups.push(() => target.removeEventListener(name, fn, capture));
  }
  private button(action: Action, icon: string, title: string): HTMLButtonElement {
    const button = document.createElement('button'); button.type = 'button';
    button.className = `vsf-button codicon codicon-${icon}`; button.title = title;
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
  private maxWidth() { return this.positionMode === 'free' ? Math.max(1, innerWidth - 16) : Math.max(250, this.host.element.getBoundingClientRect().width - 40); }
  private resizeLimit(right: number) { return this.positionMode === 'free' ? Math.min(this.maxWidth(), right - 8) : this.maxWidth(); }
  private finishEntrance() { this.element.getAnimations().forEach(animation => animation.finish()); }
  private savePosition() {
    if (this.positionMode === 'free' && this.rememberPosition && this.position) this.onPosition({ ...this.position });
  }
  setPositionSettings(settings: Pick<Settings, 'positionMode' | 'rememberPosition'>, saved?: WidgetPosition) {
    if (this.disposed) return;
    this.stopDrag?.(); this.savePosition();
    if (settings.positionMode !== this.positionMode) this.position = settings.positionMode === 'free' && settings.rememberPosition && saved ? { ...saved } : undefined;
    this.positionMode = settings.positionMode; this.rememberPosition = settings.rememberPosition;
    this.moveHandle.hidden = this.positionMode !== 'free'; this.element.classList.toggle('vsf-free', this.positionMode === 'free');
    this.layout(); this.savePosition();
  }
  private startMove(pointer: PointerEvent) {
    if (this.positionMode !== 'free' || pointer.button !== 0 || !pointer.isPrimary) return;
    pointer.preventDefault(); this.finishEntrance();
    const initial = this.element.getBoundingClientRect(); this.element.classList.add('vsf-moving');
    this.trackDrag(this.moveHandle, pointer, event => {
      this.position = { x: initial.left + event.clientX - pointer.clientX, y: initial.top + event.clientY - pointer.clientY };
      this.layout();
    }, () => { this.element.classList.remove('vsf-moving'); this.savePosition(); });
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
    this.replaceOpen = open && !this.host.readonly; this.replaceRow.hidden = !this.replaceOpen;
    const button = this.buttons.get('toggleReplace')!;
    button.classList.toggle('codicon-chevron-right', !this.replaceOpen); button.classList.toggle('codicon-chevron-down', this.replaceOpen);
    button.setAttribute('aria-expanded', String(this.replaceOpen)); button.disabled = this.host.readonly;
    button.title = this.replaceOpen ? '收起替换' : '展开替换'; this.layout();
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
    this.counter.textContent = busy ? '搜索中…' : total ? `${index < 0 ? '?' : index + 1} / ${total}` : '无结果';
    this.counter.disabled = !total || busy;
    this.buttons.get('previous')!.disabled = busy || !total || (!loop && index <= 0);
    this.buttons.get('next')!.disabled = busy || !total || (!loop && index >= total - 1);
    for (const action of ['replace', 'replaceAll'] as const) this.buttons.get(action)!.disabled = busy || !this.find.value || this.host.readonly || !!error;
    this.element.classList.toggle('vsf-no-results', !!this.find.value && !total && !busy);
    this.find.setAttribute('aria-invalid', String(!!error));
    this.setMessage(error);
    if (!busy) this.announce.textContent = error || (total ? `共 ${total} 个匹配，当前第 ${index + 1} 个。` : '没有找到匹配。');
  }
  setMessage(message: string) { this.message.textContent = message; this.message.hidden = !message; this.layout(); }
  focusFind(select = true) { this.find.focus({ preventScroll: true }); if (select) this.find.select(); }
  focusReplace() { this.replacement.focus({ preventScroll: true }); this.replacement.select(); }
  private fit(input: HTMLTextAreaElement) {
    input.style.height = '19px'; input.style.height = `${Math.min(118, Math.max(19, input.scrollHeight))}px`;
  }
  layout() {
    if (this.disposed) return;
    const rect = this.host.element.getBoundingClientRect();
    const breadcrumb = this.host.element.querySelector('.protyle-breadcrumb')?.getBoundingClientRect();
    const width = Math.min(this.width, this.maxWidth());
    this.element.style.width = `${width}px`; this.viewport.style.width = `${width + 24}px`;
    this.element.classList.toggle('vsf-narrow', this.maxWidth() < 390);
    const findWidth = this.find.parentElement!.getBoundingClientRect().width;
    const replaceField = this.replacement.parentElement!;
    replaceField.style.flex = `0 0 ${findWidth}px`;
    this.fit(this.find); if (this.replaceOpen) this.fit(this.replacement);
    const top = Math.max(4, breadcrumb?.bottom ?? rect.top) + 4;
    const right = Math.max(12, window.innerWidth - rect.right + 18);
    if (this.positionMode === 'free') {
      const desired = this.position ?? { x: innerWidth - right - width, y: top };
      this.position = { x: Math.max(8, Math.min(desired.x, innerWidth - width - 8)), y: Math.max(8, Math.min(desired.y, innerHeight - this.element.offsetHeight - 8)) };
      this.viewport.style.left = `${this.position.x - 12}px`; this.viewport.style.top = `${this.position.y - 4}px`; this.viewport.style.right = 'auto';
    } else {
      this.viewport.style.left = 'auto'; this.viewport.style.top = `${top - 4}px`; this.viewport.style.right = `${right - 12}px`;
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
