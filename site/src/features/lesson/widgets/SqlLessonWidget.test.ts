import { describe, expect, it } from 'vitest';
import { starterFromHtml } from './SqlLessonWidget';

describe('starterFromHtml', () => {
  it('takes the first SQL block of the play section', () => {
    const html = '<p>נסו:</p><pre><code class="language-sql">SELECT 1\nFROM t;\n</code></pre><pre><code class="language-sql">SELECT 2;</code></pre>';
    expect(starterFromHtml(html)).toBe('SELECT 1\nFROM t;');
  });
  it('falls back to any code block, and to an empty string', () => {
    expect(starterFromHtml('<pre><code>SELECT 3;</code></pre>')).toBe('SELECT 3;');
    expect(starterFromHtml('<p>no code</p>')).toBe('');
  });
});
