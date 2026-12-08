import { describe, expect, it } from 'vitest';
import { prepareEdits, snapshotFromHtml } from '../src/document';
import { search } from '../src/search';
import { DEFAULT_OPTIONS } from '../src/types';

const paragraph = (id: string, text: string) => `<div data-node-id="${id}" data-type="NodeParagraph"><div contenteditable="true">${text}</div><div class="protyle-attr">不应搜索的元数据</div></div>`;

describe('保留块结构的文档替换', () => {
  it('提取跨行内样式文本并排除元数据', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', '跨<strong>格式</strong>搜索<br>第二行'));
    expect(snapshot.text).toBe('跨格式搜索\n第二行');
    expect(search(snapshot.text, '跨格式', DEFAULT_OPTIONS).matches).toHaveLength(1);
  });
  it('跨加粗节点替换保留其余样式和块 ID', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', '前缀 跨<strong>格式</strong>搜索 <em>后缀</em>'));
    const update = prepareEdits(snapshot, [{ start: 3, end: 8, text: '新的文本' }])[0];
    expect(update.afterText).toBe('前缀 新的文本 后缀');
    expect(update.after).toContain('<em>后缀</em>'); expect(update.after).toContain('data-node-id="a"');
    expect(snapshot.text).toBe('前缀 跨格式搜索 后缀');
  });
  it('多处不同长度替换按原始位置执行，不影响后续匹配', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', 'apple apple apple'));
    const edits = search(snapshot.text, 'apple', DEFAULT_OPTIONS).matches.map(match => ({ ...match, text: 'x' }));
    expect(prepareEdits(snapshot, edits)[0].afterText).toBe('x x x');
  });
  it('用户输入的 HTML 作为文本保存', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', 'hello'));
    const update = prepareEdits(snapshot, [{ start: 0, end: 5, text: '<img src=x onerror=alert(1)>' }])[0];
    expect(update.after).not.toContain('<img'); expect(update.afterText).toBe('<img src=x onerror=alert(1)>');
  });
  it('换行替换按正文 BR 表达，代码块保留换行字符', () => {
    const paragraphSnapshot = snapshotFromHtml('doc', paragraph('a', 'a<br>b'));
    const update = prepareEdits(paragraphSnapshot, [{ start: 0, end: 3, text: 'x\ny' }])[0];
    expect(update.afterText).toBe('x\ny'); expect(update.after).toContain('<br>');
    const code = snapshotFromHtml('doc', '<div data-node-id="c" data-type="NodeCodeBlock"><div class="hljs" contenteditable="true">a\nb</div></div>');
    expect(prepareEdits(code, [{ start: 0, end: 3, text: 'x\ny' }])[0].afterText).toBe('x\ny');
  });
  it('跨块匹配可搜索，但替换整次拒绝且原文未变', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', 'hello') + paragraph('b', 'world'));
    expect(search(snapshot.text, 'hello\nworld', DEFAULT_OPTIONS).matches).toHaveLength(1);
    expect(() => prepareEdits(snapshot, [{ start: 0, end: 1, text: 'H' }, { start: 4, end: 7, text: 'x' }])).toThrow('跨越多个块');
    expect(snapshot.blocks[0].element.textContent).toContain('hello');
  });
  it('引用可查找但不能通过文本替换改写引用', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', 'a<span data-type="block-ref" contenteditable="false">引用</span>b'));
    expect(snapshot.text).toBe('a引用b');
    expect(() => prepareEdits(snapshot, [{ start: 1, end: 3, text: '修改' }])).toThrow('块引用');
  });
  it('表格支持单元格内部替换，阻止跨单元格修改结构', () => {
    const snapshot = snapshotFromHtml('doc', '<div data-node-id="t" data-type="NodeTable"><table><tr><td contenteditable="true">apple</td><td contenteditable="true">pear</td></tr></table></div>');
    expect(snapshot.text).toBe('apple\tpear');
    expect(prepareEdits(snapshot, [{ start: 0, end: 5, text: 'orange' }])[0].afterText).toBe('orange\tpear');
    expect(() => prepareEdits(snapshot, [{ start: 0, end: 10, text: 'x' }])).toThrow('分隔边界');
  });
  it('零宽插入和删除内容不会丢失相邻格式', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', '<strong>abc</strong>'));
    expect(prepareEdits(snapshot, [{ start: 3, end: 3, text: '!' }])[0].afterText).toBe('abc!');
    expect(prepareEdits(snapshot, [{ start: 0, end: 3, text: '' }])[0].afterText).toBe('');
  });
  it('大量替换和含换行的多个替换使用原始位置', () => {
    const snapshot = snapshotFromHtml('doc', paragraph('a', 'apple '.repeat(10000)));
    const edits = search(snapshot.text, 'apple', DEFAULT_OPTIONS).matches.map(match => ({ ...match, text: 'x\ny' }));
    const update = prepareEdits(snapshot, edits)[0];
    expect(update.afterText).toBe('x\ny '.repeat(10000));
  });
});
