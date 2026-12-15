import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';

export const VIEWPORTS = [
  { name: '360', width: 360, height: 800 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 900 },
] as const;
export const SCHEMES = ['light', 'dark'] as const;

const FONT_FILES = (() => {
  const f = (pkg: string, file: string) => join(process.cwd(), 'node_modules', '@fontsource', pkg, 'files', file);
  const faces: Array<{ family: string; weight: number; subset: 'hebrew' | 'latin'; file: string }> = [];
  for (const w of [400, 600, 800]) {
    faces.push({ family: 'Heebo', weight: w, subset: 'hebrew', file: f('heebo', `heebo-hebrew-${w}-normal.woff2`) });
    faces.push({ family: 'Heebo', weight: w, subset: 'latin', file: f('heebo', `heebo-latin-${w}-normal.woff2`) });
    faces.push({ family: 'Geist', weight: w, subset: 'latin', file: f('geist-sans', `geist-sans-latin-${w}-normal.woff2`) });
  }
  for (const w of [400, 600]) faces.push({ family: 'Geist Mono', weight: w, subset: 'latin', file: f('geist-mono', `geist-mono-latin-${w}-normal.woff2`) });
  return faces;
})();

const RANGE = {
  hebrew: 'U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F',
  latin: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
};

/**
 * Serves Heebo, Geist and Geist Mono from the devDependencies instead of Google, through the same two hosts
 * the CSP allows. Renders then do not depend on the network or on which fonts the machine has installed,
 * so one set of visual baselines is valid everywhere.
 */
export async function useLocalFonts(page: Page) {
  const css = FONT_FILES.map(
    (x, i) =>
      `@font-face{font-family:'${x.family}';font-style:normal;font-weight:${x.weight};font-display:block;src:url(https://fonts.gstatic.com/local/${i}.woff2) format('woff2');unicode-range:${RANGE[x.subset]}}`,
  ).join('\n');
  await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: css }));
  await page.route('https://fonts.gstatic.com/local/*.woff2', (r) => {
    const i = Number(new URL(r.request().url()).pathname.split('/').pop()?.replace('.woff2', ''));
    const face = FONT_FILES[i];
    return face ? r.fulfill({ contentType: 'font/woff2', body: readFileSync(face.file) }) : r.abort();
  });
}

/** Records every Content-Security-Policy violation and uncaught page error during a test. */
export function watchViolations(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(t)) problems.push(`csp: ${t}`);
  });
  return problems;
}

export async function ready(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#main-content')).toBeVisible();
}

/** True when the page scrolls sideways, which must never happen at 360px. */
export async function hasHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}

/** Sticky bars (and the fixed phone tab bar, with hideFixed) would sit on top of element screenshots; the layout is identical without them. */
export async function freezeSticky(page: Page, { hideFixed = false } = {}) {
  if (hideFixed) await page.evaluate(() => document.querySelectorAll<HTMLElement>('.fixed').forEach((e) => e.style.setProperty('display', 'none', 'important')));
  // set through the CSSOM: the page's CSP (correctly) refuses injected <style> elements
  await page.evaluate(() => document.querySelectorAll<HTMLElement>('.sticky').forEach((e) => e.style.setProperty('position', 'static', 'important')));
}
