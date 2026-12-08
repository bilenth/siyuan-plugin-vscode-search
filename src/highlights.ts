import { rangesForSpan, snapshotFromElement } from './document';
import type { DocumentSnapshot, EditorHost, Match, Span } from './types';

type HighlightConstructor = new (...ranges: Range[]) => { add(range: Range): void };
const registry = () => (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
const Highlight = () => (window as unknown as { Highlight?: HighlightConstructor }).Highlight;

interface LineBox { top: number; bottom: number }

function visibleBox(field: HTMLElement, host: HTMLElement) {
  const bounds = host.getBoundingClientRect();
  const clip = { left: Math.max(0, bounds.left), right: Math.min(innerWidth, bounds.right), top: Math.max(0, bounds.top), bottom: Math.min(innerHeight, bounds.bottom) };
  // 包括代码块和表格自己的滚动容器，避免背景溢出到面包屑、侧栏或相邻单元格。
  for (let element: HTMLElement | null = field; element; element = element.parentElement) {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    if (style.overflowX !== 'visible') {
      clip.left = Math.max(clip.left, rect.left + element.clientLeft);
      clip.right = Math.min(clip.right, rect.left + element.clientLeft + element.clientWidth);
    }
    if (style.overflowY !== 'visible') {
      clip.top = Math.max(clip.top, rect.top + element.clientTop);
      clip.bottom = Math.min(clip.bottom, rect.top + element.clientTop + element.clientHeight);
    }
    if (element === host) break;
  }
  return clip;
}

function currentLines(ranges: Range[], host: EditorHost): HTMLElement[] {
  const fields = new Map<HTMLElement, LineBox[]>();
  const add = (range: Range, node: Node) => {
    const element = node instanceof HTMLElement ? node : node.parentElement;
    const field = element?.closest<HTMLElement>('td,th,[contenteditable="true"],.hljs');
    if (!field || !host.content.contains(field)) return;
    const lineHeight = parseFloat(getComputedStyle(field).lineHeight) || 0;
    const lines = fields.get(field) ?? [];
    for (const rect of range.getClientRects()) {
      if (!rect.height) continue;
      const height = Math.max(lineHeight, rect.height);
      const top = rect.top - (height - rect.height) / 2;
      const bottom = top + height;
      // 同一视觉行可能被加粗、链接等分成多个片段，只绘制一次背景。
      const line = lines.find(line => Math.min(line.bottom, bottom) - Math.max(line.top, top) > Math.min(line.bottom - line.top, height) / 2);
      if (line) { line.top = Math.min(line.top, top); line.bottom = Math.max(line.bottom, bottom); }
      else lines.push({ top, bottom });
    }
    fields.set(field, lines);
  };
  for (const range of ranges) {
    if (range.collapsed || range.commonAncestorContainer.nodeType === Node.TEXT_NODE) {
      add(range, range.startContainer); continue;
    }
    // 只量取文本和换行符；直接使用整个 Range 的矩形会把跨行元素的外框也算作一行。
    const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: node => (node.nodeType === Node.TEXT_NODE || (node instanceof HTMLElement && node.tagName === 'BR')) && range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const part = document.createRange();
      if (node.nodeType === Node.TEXT_NODE) part.selectNodeContents(node); else part.selectNode(node);
      if (range.startContainer === node) part.setStart(node, range.startOffset);
      if (range.endContainer === node) part.setEnd(node, range.endOffset);
      if (!part.collapsed) add(part, node);
    }
  }
  const decorations: HTMLElement[] = [];
  for (const [field, lines] of fields) {
    const bounds = field.getBoundingClientRect();
    const clip = visibleBox(field, host.element);
    const left = Math.max(clip.left, bounds.left), right = Math.min(clip.right, bounds.right);
    if (right <= left) continue;
    for (const line of lines) {
      const top = Math.max(clip.top, line.top), bottom = Math.min(clip.bottom, line.bottom);
      if (bottom <= top) continue;
      const decoration = document.createElement('div'); decoration.className = 'vsf-current-line';
      decoration.setAttribute('aria-hidden', 'true');
      Object.assign(decoration.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
      decorations.push(decoration);
    }
  }
  return decorations;
}

export class Decorations {
  private carets: HTMLElement[] = [];
  private lines: HTMLElement[] = [];
  constructor(private host: EditorHost) {}
  paint(snapshot: DocumentSnapshot, matches: Match[], current: number, scopes: Span[], multi: Span[]) {
    this.clear();
    const Constructor = Highlight(); const highlights = registry();
    const blocks = new Map(snapshotFromElement(snapshot.rootId, this.host.content).blocks.map(block => [block.id, block]));
    const currentRanges = matches[current] ? rangesForSpan(snapshot, matches[current], this.host.content, blocks) : [];
    if (Constructor && highlights) {
      const set = (name: string, spans: Span[]) => {
        const highlight = new Constructor();
        for (const span of spans) for (const range of rangesForSpan(snapshot, span, this.host.content, blocks)) highlight.add(range);
        highlights.set(name, highlight);
      };
      set('vsf-scope', scopes);
      set('vsf-matches', matches.slice(0, 19999));
      highlights.set('vsf-current', new Constructor(...currentRanges));
      set('vsf-multi', multi);
    }
    // 浮层挂在 body 中，不修改思源正文 DOM，避免进入保存和撤销记录。
    this.lines = currentLines(currentRanges, this.host);
    document.body.append(...this.lines);
    const clip = this.host.element.getBoundingClientRect();
    for (const span of multi.filter(span => span.start === span.end)) {
      for (const range of rangesForSpan(snapshot, span, this.host.content, blocks)) {
        const rect = range.getClientRects()[0];
        if (!rect || rect.bottom < clip.top || rect.top > clip.bottom) continue;
        const caret = document.createElement('div'); caret.className = 'vsf-caret';
        caret.style.left = `${rect.left}px`; caret.style.top = `${rect.top}px`; caret.style.height = `${rect.height || 18}px`;
        document.body.append(caret); this.carets.push(caret);
      }
    }
  }
  clear() {
    for (const name of ['vsf-scope', 'vsf-matches', 'vsf-current', 'vsf-multi']) registry()?.delete(name);
    this.carets.forEach(caret => caret.remove()); this.carets = [];
    this.lines.forEach(line => line.remove()); this.lines = [];
  }
}
