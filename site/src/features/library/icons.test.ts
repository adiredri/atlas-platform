import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import data from './icons.data.json';

const termsDir = join(__dirname, '../../../../course/glossary/terms');

describe('icons.data.json', () => {
  it('holds exactly the icon slugs the glossary uses (run `npm run gen:icons` when this fails)', () => {
    const used = new Set<string>();
    for (const name of readdirSync(termsDir)) {
      const m = /^icon: ([a-z0-9]+)\s*$/m.exec(readFileSync(join(termsDir, name), 'utf8'));
      if (m && m[1] !== 'null') used.add(m[1]!);
    }
    expect(Object.keys(data).sort()).toEqual([...used].sort());
  });
  it('has a path and a colour for each icon', () => {
    for (const [slug, icon] of Object.entries(data as Record<string, { path: string; hex: string }>)) {
      expect(icon.path.length, slug).toBeGreaterThan(10);
      expect(icon.hex, slug).toMatch(/^[0-9A-Fa-f]{6}$/);
    }
  });
});
