import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Protyle } from 'siyuan';
import { snapshotFromHtml } from '../src/document';
import { SiyuanHost } from '../src/siyuan-host';

const transport = vi.hoisted(() => vi.fn());
vi.mock('siyuan', () => ({ fetchSyncPost: transport, getAllEditor: () => [] }));
const block = (id: string, text: string) => `<div data-node-id="${id}" data-type="NodeParagraph"><div contenteditable="true">${text}</div></div>`;

function fixture() {
  const element = document.createElement('div');
  const content = document.createElement('div'); element.append(content); document.body.append(element);
  const doms: Record<string, string> = { a: block('a', 'apple'), b: block('b', 'apple') };
  content.innerHTML = doms.a + doms.b;
  transport.mockImplementation(async (url: string, data: { ids?: string[] }) => ({ code: 0, data: url === '/api/block/getBlockDOM' ? { dom: Object.values(doms).join('') } : Object.fromEntries((data.ids ?? []).map(id => [id, doms[id]])) }));
  const transaction = vi.fn((operations: { id: string; data: string }[]) => {
    for (const operation of operations) doms[operation.id] = operation.data;
    content.innerHTML = Object.values(doms).join('');
  });
  const editor = { protyle: { element, wysiwyg: { element: content }, block: { rootID: 'doc' }, disabled: false }, transaction,
    flushPendingTransactions: vi.fn(async () => {}), focus: vi.fn() } as unknown as Protyle;
  return { host: new SiyuanHost(editor), editor, transaction, doms, content };
}

beforeEach(() => { document.body.replaceChildren(); transport.mockReset(); vi.stubGlobal('CSS', { escape: (value: string) => value }); });

describe('思源事务边界', () => {
  it('批量替换只提交一次事务并提供完整逆操作', async () => {
    const { host, transaction } = fixture(); const snapshot = await host.snapshot();
    await host.apply(snapshot, [{ start: 0, end: 5, text: 'pear' }, { start: 6, end: 11, text: 'pear' }]);
    expect(transaction).toHaveBeenCalledTimes(1);
    const [forward, undo] = transaction.mock.calls[0] as unknown as [{ id: string; data: string }[], { id: string; data: string }[]];
    expect(forward.map(item => snapshotFromHtml('doc', item.data).text)).toEqual(['pear', 'pear']);
    expect(undo.map(item => snapshotFromHtml('doc', item.data).text)).toEqual(['apple', 'apple']);
    expect(transport.mock.calls.every(call => call[0] !== '/api/block/updateBlock')).toBe(true);
  });
  it('任意目标块变化时拒绝整个批次', async () => {
    const { host, doms, transaction } = fixture(); const snapshot = await host.snapshot(); doms.b = block('b', 'changed');
    await expect(host.apply(snapshot, [{ start: 0, end: 5, text: 'pear' }, { start: 6, end: 11, text: 'pear' }])).rejects.toThrow('已发生变化');
    expect(transaction).not.toHaveBeenCalled(); expect(doms.a).toContain('apple');
  });
  it('本地未保存输入和只读状态都阻止替换', async () => {
    const { host, editor, content, transaction } = fixture(); const snapshot = await host.snapshot();
    content.querySelector('[contenteditable]')!.textContent = 'unsaved';
    await expect(host.apply(snapshot, [{ start: 0, end: 5, text: 'pear' }])).rejects.toThrow('尚未保存');
    editor.protyle.disabled = true;
    await expect(host.apply(snapshot, [{ start: 0, end: 5, text: 'pear' }])).rejects.toThrow('不可编辑');
    expect(transaction).not.toHaveBeenCalled();
  });
  it('网络失败时不提交事务', async () => {
    const { host, transaction } = fixture(); const snapshot = await host.snapshot();
    transport.mockResolvedValueOnce({ code: -1, msg: '读取失败' });
    await expect(host.apply(snapshot, [{ start: 0, end: 5, text: 'pear' }])).rejects.toThrow('读取失败');
    expect(transaction).not.toHaveBeenCalled();
  });
});
