import { describe, expect, it } from 'vitest';
import { replacementFor, search } from '../src/search';
import { DEFAULT_OPTIONS } from '../src/types';

describe('用户查询与替换语义', () => {
  it('普通模式将正则元字符视为文本', () => {
    expect(search('a.b a-b A.B', 'a.b', DEFAULT_OPTIONS).matches.map(match => match.text)).toEqual(['a.b', 'A.B']);
  });
  it('大小写和完整词选项可组合', () => {
    expect(search('cat Cat cats cat_word cat-cat', 'cat', { ...DEFAULT_OPTIONS, matchCase: true, wholeWord: true }).matches.map(match => match.start)).toEqual([0, 22, 26]);
  });
  it('仅返回完全位于选区内的匹配', () => {
    expect(search('apple apple apple', 'apple', DEFAULT_OPTIONS, [{ start: 6, end: 11 }]).matches.map(match => match.start)).toEqual([6]);
  });
  it('支持实际换行和正则行首', () => {
    expect(search('第一行\n第二行', '第一行\n第二行', DEFAULT_OPTIONS).matches).toHaveLength(1);
    expect(search('a\nb', '^', { ...DEFAULT_OPTIONS, regex: true }).matches.map(match => match.start)).toEqual([0, 2]);
  });
  it('零宽匹配按 Unicode 码点前进，不陷入循环', () => {
    expect(search('😀a', '(?:)', { ...DEFAULT_OPTIONS, regex: true }).matches.map(match => match.start)).toEqual([0, 2, 3]);
  });
  it('非法正则返回中文错误而非抛异常', () => {
    expect(search('abc', '[', { ...DEFAULT_OPTIONS, regex: true })).toEqual({ matches: [], error: '正则表达式无效，请检查括号、转义和量词。' });
  });
  it('捕获组、完整匹配和美元转义遵循编辑器替换语法', () => {
    const options = { ...DEFAULT_OPTIONS, regex: true };
    const match = search('item_12', '(item)_(\\d+)', options).matches[0];
    expect(replacementFor(match, '$2-$1-$0-$&-$$-$12', options)).toBe('12-item-item_12-item_12-$-item2');
  });
  it('支持捕获组大小写转换及换行制表符', () => {
    const options = { ...DEFAULT_OPTIONS, regex: true };
    const match = search('hello WORLD', '(hello) (WORLD)', options).matches[0];
    expect(replacementFor(match, '\\u$1\\n\\L$2\\t\\\\', options)).toBe('Hello\nworld\t\\');
  });
  it('普通替换不展开捕获组和转义', () => {
    const match = search('hello', 'hello', DEFAULT_OPTIONS).matches[0];
    expect(replacementFor(match, '$1\\n', DEFAULT_OPTIONS)).toBe('$1\\n');
  });
  it('Preserve Case 保持三类大小写，空替换仍是删除', () => {
    const options = { ...DEFAULT_OPTIONS, preserveCase: true };
    const matches = search('foo Foo FOO', 'foo', options).matches;
    expect(matches.map(match => replacementFor(match, 'bar', options))).toEqual(['bar', 'Bar', 'BAR']);
    expect(replacementFor(matches[1], '', options)).toBe('');
  });
});
