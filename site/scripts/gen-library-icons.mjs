/*
  Writes src/features/library/icons.data.json: the Simple Icons marks for every `icon:` slug used by
  course/glossary/terms/*.yaml. The library page loads this file lazily, so the 3,000-icon package
  never reaches the browser. Run `npm run gen:icons` after adding a term with a new `icon:`;
  src/features/library/icons.test.ts fails when the file is out of date.
*/
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as simpleIcons from 'simple-icons';

const termsDir = new URL('../../course/glossary/terms/', import.meta.url).pathname;
const out = new URL('../src/features/library/icons.data.json', import.meta.url).pathname;

const slugs = new Set();
for (const name of readdirSync(termsDir)) {
  if (!name.endsWith('.yaml')) continue;
  const m = /^icon: ([a-z0-9]+)\s*$/m.exec(readFileSync(join(termsDir, name), 'utf8'));
  if (m && m[1] !== 'null') slugs.add(m[1]);
}

const bySlug = new Map(Object.values(simpleIcons).filter((v) => v && typeof v === 'object' && v.slug).map((v) => [v.slug, v]));
const data = {};
for (const slug of [...slugs].sort()) {
  const icon = bySlug.get(slug);
  if (!icon) throw new Error(`Simple Icons has no "${slug}" (see course/glossary/README.md: use icon: null)`);
  data[slug] = { path: icon.path, hex: icon.hex };
}
writeFileSync(out, `${JSON.stringify(data, null, 1)}\n`);
console.log(`wrote ${Object.keys(data).length} icons to src/features/library/icons.data.json`);
