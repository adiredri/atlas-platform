import { describe, expect, it } from 'vitest';
import { highlight } from './highlight';

const kinds = (code: string, lang: 'sql' | 'python') => highlight(code, lang).filter((t) => t.kind !== 'plain').map((t) => `${t.kind}:${t.text}`);

describe('highlight', () => {
  it('colours SQL keywords, functions, strings, numbers and comments', () => {
    expect(kinds("SELECT SUM(x) FROM t WHERE rn = 1 AND s = 'PAID' -- note", 'sql')).toEqual([
      'kw:SELECT',
      'fn:SUM',
      'kw:FROM',
      'kw:WHERE',
      'nu:1',
      'kw:AND',
      "st:'PAID'",
      'cm:-- note',
    ]);
  });

  it('treats keyword-named calls as keywords (ROW_NUMBER is a function, OVER is a keyword)', () => {
    expect(kinds('ROW_NUMBER() OVER (PARTITION BY a)', 'sql')).toEqual(['fn:ROW_NUMBER', 'kw:OVER', 'kw:PARTITION', 'kw:BY']);
  });

  it('colours Python', () => {
    expect(kinds('def f(x):  # hi\n    return "a" + 2', 'python')).toEqual(['kw:def', 'fn:f', 'cm:# hi', 'kw:return', 'st:"a"', 'nu:2']);
  });

  it('never loses or reorders characters', () => {
    const code = "WITH a AS (SELECT 'x''y', 1.5 /* c */)\nSELECT * FROM a;";
    expect(highlight(code, 'sql').map((t) => t.text).join('')).toBe(code);
  });

  it('leaves plain text alone', () => {
    expect(highlight('anything', 'text')).toEqual([{ text: 'anything', kind: 'plain' }]);
  });
});
