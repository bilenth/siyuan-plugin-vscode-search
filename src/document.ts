import type { DocumentSnapshot, Span, TextBlock, TextEdit, TextRun } from './types';

const BLOCK = '[data-node-id][data-type]';
const SUPPORTED = new Set(['NodeParagraph', 'NodeHeading', 'NodeCodeBlock', 'NodeTable']);
const SKIP = '.protyle-attr,.protyle-action,.protyle-icons,.protyle-linenumber,wbr,script,style,svg,[data-render="true"]';
const PROTECTED = '[data-type~="block-ref"],[data-type~="file-annotation-ref"],[data-type~="inline-math"],[contenteditable="false"]';

export function readBlock(element: HTMLElement, start = 0): TextBlock {
  const runs: TextRun[] = [];
  let text = '';
  const append = (node: Text | HTMLElement, value: string, editable: boolean, virtual: boolean) => {
    if (value.length) runs.push({ node, start: text.length, end: text.length + value.length, editable, virtual });
    text += value;
  };
  const walk = (node: Node, editable: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) { append(node as Text, node.nodeValue ?? '', editable, false); return; }
    if (!(node instanceof HTMLElement) || node.matches(SKIP)) return;
    if (node !== element && node.matches(BLOCK)) return;
    const canEdit = editable && !node.matches(PROTECTED);
    if (node.tagName === 'BR') { append(node, '\n', canEdit, false); return; }
    for (const child of node.childNodes) walk(child, canEdit);
  };
  let fields = Array.from(element.querySelectorAll<HTMLElement>('[contenteditable="true"]'))
    .filter(field => field.closest(BLOCK) === element && !element.contains(field.parentElement?.closest('[contenteditable="true"]') ?? null));
  // table 的 td/th 可能由父级统一声明 contenteditable。
  if (element.dataset.type === 'NodeTable') fields = Array.from(element.querySelectorAll<HTMLElement>('th,td'));
  if (!fields.length && element.matches('[contenteditable="true"]')) fields = [element];
  if (!fields.length && element.dataset.type === 'NodeCodeBlock') {
    const code = element.querySelector<HTMLElement>('.hljs');
    if (code) fields = [code];
  }
  for (let i = 0; i < fields.length; i++) {
    if (i) append(fields[i], fields[i].parentElement === fields[i - 1].parentElement ? '\t' : '\n', false, true);
    // 搜索字段本身的 contenteditable=true 不受外层只读模式影响；写入由 Host 统一检查。
    for (const child of fields[i].childNodes) walk(child, true);
  }
  return { id: element.dataset.nodeId!, element, start, end: start + text.length, text, runs };
}

export function snapshotFromElement(rootId: string, container: HTMLElement): DocumentSnapshot {
  const elements = Array.from(container.querySelectorAll<HTMLElement>(BLOCK));
  if (container.matches(BLOCK)) elements.unshift(container);
  const blocks: TextBlock[] = [];
  let text = '';
  const seen = new Set<string>();
  for (const element of elements) {
    if (!SUPPORTED.has(element.dataset.type ?? '') || seen.has(element.dataset.nodeId!) ||
      element.parentElement?.closest('[data-type="NodeBlockQueryEmbed"],[data-type="NodeAttributeView"]')) continue;
    seen.add(element.dataset.nodeId!);
    if (blocks.length) text += '\n';
    const block = readBlock(element, text.length);
    blocks.push(block);
    text += block.text;
  }
  return { rootId, text, blocks };
}

export function snapshotFromHtml(rootId: string, html: string): DocumentSnapshot {
  const container = document.createElement('div');
  // 内容来自思源本地文档。只在脱离页面的容器中解析，禁止插入插件界面。
  container.innerHTML = html;
  return snapshotFromElement(rootId, container);
}

export function blockForSpan(snapshot: DocumentSnapshot, span: Span): TextBlock | undefined {
  let low = 0, high = snapshot.blocks.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (snapshot.blocks[middle].start <= span.start) low = middle + 1; else high = middle;
  }
  const block = snapshot.blocks[low - 1];
  return block && span.end <= block.end ? block : undefined;
}

function runAt(runs: TextRun[], position: number): number {
  let low = 0, high = runs.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (runs[middle].end <= position) low = middle + 1; else high = middle;
  }
  return Math.min(low, runs.length - 1);
}

export function canEditSpan(block: TextBlock, span: Span): boolean {
  const start = span.start - block.start, end = span.end - block.start;
  const first = runAt(block.runs, start);
  if (start === end) return [block.runs[first], block.runs[first - 1]].some(run => run && run.editable && !run.virtual && start >= run.start && start <= run.end) || !block.text;
  for (let i = first; i >= 0 && i < block.runs.length && block.runs[i].start < end; i++) {
    if (!block.runs[i].editable || block.runs[i].virtual) return false;
  }
  return true;
}

export interface BlockUpdate { id: string; before: string; after: string; beforeText: string; afterText: string }

export function prepareEdits(snapshot: DocumentSnapshot, edits: TextEdit[]): BlockUpdate[] {
  const groups = new Map<TextBlock, TextEdit[]>();
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < sorted.length; i++) {
    const edit = sorted[i];
    if (edit.start < 0 || edit.end < edit.start || edit.end > snapshot.text.length ||
      (i > 0 && sorted[i - 1].end > edit.start)) throw new Error('替换范围无效或重叠，请重新搜索。');
    const block = blockForSpan(snapshot, edit);
    if (!block) throw new Error('匹配跨越多个块，替换会改变块结构。本次未修改内容，请在单个块内替换。');
    if (!canEditSpan(block, edit)) throw new Error('匹配包含块引用、公式或表格分隔边界，本次未修改内容。');
    const list = groups.get(block) ?? [];
    list.push(edit); groups.set(block, list);
  }
  return Array.from(groups, ([original, list]) => {
    const clone = original.element.cloneNode(true) as HTMLElement;
    const block = readBlock(clone);
    const changes = new Map<TextRun, TextEdit[]>();
    for (const edit of list) {
      const start = edit.start - original.start, end = edit.end - original.start;
      let first = runAt(block.runs, start);
      if (start === end && first >= 0 && (!block.runs[first].editable || block.runs[first].virtual)) first--;
      if (first < 0) {
        const field = clone.querySelector<HTMLElement>('[contenteditable="true"]');
        if (!field) throw new Error('此块没有可编辑文本区域。');
        field.append(textFragment(edit.text, clone.dataset.type === 'NodeCodeBlock'));
        continue;
      }
      for (let i = first; i < block.runs.length && (i === first || block.runs[i].start < end); i++) {
        const run = block.runs[i];
        const from = Math.max(0, Math.min(run.end - run.start, start - run.start));
        const to = Math.max(from, Math.min(run.end - run.start, end - run.start));
        const entries = changes.get(run) ?? [];
        entries.push({ start: from, end: to, text: i === first ? edit.text : '' }); changes.set(run, entries);
      }
    }
    // 每个原始文本节点只组装一次，避免大量命中时反复重建整块文本。
    for (const [run, entries] of changes) {
      const value = block.text.slice(run.start, run.end);
      const pieces: string[] = []; let cursor = 0;
      for (const edit of entries) { pieces.push(value.slice(cursor, edit.start), edit.text); cursor = edit.end; }
      pieces.push(value.slice(cursor)); const next = pieces.join('');
      if (run.node instanceof Text && (clone.dataset.type === 'NodeCodeBlock' || !next.includes('\n'))) run.node.data = next;
      else run.node.replaceWith(textFragment(next, clone.dataset.type === 'NodeCodeBlock'));
    }
    clone.classList.remove('protyle-wysiwyg--select', 'protyle-wysiwyg--hl');
    return { id: original.id, before: original.element.outerHTML, after: clone.outerHTML,
      beforeText: original.text, afterText: readBlock(clone).text };
  });
}

function textFragment(value: string, code: boolean) {
  const fragment = document.createDocumentFragment();
  if (code) fragment.append(document.createTextNode(value));
  else value.split('\n').forEach((line, index) => {
    if (index) fragment.append(document.createElement('br'));
    fragment.append(document.createTextNode(line));
  });
  return fragment;
}

function domPoint(block: TextBlock, offset: number, end: boolean): [Node, number] | undefined {
  const run = end
    ? [...block.runs].reverse().find(item => offset > item.start && offset <= item.end)
    : block.runs.find(item => offset >= item.start && offset < item.end);
  const target = run ?? (offset === block.text.length ? block.runs.at(-1) : block.runs[0]);
  if (!target) return undefined;
  if (target.node instanceof Text) return [target.node, Math.max(0, Math.min(target.node.length, offset - target.start))];
  const parent = target.node.parentNode;
  if (!parent) return undefined;
  return [parent, Array.from(parent.childNodes).indexOf(target.node) + (offset >= target.end ? 1 : 0)];
}

export function rangesForSpan(snapshot: DocumentSnapshot, span: Span, live: HTMLElement, liveBlocks?: Map<string, TextBlock>): Range[] {
  const ranges: Range[] = [];
  let low = 0, high = snapshot.blocks.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (snapshot.blocks[middle].end < span.start) low = middle + 1; else high = middle;
  }
  for (let i = low; i < snapshot.blocks.length; i++) {
    const block = snapshot.blocks[i];
    if (block.start > span.end) break;
    if (span.start !== span.end && (block.end <= span.start || block.start >= span.end)) continue;
    const element = liveBlocks ? undefined : live.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(block.id)}"]`);
    const current = liveBlocks?.get(block.id) ?? (element ? readBlock(element) : undefined);
    if (!current) continue;
    if (current.text !== block.text) continue;
    const start = domPoint(current, Math.max(0, span.start - block.start), false);
    const end = domPoint(current, Math.min(block.text.length, span.end - block.start), true);
    if (start && end) {
      const range = document.createRange(); range.setStart(...start); range.setEnd(...end); ranges.push(range);
    }
  }
  return ranges;
}

export function selectionSpan(snapshot: DocumentSnapshot, live: HTMLElement): Span | undefined {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return undefined;
  const range = selection.getRangeAt(0);
  if (!live.contains(range.commonAncestorContainer)) return undefined;
  const offsetAt = (node: Node, offset: number): number | undefined => {
    const element = node instanceof Element ? node : node.parentElement;
    const blockElement = element?.closest<HTMLElement>(BLOCK);
    const saved = snapshot.blocks.find(block => block.id === blockElement?.dataset.nodeId);
    if (!saved || !blockElement) return undefined;
    const block = readBlock(blockElement);
    if (block.text !== saved.text) return undefined;
    const direct = block.runs.find(run => run.node === node);
    if (direct) return saved.start + direct.start + offset;
    const prefix = document.createRange(); prefix.selectNodeContents(blockElement); prefix.setEnd(node, offset);
    let length = 0;
    for (const run of block.runs) {
      if (prefix.intersectsNode(run.node)) length = run.end;
    }
    return saved.start + length;
  };
  const start = offsetAt(range.startContainer, range.startOffset), end = offsetAt(range.endContainer, range.endOffset);
  return start !== undefined && end !== undefined ? { start, end } : undefined;
}
