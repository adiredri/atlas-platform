import { describe, expect, it } from 'vitest';
import { firstStrongDir, isoSegments } from './bidi-core';

const latin = (t: string) => isoSegments(t).filter((s) => s.latin).map((s) => s.text);

describe('isoSegments', () => {
  it('isolates a Latin run inside Hebrew text', () => {
    expect(latin('הטבלה Delta Lake מהירה')).toEqual(['Delta Lake']);
  });

  it('keeps punctuation that follows a Latin run outside it', () => {
    const segs = isoSegments('SCD2: מי היה הסוכן');
    expect(segs[0]).toEqual({ text: 'SCD2', latin: true });
    expect(segs[1]?.text.startsWith(': ')).toBe(true);
  });

  it('keeps tool-style joiners inside the run', () => {
    expect(latin('הקובץ delta_helpers.py ו-spark-sql וגם C++ ו-C#')).toEqual(['delta_helpers.py', 'spark-sql', 'C++', 'C#']);
  });

  it('keeps a trailing dot out of the run', () => {
    expect(latin('נשתמש ב-Spark.')).toEqual(['Spark']);
  });

  it('does nothing for purely Hebrew or purely English text', () => {
    expect(isoSegments('שלום עולם')).toEqual([{ text: 'שלום עולם', latin: false }]);
    expect(isoSegments('Hello world')).toEqual([{ text: 'Hello world', latin: false }]);
  });

  it('round-trips: joining the segments gives back the text', () => {
    const t = 'ב-Databricks אפשר להריץ SQL ו-Python, בלי Docker.';
    expect(isoSegments(t).map((s) => s.text).join('')).toBe(t);
  });
});

describe('firstStrongDir', () => {
  it('follows the first strong letter', () => {
    expect(firstStrongDir('שלום hello')).toBe('rtl');
    expect(firstStrongDir('hello שלום')).toBe('ltr');
    expect(firstStrongDir('123 ...')).toBe('rtl');
  });
});
