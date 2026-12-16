import { blockForSpan, rangesForSpan, selectionSpan } from './document';
import { Decorations } from './highlights';
import { escapeRegex, replacementFor } from './search';
import { SearchClient } from './search-client';
import { FindWidget, isMac, type Action } from './widget';
import type { DocumentSnapshot, EditorHost, Match, PersistedState, Span, TextEdit } from './types';

export class FindController {
  readonly view: FindWidget;
  private snapshot?: DocumentSnapshot;
  private documentVersion = 0;
  private snapshotVersion = -1;
  private matches: Match[] = [];
  private current = -1;
  private scopes: Span[] = [];
  private lastSelection?: Span;
  private multi: Span[] = [];
  private busy = false;
  private writing = false;
  private disposed = false;
  private generation = 0;
  private navigation = 0;
  private suppressChanges = false;
  private timer?: ReturnType<typeof setTimeout>;
  private historyTimer?: ReturnType<typeof setTimeout>;
  private cleanups: (() => void)[] = [];
  private searcher: SearchClient;
  private decorations?: Decorations;
  private historyIndex = [-1, -1];
  private historyDraft = ['', ''];
  private editQueue: Promise<void> = Promise.resolve();
  private chord = 0;
  private error = '';

  constructor(readonly host: EditorHost | undefined, readonly state: PersistedState, workerUrl: string,
    private persist: () => void, private onClose: () => void, view?: FindWidget) {
    this.searcher = new SearchClient(workerUrl);
    this.view = view ?? new FindWidget(host, state);
    view?.setHost(host);
    this.view.onAction = action => this.run(() => this.action(action));
    this.view.onInput = replace => {
      this.historyIndex[replace ? 1 : 0] = -1;
      if (replace) { state.replacement = this.view.replacement.value; this.persist(); }
      else if (state.settings.findOnType) { this.queueSearch(false); }
    };
    this.view.onWidth = width => { state.width = width; this.persist(); };
    this.view.onPosition = position => { if (state.settings.rememberPosition) { state.position = position; this.persist(); } };
    this.view.onMatchNumber = value => this.run(() => this.jumpToMatch(value));
    this.view.onLayout = () => this.paint();
    this.bindMultiInput();
    if (!host) return;
    this.decorations = new Decorations(host);
    this.cleanups.push(host.onChange(() => {
      if (this.suppressChanges || this.disposed) return;
      this.documentVersion++;
      this.multi = []; this.queueSearch(true);
    }));
    this.listen(document, 'selectionchange', () => {
      if (this.snapshot && host.content.contains(window.getSelection()?.anchorNode ?? null)) {
        this.lastSelection = selectionSpan(this.snapshot, host.content);
      }
    });
    this.listen(host.content, 'pointerdown', () => { this.multi = []; this.paint(); });
  }

  async open(replace = false, useSelection = true, focus = true) {
    this.view.setExpanded(replace);
    this.busy = !!this.host;
    this.render();
    if (!this.host) {
      if (focus) this.refocus(replace);
      return;
    }
    const version = this.documentVersion;
    const generation = ++this.generation;
    const initialQuery = this.view.find.value;
    let snapshot: DocumentSnapshot;
    try {
      snapshot = await this.host.snapshot();
    } catch (error) {
      if (this.disposed || generation !== this.generation) return;
      this.busy = false;
      this.error = error instanceof Error ? error.message : '读取文档失败。';
      this.render();
      if (focus) this.view.focusFind();
      return;
    }
    if (this.disposed || generation !== this.generation) return;
    this.snapshot = snapshot;
    this.snapshotVersion = version;
    this.lastSelection = selectionSpan(this.snapshot, this.host.content);
    const selected = this.lastSelection ? this.snapshot.text.slice(this.lastSelection.start, this.lastSelection.end) : '';
    if (useSelection && initialQuery === this.view.find.value && this.state.settings.seed !== 'never') {
      let seed = selected && !selected.includes('\n') ? selected : '';
      if (!selected && !replace && this.state.settings.seed === 'always' && this.lastSelection) {
        const offset = this.lastSelection.start;
        const left = this.snapshot.text.slice(0, offset).match(/[\p{L}\p{N}_]+$/u)?.[0] ?? '';
        const right = this.snapshot.text.slice(offset).match(/^[\p{L}\p{N}_]+/u)?.[0] ?? '';
        seed = left + right;
      }
      if (seed) this.view.find.value = this.state.options.regex ? escapeRegex(seed) : seed;
    }
    if (useSelection && selected && (this.state.settings.autoSelection === 'always' || (this.state.settings.autoSelection === 'multiline' && selected.includes('\n')))) {
      this.scopes = [this.lastSelection!];
    }
    this.view.setOptions(this.state.options, this.scopes.length > 0);
    if (focus) { if (this.view.expanded && selected) this.view.focusReplace(); else this.view.focusFind(); }
    await this.refresh(false);
  }

  refocus(replace = false) {
    if (replace) { this.view.setExpanded(true); if (this.view.expanded && this.view.find.value) this.view.focusReplace(); else this.view.focusFind(); }
    else this.view.focusFind();
  }

  private listen(target: EventTarget, name: string, listener: EventListener) {
    target.addEventListener(name, listener); this.cleanups.push(() => target.removeEventListener(name, listener));
  }
  private run(operation: () => void | Promise<void>) {
    Promise.resolve().then(() => { if (!this.disposed) return operation(); }).catch(error => { if (!this.disposed) this.view.setMessage(error instanceof Error ? error.message : '操作失败，请重试。'); });
  }
  private queueSearch(reload: boolean) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(() => this.refresh(reload)), reload ? 200 : 70);
  }
  private async refresh(reload: boolean, preferred?: number) {
    if (this.disposed) return;
    clearTimeout(this.timer);
    const generation = ++this.generation;
    const version = this.documentVersion;
    // 输入查询可能覆盖正文变化的防抖任务，仍须读取变化后的正文。
    reload ||= version !== this.snapshotVersion;
    const query = this.view.find.value;
    this.state.query = query;
    if (!this.host) { this.render(); return; }
    this.busy = true; this.error = ''; this.render();
    try {
      const snapshot = reload || !this.snapshot ? await this.host.snapshot() : this.snapshot;
      if (this.disposed || generation !== this.generation) return;
      if (reload && !this.suppressChanges && this.snapshot && snapshot.text !== this.snapshot.text) {
        const previous = this.snapshot.text, next = snapshot.text;
        let start = 0, oldEnd = previous.length, newEnd = next.length;
        while (start < oldEnd && start < newEnd && previous[start] === next[start]) start++;
        while (oldEnd > start && newEnd > start && previous[oldEnd - 1] === next[newEnd - 1]) { oldEnd--; newEnd--; }
        this.scopes = this.scopes.map(scope => transformSpan(scope, [{ start, end: oldEnd, text: next.slice(start, newEnd) }]));
      }
      const result = await this.searcher.run(snapshot.text, query, this.state.options, this.scopes.length ? this.scopes : undefined);
      if (this.disposed || generation !== this.generation) return;
      const anchor = preferred ?? this.matches[this.current]?.start ?? this.lastSelection?.start ?? 0;
      this.snapshot = snapshot; this.snapshotVersion = version; this.matches = result.matches; this.error = result.error ?? '';
      this.current = this.matches.findIndex(match => match.start >= anchor);
      if (this.current < 0 && this.matches.length) this.current = 0;
      this.busy = false; this.render();
      if (this.state.settings.cursorMoveOnType && this.current >= 0 && !this.multi.length) await this.reveal(false);
      if (this.disposed || generation !== this.generation) return;
      clearTimeout(this.historyTimer); this.historyTimer = setTimeout(() => this.recordHistory(), 600);
    } catch (error) {
      if (generation !== this.generation || this.disposed) return;
      this.busy = false; this.matches = []; this.current = -1;
      this.error = error instanceof Error ? error.message : '读取文档失败。'; this.render();
    }
  }
  private render() {
    this.view.update(this.current, this.matches.length, this.busy, this.state.settings.loop, this.error);
    this.view.setOptions(this.state.options, !!this.scopes.length); this.paint();
  }
  private paint() {
    if (!this.snapshot || this.disposed) return;
    this.decorations?.paint(this.snapshot, this.matches, this.current, this.scopes, this.multi);
    const overview = this.view.overview; overview.replaceChildren(); overview.hidden = !this.state.settings.overview;
    if (!overview.hidden) {
      const buckets = new Set<number>();
      this.matches.forEach((match, index) => {
        const percent = match.start / Math.max(1, this.snapshot!.text.length) * 100;
        const bucket = Math.round(percent * 5);
        if (buckets.has(bucket) && index !== this.current) return;
        buckets.add(bucket);
        const mark = document.createElement('button'); mark.type = 'button'; mark.tabIndex = -1;
        mark.style.top = `${percent}%`; mark.dataset.current = String(index === this.current);
        mark.title = `第 ${index + 1} 个匹配`; mark.setAttribute('aria-label', mark.title);
        mark.onclick = () => this.run(async () => { this.current = index; this.render(); await this.reveal(false); });
        overview.append(mark);
      });
    }
  }
  private async reveal(select: boolean) {
    const match = this.matches[this.current]; const snapshot = this.snapshot;
    if (!match || !snapshot || !this.host || this.disposed) return;
    const block = snapshot.blocks.find(block => block.start <= match.start && block.end >= match.start);
    if (!block) return;
    const navigation = ++this.navigation;
    await this.host.reveal(block.id);
    if (this.disposed || navigation !== this.navigation) return;
    this.paint();
    const range = rangesForSpan(snapshot, match, this.host.content)[0];
    if (select && range) {
      this.host.focus(); const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
    }
  }
  async navigate(direction: number) {
    if (this.disposed || this.writing || !this.host) return;
    if (this.view.find.value !== this.state.query || this.busy) {
      await this.refresh(false);
      if (!this.state.settings.findOnType) return;
    }
    if (this.disposed || !this.matches.length) return;
    const next = this.current + direction;
    if (!this.state.settings.loop && (next < 0 || next >= this.matches.length)) return;
    this.current = (next + this.matches.length) % this.matches.length;
    this.recordHistory(); this.render();
    const close = this.state.settings.closeOnResult && document.activeElement === this.view.find;
    await this.reveal(close || !this.view.element.contains(document.activeElement));
    if (close) this.close();
  }
  async action(action: Action) {
    if (this.disposed) return;
    if (action === 'close') return this.close();
    if (this.writing) return;
    if (action === 'toggleReplace') return this.view.setExpanded(!this.view.expanded);
    if (action === 'previous' || action === 'next') return this.navigate(action === 'next' ? 1 : -1);
    if (action === 'replace' || action === 'replaceAll') return this.replace(action === 'replaceAll');
    if (action === 'goTo') return this.goTo();
    if (action === 'selection') {
      if (!this.host) return;
      if (this.scopes.length) this.scopes = [];
      else if (this.lastSelection && this.lastSelection.start !== this.lastSelection.end) this.scopes = [{ ...this.lastSelection }];
      else { this.view.setMessage('请先在正文中选择要搜索的范围。'); return; }
    } else this.state.options[action] = !this.state.options[action];
    this.persist(); await this.refresh(false);
  }
  private async replace(all: boolean) {
    if (this.disposed || this.writing || !this.host || this.host.readonly) return;
    if (this.view.find.value !== this.state.query || this.busy) await this.refresh(false);
    if (this.disposed || !this.snapshot || this.error || !this.matches.length) return;
    const matches = all ? this.matches : [this.matches[this.current]];
    const edits = matches.map(match => ({ start: match.start, end: match.end,
      text: replacementFor(match, this.view.replacement.value, this.state.options) }));
    const anchor = all ? 0 : edits[0].start + edits[0].text.length + (edits[0].start === edits[0].end ? 1 : 0);
    this.recordHistory(); this.busy = true; this.writing = true; this.suppressChanges = true; this.render();
    this.view.find.readOnly = true; this.view.replacement.readOnly = true;
    try {
      await this.host.apply(this.snapshot, edits);
      if (this.disposed) return;
      this.scopes = this.scopes.map(scope => transformSpan(scope, edits));
      await this.refresh(true, anchor);
      if (!this.disposed) this.view.announce.textContent = `已替换 ${edits.length} 处。`;
    } finally {
      this.suppressChanges = false; this.busy = false; this.writing = false;
      if (!this.disposed) {
        this.view.find.readOnly = false; this.view.replacement.readOnly = false;
        this.view.update(this.current, this.matches.length, false, this.state.settings.loop, this.error);
      }
    }
  }
  private recordHistory() {
    const add = (values: string[], value: string) => value && value.length <= 10000 ? [value, ...values.filter(item => item !== value)].slice(0, 100) : values;
    if (this.state.settings.history) this.state.queries = add(this.state.queries, this.state.query);
    if (this.state.settings.replaceHistory) this.state.replacements = add(this.state.replacements, this.view.replacement.value);
    this.state.replacement = this.view.replacement.value; this.persist();
  }
  private history(replace: boolean, direction: number) {
    const index = replace ? 1 : 0, input = replace ? this.view.replacement : this.view.find;
    const values = replace ? this.state.replacements : this.state.queries;
    if (this.historyIndex[index] === -1) this.historyDraft[index] = input.value;
    this.historyIndex[index] = Math.max(-1, Math.min(values.length - 1, this.historyIndex[index] + direction));
    input.value = this.historyIndex[index] === -1 ? this.historyDraft[index] : values[this.historyIndex[index]];
    input.setSelectionRange(input.value.length, input.value.length);
    this.view.layout();
    if (replace) { this.state.replacement = input.value; this.persist(); }
    else this.run(() => this.refresh(false));
  }
  private async goTo() {
    if (!this.host || this.writing || this.disposed) return;
    if (this.busy || this.view.find.value !== this.state.query || this.documentVersion !== this.snapshotVersion) await this.refresh(this.documentVersion !== this.snapshotVersion);
    if (!this.disposed && this.matches.length) this.view.openMatchNumber(this.current, this.matches.length);
  }
  private async jumpToMatch(text: string) {
    if (this.disposed || this.writing || this.busy) return;
    if (this.documentVersion !== this.snapshotVersion) { await this.refresh(true); return; }
    const value = Number(text.trim()); const index = value < 0 ? this.matches.length + value : value - 1;
    if (!/^-?\d+$/.test(text.trim()) || !Number.isSafeInteger(value) || index < 0 || index >= this.matches.length) {
      this.view.setMatchNumberError(`请输入 1–${this.matches.length} 的整数，或用负数从末尾定位。`); return;
    }
    this.current = index; this.view.endMatchNumber(true); this.render(); await this.reveal(false);
  }

  handleKey(event: KeyboardEvent): boolean {
    if (this.disposed || event.isComposing || event.keyCode === 229) return false;
    const target = event.target as HTMLElement;
    if (target === this.view.matchNumber) return false;
    const inWidget = this.view.element.contains(target);
    const inMulti = target === this.view.multiInput;
    const inEditor = this.host?.content.contains(target);
    if (!inWidget && !inMulti && !inEditor) return false;
    const mod = isMac() ? event.metaKey : event.ctrlKey;
    const extra = isMac() ? event.ctrlKey : event.metaKey;
    const key = event.key.toLowerCase();
    let operation: (() => void | Promise<void>) | undefined;
    const field = target === this.view.find || target === this.view.replacement;
    if (key === 'escape') operation = () => this.multi.length ? this.endMulti() : this.close();
    else if (key === 'f3' && !event.altKey && !extra) operation = () => mod ? this.selectionSearch(event.shiftKey ? -1 : 1) : this.navigate(event.shiftKey ? -1 : 1);
    else if (isMac() && mod && !event.altKey && !extra && key === 'g') operation = () => this.navigate(event.shiftKey ? -1 : 1);
    else if (mod && !extra && !event.altKey && !event.shiftKey && key === 'f') operation = () => this.view.focusFind();
    else if (!event.shiftKey && ((!isMac() && mod && key === 'h' && !event.altKey) || (isMac() && mod && event.altKey && key === 'f'))) operation = () => this.refocus(true);
    else if (event.altKey && !event.shiftKey && !extra && (isMac() ? mod : !mod) && ['c', 'w', 'r', 'l', 'p'].includes(key)) {
      const actions: Record<string, Action> = { c: 'matchCase', w: 'wholeWord', r: 'regex', l: 'selection', p: 'preserveCase' };
      operation = () => this.action(actions[key]);
    } else if (mod && event.shiftKey && !event.altKey && (event.code === 'Digit1')) operation = () => this.replace(false);
    else if (key === 'enter' && mod && event.altKey && !event.shiftKey && !extra) operation = () => this.replace(true);
    else if (isMac() && key === 'enter' && mod && !extra && !event.altKey && target === this.view.replacement) operation = () => this.replace(true);
    else if (key === 'enter' && event.altKey && !mod && !extra && !event.shiftKey) operation = () => this.selectAll();
    else if (field && key === 'enter' && event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      operation = () => {
        const input = target as HTMLTextAreaElement;
        input.setRangeText('\n', input.selectionStart, input.selectionEnd, 'end'); input.dispatchEvent(new Event('input'));
      };
    } else if (field && key === 'enter' && !mod && !extra && !event.altKey) {
      if (target === this.view.find) operation = () => this.navigate(event.shiftKey ? -1 : 1);
      else if (!event.shiftKey) operation = () => this.replace(false);
    } else if (field && key === 'arrowdown' && mod && !event.altKey && !extra) operation = () => this.host?.focus();
    else if (field && (key === 'arrowup' || key === 'arrowdown') && !mod && !extra && !event.shiftKey) {
      const input = target as HTMLTextAreaElement;
      if (event.altKey || !input.value.includes('\n') || (key === 'arrowup' ? input.selectionStart === 0 : input.selectionEnd === input.value.length)) {
        operation = () => this.history(target === this.view.replacement, key === 'arrowup' ? 1 : -1);
      }
    } else if (key === 'tab' && field && !mod && !extra && !event.altKey) {
      if (target === this.view.find && !event.shiftKey) operation = () => this.view.expanded ? this.view.focusReplace() : this.view.buttons.get('matchCase')!.focus();
      else if (target === this.view.replacement) operation = () => event.shiftKey ? this.view.focusFind(false) : this.view.buttons.get('matchCase')!.focus();
    } else if (inWidget && target.matches('[aria-pressed]') && ['arrowleft', 'arrowright'].includes(key)) {
      operation = () => {
        const group = Array.from(target.parentElement!.querySelectorAll<HTMLButtonElement>('button'));
        group[(group.indexOf(target as HTMLButtonElement) + (key === 'arrowleft' ? group.length - 1 : 1)) % group.length].focus();
      };
    } else if (isMac() && mod && key === 'e' && !event.altKey && !event.shiftKey) operation = () => this.selectionSearch(0);
    else if ((inEditor || inMulti) && mod && !extra && !event.altKey) {
      if (key === 'k') { this.chord = Date.now(); operation = () => {}; }
      else if (key === 'd') operation = () => this.addSelection(Date.now() - this.chord < 1500);
      else if ((key === 'l' && event.shiftKey) || key === 'f2') operation = () => this.selectFromEditor();
      else if (inMulti && (key === 'z' || key === 'y')) operation = async () => {
        const redo = key === 'y' || event.shiftKey; this.endMulti();
        await (redo ? this.host?.redo?.() : this.host?.undo?.());
      };
    }
    if (!operation && inMulti && ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'home', 'end'].includes(key)) operation = () => this.endMulti();
    if (!operation) return false;
    event.preventDefault(); event.stopImmediatePropagation(); this.run(operation); return true;
  }
  private async selectionSearch(direction: number) {
    if (!this.host || !this.snapshot) return;
    const span = selectionSpan(this.snapshot, this.host.content) ?? this.lastSelection;
    if (!span) return;
    let text = this.snapshot.text.slice(span.start, span.end);
    if (!text) text = (this.snapshot.text.slice(0, span.start).match(/[\p{L}\p{N}_]+$/u)?.[0] ?? '') + (this.snapshot.text.slice(span.end).match(/^[\p{L}\p{N}_]+/u)?.[0] ?? '');
    if (!text) return;
    this.view.find.value = this.state.options.regex ? escapeRegex(text) : text;
    await this.refresh(false, span.start);
    if (direction) await this.navigate(direction);
  }
  private async selectAll() {
    if (this.busy) return;
    if (this.view.find.value !== this.state.query) await this.refresh(false);
    this.multi = this.matches.map(match => ({ start: match.start, end: match.end }));
    if (this.multi.length) this.focusMulti();
  }
  private async selectFromEditor() { await this.selectionSearch(0); await this.selectAll(); }
  private async addSelection(skip: boolean) {
    if (!this.snapshot) return;
    if (!this.multi.length) {
      await this.selectionSearch(0);
      const selected = this.lastSelection;
      if (selected && selected.start !== selected.end) this.multi = [{ ...selected }];
      else if (this.matches[this.current]) { this.multi = [{ ...this.matches[this.current] }]; this.focusMulti(); return; }
    }
    const end = this.multi.at(-1)?.end ?? 0;
    const next = [...this.matches.filter(match => match.start >= end), ...this.matches.filter(match => match.start < end)]
      .find(match => !this.multi.some(span => span.start === match.start && span.end === match.end));
    if (next) { if (skip) this.multi.pop(); this.multi.push({ start: next.start, end: next.end }); }
    this.chord = 0; this.focusMulti();
  }
  private focusMulti() {
    if (!this.host || this.disposed) return;
    this.paint();
    if (this.snapshot && this.multi[0]) {
      const range = rangesForSpan(this.snapshot, this.multi[0], this.host.content)[0];
      const rect = range?.getBoundingClientRect();
      this.view.multiInput.style.left = `${rect?.left ?? 0}px`; this.view.multiInput.style.top = `${rect?.top ?? 0}px`;
    }
    this.view.multiInput.value = ''; this.view.multiInput.focus({ preventScroll: true });
    this.view.announce.textContent = `已选择 ${this.multi.length} 处，输入可同步编辑，Escape 退出多选。`;
  }
  private endMulti() {
    if (!this.host || this.disposed) return;
    const span = this.multi[0]; this.multi = []; this.host.focus();
    if (span && this.snapshot) {
      const range = rangesForSpan(this.snapshot, span, this.host.content)[0];
      if (range) { window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range); }
    }
    this.paint();
  }
  private bindMultiInput() {
    let composing = false;
    this.listen(this.view.multiInput, 'compositionstart', () => { composing = true; });
    this.listen(this.view.multiInput, 'compositionend', event => {
      composing = false; this.enqueueMulti((event as CompositionEvent).data, 'insertText'); this.view.multiInput.value = '';
    });
    this.listen(this.view.multiInput, 'beforeinput', event => {
      const input = event as InputEvent;
      if (composing || input.isComposing || input.inputType === 'insertCompositionText' || input.inputType === 'insertFromComposition') return;
      if (['insertText', 'insertParagraph', 'insertLineBreak', 'deleteContentBackward', 'deleteContentForward', 'deleteByCut'].includes(input.inputType)) {
        input.preventDefault(); this.enqueueMulti(input.data ?? '', input.inputType);
      }
    });
    this.listen(this.view.multiInput, 'paste', event => {
      event.preventDefault(); this.enqueueMulti((event as ClipboardEvent).clipboardData?.getData('text/plain') ?? '', 'insertText');
    });
    for (const name of ['copy', 'cut']) this.listen(this.view.multiInput, name, event => {
      event.preventDefault();
      (event as ClipboardEvent).clipboardData?.setData('text/plain', this.multi.map(span => this.snapshot?.text.slice(span.start, span.end) ?? '').join('\n'));
      if (name === 'cut') this.enqueueMulti('', 'deleteByCut');
    });
  }
  private enqueueMulti(text: string, type: string) {
    this.editQueue = this.editQueue.then(async () => {
      if (this.disposed || !this.host || !this.snapshot || !this.multi.length) return;
      const edits = this.multi.map(span => {
        let { start, end } = span;
        if (start === end && type === 'deleteContentBackward') {
          const prior = Array.from(this.snapshot!.text.slice(Math.max(0, start - 2), start)).at(-1); start -= prior?.length ?? 0;
        }
        if (start === end && type === 'deleteContentForward') end += (this.snapshot!.text.codePointAt(end) ?? 0) > 0xffff ? 2 : (end < this.snapshot!.text.length ? 1 : 0);
        return { start, end, text: type.startsWith('delete') ? '' : ['insertParagraph', 'insertLineBreak'].includes(type) ? '\n' : text };
      }).sort((a, b) => a.start - b.start);
      this.suppressChanges = true; this.busy = true;
      try {
        await this.host.apply(this.snapshot, edits);
        if (this.disposed) return;
        let delta = 0;
        this.multi = edits.map(edit => {
          const position = edit.start + delta + edit.text.length; delta += edit.text.length - (edit.end - edit.start);
          return { start: position, end: position };
        });
        this.scopes = this.scopes.map(scope => transformSpan(scope, edits));
        await this.refresh(true); this.focusMulti();
      } finally { this.suppressChanges = false; this.busy = false; }
    }).catch(error => { if (!this.disposed) this.view.setMessage(error instanceof Error ? error.message : '多选编辑失败。'); });
  }
  close() {
    if (this.disposed) return;
    this.state.query = this.view.find.value;
    this.recordHistory(); this.host?.focus(); this.destroy(true); this.onClose();
  }
  // 文档切换仅结束当前搜索，复用输入框、光标、展开状态和临时拖动位置。
  detach() {
    this.disposed = true; this.generation++; this.navigation++;
    clearTimeout(this.timer); clearTimeout(this.historyTimer);
    this.searcher.dispose(); this.cleanups.forEach(fn => fn()); this.host?.dispose?.();
    this.decorations?.clear();
    return this.view;
  }
  destroy(animate = false) { this.detach().destroy(animate); }
}

function transformSpan(span: Span, edits: TextEdit[]): Span {
  const offset = (position: number, end: boolean) => {
    let delta = 0;
    for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
      if (position < edit.start || (position === edit.start && !end)) break;
      if (position < edit.end) return edit.start + delta + (end ? edit.text.length : 0);
      delta += edit.text.length - edit.end + edit.start;
    }
    return position + delta;
  };
  return { start: offset(span.start, false), end: offset(span.end, true) };
}
