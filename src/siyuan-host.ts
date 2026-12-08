import { fetchSyncPost, getAllEditor } from 'siyuan';
import type { IProtyle, Protyle } from 'siyuan';
import { prepareEdits, readBlock, snapshotFromElement, snapshotFromHtml } from './document';
import type { DocumentSnapshot, EditorHost, TextEdit } from './types';

export async function api<T>(url: string, data: unknown): Promise<T> {
  const response = await (fetchSyncPost as (url: string, data: unknown) => Promise<{ code: number; msg: string; data: T }>)(url, data);
  if (response.code !== 0) throw new Error(response.msg || '思源接口请求失败。');
  return response.data;
}

export function activeEditor(hint?: IProtyle): Protyle | undefined {
  const editors = getAllEditor().filter(editor => editor.protyle.wysiwyg && editor.protyle.block.rootID && editor.protyle.element.isConnected &&
    !editor.protyle.element.closest('.fn__none') && editor.protyle.element.getBoundingClientRect().width > 0);
  if (hint) {
    const exact = editors.find(editor => editor.protyle === hint || editor.protyle.element === hint.element);
    if (exact) return exact;
  }
  const selection = window.getSelection()?.anchorNode;
  return editors.find(editor => editor.protyle.element.contains(document.activeElement)) ??
    editors.find(editor => selection && editor.protyle.wysiwyg?.element.contains(selection)) ??
    editors.find(editor => editor.protyle.element.closest('.layout__wnd--active')) ?? editors[0];
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export class SiyuanHost implements EditorHost {
  readonly rootId: string;
  constructor(readonly editor: Protyle) {
    if (!editor.protyle.block.rootID || !editor.protyle.wysiwyg) throw new Error('当前编辑器不支持正文查找。');
    this.rootId = editor.protyle.block.rootID;
  }
  get element() { return this.editor.protyle.element; }
  get content() { return this.editor.protyle.wysiwyg!.element; }
  get readonly() { return this.editor.protyle.disabled || !this.element.isConnected || this.editor.protyle.block.rootID !== this.rootId; }

  async snapshot(): Promise<DocumentSnapshot> {
    await this.editor.flushPendingTransactions?.();
    // getDoc 是视图加载接口，可能省略折叠内容。文档根块 DOM 包含完整的块树。
    const response = await api<{ dom: string }>('/api/block/getBlockDOM', { id: this.rootId });
    if (!response.dom) throw new Error('无法读取当前文档内容。');
    const container = document.createElement('div'); container.innerHTML = response.dom;
    // 兼容没有 flushPendingTransactions 的旧版：搜索可以看到本地尚未提交的文本。
    for (const live of this.content.querySelectorAll<HTMLElement>('[data-node-id]')) {
      if (live.parentElement?.closest('[data-type="NodeBlockQueryEmbed"],[data-type="NodeAttributeView"]')) continue;
      const existing = container.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(live.dataset.nodeId!)}"]`);
      if (existing && ['NodeParagraph', 'NodeHeading', 'NodeCodeBlock', 'NodeTable'].includes(live.dataset.type ?? '')) {
        existing.replaceWith(live.cloneNode(true));
      }
    }
    return snapshotFromElement(this.rootId, container);
  }

  async apply(snapshot: DocumentSnapshot, edits: TextEdit[]): Promise<void> {
    if (this.readonly || snapshot.rootId !== this.rootId) throw new Error('当前文档不可编辑或已经切换。');
    const intended = prepareEdits(snapshot, edits);
    await this.editor.flushPendingTransactions?.();
    const doms = await api<Record<string, string>>('/api/block/getBlockDOMs', { ids: intended.map(update => update.id) });
    const updates = intended.flatMap(update => {
      if (!doms[update.id]) throw new Error('有匹配块已被删除，请重新搜索。');
      const fresh = snapshotFromHtml(this.rootId, doms[update.id]);
      const current = fresh.blocks.find(block => block.id === update.id);
      const original = snapshot.blocks.find(block => block.id === update.id)!;
      const live = this.content.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(update.id)}"]`);
      if (!current || current.text !== original.text || (live && readBlock(live).text !== current.text)) {
        throw new Error('匹配内容已发生变化或尚未保存，本次未修改内容。请重新搜索后替换。');
      }
      const relevant = edits.filter(edit => edit.start >= original.start && edit.end <= original.end)
        .map(edit => ({ ...edit, start: edit.start - original.start + current.start, end: edit.end - original.start + current.start }));
      return prepareEdits(fresh, relevant).filter(item => item.beforeText !== item.afterText);
    });
    if (!updates.length) return;
    if (this.readonly) throw new Error('当前文档已关闭或变为只读，本次未修改内容。');
    // 一次事务包含所有修改及对应逆操作；失败时不回退到无法撤销的 updateBlock。
    this.editor.transaction(
      updates.map(update => ({ action: 'update' as const, id: update.id, data: update.after })),
      updates.map(update => ({ action: 'update' as const, id: update.id, data: update.before })),
    );
    await this.editor.flushPendingTransactions?.();
    // transaction 的公开返回值为 void，通过读回确认持久化，避免把已入队误报为成功。
    for (let attempt = 0; attempt < 20; attempt++) {
      const saved = await api<Record<string, string>>('/api/block/getBlockDOMs', { ids: updates.map(update => update.id) });
      if (updates.every(update => snapshotFromHtml(this.rootId, saved[update.id] ?? '').blocks.find(block => block.id === update.id)?.text === update.afterText)) return;
      await pause(100);
    }
    throw new Error('替换事务尚未确认完成，请检查文档及撤销记录后再操作，避免重复提交。');
  }

  async reveal(blockId: string) {
    const selector = `[data-node-id="${CSS.escape(blockId)}"]`;
    let element = this.content.querySelector<HTMLElement>(selector);
    if (!element || !element.getClientRects().length) {
      await api('/api/block/unfoldBlock', { id: blockId });
      const scroll = this.editor.protyle.scroll;
      if (scroll?.updateIndex) await scroll.updateIndex(this.editor.protyle, blockId);
      else this.editor.reload(false);
      for (let i = 0; i < 30; i++) {
        element = this.content.querySelector<HTMLElement>(selector);
        if (element?.getClientRects().length) break;
        await pause(50);
      }
    }
    element?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  focus() { this.editor.focus(); }
  undo() { return this.editor.protyle.undo?.undo(this.editor.protyle); }
  redo() { return this.editor.protyle.undo?.redo(this.editor.protyle); }
  onChange(listener: () => void) {
    const observer = new MutationObserver(records => {
      if (records.some(record => record.type === 'characterData' || record.type === 'childList')) listener();
    });
    observer.observe(this.content, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }
}
