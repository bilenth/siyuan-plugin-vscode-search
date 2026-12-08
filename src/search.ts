import type { Match, SearchOptions, SearchResult, Span } from './types';

// 与编辑器常用分隔符一致；不将“完整词”解释为自然语言分词。
const SEPARATORS = new Set('`~!@#$%^&*()-=+[{]}\\|;:\'\",.<>/?');
const isBoundary = (value: string | undefined) => !value || /\s/u.test(value) || SEPARATORS.has(value);
export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function search(text: string, query: string, options: SearchOptions, scopes?: Span[]): SearchResult {
  if (!query) return { matches: [] };
  let expression: RegExp;
  try {
    expression = new RegExp(options.regex ? query : escapeRegex(query), `gmu${options.matchCase ? '' : 'i'}`);
  } catch {
    return { matches: [], error: '正则表达式无效，请检查括号、转义和量词。' };
  }
  const matches: Match[] = [];
  let hit: RegExpExecArray | null;
  while ((hit = expression.exec(text))) {
    const start = hit.index;
    const end = start + hit[0].length;
    if ((!options.wholeWord || (isBoundary(text[start - 1]) && isBoundary(text[end]))) &&
      (!scopes || scopes.some(scope => start >= scope.start && end <= scope.end))) {
      matches.push({ start, end, text: hit[0], groups: Array.from(hit) });
      // 不返回截断结果，避免“全部替换”只执行部分命中。
      if (matches.length > 200_000) return { matches: [], error: '匹配超过 200000 项，请缩小搜索范围。' };
    }
    if (!hit[0].length) expression.lastIndex += (text.codePointAt(expression.lastIndex) ?? 0) > 0xffff ? 2 : 1;
  }
  return { matches };
}

export function preserveCase(original: string, replacement: string): string {
  if (!original || !replacement) return replacement;
  for (const separator of ['-', '_']) {
    if (original.includes(separator) && replacement.includes(separator) &&
      original.split(separator).length === replacement.split(separator).length &&
      !(original.includes(separator === '-' ? '_' : '-') && replacement.includes(separator === '-' ? '_' : '-'))) {
      return replacement.split(separator).map((part, i) => preserveCase(original.split(separator)[i], part)).join(separator);
    }
  }
  if (original.toUpperCase() === original) return replacement.toUpperCase();
  if (original.toLowerCase() === original) return replacement.toLowerCase();
  const first = original[0];
  if (first.toUpperCase() !== first.toLowerCase()) {
    return (first === first.toUpperCase() ? replacement[0]?.toUpperCase() : replacement[0]?.toLowerCase()) + replacement.slice(1);
  }
  return replacement;
}

export function replacementFor(match: Match, pattern: string, options: SearchOptions): string {
  if (!options.regex) return options.preserveCase ? preserveCase(match.text, pattern) : pattern;
  let result = '';
  let caseOps = '';
  let hasGroup = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    const next = pattern[i + 1];
    if (ch === '\\' && next) {
      if ('uUlL'.includes(next)) { caseOps += next; i++; continue; }
      const escapes: Record<string, string> = { n: '\n', t: '\t', '\\': '\\' };
      if (next in escapes) { result += escapes[next]; i++; continue; }
    }
    if (ch === '$' && next) {
      if (next === '$') { result += '$'; i++; continue; }
      if (next === '&' || /\d/.test(next)) {
        let index = next === '&' ? 0 : Number(next);
        let consumed = 1;
        if (index > 0 && /\d/.test(pattern[i + 2] ?? '')) {
          const two = index * 10 + Number(pattern[i + 2]);
          if (two < match.groups.length) { index = two; consumed = 2; }
        }
        if (index < match.groups.length) {
          hasGroup = true;
          let value = match.groups[index] ?? '';
          let converted = '';
          for (const operation of caseOps) {
            if (operation === 'u' || operation === 'l') {
              converted += operation === 'u' ? (value[0] ?? '').toUpperCase() : (value[0] ?? '').toLowerCase();
              value = value.slice(1);
            } else {
              value = operation === 'U' ? value.toUpperCase() : value.toLowerCase();
              break;
            }
          }
          result += converted + value;
          caseOps = '';
          i += consumed;
          continue;
        }
      }
    }
    result += ch;
  }
  return options.preserveCase && !hasGroup ? preserveCase(match.text, result) : result;
}
