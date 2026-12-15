/*
  Fails the build when a colour or a size is hard-coded outside src/ui/tokens.css, or when CSS uses
  a physical direction. Run by `npm run lint`. Spec #design: "no component writes a colour or size directly".
*/
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../src', import.meta.url).pathname;
const TOKENS = join(root, 'ui', 'tokens.css');
const problems = [];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** Removes comments so prose in them is never flagged. */
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/[^\n]*/g, (m, a) => a + ' '.repeat(m.length - a.length));

const RULES_CSS = [
  [/#[0-9a-fA-F]{3,8}\b/, 'hard-coded hex colour'],
  [/\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/, 'hard-coded colour function'],
  [/\b\d*\.?\d+px\b/, 'hard-coded px size'],
  [/\b(?:margin|padding)-(?:left|right)\b|\b(?:left|right)\s*:|text-align\s*:\s*(?:left|right)|\bborder-(?:left|right)\b|\bfloat\s*:\s*(?:left|right)/, 'physical direction (use logical properties)'],
];
const RULES_TS = [
  [/(?<![&\w])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8}|[0-9a-fA-F]{3})(?![\w-])/, 'hard-coded hex colour'],
  [/\b(?:rgba?|hsla?|oklch)\(\s*\d/, 'hard-coded colour function'],
  [/\[[^\]\s]*\d(?:px|rem|em)\b[^\]]*\]/, 'Tailwind arbitrary value with a hard-coded unit (add a token)'],
  [/(?<![\w.-])\d*\.?\d+px\b/, 'hard-coded px size'],
];

for (const file of walk(root)) {
  if (file === TOKENS || /\.test\.(ts|tsx)$/.test(file) || /[\\/]test[\\/]/.test(file)) continue;
  const css = file.endsWith('.css');
  const ts = /\.(ts|tsx)$/.test(file);
  if (!css && !ts) continue;
  const text = stripComments(readFileSync(file, 'utf8'));
  text.split('\n').forEach((line, i) => {
    for (const [re, why] of css ? RULES_CSS : RULES_TS) {
      const m = re.exec(line);
      if (m) problems.push(`${relative(process.cwd(), file)}:${i + 1}  ${why}: ${m[0]}`);
    }
  });
}

if (problems.length) {
  console.error('Token check failed. Colours and sizes belong in src/ui/tokens.css:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('Token check passed: no hard-coded colours or sizes outside tokens.css.');
