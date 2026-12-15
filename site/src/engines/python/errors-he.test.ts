import { describe, expect, it } from 'vitest';
import { translatePythonError } from './errors-he';

const tb = (last: string, line = 3) =>
  `Traceback (most recent call last):\n  File "/lib/python3.14/site-packages/_pyodide/_base.py", line 500, in eval_code\n    .run(globals, locals)\n  File "<exec>", line ${line}, in <module>\n${last}`;

describe('translatePythonError', () => {
  it.each([
    ["NameError: name 'x' is not defined", /"x" לא הוגדרו/],
    ["TypeError: unsupported operand type(s) for +: 'int' and 'str'", /int ל-str/],
    ['TypeError: can only concatenate str (not "int") to str', /str\(\)/],
    ["KeyError: 'agent'", /'agent'/],
    ['IndexError: list index out of range', /אינדקס/],
    ["AttributeError: 'list' object has no attribute 'append2'", /append2/],
    ['ZeroDivisionError: division by zero', /חילוק באפס/],
    ["ModuleNotFoundError: No module named 'requests'", /requests/],
    ["ValueError: invalid literal for int() with base 10: 'abc'", /'abc'/],
    ['RecursionError: maximum recursion depth exceeded', /רקורסיה/],
    ['AssertionError: totals differ', /totals differ/],
    ["FileNotFoundError: [Errno 44] No such file or directory: 'a.csv'", /a\.csv/],
  ])('%s', (last, expected) => {
    const he = translatePythonError(tb(last));
    expect(he).toMatch(expected);
    expect(he).toContain('בשורה 3');
  });

  it('explains syntax errors', () => {
    expect(translatePythonError(tb("SyntaxError: '(' was never closed"))).toMatch(/סוגר \(/);
    expect(translatePythonError(tb("IndentationError: expected an indented block after 'if' statement on line 2"))).toMatch(/הזחה/);
    expect(translatePythonError(tb("SyntaxError: expected ':'"))).toMatch(/נקודתיים/);
  });

  it('falls back to the exception type and message', () => {
    expect(translatePythonError(tb('OverflowError: too big'))).toMatch(/OverflowError: too big/);
  });

  it('works for a bare one-line message', () => {
    expect(translatePythonError('ZeroDivisionError: division by zero')).toMatch(/חילוק באפס/);
  });
});
